-- El registro de accesos (quién cambió qué rol, cuándo) solo lo escriben las funciones de la base:
-- nadie con sesión puede insertar, editar, borrar ni vaciar la tabla directamente.
revoke insert, update, delete, truncate, references, trigger on table auditoria from anon, authenticated;
