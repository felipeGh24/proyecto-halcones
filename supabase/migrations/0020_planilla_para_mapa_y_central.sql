-- =====================================================================
-- 0020 · La Planilla central también en el Mapa en vivo y en la Central
--
-- El archivo de Análisis completo solo lo leen administración y jefatura. Para el resto del personal:
--   · puntos_planilla(): fecha, punto, UV, barrio, tipo y estado de cada registro (sin textos ni nombres),
--     para los mapas de calor. Central (operador, supervisor), jefatura, administración y analista.
--   · antecedentes_planilla(): lo ocurrido antes en un lugar (fecha, tipo, estado y dirección), para la Central
--     al crear o revisar un procedimiento.
-- =====================================================================

create or replace function puntos_planilla(p_desde timestamptz default now() - interval '1 year')
returns table (t timestamptz, lat double precision, lng double precision, uv int, barrio text, tipo text, estado text, novedad boolean)
language sql stable security definer set search_path = public as $$
  select (a.datos->>'creadoEn')::timestamptz,
         round((a.datos#>>'{ubicacion,lat}')::numeric, 4)::double precision,
         round((a.datos#>>'{ubicacion,lng}')::numeric, 4)::double precision,
         nullif(a.datos->>'unidadVecinal', '')::int,
         a.datos->>'barrio',
         a.datos#>>'{clasificacion,tipoProcedimiento}',
         a.datos#>>'{clasificacion,estado}',
         coalesce(upper(a.datos#>>'{clasificacion,tipoProcedimiento}'), 'SIN NOVEDAD') <> 'SIN NOVEDAD'
    from archivo a
   where a.organizacion_id = mi_organizacion()
     and coalesce(mi_rol() in ('administrador', 'jefatura', 'supervisor', 'operador', 'analista'), false)
     and a.coleccion = 'reportes'
     and a.datos->>'origen' = 'planilla'
     and jsonb_typeof(a.datos->'ubicacion') = 'object'
     and (a.datos->>'creadoEn')::timestamptz >= p_desde
$$;

-- Dirección comparable: minúsculas, sin tildes, sin «avenida/calle/pasaje» ni signos.
create or replace function direccion_comparable(t text) returns text
language sql immutable set search_path = public as $$
  select trim(regexp_replace(regexp_replace(translate(lower(coalesce(t, '')), 'áéíóúüñ', 'aeiouun'), '\m(avenida|av|calle|pasaje|psje)\M\.?', ' ', 'g'), '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function antecedentes_planilla(p_lat double precision, p_lng double precision, p_direccion text default '', p_metros int default 60, p_limite int default 20)
returns table (en timestamptz, tipo text, estado text, direccion text, exacta boolean)
language sql stable security definer set search_path = public as $$
  with d as (
    select a.datos,
           -- Distancia aproximada en metros (Conchalí: 1° lat ≈ 111 km; 1° lng ≈ 93 km).
           sqrt(power(((a.datos#>>'{ubicacion,lat}')::double precision - p_lat) * 111000, 2)
              + power(((a.datos#>>'{ubicacion,lng}')::double precision - p_lng) * 93000, 2)) as metros
      from archivo a
     where a.organizacion_id = mi_organizacion()
       and es_central()
       and a.coleccion = 'reportes'
       and a.datos->>'origen' = 'planilla'
       and jsonb_typeof(a.datos->'ubicacion') = 'object'
       and coalesce(upper(a.datos#>>'{clasificacion,tipoProcedimiento}'), 'SIN NOVEDAD') <> 'SIN NOVEDAD'
  )
  select (datos->>'creadoEn')::timestamptz, datos#>>'{clasificacion,tipoProcedimiento}', datos#>>'{clasificacion,estado}', datos->>'direccion',
         not coalesce((datos->>'ubicacionAproximada')::boolean, false)
    from d
   where (metros <= greatest(10, least(p_metros, 300)) and not coalesce((datos->>'ubicacionAproximada')::boolean, false))
      or (length(direccion_comparable(p_direccion)) >= 6 and direccion_comparable(datos->>'direccion') = direccion_comparable(p_direccion))
   order by 1 desc
   limit greatest(1, least(p_limite, 50))
$$;

revoke all on function puntos_planilla(timestamptz) from public, anon;
revoke all on function antecedentes_planilla(double precision, double precision, text, int, int) from public, anon;
grant execute on function puntos_planilla(timestamptz) to authenticated;
grant execute on function antecedentes_planilla(double precision, double precision, text, int, int) to authenticated;
