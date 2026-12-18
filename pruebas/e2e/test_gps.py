"""Ubicación en tiempo real: el patrullero da permiso al iniciar turno y la Central lo ve con «GPS en vivo»."""
from conftest import URL


def test_gps_en_vivo_llega_a_la_central(pagina):
    p = pagina.page
    ctx = p.context
    ctx.grant_permissions(["geolocation"], origin=URL)
    ctx.set_geolocation({"latitude": -33.3842, "longitude": -70.6745, "accuracy": 9})
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    p.select_option("#movil", "MOVIL-09")
    p.fill("#halcon", "09")
    p.fill("#km", "1200")
    p.click("text=Permitir ubicación")
    p.wait_for_timeout(600)
    assert "Ubicación activa" in pagina.texto()
    p.click("text=Iniciar turno >> nth=-1")
    p.wait_for_timeout(1500)
    assert "GPS en vivo" in pagina.texto()
    # Se mueve: la Central recibe la nueva posición.
    ctx.set_geolocation({"latitude": -33.3870, "longitude": -70.6700, "accuracy": 7})
    p.wait_for_timeout(1500)
    p.click(".patrulla__pestanas >> text=Mi turno")
    assert "La Central te ve en el mapa" in pagina.texto()

    p.set_viewport_size({"width": 1440, "height": 950})
    pagina.entrar("supervisor@demo.cl")
    pagina.abrir_turno_central("Supervisora GPS", "3")
    pagina.ir("/halcones/central/moviles", 800)
    assert "GPS en vivo" in pagina.texto()
    pagina.sin_errores()


def test_sin_permiso_se_puede_iniciar_igual(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    p.select_option("#movil", "MOVIL-10")
    p.fill("#halcon", "10")
    p.fill("#km", "300")
    p.click("text=Iniciar turno >> nth=-1")
    p.wait_for_timeout(1500)
    assert "Mi turno" in pagina.texto()
    assert "GPS en vivo" not in pagina.texto()
    pagina.sin_errores()
