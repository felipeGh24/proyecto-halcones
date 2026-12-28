-- =====================================================================
-- 0032 · Prueba de terreno: aviso push de prueba
--
-- probar_aviso(retraso): manda a quien la llama una notificación de prueba a sus propios equipos, tras `retraso`
-- segundos (para alcanzar a cerrar la app o bloquear la pantalla). Usa la misma función «enviar-alerta» que los
-- despachos, así que si esto llega, los despachos también. Solo a uno mismo; máximo 60 s de espera.
-- =====================================================================

create or replace function probar_aviso(p_retraso int default 20) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_secreto text;
  v_uid uuid := auth.uid();
begin
  if v_uid is null or mi_rol() is null then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'alerta_secreto';
  if v_secreto is null then return false; end if;
  perform net.http_post(
    url := 'https://qtdklgmikgwuvgngdnad.supabase.co/functions/v1/enviar-alerta',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alerta-secreto', v_secreto),
    body := jsonb_build_object('coleccion', 'prueba', 'organizacion_id', mi_organizacion(), 'por', null,
                               'nuevo', jsonb_build_object('usuarioId', v_uid, 'retraso', least(greatest(coalesce(p_retraso, 20), 0), 60),
                                                           'enviadoEn', now()),
                               'anterior', null),
    timeout_milliseconds := 75000
  );
  return true;
end $$;

revoke all on function probar_aviso(int) from public, anon;
grant execute on function probar_aviso(int) to authenticated;
