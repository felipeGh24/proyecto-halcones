-- =====================================================================
-- 0007 · Piloto en terreno: acceso del personal y sincronización de la app
--
-- 1) Acceso: cada persona se registra (correo o Google) y queda «pendiente». Solo un administrador
--    aprueba, asigna rol y móvil, cambia roles o desactiva. Nadie se asigna un rol a sí mismo.
--    También se puede pre-autorizar un correo (invitación): al registrarse entra con ese rol.
-- 2) Sincronización: la app guarda cada registro (procedimiento, móvil, turno, reporte…) como JSON en
--    «entidades» y recibe los cambios de los demás por Realtime. Es el modelo del piloto; las tablas
--    relacionales de 0001–0006 quedan como destino para producción.
-- =====================================================================

-- ---------- Organización del piloto ----------
insert into organizaciones (nombre)
select 'Municipalidad de Conchalí'
where not exists (select 1 from organizaciones);

create or replace function organizacion_piloto() returns uuid
language sql stable security definer set search_path = public as
$$ select id from organizaciones order by creada_en limit 1 $$;

-- ---------- Usuarios: datos de contacto y móvil habitual (código de la app, p. ej. «MOVIL-03») ----------
alter table usuarios
  add column if not exists correo text,
  add column if not exists movil_codigo text,
  add column if not exists aprobado_por uuid references auth.users (id),
  add column if not exists aprobado_en timestamptz;

-- ---------- Solicitudes de acceso ----------
create table solicitudes_acceso (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null unique references auth.users (id) on delete cascade,
  organizacion_id uuid not null references organizaciones (id),
  nombre text not null default '',
  correo text not null,
  cargo text not null default '',
  proveedor text not null default 'email',
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  creada_en timestamptz not null default now(),
  resuelta_en timestamptz,
  resuelta_por uuid references auth.users (id),
  motivo text
);
create index on solicitudes_acceso (organizacion_id, estado, creada_en desc);

-- Correos pre-autorizados por un administrador: al registrarse, la persona entra directo con ese rol.
create table invitaciones (
  correo text primary key check (correo = lower(trim(correo)) and correo like '%@%'),
  organizacion_id uuid not null references organizaciones (id),
  nombre text not null default '',
  rol rol_usuario not null,
  movil_codigo text,
  creada_por uuid not null references auth.users (id),
  creada_en timestamptz not null default now()
);

alter table solicitudes_acceso enable row level security;
alter table invitaciones enable row level security;

create policy "solicitudes: la propia o el administrador" on solicitudes_acceso for select to authenticated
  using (usuario_id = auth.uid() or (organizacion_id = mi_organizacion() and mi_rol() = 'administrador'));
create policy "invitaciones: solo administrador" on invitaciones for select to authenticated
  using (organizacion_id = mi_organizacion() and mi_rol() = 'administrador');
-- Sin políticas de escritura: todo cambio pasa por las funciones de abajo, que validan y registran.

-- Registro de las decisiones de acceso en la auditoría (quién, a quién, qué).
create or replace function anotar_acceso(p_accion text, p_usuario uuid, p_detalle jsonb) returns void
language sql security definer set search_path = public as $$
  insert into auditoria (organizacion_id, usuario_id, accion, tabla, registro_id, detalle)
  values (organizacion_piloto(), auth.uid(), p_accion, 'acceso', p_usuario::text, p_detalle);
$$;
revoke all on function anotar_acceso(text, uuid, jsonb) from public, anon, authenticated;

-- Al registrarse (correo o Google) se crea la solicitud; si el correo estaba invitado, se aprueba sola.
create or replace function nueva_cuenta() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := organizacion_piloto();
  v_correo text := lower(coalesce(new.email, ''));
  v_nombre text := trim(coalesce(new.raw_user_meta_data->>'nombre', new.raw_user_meta_data->>'full_name',
                                 new.raw_user_meta_data->>'name', split_part(v_correo, '@', 1)));
  v_inv invitaciones;
begin
  select * into v_inv from invitaciones where correo = v_correo;
  insert into solicitudes_acceso (usuario_id, organizacion_id, nombre, correo, cargo, proveedor, estado, resuelta_en, resuelta_por, motivo)
  values (new.id, v_org, coalesce(nullif(v_inv.nombre, ''), v_nombre), v_correo,
          left(coalesce(new.raw_user_meta_data->>'cargo', ''), 120),
          coalesce(new.raw_app_meta_data->>'provider', 'email'),
          case when v_inv.correo is null then 'pendiente' else 'aprobada' end,
          case when v_inv.correo is null then null else now() end,
          v_inv.creada_por,
          case when v_inv.correo is null then null else 'Invitación previa' end);
  if v_inv.correo is not null then
    insert into usuarios (id, organizacion_id, nombre, rol, activo, correo, movil_codigo, aprobado_por, aprobado_en)
    values (new.id, v_inv.organizacion_id, coalesce(nullif(v_inv.nombre, ''), v_nombre), v_inv.rol, true, v_correo, v_inv.movil_codigo, v_inv.creada_por, now());
    delete from invitaciones where correo = v_correo;
  end if;
  return new;
end $$;
create trigger al_crear_cuenta after insert on auth.users for each row execute function nueva_cuenta();

-- Estado de acceso de quien está conectado (la app lo consulta al entrar).
create or replace function mi_acceso() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'usuario', (select jsonb_build_object('id', u.id, 'nombre', u.nombre, 'correo', u.correo, 'rol', u.rol,
                                          'activo', u.activo, 'movilId', u.movil_codigo)
                from usuarios u where u.id = auth.uid()),
    'solicitud', (select jsonb_build_object('estado', s.estado, 'nombre', s.nombre, 'cargo', s.cargo, 'motivo', s.motivo,
                                            'creadaEn', s.creada_en)
                  from solicitudes_acceso s where s.usuario_id = auth.uid())
  )
$$;

-- La persona completa su nombre y cargo mientras espera (útil al entrar con Google).
create or replace function completar_mi_solicitud(p_nombre text, p_cargo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(p_nombre, ''))) < 3 then raise exception 'Escribe tu nombre completo'; end if;
  update solicitudes_acceso set nombre = left(trim(p_nombre), 120), cargo = left(trim(coalesce(p_cargo, '')), 120)
  where usuario_id = auth.uid() and estado = 'pendiente';
end $$;

create or replace function exigir_administrador() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if mi_rol() is distinct from 'administrador' then
    raise exception 'Solo un administrador puede gestionar el acceso del personal';
  end if;
end $$;
revoke all on function exigir_administrador() from public, anon, authenticated;

create or replace function aprobar_solicitud(p_solicitud uuid, p_rol rol_usuario, p_movil text default null, p_nombre text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s solicitudes_acceso;
begin
  perform exigir_administrador();
  select * into s from solicitudes_acceso where id = p_solicitud and organizacion_id = mi_organizacion() for update;
  if s.id is null then raise exception 'Solicitud no encontrada'; end if;
  if s.usuario_id = auth.uid() then raise exception 'No puedes aprobar tu propia solicitud'; end if;
  if s.estado = 'aprobada' then raise exception 'La solicitud ya fue aprobada'; end if;
  insert into usuarios (id, organizacion_id, nombre, rol, activo, correo, movil_codigo, aprobado_por, aprobado_en)
  values (s.usuario_id, s.organizacion_id, coalesce(nullif(trim(p_nombre), ''), s.nombre), p_rol, true, s.correo,
          case when p_rol = 'patrullero' then nullif(trim(p_movil), '') end, auth.uid(), now())
  on conflict (id) do update set rol = excluded.rol, activo = true, nombre = excluded.nombre,
    movil_codigo = excluded.movil_codigo, aprobado_por = excluded.aprobado_por, aprobado_en = excluded.aprobado_en;
  update solicitudes_acceso set estado = 'aprobada', resuelta_en = now(), resuelta_por = auth.uid(), motivo = null where id = s.id;
  perform anotar_acceso('aprobar_acceso', s.usuario_id, jsonb_build_object('correo', s.correo, 'rol', p_rol, 'movil', p_movil));
end $$;

create or replace function rechazar_solicitud(p_solicitud uuid, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s solicitudes_acceso;
begin
  perform exigir_administrador();
  select * into s from solicitudes_acceso where id = p_solicitud and organizacion_id = mi_organizacion() for update;
  if s.id is null then raise exception 'Solicitud no encontrada'; end if;
  if s.estado <> 'pendiente' then raise exception 'Solo se rechazan solicitudes pendientes'; end if;
  update solicitudes_acceso set estado = 'rechazada', resuelta_en = now(), resuelta_por = auth.uid(),
    motivo = left(nullif(trim(coalesce(p_motivo, '')), ''), 300) where id = s.id;
  perform anotar_acceso('rechazar_acceso', s.usuario_id, jsonb_build_object('correo', s.correo, 'motivo', p_motivo));
end $$;

-- Cambiar rol, móvil o dejar activo/inactivo. Protege contra quitarse permisos a uno mismo
-- y contra dejar la plataforma sin ningún administrador activo.
create or replace function actualizar_usuario(p_usuario uuid, p_rol rol_usuario, p_movil text, p_activo boolean)
returns void language plpgsql security definer set search_path = public as $$
declare u usuarios;
begin
  perform exigir_administrador();
  select * into u from usuarios where id = p_usuario and organizacion_id = mi_organizacion() for update;
  if u.id is null then raise exception 'Usuario no encontrado'; end if;
  if u.id = auth.uid() and (p_rol <> u.rol or not p_activo) then
    raise exception 'No puedes cambiar tu propio rol ni desactivarte; pídeselo a otro administrador';
  end if;
  if u.rol = 'administrador' and u.activo and (p_rol <> 'administrador' or not p_activo)
     and (select count(*) from usuarios where organizacion_id = u.organizacion_id and rol = 'administrador' and activo) <= 1 then
    raise exception 'Debe quedar al menos un administrador activo';
  end if;
  update usuarios set rol = p_rol, activo = p_activo,
    movil_codigo = case when p_rol = 'patrullero' then nullif(trim(p_movil), '') end
  where id = u.id;
  perform anotar_acceso(case when not p_activo and u.activo then 'desactivar_usuario'
                             when p_activo and not u.activo then 'reactivar_usuario'
                             else 'cambiar_rol' end,
                        u.id, jsonb_build_object('antes', jsonb_build_object('rol', u.rol, 'movil', u.movil_codigo, 'activo', u.activo),
                                                 'despues', jsonb_build_object('rol', p_rol, 'movil', p_movil, 'activo', p_activo)));
end $$;

create or replace function invitar_correo(p_correo text, p_rol rol_usuario, p_movil text default null, p_nombre text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_correo text := lower(trim(p_correo)); s solicitudes_acceso;
begin
  perform exigir_administrador();
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Correo no válido'; end if;
  if exists (select 1 from usuarios where lower(correo) = v_correo) then raise exception 'Ese correo ya tiene acceso'; end if;
  -- Si ya se registró y espera, se aprueba de inmediato.
  select * into s from solicitudes_acceso where correo = v_correo and estado = 'pendiente' and organizacion_id = mi_organizacion();
  if s.id is not null then
    perform aprobar_solicitud(s.id, p_rol, p_movil, p_nombre);
    return 'aprobada';
  end if;
  insert into invitaciones (correo, organizacion_id, nombre, rol, movil_codigo, creada_por)
  values (v_correo, mi_organizacion(), coalesce(trim(p_nombre), ''), p_rol, case when p_rol = 'patrullero' then nullif(trim(p_movil), '') end, auth.uid())
  on conflict (correo) do update set rol = excluded.rol, movil_codigo = excluded.movil_codigo, nombre = excluded.nombre,
    creada_por = excluded.creada_por, creada_en = now();
  perform anotar_acceso('invitar', null, jsonb_build_object('correo', v_correo, 'rol', p_rol, 'movil', p_movil));
  return 'invitada';
end $$;

create or replace function quitar_invitacion(p_correo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform exigir_administrador();
  delete from invitaciones where correo = lower(trim(p_correo)) and organizacion_id = mi_organizacion();
  perform anotar_acceso('quitar_invitacion', null, jsonb_build_object('correo', lower(trim(p_correo))));
end $$;

-- Bitácora de accesos visible para administrador y jefatura (la política de auditoría ya lo permite).

-- ---------- Sincronización de la app ----------
create table entidades (
  organizacion_id uuid not null references organizaciones (id),
  coleccion text not null check (coleccion in ('procedimientos', 'moviles', 'personal', 'historialTurnos', 'reportes',
                                               'auditoria', 'turnosCentral', 'recorridos', 'mensajes', 'notasDomicilio')),
  id text not null check (length(id) between 1 and 120),
  datos jsonb not null check (octet_length(datos::text) <= 512 * 1024),
  borrado boolean not null default false,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users (id),
  primary key (organizacion_id, coleccion, id)
);
create index on entidades (organizacion_id, actualizado_en desc);

-- La base fija organización, autor y hora: no se confía en lo que mande el celular.
create or replace function sellar_entidad() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.organizacion_id := mi_organizacion();
  new.actualizado_por := auth.uid();
  new.actualizado_en := now();
  return new;
end $$;
create trigger entidades_sello before insert or update on entidades for each row execute function sellar_entidad();

alter table entidades enable row level security;
create policy "entidades: lectura del personal activo" on entidades for select to authenticated
  using (organizacion_id = mi_organizacion());
create policy "entidades: alta del personal operativo" on entidades for insert to authenticated
  with check (mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador', 'patrullero'));
-- El registro de acciones de la app solo se agrega: no se edita ni se borra.
create policy "entidades: actualización del personal operativo" on entidades for update to authenticated
  using (organizacion_id = mi_organizacion() and coleccion <> 'auditoria'
         and mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador', 'patrullero'))
  with check (coleccion <> 'auditoria');

alter publication supabase_realtime add table entidades, solicitudes_acceso;

-- Folios correlativos sin choques entre equipos: cada app reserva un bloque.
create table contadores (
  organizacion_id uuid not null references organizaciones (id),
  nombre text not null check (nombre in ('procedimientos', 'reportes')),
  valor bigint not null default 0,
  primary key (organizacion_id, nombre)
);
alter table contadores enable row level security;

create or replace function reservar_folios(p_nombre text, p_cantidad int) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_org uuid := mi_organizacion(); v_fin bigint;
begin
  if v_org is null or mi_rol() = 'analista' then raise exception 'Sin permiso'; end if;
  if p_cantidad not between 1 and 50 then raise exception 'Cantidad no válida'; end if;
  insert into contadores (organizacion_id, nombre, valor) values (v_org, p_nombre, p_cantidad)
  on conflict (organizacion_id, nombre) do update set valor = contadores.valor + p_cantidad
  returning valor into v_fin;
  return v_fin - p_cantidad + 1;
end $$;

-- ---------- Permisos de ejecución ----------
revoke all on function mi_acceso(), completar_mi_solicitud(text, text), aprobar_solicitud(uuid, rol_usuario, text, text),
  rechazar_solicitud(uuid, text), actualizar_usuario(uuid, rol_usuario, text, boolean),
  invitar_correo(text, rol_usuario, text, text), quitar_invitacion(text), reservar_folios(text, int),
  nueva_cuenta(), sellar_entidad(), organizacion_piloto() from public, anon;
grant execute on function mi_acceso(), completar_mi_solicitud(text, text), aprobar_solicitud(uuid, rol_usuario, text, text),
  rechazar_solicitud(uuid, text), actualizar_usuario(uuid, rol_usuario, text, boolean),
  invitar_correo(text, rol_usuario, text, text), quitar_invitacion(text), reservar_folios(text, int) to authenticated;
