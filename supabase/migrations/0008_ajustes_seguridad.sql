-- 0008 · Ajustes del asesor de seguridad de Supabase
-- Las vistas de análisis corren con los permisos de quien consulta (no del dueño).
alter view v_tiempos_procedimiento set (security_invoker = on);
alter view v_reportes_analisis set (security_invoker = on);

-- Funciones de disparadores con ruta de búsqueda fija.
alter function asignar_unidad_vecinal() set search_path = public;
alter function asignar_uv_y_barrio() set search_path = public;

-- Nadie sin sesión ejecuta funciones internas; las de disparadores no se llaman directamente.
revoke execute on function auditar(), complemento_marca_no_leido(), marcar_reporte_leido(uuid), mi_organizacion(), mi_rol(),
  turno_central_actual() from public, anon;
revoke execute on function auditar(), complemento_marca_no_leido(), nueva_cuenta(), sellar_entidad(), organizacion_piloto()
  from authenticated;
-- mi_organizacion(), mi_rol() y turno_central_actual() siguen disponibles para las políticas de quien inició sesión.
grant execute on function mi_organizacion(), mi_rol(), turno_central_actual() to authenticated;

-- Contadores: solo se tocan con reservar_folios().
create policy "contadores: sin acceso directo" on contadores for select to authenticated using (false);
