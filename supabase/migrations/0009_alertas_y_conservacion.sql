-- =====================================================================
-- 0009 · Alertas push con la app cerrada y conservación de datos (6 meses de detalle)
--
-- Alertas: al cambiar un procedimiento, un mensaje o un reporte, la base llama a la función «enviar-alerta»
-- (pg_net), que decide a quién avisar y manda la notificación push. El secreto compartido vive en Vault
-- y como secreto de la función; nunca en el repositorio.
--
-- Conservación (Ley 21.719): el detalle (nombres, datos del vecino, teléfonos, textos, fotos y videos) se
-- guarda 6 meses. Después, procedimientos y reportes quedan ANONIMIZADOS para estadística (fecha, clave,
-- tipo, UV, barrio, turno, móvil, estados y tiempos) y se guardan sin plazo. Mensajes, notas de domicilio y
-- registros internos se eliminan.
-- =====================================================================

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Tareas internas (sin sesión): la base no exige usuario y conserva la organización de la fila.
create or replace function sellar_entidad() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    new.organizacion_id := coalesce(new.organizacion_id, old.organizacion_id);
    new.actualizado_en := now();
    return new;
  end if;
  new.organizacion_id := mi_organizacion();
  new.actualizado_por := auth.uid();
  new.actualizado_en := now();
  return new;
end $$;

-- ---------- Suscripciones push ----------
-- Un celular puede cambiar de usuario: la suscripción queda a nombre de quien la registra ahora.
create or replace function registrar_push(p_endpoint text, p_p256dh text, p_auth text, p_dispositivo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if mi_organizacion() is null then raise exception 'Sin acceso'; end if;
  insert into suscripciones_push (organizacion_id, usuario_id, endpoint, p256dh, auth, dispositivo)
  values (mi_organizacion(), auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_dispositivo, 80))
  on conflict (endpoint) do update set usuario_id = auth.uid(), organizacion_id = mi_organizacion(),
    p256dh = excluded.p256dh, auth = excluded.auth, dispositivo = excluded.dispositivo, creado_en = now();
end $$;
revoke all on function registrar_push(text, text, text, text) from public, anon;
grant execute on function registrar_push(text, text, text, text) to authenticated;

-- ---------- Aviso a la función de alertas ----------
create or replace function avisar_alerta() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_secreto text;
begin
  -- Las tareas internas (conservación) no avisan a nadie.
  if auth.uid() is null then return new; end if;
  if new.borrado or new.coleccion not in ('procedimientos', 'mensajes', 'reportes') then return new; end if;
  if tg_op = 'UPDATE' and new.coleccion <> 'procedimientos' then return new; end if;
  if tg_op = 'UPDATE' and old.datos = new.datos then return new; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'alerta_secreto';
  if v_secreto is null then return new; end if;
  perform net.http_post(
    url := 'https://qtdklgmikgwuvgngdnad.supabase.co/functions/v1/enviar-alerta',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerta-secreto', v_secreto),
    body := jsonb_build_object('coleccion', new.coleccion, 'id', new.id, 'organizacion_id', new.organizacion_id,
                               'por', new.actualizado_por, 'nuevo', new.datos,
                               'anterior', case when tg_op = 'UPDATE' then old.datos end),
    timeout_milliseconds := 8000
  );
  return new;
end $$;
revoke all on function avisar_alerta() from public, anon, authenticated;
create trigger entidades_alerta after insert or update on entidades for each row execute function avisar_alerta();

-- ---------- Conservación ----------
create or replace function anonimizar_procedimiento(d jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', d->'id', 'folio', d->'folio', 'claveNumero', d->'claveNumero', 'estado', d->'estado',
    'unidadVecinal', d->'unidadVecinal', 'barrio', d->'barrio', 'movilId', d->'movilId', 'origen', d->'origen',
    'duplicadoDe', d->'duplicadoDe', 'creadoEn', d->'creadoEn',
    'descripcion', '', 'direccion', '', 'anonimizado', true,
    -- Punto redondeado a ~100 m: sirve para mapas de calor sin señalar un domicilio.
    'ubicacion', case when d ? 'ubicacion' then jsonb_build_object('lat', round((d#>>'{ubicacion,lat}')::numeric, 3), 'lng', round((d#>>'{ubicacion,lng}')::numeric, 3)) end,
    'clasificacion', (d->'clasificacion') - 'reportante',
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('estado', e->'estado', 'en', e->'en', 'porUsuarioId', '', 'porNombre', ''))
                         from jsonb_array_elements(coalesce(d->'eventos', '[]')) e), '[]'),
    'unidades', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', u->'id', 'tipo', u->'tipo', 'nombre', u->'nombre', 'patrullero', '',
                                   'aCargo', u->'aCargo', 'estado', u->'estado', 'asignadoEn', u->'asignadoEn', 'recibidoEn', u->'recibidoEn',
                                   'actualizadoEn', u->'actualizadoEn')))
                 from jsonb_array_elements(coalesce(d->'unidades', '[]')) u),
    'derivaciones', (select jsonb_agg(jsonb_build_object('institucion', x->'institucion', 'en', x->'en'))
                     from jsonb_array_elements(coalesce(d->'derivaciones', '[]')) x)
  ))
$$;

create or replace function anonimizar_reporte(d jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', d->'id', 'folio', d->'folio', 'creadoEn', d->'creadoEn', 'tipo', d->'tipo', 'unidad', d->'unidad',
    'unidadVecinal', d->'unidadVecinal', 'barrio', d->'barrio', 'procedimientoId', d->'procedimientoId',
    'origen', d->'origen', 'turnoPlanilla', d->'turnoPlanilla', 'rangoPlanilla', d->'rangoPlanilla',
    'clasificacion', (d->'clasificacion') - 'reportante',
    'usuarioId', '', 'patrullero', '', 'halcon', '', 'direccion', '', 'observaciones', '',
    'adjuntos', '[]'::jsonb, 'complementos', '[]'::jsonb, 'leidoPorCentral', true, 'anonimizado', true,
    'ubicacion', case when jsonb_typeof(d->'ubicacion') = 'object' then jsonb_build_object('lat', round((d#>>'{ubicacion,lat}')::numeric, 3), 'lng', round((d#>>'{ubicacion,lng}')::numeric, 3)) end
  ))
$$;

create or replace function aplicar_conservacion() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_limite timestamptz := now() - interval '6 months';
  v_proc int; v_rep int; v_otros int; v_purga int;
begin
  -- Procedimientos cerrados hace más de 6 meses: se anonimizan.
  update entidades set datos = anonimizar_procedimiento(datos)
  where coleccion = 'procedimientos' and not borrado and not coalesce((datos->>'anonimizado')::boolean, false)
    and (datos->>'creadoEn')::timestamptz < v_limite and datos->>'estado' in ('finalizado', 'cancelado');
  get diagnostics v_proc = row_count;

  update entidades set datos = anonimizar_reporte(datos)
  where coleccion = 'reportes' and not borrado and not coalesce((datos->>'anonimizado')::boolean, false)
    and (datos->>'creadoEn')::timestamptz < v_limite;
  get diagnostics v_rep = row_count;

  -- Lo que no tiene valor estadístico se elimina (queda marcado y luego se purga).
  update entidades set borrado = true, datos = '{}'::jsonb
  where coleccion in ('mensajes', 'notasDomicilio', 'auditoria', 'turnosCentral', 'historialTurnos')
    and not borrado and actualizado_en < v_limite;
  get diagnostics v_otros = row_count;

  delete from entidades where borrado and actualizado_en < now() - interval '30 days';
  get diagnostics v_purga = row_count;

  delete from auditoria where en < v_limite and tabla is distinct from 'acceso';
  delete from solicitudes_acceso where estado = 'rechazada' and resuelta_en < v_limite;

  return jsonb_build_object('anonimizados_procedimientos', v_proc, 'anonimizados_reportes', v_rep, 'eliminados', v_otros, 'purgados', v_purga);
end $$;
revoke all on function aplicar_conservacion() from public, anon, authenticated;

-- Fotos y videos de más de 6 meses: los borra la función «mantenimiento» (por la API de almacenamiento).
create or replace function llamar_mantenimiento() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_secreto text;
begin
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'alerta_secreto';
  if v_secreto is null then return; end if;
  perform net.http_post(
    url := 'https://qtdklgmikgwuvgngdnad.supabase.co/functions/v1/mantenimiento',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerta-secreto', v_secreto),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke all on function llamar_mantenimiento() from public, anon, authenticated;

-- Todos los días a las 04:15 (hora de Chile ≈ 07:15 UTC).
select cron.schedule('conservacion-diaria', '15 7 * * *', $$ select public.aplicar_conservacion(); select public.llamar_mantenimiento(); $$);

-- El administrador puede borrar fotos (la función de mantenimiento usa la clave de servicio).
create policy "evidencias: administrador borra" on storage.objects for delete to authenticated using (
  bucket_id = 'evidencias' and (storage.foldername(name))[1] = mi_organizacion()::text and mi_rol() = 'administrador'
);
