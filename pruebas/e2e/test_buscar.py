"""Análisis: periodos de informe y búsqueda de un procedimiento con su ficha descargable."""


def test_buscar_y_descargar_ficha(pagina):
    p = pagina.page
    pagina.entrar("admin@demo.cl")
    pagina.abrir_turno_central("Admin Prueba", "1")
    pagina.ir("/halcones/central/ajustes", 700)
    p.click("text=Cargar datos de ejemplo")
    p.locator(".ui-modal button").last.click()
    p.wait_for_timeout(1500)

    pagina.entrar("jefatura@demo.cl", "analisis")
    pagina.ir("/analisis/panel", 1500)
    for periodo in ["Diario", "Semanal", "Mensual", "Trimestral", "Semestral", "Anual"]:
        assert p.locator(f"button:has-text('{periodo}')").count() >= 1
    p.click("button:has-text('Anual')")
    p.wait_for_timeout(500)
    assert "Último año" in pagina.texto()

    pagina.ir("/analisis/buscar", 1200)
    p.fill("input[type=search]", "67")
    p.wait_for_timeout(400)
    filas = p.locator(".buscar__fila")
    assert filas.count() > 0
    filas.first.click()
    p.wait_for_selector("text=Descargar PDF")
    assert "Bitácora" in pagina.texto()
    p.evaluate("window.print = () => { window.__impreso = true }")
    p.click("text=Descargar PDF")
    p.wait_for_timeout(400)
    assert p.evaluate("window.__impreso === true")
    assert p.locator("#ficha-impresion").count() == 1
    assert "DEMOSTRACIÓN" in p.locator("#ficha-impresion").text_content()
    # La descarga queda en la auditoría.
    assert p.evaluate("JSON.stringify(localStorage).includes('descarga')")
    pagina.sin_errores()


def test_informe_de_gestion(pagina):
    p = pagina.page
    pagina.entrar("admin@demo.cl")
    pagina.abrir_turno_central("Admin Prueba", "1")
    pagina.ir("/halcones/central/ajustes", 700)
    p.click("text=Cargar datos de ejemplo")
    p.locator(".ui-modal button").last.click()
    p.wait_for_timeout(1500)
    pagina.entrar("jefatura@demo.cl", "analisis")
    pagina.ir("/analisis/informes", 2000)
    texto = pagina.texto()
    for esperado in ["Informe de gestión", "Zonas de calor", "Tipos de hecho más frecuentes", "Por turno de Central", "Trabajo en terreno", "Recomendaciones del sistema"]:
        assert esperado in texto, esperado
    assert p.locator(".mapa-zonas svg circle").count() >= 2
    p.click("button:has-text('Trimestral')")
    p.wait_for_timeout(800)
    assert "Trimestral ·" in pagina.texto()
    p.evaluate("window.print = () => { window.__impreso = true }")
    p.click("text=Descargar PDF")
    p.wait_for_timeout(500)
    assert p.evaluate("window.__impreso === true")
    assert "DEMOSTRACIÓN" in p.locator("#informe-impresion").text_content()
    pagina.sin_errores()
