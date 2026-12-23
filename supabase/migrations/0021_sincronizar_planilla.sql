-- =====================================================================
-- 0021 · Sincronización en vivo con la Planilla central (Google Sheets)
--
-- Un script de Google lee cada hoja mensual que cambió y la envía a la función «planilla-sincronizar»,
-- que la convierte (sin NOMBRE, RUN ni TELÉFONO) y llama a sincronizar_planilla_mes():
--   · agrega o actualiza los registros de ese mes;
--   · quita los de ese mes que ya no están en la hoja (filas borradas o corregidas).
-- Protección: si la hoja llega casi vacía o se borraría más del 30 % del mes, no se borra nada (se informa).
-- Solo la puede llamar el servidor (service_role) o el dueño de la base.
-- =====================================================================

create or replace function sincronizar_planilla_mes(p_desde timestamptz, p_hasta timestamptz, p_filas jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_ids text[];
  v_nuevas int := 0;
  v_actualizadas int := 0;
  v_existentes int;
  v_sobran int;
  v_borradas int := 0;
  v_aviso text := null;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  if jsonb_typeof(p_filas) <> 'array' or p_hasta <= p_desde or p_hasta - p_desde > interval '32 days' then
    raise exception 'Datos no válidos';
  end if;
  select id into v_org from organizaciones order by creada_en limit 1;

  select coalesce(array_agg(f->>'id'), '{}') into v_ids
    from jsonb_array_elements(p_filas) f where f->>'id' ~ '^PLN-[0-9a-z]{14}$';

  with entrada as (
    select f->>'id' as id,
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

  select count(*), count(*) filter (where not (id = any(v_ids))) into v_existentes, v_sobran
    from archivo
   where organizacion_id = v_org and coleccion = 'reportes' and datos->>'origen' = 'planilla'
     and (datos->>'creadoEn')::timestamptz >= p_desde and (datos->>'creadoEn')::timestamptz < p_hasta;

  if v_sobran > 0 then
    if v_sobran > 50 and v_sobran > 0.3 * v_existentes then
      v_aviso := format('No se borró nada: %s de %s registros del mes ya no están en la hoja. Revisa la planilla; si es correcto, avisa para confirmarlo.', v_sobran, v_existentes);
    else
      delete from archivo
       where organizacion_id = v_org and coleccion = 'reportes' and datos->>'origen' = 'planilla'
         and (datos->>'creadoEn')::timestamptz >= p_desde and (datos->>'creadoEn')::timestamptz < p_hasta
         and not (id = any(v_ids));
      get diagnostics v_borradas = row_count;
    end if;
  end if;

  return jsonb_build_object('recibidas', jsonb_array_length(p_filas), 'nuevas', v_nuevas, 'actualizadas', v_actualizadas, 'borradas', v_borradas, 'aviso', v_aviso);
end $$;

revoke all on function sincronizar_planilla_mes(timestamptz, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function sincronizar_planilla_mes(timestamptz, timestamptz, jsonb) to service_role;
