"""Un solo ingreso y después «¿Cómo deseas iniciar?»: Central o patrullero, según el rol."""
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
    assert "¿Cómo deseas iniciar?" in pagina.texto()


def test_elegir_segun_rol(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    # El patrullero no puede entrar como Central.
    _ingresar(pagina, "patrullero@demo.cl")
    p.click(".elegir__opcion[data-modo=central]")
    assert "no permite iniciar como Central" in pagina.texto()
    p.click(".elegir__opcion[data-modo=patrulla]")
    p.wait_for_timeout(800)
    assert "/patrulla" in p.url
    # El operador no puede entrar como patrullero.
    _ingresar(pagina, "operador@demo.cl")
    p.click(".elegir__opcion[data-modo=patrulla]")
    assert "no permite iniciar como patrullero" in pagina.texto()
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
    # El patrullero debe llegar a «¿Cómo deseas iniciar?», no a la Central de la sesión anterior.
    p.fill("#correo", "patrullero@demo.cl")
    p.fill("#contrasena", CONTRASENA)
    p.click("button[type=submit]")
    p.wait_for_timeout(1200)
    assert "¿Cómo deseas iniciar?" in pagina.texto()
    p.click(".elegir__opcion[data-modo=patrulla]")
    p.wait_for_timeout(800)
    assert "Inicio de turno" in pagina.texto()
    # Los cinco puntos estáticos aparecen para elegir.
    p.click("text=Punto estático")
    opciones = p.locator("#lugar option").all_text_contents()
    for nombre in ["Metro Conchalí", "Metro Cardenal Caro", "Paso Bajo Nivel", "Pasarela Mall"]:
        assert any(nombre in o for o in opciones), f"Falta el punto estático {nombre}"
    assert not any("Metro Vivaceta" in o for o in opciones)


def test_supervisor_cambia_de_modo(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 1440, "height": 900})
    _ingresar(pagina, "supervisor@demo.cl")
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
    assert "¿Cómo deseas iniciar?" in pagina.texto()
    pagina.sin_errores()
