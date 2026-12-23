-- =====================================================================
-- 0019 · La «Planilla central» (Google Sheets) alimenta el archivo de Análisis
--
-- Las filas de la planilla (Enero … Diciembre) entran como reportes de origen «planilla»
-- directamente al archivo de Análisis: no pasan por la operación de la Central (que guarda 1 mes)
-- ni llegan a los equipos de los patrulleros.
--   · El id sale de la propia fila (PLN-…): importar dos veces la misma planilla no duplica nada.
--   · Nunca se guardan NOMBRE, RUN ni TELÉFONO del vecino: se quitan aquí aunque vengan.
--   · Puede importar administración o jefatura desde Análisis, y la carga diaria automática
--     (que se conecta como dueño de la base, sin usuario de la app).
-- =====================================================================

create or replace function importar_planilla(p_filas jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_n integer;
begin
  if auth.uid() is not null then
    if mi_rol() not in ('administrador', 'jefatura') then
      raise exception 'Solo administración o jefatura pueden importar la planilla' using errcode = '42501';
    end if;
    v_org := mi_organizacion();
  elsif session_user in ('postgres', 'supabase_admin') then
    -- Carga automática: una sola organización en el piloto.
    select id into v_org from organizaciones order by creada_en limit 1;
  else
    raise exception 'Sin permiso' using errcode = '42501';
  end if;

  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 1000 then
    raise exception 'Se esperan hasta 1000 filas por vez';
  end if;

  insert into archivo (organizacion_id, coleccion, id, datos)
  select v_org, 'reportes', f->>'id',
         jsonb_set(f, '{clasificacion}', coalesce(f->'clasificacion', '{}'::jsonb) - 'reportante')
           || jsonb_build_object('origen', 'planilla', 'leidoPorCentral', true)
  from jsonb_array_elements(p_filas) f
  where f->>'id' ~ '^PLN-[0-9a-z]{14}$'
    and (f->>'creadoEn') is not null
  on conflict (organizacion_id, coleccion, id) do nothing;
  get diagnostics v_n = row_count;

  return v_n;
end $$;

revoke all on function importar_planilla(jsonb) from public, anon;
grant execute on function importar_planilla(jsonb) to authenticated;
