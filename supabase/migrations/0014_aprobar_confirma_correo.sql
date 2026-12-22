-- 0014 · La aprobación del administrador reemplaza la confirmación por correo: al aprobar, la cuenta queda
-- confirmada y puede ingresar. Así no depende del correo de Supabase, que casi no envía.
create or replace function aprobar_solicitud(p_solicitud uuid, p_rol rol_usuario, p_movil text default null, p_nombre text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s solicitudes_acceso;
begin
  perform exigir_administrador();
  select * into s from solicitudes_acceso where id = p_solicitud and organizacion_id = mi_organizacion() for update;
  if s.id is null then raise exception 'Solicitud no encontrada'; end if;
  if s.usuario_id = auth.uid() then raise exception 'No puedes aprobar tu propia solicitud'; end if;
  if s.estado = 'aprobada' then raise exception 'La solicitud ya fue aprobada'; end if;
  insert into usuarios (id, organizacion_id, nombre, rol, activo, correo, movil_codigo, aprobado_por, aprobado_en)
  values (s.usuario_id, s.organizacion_id, coalesce(nullif(trim(p_nombre), ''), s.nombre), p_rol, true, s.correo,
          case when p_rol = 'patrullero' then nullif(trim(p_movil), '') end, auth.uid(), now())
  on conflict (id) do update set rol = excluded.rol, activo = true, nombre = excluded.nombre,
    movil_codigo = excluded.movil_codigo, aprobado_por = excluded.aprobado_por, aprobado_en = excluded.aprobado_en;
  update solicitudes_acceso set estado = 'aprobada', resuelta_en = now(), resuelta_por = auth.uid(), motivo = null where id = s.id;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = s.usuario_id;
  perform anotar_acceso('aprobar_acceso', s.usuario_id, jsonb_build_object('correo', s.correo, 'rol', p_rol, 'movil', p_movil));
end $$;
