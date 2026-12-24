-- limpiar_planilla_mes recorría todo el archivo (decenas de miles de registros, ~100 MB de jsonb) y superaba el
-- tiempo máximo de la consulta. Índice por (origen, creadoEn) en texto: creadoEn es ISO en UTC ("…Z"), así que el
-- orden del texto coincide con el de la fecha y el mes se lee directamente del índice.
create index if not exists archivo_planilla_creado_idx
  on archivo (organizacion_id, coleccion, (datos->>'origen'), (datos->>'creadoEn'));

create or replace function limpiar_planilla_mes(p_desde timestamptz, p_hasta timestamptz, p_ids text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_desde text := to_char(p_desde at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_hasta text := to_char(p_hasta at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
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

  create temp table if not exists _planilla_mes (id text primary key) on commit drop;
  truncate _planilla_mes;
  insert into _planilla_mes
  select a.id from archivo a
   where a.organizacion_id = v_org and a.coleccion = 'reportes' and a.datos->>'origen' = 'planilla'
     and a.datos->>'creadoEn' >= v_desde and a.datos->>'creadoEn' < v_hasta;

  select count(*), count(*) filter (where i.id is null) into v_existentes, v_sobran
    from _planilla_mes m left join _planilla_ids i on i.id = m.id;

  if v_sobran > 0 then
    if v_sobran > 50 and v_sobran > 0.3 * v_existentes then
      v_aviso := format('No se borró nada: %s de %s registros del mes ya no están en la hoja. Revisa la planilla; si es correcto, avisa para confirmarlo.', v_sobran, v_existentes);
    else
      delete from archivo a
       using _planilla_mes m
       where a.organizacion_id = v_org and a.coleccion = 'reportes' and a.id = m.id
         and not exists (select 1 from _planilla_ids i where i.id = m.id);
      get diagnostics v_borradas = row_count;
    end if;
  end if;
  return jsonb_build_object('borradas', v_borradas, 'aviso', v_aviso);
end $$;

revoke all on function limpiar_planilla_mes(timestamptz, timestamptz, text[]) from public, anon, authenticated;
grant execute on function limpiar_planilla_mes(timestamptz, timestamptz, text[]) to service_role;
