-- 0010 · Las funciones (clave de servicio) leen sus secretos desde Vault; nadie más puede.
-- Los valores se cargan una sola vez en Vault (vault.create_secret) fuera del repositorio:
--   alerta_secreto (secreto compartido base ↔ funciones), vapid_privada y vapid_publica (alertas push).
create or replace function secretos_alertas() returns jsonb
language sql stable security definer set search_path = public, vault as $$
  select jsonb_object_agg(name, decrypted_secret) from vault.decrypted_secrets
  where name in ('alerta_secreto', 'vapid_privada', 'vapid_publica')
$$;
revoke all on function secretos_alertas() from public, anon, authenticated;
grant execute on function secretos_alertas() to service_role;

-- Fotos y videos con más de 6 meses (los borra la función «mantenimiento»).
create or replace function evidencias_antiguas(p_limite int default 500) returns setof text
language sql stable security definer set search_path = public, storage as $$
  select name from storage.objects
  where bucket_id = 'evidencias' and created_at < now() - interval '6 months'
  order by created_at limit p_limite
$$;
revoke all on function evidencias_antiguas(int) from public, anon, authenticated;
grant execute on function evidencias_antiguas(int) to service_role;
