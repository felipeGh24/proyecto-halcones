-- archivo_estadistico se lee por páginas de 1.000. Ordenaba solo por actualizado_en, pero la sincronización de la
-- planilla guarda miles de filas con la misma hora, así que las páginas podían repetir unas filas y saltarse otras.
-- Ahora el orden es total (actualizado_en, colección, id).
create or replace function archivo_estadistico(p_desde timestamptz default '1970-01-01')
returns table (coleccion text, id text, datos jsonb, actualizado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select a.coleccion, a.id, case when a.anonimizado then a.datos else anonimizar_registro(a.coleccion, a.datos) end, a.actualizado_en
  from archivo a
  where a.organizacion_id = mi_organizacion()
    and mi_rol() in ('administrador', 'jefatura', 'analista')
    and a.coleccion in ('procedimientos', 'reportes', 'historialTurnos', 'turnosCentral')
    and a.actualizado_en > p_desde
  order by a.actualizado_en, a.coleccion, a.id
$$;
revoke all on function archivo_estadistico(timestamptz) from public, anon;
grant execute on function archivo_estadistico(timestamptz) to authenticated;

-- El orden completo también como índice, para que cada página no ordene el archivo entero.
create index if not exists archivo_org_actualizado_id_idx on archivo (organizacion_id, actualizado_en, coleccion, id);
