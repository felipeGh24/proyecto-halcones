-- =====================================================================
-- 0013 · Archivo de Análisis de eventos y plazos de conservación
--
-- Decisión de la Dirección (21-12-2026):
--   · Central y app del patrullero: muestran 1 mes. Después, lo cerrado se borra de ahí.
--   · Análisis de eventos: guarda TODO en su propio archivo (procedimientos, reportes, turnos, mensajes, registro).
--   · Datos personales (vecino, nombres, textos) en el archivo: 2 años; después queda solo lo estadístico, sin plazo.
--   · Fotos y videos: 6 meses.
-- Los plazos viven en la tabla «conservacion» (una fila por organización) para poder cambiarlos sin programar.
--
-- También: la invitación solo se aplica sola con Google (correo verificado), y el analista ve el archivo
-- sin datos personales.
-- =====================================================================

create table conservacion (
  organizacion_id uuid primary key references organizaciones (id),
  meses_operacion int not null default 1 check (meses_operacion between 1 and 24),
  meses_fotos int not null default 6 check (meses_fotos between 1 and 60),
  meses_datos_personales int not null default 24 check (meses_datos_personales between 1 and 120),
  actualizado_en timestamptz not null default now()
);
insert into conservacion (organizacion_id) select id from organizaciones on conflict do nothing;
alter table conservacion enable row level security;
create policy "conservación: lectura del personal" on conservacion for select to authenticated using (organizacion_id = mi_organizacion());

-- ---------- Archivo de Análisis ----------
create table archivo (
  organizacion_id uuid not null references organizaciones (id),
  coleccion text not null,
  id text not null,
  datos jsonb not null,
  anonimizado boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  primary key (organizacion_id, coleccion, id)
);
create index on archivo (organizacion_id, actualizado_en);
alter table archivo enable row level security;
-- Administrador y jefatura leen el archivo completo; el analista solo por archivo_estadistico() (sin datos personales).
create policy "archivo: administrador y jefatura" on archivo for select to authenticated
  using (organizacion_id = mi_organizacion() and mi_rol() in ('administrador', 'jefatura'));

-- Cada cambio de la operación se copia al archivo al instante (lo borrado de la operación no se borra aquí).
create or replace function copiar_al_archivo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.borrado or new.coleccion not in ('procedimientos', 'reportes', 'historialTurnos', 'turnosCentral', 'mensajes', 'auditoria', 'notasDomicilio') then
    return new;
  end if;
  insert into archivo (organizacion_id, coleccion, id, datos)
  values (new.organizacion_id, new.coleccion, new.id, new.datos)
  on conflict (organizacion_id, coleccion, id) do update
    set datos = excluded.datos, actualizado_en = now()
    where not archivo.anonimizado;
  return new;
end $$;
revoke all on function copiar_al_archivo() from public, anon, authenticated;
create trigger entidades_archivo after insert or update on entidades for each row execute function copiar_al_archivo();

-- Lo que ya existe pasa al archivo.
insert into archivo (organizacion_id, coleccion, id, datos)
select organizacion_id, coleccion, id, datos from entidades
where not borrado and coleccion in ('procedimientos', 'reportes', 'historialTurnos', 'turnosCentral', 'mensajes', 'auditoria', 'notasDomicilio')
on conflict do nothing;

-- Versión sin datos personales de cualquier registro del archivo.
create or replace function anonimizar_registro(c text, d jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case c
    when 'procedimientos' then anonimizar_procedimiento(d)
    when 'reportes' then anonimizar_reporte(d)
    when 'historialTurnos' then d - 'patrullero' - 'acompanante' - 'observaciones' - 'usuarioId' - 'textoChecklist' || jsonb_build_object('anonimizado', true)
    when 'turnosCentral' then (d - 'nombre' - 'novedadesRecepcion' - 'novedadesEntrega' - 'usuarioId') || jsonb_build_object('anonimizado', true)
    else null
  end
$$;

-- Para el analista: el archivo sin datos personales (mensajes, notas y registro interno no se entregan).
create or replace function archivo_estadistico(p_desde timestamptz default '1970-01-01')
returns table (coleccion text, id text, datos jsonb, actualizado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select a.coleccion, a.id, case when a.anonimizado then a.datos else anonimizar_registro(a.coleccion, a.datos) end, a.actualizado_en
  from archivo a
  where a.organizacion_id = mi_organizacion()
    and mi_rol() in ('administrador', 'jefatura', 'analista')
    and a.coleccion in ('procedimientos', 'reportes', 'historialTurnos', 'turnosCentral')
    and a.actualizado_en > p_desde
  order by a.actualizado_en
$$;
revoke all on function archivo_estadistico(timestamptz) from public, anon;
grant execute on function archivo_estadistico(timestamptz) to authenticated;

-- La operación en vivo: el analista ya no la lee (solo la flota, para los nombres de los móviles).
drop policy "entidades: lectura del personal activo" on entidades;
create policy "entidades: lectura del personal operativo" on entidades for select to authenticated
  using (organizacion_id = mi_organizacion() and (mi_rol() <> 'analista' or coleccion = 'moviles'));

-- ---------- Conservación diaria ----------
create or replace function aplicar_conservacion() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c conservacion;
  v_oper timestamptz; v_pers timestamptz;
  v_operacion int := 0; v_anon int := 0; v_borrados int := 0; v_purga int; n int;
begin
  for c in select * from conservacion loop
    v_oper := now() - make_interval(months => c.meses_operacion);
    v_pers := now() - make_interval(months => c.meses_datos_personales);

    -- 1) Operación (Central y patrullero): sale lo cerrado con más de N meses. Queda marcado para que los
    --    equipos lo quiten de su copia; el archivo de Análisis lo conserva.
    update entidades set borrado = true, datos = '{}'::jsonb
    where organizacion_id = c.organizacion_id and not borrado and (
      (coleccion = 'procedimientos' and datos->>'estado' in ('finalizado', 'cancelado') and (datos->>'creadoEn')::timestamptz < v_oper)
      or (coleccion = 'reportes' and (datos->>'creadoEn')::timestamptz < v_oper)
      or (coleccion in ('historialTurnos', 'turnosCentral', 'mensajes', 'auditoria') and actualizado_en < v_oper)
    );
    get diagnostics n = row_count; v_operacion := v_operacion + n;

    -- 2) Archivo: pasado el plazo de datos personales, lo estadístico queda y lo personal se borra.
    update archivo set datos = anonimizar_registro(coleccion, datos), anonimizado = true, actualizado_en = now()
    where organizacion_id = c.organizacion_id and not anonimizado
      and coleccion in ('procedimientos', 'reportes', 'historialTurnos', 'turnosCentral')
      and creado_en < v_pers
      and (coleccion <> 'procedimientos' or datos->>'estado' in ('finalizado', 'cancelado'));
    get diagnostics n = row_count; v_anon := v_anon + n;

    delete from archivo
    where organizacion_id = c.organizacion_id and coleccion in ('mensajes', 'auditoria', 'notasDomicilio') and actualizado_en < v_pers;
    get diagnostics n = row_count; v_borrados := v_borrados + n;
  end loop;

  delete from entidades where borrado and actualizado_en < now() - interval '14 days';
  get diagnostics v_purga = row_count;
  delete from auditoria where en < now() - interval '24 months' and tabla is distinct from 'acceso';
  delete from solicitudes_acceso where estado = 'rechazada' and resuelta_en < now() - interval '6 months';
  return jsonb_build_object('fuera_de_operacion', v_operacion, 'anonimizados', v_anon, 'eliminados_archivo', v_borrados, 'purgados', v_purga);
end $$;
revoke all on function aplicar_conservacion() from public, anon, authenticated;

-- Fotos y videos: según meses_fotos.
create or replace function evidencias_antiguas(p_limite int default 500) returns setof text
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  join conservacion c on c.organizacion_id::text = (storage.foldername(o.name))[1]
  where o.bucket_id = 'evidencias' and o.created_at < now() - make_interval(months => c.meses_fotos)
  order by o.created_at limit p_limite
$$;
revoke all on function evidencias_antiguas(int) from public, anon, authenticated;
grant execute on function evidencias_antiguas(int) to service_role;

-- ---------- Invitaciones: solo se aplican solas con correo verificado por Google ----------
create or replace function nueva_cuenta() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := organizacion_piloto();
  v_correo text := lower(coalesce(new.email, ''));
  v_proveedor text := coalesce(new.raw_app_meta_data->>'provider', 'email');
  v_nombre text := trim(coalesce(new.raw_user_meta_data->>'nombre', new.raw_user_meta_data->>'full_name',
                                 new.raw_user_meta_data->>'name', split_part(v_correo, '@', 1)));
  v_inv invitaciones;
  v_auto boolean;
begin
  select * into v_inv from invitaciones where correo = v_correo;
  v_auto := v_inv.correo is not null and v_proveedor = 'google'
            and coalesce((new.raw_user_meta_data->>'email_verified')::boolean, true);
  insert into solicitudes_acceso (usuario_id, organizacion_id, nombre, correo, cargo, proveedor, estado, resuelta_en, resuelta_por, motivo)
  values (new.id, v_org, coalesce(nullif(v_inv.nombre, ''), v_nombre), v_correo,
          left(coalesce(new.raw_user_meta_data->>'cargo', case when v_inv.correo is not null then 'Correo pre-autorizado' end, ''), 120),
          v_proveedor,
          case when v_auto then 'aprobada' else 'pendiente' end,
          case when v_auto then now() end,
          case when v_auto then v_inv.creada_por end,
          case when v_auto then 'Invitación previa (Google)' end);
  if v_auto then
    insert into usuarios (id, organizacion_id, nombre, rol, activo, correo, movil_codigo, aprobado_por, aprobado_en)
    values (new.id, v_inv.organizacion_id, coalesce(nullif(v_inv.nombre, ''), v_nombre), v_inv.rol, true, v_correo, v_inv.movil_codigo, v_inv.creada_por, now());
    delete from invitaciones where correo = v_correo;
  end if;
  return new;
end $$;
