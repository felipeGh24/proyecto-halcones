-- =====================================================================
-- 0030 · Ficha de cada punto del mapa y puntos de la planilla en una sola descarga
--
--  · ficha_planilla(id): el registro de la planilla que se tocó en el mapa (fecha, tipo, estado, dirección, UV,
--    descripción…) y los hechos anteriores en el mismo lugar (misma dirección o a menos de 40 m).
--    Central (operador, supervisor), jefatura, administración: con descripción y halcón.
--    Analista: anonimizado (sin descripción ni nombres). Nunca datos del vecino (no se guardan).
--  · puntos_planilla_lote(desde): lo mismo que puntos_planilla() + el id, en un solo JSON compacto. Antes se
--    pedía por páginas con offset y cada página recalculaba el año entero.
-- =====================================================================

create or replace function ficha_planilla(p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_rol text := mi_rol();
  v_org uuid := mi_organizacion();
  d jsonb;
  v_lat double precision;
  v_lng double precision;
  v_dir text;
  v_anteriores jsonb;
  v_textos boolean;
begin
  if not coalesce(v_rol in ('administrador', 'jefatura', 'supervisor', 'operador', 'analista'), false) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  v_textos := v_rol <> 'analista';
  select a.datos into d from archivo a
   where a.organizacion_id = v_org and a.coleccion = 'reportes' and a.id = p_id and a.datos->>'origen' = 'planilla';
  if d is null then return null; end if;
  v_lat := (d#>>'{ubicacion,lat}')::double precision;
  v_lng := (d#>>'{ubicacion,lng}')::double precision;
  v_dir := direccion_comparable(d->>'direccion');

  select coalesce(jsonb_agg(x order by x->>'en' desc), '[]'::jsonb) into v_anteriores
    from (
      select jsonb_build_object(
               'id', a.id,
               'en', a.datos->>'creadoEn',
               'tipo', a.datos#>>'{clasificacion,tipoProcedimiento}',
               'tipoReporte', a.datos#>>'{clasificacion,tipoReporte}',
               'estado', a.datos#>>'{clasificacion,estado}',
               'direccion', a.datos->>'direccion') as x
        from archivo a
       where a.organizacion_id = v_org and a.coleccion = 'reportes' and a.datos->>'origen' = 'planilla'
         and a.id <> p_id
         and a.datos->>'creadoEn' >= to_char((now() - interval '2 years') at time zone 'UTC', 'YYYY-MM-DD')
         and (
           (v_dir <> '' and direccion_comparable(a.datos->>'direccion') = v_dir)
           or (v_lat is not null and not coalesce((a.datos->>'ubicacionAproximada')::boolean, false)
               and abs((a.datos#>>'{ubicacion,lat}')::double precision - v_lat) < 0.00036
               and abs((a.datos#>>'{ubicacion,lng}')::double precision - v_lng) < 0.00043)
         )
       order by a.datos->>'creadoEn' desc
       limit 15
    ) s;

  return jsonb_build_object(
    'id', p_id,
    'en', d->>'creadoEn',
    'direccion', d->>'direccion',
    'lugar', d#>>'{clasificacion,lugar}',
    'barrio', d->>'barrio',
    'uv', nullif(d->>'unidadVecinal', '')::int,
    'tipoIngreso', d#>>'{clasificacion,tipoIngreso}',
    'tipoReporte', d#>>'{clasificacion,tipoReporte}',
    'tipo', d#>>'{clasificacion,tipoProcedimiento}',
    'estado', d#>>'{clasificacion,estado}',
    'turno', d->>'turnoPlanilla',
    'horaTermino', d->>'horaTerminoPlanilla',
    'aproximada', coalesce((d->>'ubicacionAproximada')::boolean, false),
    'ubicacion', d->'ubicacion',
    'descripcion', case when v_textos then d->>'observaciones' end,
    'halcon', case when v_textos then nullif(d->>'patrullero', '') end,
    'anteriores', v_anteriores);
end $$;

create or replace function puntos_planilla_lote(p_desde timestamptz default now() - interval '1 year') returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(
           a.id,
           (a.datos->>'creadoEn'),
           round((a.datos#>>'{ubicacion,lat}')::numeric, 5),
           round((a.datos#>>'{ubicacion,lng}')::numeric, 5),
           nullif(a.datos->>'unidadVecinal', '')::int,
           a.datos->>'barrio',
           a.datos#>>'{clasificacion,tipoProcedimiento}',
           a.datos#>>'{clasificacion,estado}',
           a.datos#>>'{clasificacion,tipoReporte}')), '[]'::jsonb)
    from archivo a
   where a.organizacion_id = mi_organizacion()
     and coalesce(mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador', 'analista'), false)
     and a.coleccion = 'reportes'
     and a.datos->>'origen' = 'planilla'
     and jsonb_typeof(a.datos->'ubicacion') = 'object'
     and a.datos->>'creadoEn' >= to_char(p_desde at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS')
$$;

revoke all on function ficha_planilla(text) from public, anon;
revoke all on function puntos_planilla_lote(timestamptz) from public, anon;
grant execute on function ficha_planilla(text) to authenticated;
grant execute on function puntos_planilla_lote(timestamptz) to authenticated;
