-- =====================================================================
-- 0029 · Archivo de Análisis por tramos
--
-- Con offset, la página 80 obliga a la base a recorrer 80 mil filas: en paralelo pasaban el tiempo máximo y
-- Análisis volvía a empezar. Ahora:
--   · archivo_cortes(desde, tam): dónde termina cada tramo de `tam` filas (solo claves, rápido).
--   · archivo_tramo(desde, tras…, hasta…): las filas de un tramo, por el índice (organización, actualizado_en,
--     colección, id). Todos los tramos cuestan lo mismo y se pueden pedir a la vez.
-- Mismos permisos que antes: administración y jefatura ven el archivo completo; el analista, anonimizado y solo
-- procedimientos, reportes y turnos (como archivo_estadistico).
-- =====================================================================

create or replace function archivo_cortes(p_desde timestamptz default '1970-01-01', p_tam int default 1000)
returns table (actualizado_en timestamptz, coleccion text, id text)
language sql stable security definer set search_path = public as $$
  with yo as (select mi_organizacion() as org, mi_rol() as rol)
  select x.actualizado_en, x.coleccion, x.id
    from (
      select a.actualizado_en, a.coleccion, a.id, row_number() over (order by a.actualizado_en, a.coleccion, a.id) as rn
        from archivo a, yo
       where a.organizacion_id = yo.org
         and yo.rol in ('administrador', 'jefatura', 'analista')
         and (yo.rol <> 'analista' or a.coleccion in ('procedimientos', 'reportes', 'historialTurnos', 'turnosCentral'))
         and a.actualizado_en > p_desde
    ) x
   where x.rn % greatest(p_tam, 100) = 0
   order by 1, 2, 3
$$;

create or replace function archivo_tramo(
  p_desde timestamptz,
  p_tras_t timestamptz, p_tras_c text, p_tras_id text,
  p_hasta_t timestamptz, p_hasta_c text, p_hasta_id text)
returns table (coleccion text, id text, datos jsonb, actualizado_en timestamptz)
language sql stable security definer set search_path = public as $$
  with yo as (select mi_organizacion() as org, mi_rol() as rol)
  select a.coleccion, a.id,
         case when yo.rol in ('administrador', 'jefatura') or a.anonimizado then a.datos else anonimizar_registro(a.coleccion, a.datos) end,
         a.actualizado_en
    from archivo a, yo
   where a.organizacion_id = yo.org
     and yo.rol in ('administrador', 'jefatura', 'analista')
     and (yo.rol <> 'analista' or a.coleccion in ('procedimientos', 'reportes', 'historialTurnos', 'turnosCentral'))
     and a.actualizado_en > p_desde
     -- Sin OR, para que la base use el índice: un extremo vacío es «desde el principio» o «hasta el final».
     and (a.actualizado_en, a.coleccion, a.id) > (coalesce(p_tras_t, '-infinity'), coalesce(p_tras_c, ''), coalesce(p_tras_id, ''))
     and (a.actualizado_en, a.coleccion, a.id) <= (coalesce(p_hasta_t, 'infinity'), coalesce(p_hasta_c, ''), coalesce(p_hasta_id, ''))
   order by a.actualizado_en, a.coleccion, a.id
   limit 5000
$$;

revoke all on function archivo_cortes(timestamptz, int) from public, anon;
revoke all on function archivo_tramo(timestamptz, timestamptz, text, text, timestamptz, text, text) from public, anon;
grant execute on function archivo_cortes(timestamptz, int) to authenticated;
grant execute on function archivo_tramo(timestamptz, timestamptz, text, text, timestamptz, text, text) to authenticated;
