-- 0030 · Quién está conectado y en qué sistema.
-- Cada app, mientras hay una sesión abierta y visible, avisa cada minuto (marcar_conexion). Se guarda en una
-- tabla aparte para no llenar la auditoría de «usuarios» con cada aviso. Lo ven administración, supervisión y jefatura.

create table if not exists conexiones (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  organizacion_id uuid not null references organizaciones (id),
  sistema text not null default '' check (length(sistema) <= 40),
  desde timestamptz not null default now(),
  ultima_en timestamptz not null default now(),
  salio_en timestamptz
);
alter table conexiones enable row level security;

drop policy if exists "conexiones: administración, supervisión y jefatura" on conexiones;
create policy "conexiones: administración, supervisión y jefatura" on conexiones for select to authenticated
  using (organizacion_id = mi_organizacion() and mi_rol() in ('administrador', 'supervisor', 'jefatura'));
-- Sin políticas de escritura: solo las dos funciones de abajo, y cada persona solo marca la suya.

create or replace function marcar_conexion(p_sistema text) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select organizacion_id into v_org from usuarios where id = auth.uid() and activo;
  if v_org is null then return; end if;
  insert into conexiones (usuario_id, organizacion_id, sistema, desde, ultima_en, salio_en)
  values (auth.uid(), v_org, left(coalesce(p_sistema, ''), 40), now(), now(), null)
  on conflict (usuario_id) do update set
    sistema = excluded.sistema,
    -- Si llevaba más de 5 minutos sin avisar (o había salido), es una conexión nueva.
    desde = case when conexiones.salio_en is not null or conexiones.ultima_en < now() - interval '5 minutes' then now() else conexiones.desde end,
    ultima_en = now(),
    salio_en = null;
end $$;

create or replace function marcar_desconexion() returns void
language sql security definer set search_path = public as $$
  update conexiones set salio_en = now() where usuario_id = auth.uid();
$$;

revoke all on function marcar_conexion(text) from public, anon;
revoke all on function marcar_desconexion() from public, anon;
grant execute on function marcar_conexion(text) to authenticated;
grant execute on function marcar_desconexion() to authenticated;
grant select on conexiones to authenticated;
