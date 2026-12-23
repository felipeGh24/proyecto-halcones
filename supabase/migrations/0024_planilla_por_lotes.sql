-- =====================================================================
-- 0024 · Planilla central: guardar por lotes
--
-- Un mes de 9.000 filas en una sola llamada pasaba el tiempo máximo de la base (8 s por consulta).
-- La función planilla-sincronizar ahora guarda en lotes de 1.000 (guardar_planilla_lote) y al final quita
-- lo que ya no está en la hoja (limpiar_planilla_mes), con el mismo freno del 30 %. Solo para el servidor.
-- =====================================================================

create or replace function guardar_planilla_lote(p_filas jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_nuevas int := 0;
  v_actualizadas int := 0;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 2000 then
    raise exception 'Se esperan hasta 2000 filas por lote';
  end if;
  select id into v_org from organizaciones order by creada_en limit 1;
  with entrada as (
    select distinct on (f->>'id') f->>'id' as id,
           jsonb_set(f, '{clasificacion}', coalesce(f->'clasificacion', '{}'::jsonb) - 'reportante')
             || jsonb_build_object('origen', 'planilla', 'leidoPorCentral', true) as datos
      from jsonb_array_elements(p_filas) f
     where f->>'id' ~ '^PLN-[0-9a-z]{14}$' and (f->>'creadoEn') is not null
  ), escritas as (
    insert into archivo (organizacion_id, coleccion, id, datos)
    select v_org, 'reportes', id, datos from entrada
    on conflict (organizacion_id, coleccion, id) do update
      set datos = excluded.datos, actualizado_en = now()
      where archivo.datos is distinct from excluded.datos and not archivo.anonimizado
    returning (xmax = 0) as nueva
  )
  select count(*) filter (where nueva), count(*) filter (where not nueva) into v_nuevas, v_actualizadas from escritas;
  return jsonb_build_object('nuevas', v_nuevas, 'actualizadas', v_actualizadas);
end $$;

create or replace function limpiar_planilla_mes(p_desde timestamptz, p_hasta timestamptz, p_ids text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_existentes int;
  v_sobran int;
  v_borradas int := 0;
  v_aviso text := null;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  if p_hasta <= p_desde or p_hasta - p_desde > interval '32 days' then
    raise exception 'Mes no válido';
  end if;
  select id into v_org from organizaciones order by creada_en limit 1;
  create temp table if not exists _planilla_ids (id text primary key) on commit drop;
  truncate _planilla_ids;
  insert into _planilla_ids select distinct unnest(p_ids) on conflict do nothing;

  select count(*), count(*) filter (where i.id is null) into v_existentes, v_sobran
    from archivo a left join _planilla_ids i on i.id = a.id
   where a.organizacion_id = v_org and a.coleccion = 'reportes' and a.datos->>'origen' = 'planilla'
     and (a.datos->>'creadoEn')::timestamptz >= p_desde and (a.datos->>'creadoEn')::timestamptz < p_hasta;

  if v_sobran > 0 then
    if v_sobran > 50 and v_sobran > 0.3 * v_existentes then
      v_aviso := format('No se borró nada: %s de %s registros del mes ya no están en la hoja. Revisa la planilla; si es correcto, avisa para confirmarlo.', v_sobran, v_existentes);
    else
      delete from archivo a
       where a.organizacion_id = v_org and a.coleccion = 'reportes' and a.datos->>'origen' = 'planilla'
         and (a.datos->>'creadoEn')::timestamptz >= p_desde and (a.datos->>'creadoEn')::timestamptz < p_hasta
         and not exists (select 1 from _planilla_ids i where i.id = a.id);
      get diagnostics v_borradas = row_count;
    end if;
  end if;
  return jsonb_build_object('borradas', v_borradas, 'aviso', v_aviso);
end $$;

revoke all on function guardar_planilla_lote(jsonb) from public, anon, authenticated;
revoke all on function limpiar_planilla_mes(timestamptz, timestamptz, text[]) from public, anon, authenticated;
grant execute on function guardar_planilla_lote(jsonb) to service_role;
grant execute on function limpiar_planilla_mes(timestamptz, timestamptz, text[]) to service_role;
