"""Un solo ingreso y después «¿A qué módulo quieres entrar?»: Central o patrullero, según el rol."""
from conftest import CONTRASENA


def _ingresar(pagina, correo):
    p = pagina.page
    pagina.ir("/halcones/ingreso", 200)
    p.evaluate("localStorage.removeItem('plataforma.sesion.v1'); sessionStorage.clear(); sessionStorage.setItem('plataforma.entrada.v1', '1')")
    pagina.ir("/halcones/ingreso", 400)
    p.fill("#correo", correo)
    p.fill("#contrasena", CONTRASENA)
    p.click("button[type=submit]")
    p.wait_for_timeout(1200)
    assert "¿A qué módulo quieres entrar?" in pagina.texto()


def test_elegir_segun_rol(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    # El patrullero no puede entrar como Central.
    _ingresar(pagina, "patrullero@demo.cl")
    p.click(".elegir__opcion[data-modo=central]")
    assert "no permite entrar a la Central" in pagina.texto()
    p.click(".elegir__opcion[data-modo=patrulla]")
    p.wait_for_timeout(800)
    assert "/patrulla" in p.url
    # El operador no puede entrar como patrullero.
    _ingresar(pagina, "operador@demo.cl")
    p.click(".elegir__opcion[data-modo=patrulla]")
    assert "no permite entrar a la app del patrullero" in pagina.texto()
    # El supervisor puede las dos.
    _ingresar(pagina, "supervisor@demo.cl")
    p.click(".elegir__opcion[data-modo=central]")
    p.wait_for_timeout(800)
    assert "/central" in p.url
    pagina.sin_errores()


def test_cerrar_sesion_y_entrar_con_otro_rol(pagina):
    """Lo que reportó el usuario: entra como Central, cierra sesión y luego entra como patrullero."""
    p = pagina.page
    p.set_viewport_size({"width": 1440, "height": 900})
    _ingresar(pagina, "operador@demo.cl")
    p.click(".elegir__opcion[data-modo=central]")
    p.wait_for_timeout(1000)
    pagina.abrir_turno_central("Operadora Uno", "5")
    assert "/central" in p.url
    p.click("text=Cerrar sesión")
    p.wait_for_timeout(800)
    # El patrullero debe llegar a «¿A qué módulo quieres entrar?», no a la Central de la sesión anterior.
    p.fill("#correo", "patrullero@demo.cl")
    p.fill("#contrasena", CONTRASENA)
    p.click("button[type=submit]")
    p.wait_for_timeout(1200)
    assert "¿A qué módulo quieres entrar?" in pagina.texto()
    p.click(".elegir__opcion[data-modo=patrulla]")
    p.wait_for_timeout(800)
    assert "Inicio de turno" in pagina.texto()
    # Los cinco puntos estáticos aparecen para elegir.
    p.click("text=Punto estático")
    opciones = p.locator("#lugar option").all_text_contents()
    for nombre in ["Metro Conchalí", "Metro Cardenal Caro", "Paso Bajo Nivel", "Pasarela Mall"]:
        assert any(nombre in o for o in opciones), f"Falta el punto estático {nombre}"
    assert not any("Metro Vivaceta" in o for o in opciones)


def test_administrador_cambia_de_modo(pagina):
    """Solo el administrador puede ser Central y patrullero (los demás roles están separados)."""
    p = pagina.page
    p.set_viewport_size({"width": 1440, "height": 900})
    _ingresar(pagina, "admin@demo.cl")
    p.click(".elegir__opcion[data-modo=central]")
    p.wait_for_timeout(1000)
    pagina.abrir_turno_central("Supervisora Dos", "2")
    p.click("text=Cambiar a patrullero")
    p.wait_for_timeout(800)
    p.click(".elegir__opcion[data-modo=patrulla]")
    p.wait_for_timeout(800)
    assert "Inicio de turno" in pagina.texto()
    p.click("text=Entrar como Central")
    p.wait_for_timeout(800)
    assert "¿A qué módulo quieres entrar?" in pagina.texto()
    pagina.sin_errores()


def test_plataforma_unificada(pagina):
    """Un solo ingreso: desde la misma pantalla se entra a los cuatro módulos y se vuelve sin ingresar de nuevo."""
    p = pagina.page
    pagina.entrar("jefatura@demo.cl", "analisis")
    assert "/analisis/" in p.url
    texto = pagina.texto()
    assert "Plataforma de Seguridad Pública" in texto
    assert "Flota y checklist" in texto
    # Del menú «Módulos» al mapa sin volver a ingresar.
    p.click("a.ui-nav:has-text('Mapa en vivo')")
    p.wait_for_timeout(1500)
    assert "/georreferenciado/" in p.url
    p.click("a.ui-nav:has-text('Cambiar de módulo')")
    p.wait_for_timeout(1200)
    assert "¿A qué módulo quieres entrar?" in pagina.texto()
    for modo in ["central", "patrulla", "mapa", "analisis"]:
        assert p.locator(f".elegir__opcion[data-modo={modo}]").count() == 1
    # Los otros módulos no tienen ingreso propio: redirigen al ingreso único.
    pagina.ir("/analisis/ingreso", 1200)
    assert "/halcones/" in p.url
    pagina.sin_errores()


def test_enlaces_entre_modulos(pagina):
    """Un procedimiento se abre desde la Central en el Mapa en vivo y en Análisis, con el mismo folio."""
    p = pagina.page
    pagina.entrar("admin@demo.cl")
    pagina.abrir_turno_central("Admin Prueba", "1")
    pagina.ir("/halcones/central/ajustes", 700)
    p.click("text=Cargar datos de ejemplo")
    p.locator(".ui-modal button").last.click()
    p.wait_for_timeout(1500)
    pagina.ir("/halcones/central", 2500)
    # Atajos: «?» abre la ayuda.
    p.keyboard.press("?")
    p.wait_for_timeout(300)
    assert "Atajos de teclado" in pagina.texto()
    p.keyboard.press("Escape")
    p.locator("text=P-0").first.click()  # una tarjeta de la cola
    p.wait_for_timeout(800)
    enlace = p.locator("a.enlaces-modulos__a:has-text('Ficha en Análisis')")
    assert enlace.count() == 1
    href = enlace.get_attribute("href")
    folio = href.split("folio=")[1]
    enlace.click()
    p.wait_for_timeout(2000)
    assert "/analisis/" in p.url
    assert f"Ficha {folio}" in pagina.texto()
    p.click("a.enlaces-modulos__a:has-text('Ver en Mapa en vivo')")
    p.wait_for_timeout(2500)
    assert "/georreferenciado/" in p.url
    assert folio in pagina.texto()
    pagina.sin_errores()
