"""Estados propios del patrullero, campos de la planilla en la Central y exportar/importar la planilla oficial."""


def test_estado_patrullero_y_central(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    p.select_option("#movil", "MOVIL-03")
    p.fill("#halcon", "12")
    p.fill("#km", "1000")
    p.click("text=Iniciar turno >> nth=-1")
    p.wait_for_timeout(700)

    # Colación desde la app: la Central lo ve y no lo propone para despachar.
    p.click("text=Cambiar mi estado")
    p.locator(".actividad", has_text="Colación").click()
    p.click("text=Informar a la Central")
    p.wait_for_timeout(400)
    assert "Colación" in pagina.texto() and "Volver a disponible" in pagina.texto()

    p.set_viewport_size({"width": 1440, "height": 950})
    pagina.entrar("operador@demo.cl")
    pagina.abrir_turno_central()
    pagina.ir("/halcones/central/moviles", 700)
    assert "Colación" in pagina.texto()

    # La Central le asigna un servicio especial.
    p.locator(".tarjeta-movil", has_text="Móvil 03").get_by_text("Cambiar actividad").click()
    p.locator(".actividad", has_text="Servicio especial").click()
    p.select_option("#act-servicio", "FISCALIZACIÓN VEHICULAR")
    p.locator(".ui-modal button", has_text="Asignar").click()
    p.wait_for_timeout(400)
    assert "Fiscalización vehicular" in pagina.texto()

    # Nuevo procedimiento con la planilla: el tipo se sugiere por la clave.
    pagina.ir("/halcones/central", 700)
    p.click("text=Nuevo procedimiento")
    p.fill("[role=combobox] >> nth=0", "ebrios")
    p.keyboard.press("Enter")
    p.click(".planilla-desplegable summary")
    assert p.input_value("#np-proc") == "CONSUMO ALCOHOL VÍA PÚBLICA"
    p.select_option("#np-lugar", "VÍA PÚBLICA")
    p.click("#direccion")
    p.keyboard.type("Independencia 3499", delay=20)
    p.wait_for_timeout(2200)
    p.keyboard.press("Enter")
    p.wait_for_timeout(600)
    p.locator("button", has_text="Crear sin despachar").click()
    p.wait_for_timeout(700)
    assert "Consumo alcohol vía pública" in pagina.texto()
    p.click("text=Completar planilla")
    p.select_option(".ui-modal select[id$='-estado']", "TRANSFERIDO")
    p.select_option(".ui-modal select[id$='-transf']", "CARABINEROS")
    p.locator(".ui-modal button", has_text="Guardar").click()
    p.wait_for_timeout(400)
    assert "Transferido a Carabineros" in pagina.texto()

    # De vuelta en la app: ve la actividad asignada por la Central y vuelve a disponible.
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    assert "Asignado por la Central" in pagina.texto()
    p.click("text=Volver a disponible")
    p.wait_for_timeout(300)
    assert "Disponible" in pagina.texto()
    pagina.sin_errores()


def test_planilla_exportar_e_importar(pagina, tmp_path):
    p = pagina.page
    pagina.entrar("admin@demo.cl")
    pagina.abrir_turno_central("Admin Prueba", "1")
    pagina.ir("/halcones/central/ajustes", 700)
    p.click("text=Cargar datos de ejemplo")
    p.locator(".ui-modal button").last.click()
    p.wait_for_timeout(1500)
    pagina.ir("/analisis/planilla", 1800)
    assert "Por tipo de ingreso" in pagina.texto() and "Categorías por barrio" in pagina.texto()
    p.select_option(".filtros select:not(#filtro-mes):not(#filtro-horario) >> nth=5", "SERVICIOS_ESPECIALES")
    p.wait_for_timeout(300)
    assert "Punto estático" in pagina.texto()
    p.click("text=Quitar filtros")
    with p.expect_download() as d:
        p.click("text=Exportar a Excel (formato oficial)")
    archivo = tmp_path / d.value.suggested_filename
    d.value.save_as(archivo)
    assert archivo.name.startswith("TRANSCRIPCION_")

    # Vaciar y traer de vuelta la planilla exportada.
    pagina.ir("/halcones/central/ajustes", 700)
    p.click("text=Vaciar todos los datos")
    p.locator(".ui-modal button").last.click()
    p.wait_for_timeout(800)
    pagina.ir("/analisis/planilla", 1200)
    p.locator("input[type=file]").set_input_files(str(archivo))
    p.wait_for_selector(".ui-modal", timeout=20000)
    assert "registros para traer" in p.text_content(".ui-modal")
    p.locator(".ui-modal button", has_text="Importar").click()
    p.wait_for_timeout(800)
    assert "Planilla anterior" in pagina.texto()
    # Importar otra vez no repite.
    p.locator("input[type=file]").set_input_files(str(archivo))
    p.wait_for_selector(".ui-modal", timeout=20000)
    assert "ya estaba importada" in p.text_content(".ui-modal")
    pagina.sin_errores()


def test_apoyo_suena_en_otro_celular_y_cierre_de_turno(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    # Patrullero 1 (cuenta demo) en Móvil 03.
    pagina.entrar("patrullero@demo.cl")
    p.select_option("#movil", "MOVIL-03")
    p.fill("#halcon", "12")
    p.fill("#km", "842500")
    p.click("text=Iniciar turno >> nth=-1")
    p.wait_for_timeout(700)
    # Otra unidad en turno (simulada en el mismo navegador): personal a pie de otro usuario.
    p.evaluate("""() => {
      const k = Object.keys(localStorage).find(k => k.startsWith('plataforma.datos'));
      const d = JSON.parse(localStorage.getItem(k));
      d.personal = [...(d.personal||[]), { id: 'pers-x', usuarioId: 'u-otro', patrullero: 'Patrullero Dos', acompanante: '', modalidad: 'a_pie', lugar: 'Plaza de ejemplo', ubicacion: { lat: -33.39, lng: -70.67 }, iniciadoEn: new Date().toISOString() }];
      const p = { id: 'PROC-apoyo-x', folio: 'X-1', claveNumero: 57, descripcion: 'Solicitud de apoyo', direccion: 'Ubicación de A pie · Plaza (pide apoyo)', ubicacion: { lat: -33.385, lng: -70.672 }, unidadVecinal: null, barrio: null, estado: 'recibido', movilId: null, creadoEn: new Date().toISOString(), eventos: [{ estado: 'recibido', en: new Date().toISOString(), porNombre: 'Patrullero Dos' }], apoyoDe: { unidadId: 'pers-x', unidad: 'A pie · Plaza de ejemplo', patrullero: 'Patrullero Dos' } };
      d.procedimientos = [p, ...d.procedimientos];
      localStorage.setItem(k, JSON.stringify(d));
    }""")
    p.reload()
    p.wait_for_timeout(1200)
    assert "pide apoyo" in pagina.texto() and "Voy en apoyo" in pagina.texto(), "La alarma de apoyo debe sonar en los demás celulares"
    p.click("text=Voy en apoyo")
    p.wait_for_timeout(600)
    assert "Voy en apoyo" not in pagina.texto()
    # Con el apoyo en curso no se puede cerrar el turno: el motivo aparece junto al botón.
    p.click(".patrulla__pestanas >> text=Mi turno")
    p.click("text=Cerrar turno >> nth=0")
    p.wait_for_timeout(300)
    assert "procedimiento activo" in p.text_content(".ui-modal__pie")
    p.locator(".ui-modal button", has_text="Volver").click()
    pagina.sin_errores()


def test_cierre_de_turno_desplegable(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    p.select_option("#movil", "MOVIL-03")
    p.fill("#halcon", "12")
    p.fill("#km", "842500")
    p.click("text=Iniciar turno >> nth=-1")
    p.wait_for_timeout(700)
    # Cierre de turno: checklist en secciones cerradas, km menor al inicial con corrección.
    p.click(".patrulla__pestanas >> text=Mi turno")
    p.click("text=Cerrar turno >> nth=0")
    p.wait_for_timeout(400)
    assert p.locator(".checklist--desplegable[open]").count() == 0, "Las secciones deben venir cerradas"
    assert "Escribe el kilometraje final" in p.text_content(".ui-modal__pie")
    p.fill("#kmf", "84300")
    assert "menor que el inicial" in p.text_content(".ui-modal")
    p.check("text=estaba mal escrito")
    p.locator(".checklist--desplegable summary", has_text="Equipamiento").click()
    p.get_by_label("Quitar uno: Botiquín").click()
    assert "Faltan" in p.text_content(".checklist--desplegable >> nth=1")
    p.locator(".ui-modal button", has_text="Cerrar turno y salir").click()
    p.wait_for_timeout(800)
    assert "/ingreso" in p.url
    pagina.sin_errores()


def test_servicios_tabla_dinamica(pagina, tmp_path):
    """La tabla dinámica de la planilla (servicios y puntos fijos) con registros importados."""
    import datetime
    import openpyxl

    p = pagina.page
    hoy = datetime.date.today()
    mes = (hoy.replace(day=1) - datetime.timedelta(days=1)).replace(day=7)
    f = mes.strftime("%d/%m/%Y")
    cab = ["FECHA", "HORA", "RANGO HORARIO", "TURNO", "NOMBRE", "RUN", "TELEFONO", "HALCON", "OPERADOR (RA) CENTRAL", "DIRECCIÓN", "LUGAR", "BARRIO",
           "UNIDAD VECINAL", "TIPO DE INGRESO", "TIPO REPORTE", "TIPO PROCEDIMIENTO", "ESTADO", "OBSERVACION", "HORA TERMINO"]
    filas = [
        ("08:00", "A", "METRO CONCHALÍ", "SERVICIOS_ESPECIALES", "PUNTO ESTÁTICO", "SIN NOVEDAD"),
        ("09:30", "B", "METRO CONCHALÍ", "SERVICIOS_ESPECIALES", "PUNTO ESTÁTICO", "SIN NOVEDAD"),
        ("15:00", "A", "LICEO ALBERTO BLEST GANA", "SERVICIOS_ESPECIALES", "PUNTO ESTÁTICO", "SIN NOVEDAD"),
        ("10:00", "C", "INDEPENDENCIA 5363", "ACCIÓN_PREVENTIVA", "PATRULLAJE PREVENTIVO", "RIÑA PÚBLICA"),
        ("23:00", "C", "DORSAL 1387", "ACCIÓN_PREVENTIVA", "PATRULLAJE PREVENTIVO", "SIN NOVEDAD"),
    ]
    libro = openpyxl.Workbook()
    hoja = libro.active
    hoja.title = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"][mes.month - 1]
    hoja.append(cab)
    for hora, halcon, dir_, ing, rep, proc in filas:
        hoja.append([f, hora, "", "", "", "", "", halcon, "OP", dir_, "VÍA PÚBLICA", "SUR", "10", ing, rep, proc, "SOLUCIONADO", "obs", ""])
    archivo = tmp_path / "planilla.xlsx"
    libro.save(archivo)

    pagina.entrar("admin@demo.cl")
    pagina.ir("/analisis/planilla", 1500)
    p.locator("input[type=file]").set_input_files(str(archivo))
    p.wait_for_selector(".ui-modal", timeout=20000)
    p.locator(".ui-modal button", has_text="Importar").click()
    p.wait_for_timeout(1200)
    pagina.ir("/analisis/servicios", 1500)
    texto = pagina.texto()
    assert "Servicios y reportes por tipo y turno" in texto and "Puntos fijos por turno" in texto, texto[:800]
    # 5 reportes; Metro con dos halcones en el mismo turno = 1 servicio → 4 servicios.
    kpis = p.locator(".kpis").inner_text()
    assert "5" in kpis and "4" in kpis, kpis
    assert "METRO CONCHALÍ" in texto and "LICEO ALBERTO BLEST GANA" in texto
    p.locator(".servicios__grupo", has_text="Servicios especiales").first.click()
    p.wait_for_timeout(200)
    assert "Punto estático" in pagina.texto()
    with p.expect_download() as d:
        p.click("text=Descargar Excel")
    assert d.value.suggested_filename.startswith("servicios-planilla-")
    p.screenshot(path="/tmp/servicios.png", full_page=True)
    pagina.sin_errores()
