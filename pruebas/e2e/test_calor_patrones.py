def test_calor_en_patrones(pagina):
    p = pagina.page
    pagina.entrar("admin@demo.cl")
    pagina.abrir_turno_central("Admin Prueba", "1")
    pagina.ir("/halcones/central/ajustes", 700)
    p.click("text=Cargar datos de ejemplo")
    p.locator(".ui-modal button").last.click()
    p.wait_for_timeout(1500)
    pagina.ir("/analisis/patrones", 2500)
    texto = pagina.texto()
    assert "Calor de hechos" in texto and "Focos de calor" in texto, texto[:600]
    assert "Los hechos graves pesan más" in texto
    p.screenshot(path="/tmp/patrones.png", full_page=True)
    p.locator(".patrones__capas input").first.uncheck()
    p.wait_for_timeout(300)
    assert "Focos de calor" not in pagina.texto()
    pagina.sin_errores()
