-- Doble rol: además del rol principal, una persona puede tener roles adicionales
-- (p. ej. operador que a veces sale a patrullar). Los permisos son la suma de sus roles:
-- mi_rol() devuelve el de más alcance y mis_roles() todos. «Administrador» solo como rol principal.

alter table usuarios add column if not exists roles_extra rol_usuario[] not null default '{}';

create or replace function mis_roles() returns rol_usuario[]
language sql stable security definer set search_path = public as $$
  select array(select distinct r from unnest(array[u.rol] || u.roles_extra) r)
    from usuarios u where u.id = auth.uid() and u.activo
$$;

-- El rol de más alcance manda en todas las reglas existentes.
create or replace function mi_rol() returns rol_usuario
language sql stable security definer set search_path = public as $$
  select r from usuarios u, unnest(array[u.rol] || u.roles_extra) r
   where u.id = auth.uid() and u.activo
   order by array_position(array['administrador', 'jefatura', 'supervisor', 'operador', 'patrullero', 'analista']::rol_usuario[], r)
   limit 1
$$;

-- El analista con otro rol (p. ej. operador) también lee el archivo anonimizado.
create or replace function archivo_estadistico(p_desde timestamptz default '1970-01-01')
returns table (coleccion text, id text, datos jsonb, actualizado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select a.coleccion, a.id, case when a.anonimizado then a.datos else anonimizar_registro(a.coleccion, a.datos) end, a.actualizado_en
  from archivo a
  where a.organizacion_id = mi_organizacion()
    and mis_roles() && array['administrador', 'jefatura', 'analista']::rol_usuario[]
    and a.coleccion in ('procedimientos', 'reportes', 'historialTurnos', 'turnosCentral')
    and a.actualizado_en > p_desde
  order by a.actualizado_en
$$;

create or replace function mi_acceso() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'usuario', (select jsonb_build_object('id', u.id, 'nombre', u.nombre, 'correo', u.correo, 'rol', u.rol,
                                          'rolesExtra', to_jsonb(u.roles_extra), 'activo', u.activo, 'movilId', u.movil_codigo)
                from usuarios u where u.id = auth.uid()),
    'solicitud', (select jsonb_build_object('estado', s.estado, 'nombre', s.nombre, 'cargo', s.cargo, 'motivo', s.motivo,
                                            'creadaEn', s.creada_en)
                  from solicitudes_acceso s where s.usuario_id = auth.uid())
  )
$$;

-- Fijar los roles adicionales (solo administrador). Queda en el registro con antes y después.
create or replace function fijar_roles_adicionales(p_usuario uuid, p_roles rol_usuario[]) returns void
language plpgsql security definer set search_path = public as $$
declare u usuarios; v_roles rol_usuario[];
begin
  perform exigir_administrador();
  select * into u from usuarios where id = p_usuario and organizacion_id = mi_organizacion() for update;
  if u.id is null then raise exception 'Usuario no encontrado'; end if;
  if u.id = auth.uid() then raise exception 'No puedes cambiar tus propios roles; pídeselo a otro administrador'; end if;
  if 'administrador' = any(coalesce(p_roles, '{}')) then raise exception 'Administrador solo puede ser el rol principal'; end if;
  v_roles := array(select distinct r from unnest(coalesce(p_roles, '{}')) r where r <> u.rol order by r);
  if v_roles = u.roles_extra then return; end if;
  update usuarios set roles_extra = v_roles where id = u.id;
  perform anotar_acceso('cambiar_roles', u.id, jsonb_build_object(
    'antes', jsonb_build_object('rol', u.rol, 'adicionales', to_jsonb(u.roles_extra)),
    'despues', jsonb_build_object('rol', u.rol, 'adicionales', to_jsonb(v_roles))));
end $$;

revoke all on function mis_roles(), fijar_roles_adicionales(uuid, rol_usuario[]) from public, anon;
grant execute on function mis_roles(), fijar_roles_adicionales(uuid, rol_usuario[]) to authenticated;

-- Si el rol principal cambia y coincide con uno adicional, se quita de los adicionales.
create or replace function limpiar_roles_extra() returns trigger
language plpgsql set search_path = public as $$
begin
  new.roles_extra := array(select distinct r from unnest(new.roles_extra) r where r <> new.rol order by r);
  return new;
end $$;
drop trigger if exists usuarios_roles_extra on usuarios;
create trigger usuarios_roles_extra before insert or update of rol, roles_extra on usuarios
  for each row execute function limpiar_roles_extra();
