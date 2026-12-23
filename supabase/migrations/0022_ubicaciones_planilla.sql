-- =====================================================================
-- 0022 · Ubicaciones ya conocidas de la Planilla central
--
-- La función planilla-sincronizar tiene poco tiempo de CPU: no puede volver a buscar en el callejero las miles de
-- direcciones de un mes. Con esta lista solo busca las direcciones nuevas. Solo para el servidor (service_role).
-- =====================================================================

create or replace function ubicaciones_planilla() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(u), '[]'::jsonb) from (
    select distinct on (upper(trim(datos->>'direccion')), datos->>'unidadVecinal')
           jsonb_build_object(
             'direccion', datos->>'direccion',
             'uv', case when jsonb_typeof(datos->'unidadVecinal') = 'number' then (datos->>'unidadVecinal')::int end,
             'punto', case when jsonb_typeof(datos->'ubicacion') = 'object' then datos->'ubicacion' end,
             'aproximado', coalesce((datos->>'ubicacionAproximada')::boolean, false)
           ) as u
      from archivo
     where coleccion = 'reportes' and datos->>'origen' = 'planilla' and coalesce(datos->>'direccion', '') <> ''
       and not coalesce((datos->>'ubicacionPendiente')::boolean, false)
     order by upper(trim(datos->>'direccion')), datos->>'unidadVecinal', actualizado_en desc
  ) x
$$;

revoke all on function ubicaciones_planilla() from public, anon, authenticated;
grant execute on function ubicaciones_planilla() to service_role;
