"""Pestaña Lugares del patrullero: busca «GAMA 13» o un punto estático y lo abre en Google Maps."""


def test_buscar_gama_y_abrir_google_maps(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    p.select_option("#movil", "MOVIL-16")
    p.fill("#km", "100")
    p.click("text=Iniciar turno >> nth=-1")
    p.wait_for_timeout(1200)
    p.click(".patrulla__pestanas >> text=Lugares")
    p.fill(".lugares-p__buscar input", "13")
    p.wait_for_timeout(200)
    items = p.locator(".lugar-p")
    assert items.count() == 1
    assert items.first.text_content().count("GAMA 13") == 1
    enlace = items.first.locator("a", has_text="Google Maps").get_attribute("href")
    assert enlace.startswith("https://www.google.com/maps/dir/?api=1&destination=-33.")
    # Puntos estáticos: son 4 y Metro Vivaceta ya no está.
    p.fill(".lugares-p__buscar input", "")
    p.locator(".lugares-p__filtro", has_text="Puntos estáticos").click()
    assert p.locator(".lugar-p").count() == 4
    assert "Metro Vivaceta" not in p.text_content(".lugares-p__lista")
    pagina.sin_errores()
