-- Auditoría: reglas por tipo de registro y por rol.
-- · El patrullero solo recibe los procedimientos de su unidad (y las solicitudes de apoyo abiertas),
--   sus propios reportes y su parte del registro de acciones.
-- · El patrullero solo modifica su unidad, sus reportes y los procedimientos donde va.
-- · Nadie puede escribir una entrada del registro de acciones a nombre de otra persona.
-- · El administrador puede restablecer contraseñas.
-- Las funciones son «security definer»: leen entidades sin pasar por estas mismas reglas (sin recursión).

create or replace function es_central() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador'), false) $$;

-- Unidades (móvil o punto fijo / a pie) cuyo turno es de quien inició sesión, con la hora de inicio.
create or replace function mis_unidades() returns table (id text, desde text)
language sql stable security definer set search_path = public as $$
  select e.id, coalesce(e.datos -> 'turno' ->> 'iniciadoEn', '')
    from entidades e
   where e.organizacion_id = mi_organizacion() and e.coleccion = 'moviles' and not e.borrado
     and e.datos -> 'turno' ->> 'usuarioId' = auth.uid()::text
  union all
  select e.id, coalesce(e.datos ->> 'iniciadoEn', '')
    from entidades e
   where e.organizacion_id = mi_organizacion() and e.coleccion = 'personal' and not e.borrado
     and e.datos ->> 'usuarioId' = auth.uid()::text
$$;

-- ¿El procedimiento es del patrullero? Su unidad fue enviada en este turno (o sigue abierto), lo pidió de apoyo, o él mismo lo movió.
create or replace function procedimiento_mio(d jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
           select 1 from mis_unidades() mu
            where mu.id = d -> 'apoyoDe' ->> 'unidadId'
               or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d -> 'unidades') = 'array' then d -> 'unidades' else '[]'::jsonb end) u
                           where u ->> 'id' = mu.id
                             and (coalesce(u ->> 'asignadoEn', '') >= mu.desde or d ->> 'estado' not in ('finalizado', 'cancelado')))
               or (mu.id = d ->> 'movilId' and (coalesce(d ->> 'creadoEn', '') >= mu.desde or d ->> 'estado' not in ('finalizado', 'cancelado'))))
      or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d -> 'eventos') = 'array' then d -> 'eventos' else '[]'::jsonb end) ev
                  where ev ->> 'porUsuarioId' = auth.uid()::text)
$$;

create or replace function procedimiento_id_mio(p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_id is not null and exists (
    select 1 from entidades e
     where e.organizacion_id = mi_organizacion() and e.coleccion = 'procedimientos' and e.id = p_id and procedimiento_mio(e.datos))
$$;

-- Unidad sin turno de otra persona (su recorrido lo puede tocar quien la tiene o quien cierra).
create or replace function unidad_libre_o_mia(p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from entidades e
     where e.organizacion_id = mi_organizacion() and e.coleccion in ('moviles', 'personal') and e.id = p_id and not e.borrado
       and coalesce(e.datos -> 'turno' ->> 'usuarioId', e.datos ->> 'usuarioId') is not null
       and coalesce(e.datos -> 'turno' ->> 'usuarioId', e.datos ->> 'usuarioId') <> auth.uid()::text)
$$;

-- Lectura.
create or replace function puede_leer(c text, d jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when es_central() then true
    when mi_rol() = 'analista' then c = 'moviles'
    when mi_rol() = 'patrullero' then case c
      when 'procedimientos' then procedimiento_mio(d)
        or (jsonb_typeof(d -> 'apoyoDe') = 'object' and d ->> 'estado' not in ('finalizado', 'cancelado'))
      when 'reportes' then d ->> 'usuarioId' = auth.uid()::text or procedimiento_id_mio(d ->> 'procedimientoId')
      when 'auditoria' then d ->> 'usuarioId' = auth.uid()::text
      when 'turnosCentral' then false
      else true end
    else false end
$$;

-- Escritura: el registro tal como queda (alta o cambio).
create or replace function puede_escribir(c text, i text, d jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when c = 'auditoria' then d ->> 'usuarioId' = auth.uid()::text and mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador', 'patrullero')
    when es_central() then true
    when mi_rol() = 'patrullero' then case c
      when 'procedimientos' then procedimiento_mio(d)
      when 'moviles' then jsonb_typeof(d -> 'turno') is distinct from 'object'
        or d -> 'turno' ->> 'usuarioId' = auth.uid()::text
        or d ->> 'procedimientoId' is null or procedimiento_id_mio(d ->> 'procedimientoId')
      when 'personal' then d ->> 'usuarioId' = auth.uid()::text
        or d ->> 'procedimientoId' is null or procedimiento_id_mio(d ->> 'procedimientoId')
      when 'reportes' then d ->> 'usuarioId' = auth.uid()::text or procedimiento_id_mio(d ->> 'procedimientoId')
      when 'historialTurnos' then d ->> 'usuarioId' = auth.uid()::text
      when 'mensajes' then d ->> 'deUsuarioId' = auth.uid()::text
      when 'recorridos' then unidad_libre_o_mia(i)
      when 'notasDomicilio' then true
      else false end
    else false end
$$;

-- Escritura: el registro tal como estaba (qué filas se pueden tocar).
create or replace function puede_modificar(c text, i text, d jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when c = 'auditoria' then false
    when es_central() then true
    when mi_rol() = 'patrullero' then case c
      when 'procedimientos' then puede_leer(c, d)
      when 'moviles' then jsonb_typeof(d -> 'turno') is distinct from 'object'
        or d -> 'turno' ->> 'usuarioId' = auth.uid()::text or procedimiento_id_mio(d ->> 'procedimientoId')
      when 'personal' then d ->> 'usuarioId' = auth.uid()::text or procedimiento_id_mio(d ->> 'procedimientoId')
      when 'reportes' then d ->> 'usuarioId' = auth.uid()::text or procedimiento_id_mio(d ->> 'procedimientoId')
      when 'historialTurnos' then d ->> 'usuarioId' = auth.uid()::text
      when 'mensajes' then d ->> 'deUsuarioId' = auth.uid()::text
      when 'recorridos' then unidad_libre_o_mia(i)
      when 'notasDomicilio' then true
      else false end
    else false end
$$;

revoke all on function es_central(), mis_unidades(), procedimiento_mio(jsonb), procedimiento_id_mio(text), unidad_libre_o_mia(text),
  puede_leer(text, jsonb), puede_escribir(text, text, jsonb), puede_modificar(text, text, jsonb) from public, anon;
grant execute on function es_central(), mis_unidades(), procedimiento_mio(jsonb), procedimiento_id_mio(text), unidad_libre_o_mia(text),
  puede_leer(text, jsonb), puede_escribir(text, text, jsonb), puede_modificar(text, text, jsonb) to authenticated;

drop policy if exists "entidades: lectura del personal operativo" on entidades;
drop policy if exists "entidades: alta del personal operativo" on entidades;
drop policy if exists "entidades: actualización del personal operativo" on entidades;

create policy "entidades: lectura según rol" on entidades for select to authenticated
  using (organizacion_id = (select mi_organizacion()) and puede_leer(coleccion, datos));
create policy "entidades: alta según rol" on entidades for insert to authenticated
  with check (puede_escribir(coleccion, id, datos));
create policy "entidades: cambio según rol" on entidades for update to authenticated
  using (organizacion_id = (select mi_organizacion()) and puede_modificar(coleccion, id, datos))
  with check (puede_escribir(coleccion, id, datos));

-- Restablecer contraseña (solo administrador): genera una clave temporal, cierra las sesiones abiertas
-- de esa persona y deja constancia. La clave se muestra una sola vez al administrador.
create or replace function restablecer_contrasena(p_usuario uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_clave text;
  v_letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  v_bytes bytea := extensions.gen_random_bytes(12);
begin
  perform exigir_administrador();
  if p_usuario = auth.uid() then raise exception 'Para tu propia cuenta usa «Cambiar mi contraseña»'; end if;
  if not exists (select 1 from usuarios where id = p_usuario and organizacion_id = mi_organizacion()) then
    raise exception 'Usuario no encontrado';
  end if;
  v_clave := '';
  for k in 0..11 loop
    v_clave := v_clave || substr(v_letras, 1 + (get_byte(v_bytes, k) % length(v_letras)), 1);
    if k in (3, 7) then v_clave := v_clave || '-'; end if;
  end loop;
  update auth.users set encrypted_password = extensions.crypt(v_clave, extensions.gen_salt('bf')), updated_at = now()
   where id = p_usuario;
  delete from auth.sessions where user_id = p_usuario;
  perform anotar_acceso('restablecer_contrasena', p_usuario, '{}'::jsonb);
  return v_clave;
end $$;
revoke all on function restablecer_contrasena(uuid) from public, anon;
grant execute on function restablecer_contrasena(uuid) to authenticated;
