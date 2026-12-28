"""Herramientas del patrullero: pánico, sin señal, modo noche, reporte rápido, mensajes y avisos a la flota."""


def _turno(pagina, movil, halcon):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    p.select_option("#movil", movil)
    p.fill("#halcon", halcon)
    p.fill("#km", "100")
    p.click("text=Iniciar turno >> nth=-1")
    p.wait_for_timeout(1200)


def _central(pagina, nombre):
    p = pagina.page
    p.set_viewport_size({"width": 1440, "height": 950})
    pagina.entrar("operador@demo.cl")
    pagina.abrir_turno_central(nombre, "7")


def test_pedir_apoyo_y_la_central_manda_las_2_mas_cercanas(pagina):
    p = pagina.page
    # Dos unidades más en turno (otra cuenta de patrullero y el administrador, que puede todo).
    for correo, movil in (("patrullero2@demo.cl", "MOVIL-03"), ("admin@demo.cl", "MOVIL-04")):
        p.set_viewport_size({"width": 390, "height": 844})
        pagina.entrar(correo)
        pagina.ir("/halcones/patrulla", 800)
        p.select_option("#movil", movil)
        p.fill("#km", "100")
        p.click("text=Iniciar turno >> nth=-1")
        p.wait_for_timeout(1000)
    _turno(pagina, "MOVIL-05", "05")
    p.click("text=Pedir apoyo")
    p.locator(".ui-modal button", has_text="Pedir apoyo").click()
    p.wait_for_selector("text=Apoyo solicitado", timeout=20000)
    # Mientras nadie va, quien pidió apoyo ve que está esperando.
    assert "esperando que la Central despache" in p.locator(".apoyo-camino").inner_text()

    _central(pagina, "Operadora Apoyo")
    banda = p.locator(".apoyo-central")
    assert banda.count() == 1
    assert "Móvil 05 pide apoyo" in banda.text_content()
    banda.locator("button", has_text="2 más cercanas").click()
    p.wait_for_timeout(600)
    assert p.locator(".apoyo-central").count() == 0
    assert "2 unidades enviadas" in pagina.texto()

    # Quien pidió apoyo ve cuántas unidades van a su 76, cuáles y con quién.
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    pagina.ir("/halcones/patrulla", 900)
    aviso = p.locator(".apoyo-camino").inner_text()
    assert "van 2 unidades a tu 76" in aviso
    assert "Móvil 03" in aviso and "Móvil 04" in aviso
    assert "Despachada" in aviso

    # A una de las unidades enviadas le suena la alerta.
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero2@demo.cl")
    pagina.ir("/halcones/patrulla", 900)
    assert p.locator(".alerta").count() == 1
    pagina.sin_errores()


def test_sin_senal_guarda_y_envia_al_volver(pagina):
    p = pagina.page
    _turno(pagina, "MOVIL-14", "14")
    p.context.set_offline(True)
    p.evaluate("window.dispatchEvent(new Event('offline'))")
    p.click("text=Reporte rápido")
    p.wait_for_timeout(1500)
    p.locator(".ui-modal button", has_text="Enviar").click()
    p.wait_for_timeout(500)
    assert "1 por enviar" in pagina.texto()
    assert p.evaluate("JSON.parse(localStorage.getItem('plataforma.cola-envios.v1')).length") == 1
    p.context.set_offline(False)
    p.evaluate("window.dispatchEvent(new Event('online'))")
    p.wait_for_timeout(800)
    assert p.evaluate("JSON.parse(localStorage.getItem('plataforma.cola-envios.v1')).length") == 0
    p.click(".patrulla__pestanas >> text=Reportes")
    assert "SIN NOVEDAD A LA HORA" in pagina.texto().upper() or "Patrullaje preventivo" in pagina.texto()
    pagina.sin_errores()


def test_modo_noche_y_aviso_a_la_flota(pagina):
    p = pagina.page
    _turno(pagina, "MOVIL-15", "15")
    p.click(".patrulla__pestanas >> text=Mi turno")
    # Parte en modo claro; el patrullero elige el oscuro y puede volver al claro.
    assert p.evaluate("document.documentElement.dataset.tema") == "claro"
    p.locator("[role=group][aria-label='Apariencia']").get_by_text("Oscuro").click()
    assert p.evaluate("document.documentElement.dataset.tema") == "oscuro"
    p.locator("[role=group][aria-label='Apariencia']").get_by_text("Claro").click()
    assert p.evaluate("document.documentElement.dataset.tema") == "claro"

    _central(pagina, "Operadora Avisos")
    p.click("button[title^=\"Aviso a la flota\"]")
    p.fill("#aviso-flota", "Vehículo robado: patente XX-XX-11, color rojo.")
    p.check(".aviso-urgente input")
    p.click("text=Enviar a la flota")
    p.wait_for_timeout(400)

    pagina.entrar("patrullero@demo.cl")
    p.set_viewport_size({"width": 390, "height": 844})
    p.wait_for_timeout(600)
    assert "AVISO URGENTE DE LA CENTRAL" in pagina.texto()
    assert "XX-XX-11" in pagina.texto()
    p.click(".aviso-flota >> text=Recibido")
    assert p.locator(".aviso-flota").count() == 0
    assert "Avisos de la Central" in pagina.texto()
    pagina.sin_errores()


def test_prueba_de_terreno(pagina):
    """Prueba de terreno: pasos que se registran solos y el resultado llega a la Central como mensaje."""
    p = pagina.page
    _turno(pagina, "MOVIL-16", "16")
    p.click(".patrulla__pestanas >> text=Mi turno")
    p.click(".prueba-terreno >> text=Empezar")
    p.click(".prueba-terreno >> text=Revisar")
    p.wait_for_timeout(500)
    assert "notificaciones" in p.locator(".prueba-terreno").inner_text()
    # Sin señal: la conexión cae y vuelve.
    p.context.set_offline(True)
    p.evaluate("window.dispatchEvent(new Event('offline'))")
    p.wait_for_timeout(200)
    p.context.set_offline(False)
    p.evaluate("window.dispatchEvent(new Event('online'))")
    p.wait_for_timeout(300)
    assert "Se cortó y volvió la conexión" in p.locator(".prueba-terreno").inner_text()
    p.locator(".prueba-terreno__paso", has_text="Sonido").locator("button", has_text="Sí").click()
    assert p.locator(".prueba-terreno__paso--ok").count() >= 2
    p.locator(".prueba-terreno__pie button", has_text="Enviar el resultado").click()
    p.wait_for_timeout(500)
    p.wait_for_selector("text=Resultado enviado a la Central", timeout=8000)
    pagina.sin_errores()
