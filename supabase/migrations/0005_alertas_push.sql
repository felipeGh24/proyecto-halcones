-- =====================================================================
-- 0005 · Alertas push al celular del patrullero (con la app cerrada)
-- Cada celular instalado guarda su suscripción. Al despachar (insert en procedimiento_unidades)
-- un webhook de la base llama a la función «enviar-alerta», que manda la notificación.
-- Las claves VAPID privadas viven solo como secretos de la función, nunca en el repositorio.
-- =====================================================================

create table suscripciones_push (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizaciones (id) default mi_organizacion(),
  usuario_id uuid not null references usuarios (id) default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  dispositivo text,                       -- «Android · Chrome», para que el usuario reconozca sus equipos
  creado_en timestamptz not null default now(),
  ultimo_envio timestamptz
);
create index on suscripciones_push (usuario_id);

alter table suscripciones_push enable row level security;
-- Cada persona ve, agrega y borra solo sus propios celulares. Nadie más las lee (la función usa la clave de servicio).
create policy "push: propias (lectura)" on suscripciones_push for select to authenticated using (usuario_id = auth.uid());
create policy "push: propias (alta)" on suscripciones_push for insert to authenticated with check (usuario_id = auth.uid() and organizacion_id = mi_organizacion());
create policy "push: propias (baja)" on suscripciones_push for delete to authenticated using (usuario_id = auth.uid());

-- El webhook se crea en el panel de Supabase (Database › Webhooks):
--   tabla procedimiento_unidades, evento INSERT, tipo «Supabase Edge Functions», función enviar-alerta,
--   con la cabecera x-alerta-secreto = el valor del secreto ALERTA_SECRETO.
-- Ver docs/alertas-push.md.
