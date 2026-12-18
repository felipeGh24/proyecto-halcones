"""Roles separados (también en la demo): cada cuenta entra solo a los módulos de su rol."""
import pytest

PANTALLAS = [
    ("central", "/halcones/central", "Central de Operaciones"),
    ("central", "/halcones/central/procedimientos", "Procedimientos"),
    ("central", "/halcones/central/moviles", "Móviles"),
    ("central", "/halcones/central/reportes", "Reportes de terreno"),
    ("central", "/halcones/central/bitacora", "Bitácora"),
    ("central", "/halcones/central/turnos", "Turnos de la Central"),
    ("central", "/halcones/central/claves", "Claves"),
    ("patrulla", "/halcones/patrulla", "Inicio de turno"),
    ("mapa", "/georreferenciado/mapa", "Mapa en vivo"),
    ("mapa", "/georreferenciado/historico", "Histórico"),
    ("analisis", "/analisis/panel", "Panel de jefatura"),
    ("analisis", "/analisis/patrones", "Patrones"),
    ("analisis", "/analisis/flota", "Flota"),
    ("analisis", "/analisis/informes", "Informes"),
]

# Patrullero: solo su app · Central: Central y Mapa · Jefatura: los tres sistemas · Analista: Análisis.
MODULOS = {
    "admin@demo.cl": {"central", "patrulla", "mapa", "analisis"},
    "jefatura@demo.cl": {"central", "mapa", "analisis"},
    "supervisor@demo.cl": {"central", "mapa"},
    "operador@demo.cl": {"central", "mapa"},
    "patrullero@demo.cl": {"patrulla"},
    "analista@demo.cl": {"analisis"},
}


@pytest.mark.parametrize("correo", list(MODULOS))
def test_cada_rol_entra_solo_a_sus_modulos(pagina, correo):
    pagina.entrar(correo)
    assert "/ingreso" not in pagina.page.url, f"{correo} no pudo ingresar"
    permitidos = MODULOS[correo]
    # Lo que ofrece la pantalla de elegir módulo.
    pagina.ir("/halcones/elegir", 900)
    for modo in ("central", "patrulla", "mapa", "analisis"):
        bloqueada = pagina.page.locator(f".elegir__opcion--bloqueada[data-modo={modo}]").count() == 1
        assert bloqueada == (modo not in permitidos), f"{correo}: {modo} {'bloqueado' if bloqueada else 'abierto'}"
    for modulo, ruta, titulo in PANTALLAS:
        pagina.ir(ruta, 900)
        if ruta.startswith("/halcones/central") and modulo in permitidos:
            pagina.abrir_turno_central(halcon="9")
        texto = pagina.texto()
        if modulo in permitidos:
            assert "Sin acceso" not in texto, f"{correo} vio «Sin acceso» en {ruta}"
            assert titulo in texto, f"{ruta}: no aparece «{titulo}» para {correo}"
        else:
            assert "Sin acceso" in texto or "/sin-acceso" in pagina.page.url, f"{correo} pudo abrir {ruta}"
    pagina.sin_errores()


def test_patrullero_llega_a_su_app_y_no_ve_el_paso_a_la_central(pagina):
    pagina.entrar("patrullero@demo.cl")
    assert "/patrulla" in pagina.page.url
    # Su rol no permite iniciar como Central: no se le ofrece el cambio.
    assert pagina.page.locator("text=Entrar como Central").count() == 0
    pagina.sin_errores()


def test_contrasena_incorrecta_no_entra(pagina):
    pagina.ir("/halcones/ingreso", 300)
    pagina.page.fill("#correo", "operador@demo.cl")
    pagina.page.fill("#contrasena", "otra")
    pagina.page.click("button[type=submit]")
    pagina.page.wait_for_timeout(900)
    assert "incorrectos" in pagina.texto()
    assert "/ingreso" in pagina.page.url
