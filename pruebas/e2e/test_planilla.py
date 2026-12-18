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
    p.select_option(".filtros select >> nth=5", "SERVICIOS_ESPECIALES")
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
