-- 0011 · Administrador inicial del piloto.
-- La primera invitación no tiene quién la cree: se permite sin autor. Al registrarse con este correo
-- (correo y contraseña o Google), la cuenta entra directo como administrador; los demás piden acceso.
alter table invitaciones alter column creada_por drop not null;
insert into invitaciones (correo, organizacion_id, nombre, rol, creada_por)
values ('halconesconchali@gmail.com', organizacion_piloto(), 'Administración Halcones', 'administrador', null)
on conflict (correo) do nothing;
