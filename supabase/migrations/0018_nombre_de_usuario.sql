-- Ingreso con nombre de usuario (además del correo) y móvil habitual para quien patrulla como rol adicional.

alter table usuarios add column if not exists usuario text;
alter table usuarios drop constraint if exists usuarios_usuario_formato;
alter table usuarios add constraint usuarios_usuario_formato check (usuario is null or usuario ~ '^[a-z0-9][a-z0-9._-]{2,29}$');
create unique index if not exists usuarios_usuario_unico on usuarios (usuario) where usuario is not null;

-- El administrador asigna o cambia el nombre de usuario de cualquiera; cada persona puede elegir el suyo.
create or replace function fijar_nombre_usuario(p_usuario uuid, p_nombre text) returns void
language plpgsql security definer set search_path = public as $$
declare u usuarios; v text := nullif(lower(trim(p_nombre)), '');
begin
  if p_usuario is distinct from auth.uid() then perform exigir_administrador(); end if;
  select * into u from usuarios where id = p_usuario and organizacion_id = mi_organizacion() and activo for update;
  if u.id is null then raise exception 'Usuario no encontrado'; end if;
  if v is not null and v !~ '^[a-z0-9][a-z0-9._-]{2,29}$' then
    raise exception 'El nombre de usuario debe tener de 3 a 30 letras sin tilde, números, punto, guion o guion bajo';
  end if;
  if v is not null and v like '%@%' then raise exception 'El nombre de usuario no puede ser un correo'; end if;
  if v is not distinct from u.usuario then return; end if;
  if v is not null and exists (select 1 from usuarios where usuario = v and id <> u.id) then
    raise exception 'Ese nombre de usuario ya está en uso';
  end if;
  update usuarios set usuario = v where id = u.id;
  perform anotar_acceso('cambiar_usuario', u.id, jsonb_build_object('antes', jsonb_build_object('usuario', u.usuario), 'despues', jsonb_build_object('usuario', v)));
end $$;
revoke all on function fijar_nombre_usuario(uuid, text) from public, anon;
grant execute on function fijar_nombre_usuario(uuid, text) to authenticated;

create or replace function mi_acceso() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'usuario', (select jsonb_build_object('id', u.id, 'nombre', u.nombre, 'correo', u.correo, 'rol', u.rol,
                                          'rolesExtra', to_jsonb(u.roles_extra), 'activo', u.activo, 'movilId', u.movil_codigo,
                                          'nombreUsuario', u.usuario)
                from usuarios u where u.id = auth.uid()),
    'solicitud', (select jsonb_build_object('estado', s.estado, 'nombre', s.nombre, 'cargo', s.cargo, 'motivo', s.motivo,
                                            'creadaEn', s.creada_en)
                  from solicitudes_acceso s where s.usuario_id = auth.uid())
  )
$$;

-- Móvil habitual también para quien tiene «patrullero» como rol adicional.
create or replace function actualizar_usuario(p_usuario uuid, p_rol rol_usuario, p_movil text, p_activo boolean)
returns void language plpgsql security definer set search_path = public as $$
declare u usuarios;
begin
  perform exigir_administrador();
  select * into u from usuarios where id = p_usuario and organizacion_id = mi_organizacion() for update;
  if u.id is null then raise exception 'Usuario no encontrado'; end if;
  if u.id = auth.uid() and (p_rol <> u.rol or not p_activo) then
    raise exception 'No puedes cambiar tu propio rol ni desactivarte; pídeselo a otro administrador';
  end if;
  if u.rol = 'administrador' and u.activo and (p_rol <> 'administrador' or not p_activo)
     and (select count(*) from usuarios where organizacion_id = u.organizacion_id and rol = 'administrador' and activo) <= 1 then
    raise exception 'Debe quedar al menos un administrador activo';
  end if;
  update usuarios set rol = p_rol, activo = p_activo,
    movil_codigo = case when p_rol = 'patrullero' or 'patrullero' = any(u.roles_extra) then nullif(trim(p_movil), '') end
  where id = u.id;
  perform anotar_acceso(case when not p_activo and u.activo then 'desactivar_usuario'
                             when p_activo and not u.activo then 'reactivar_usuario'
                             else 'cambiar_rol' end,
                        u.id, jsonb_build_object('antes', jsonb_build_object('rol', u.rol, 'movil', u.movil_codigo, 'activo', u.activo),
                                                 'despues', jsonb_build_object('rol', p_rol, 'movil', p_movil, 'activo', p_activo)));
end $$;
