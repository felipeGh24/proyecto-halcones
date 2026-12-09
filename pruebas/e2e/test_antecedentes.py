"""Antecedentes de la llamada: número del que llama, duplicados, llamadas sumadas y notas de domicilio."""


def nuevo(p, clave, telefono, direccion="Independencia 3499"):
    p.click("text=Nuevo procedimiento")
    p.fill("[role=combobox] >> nth=0", clave)
    p.keyboard.press("Enter")
    p.fill("#telefono", telefono)
    p.click("#direccion")
    p.keyboard.type(direccion, delay=20)
    p.wait_for_timeout(2200)
    p.keyboard.press("Enter")
    p.wait_for_timeout(800)


def test_duplicado_llamadas_y_notas(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 1440, "height": 950})
    pagina.entrar("operador@demo.cl")
    pagina.abrir_turno_central("Operadora Antecedentes", "7")

    # Primera llamada: se crea sin despachar.
    nuevo(p, "riña", "9 5555 0001")
    modal = p.locator(".ui-modal").last
    assert "Sin procedimientos en esta dirección" in modal.inner_text()
    modal.locator("button", has_text="Crear sin despachar").click()
    p.wait_for_timeout(800)

    # Segunda llamada por lo mismo: aparece como posible duplicado y se suma sin crear otro.
    nuevo(p, "riña", "9 5555 0002")
    modal = p.locator(".ui-modal").last
    texto = modal.inner_text()
    assert "Posible duplicado" in texto
    modal.locator("button", has_text="Es el mismo: sumar llamada").first.click()
    p.wait_for_timeout(800)
    assert "2 llamadas" in p.text_content(".consola__detalle")
    assert "Llamadas por este hecho (2)" in p.text_content(".consola__detalle")

    # Nota de alerta del domicilio desde el detalle.
    p.click("text=+ Agregar nota de alerta a este domicilio")
    p.fill("[aria-label='Nota de alerta del domicilio']", "Perros sueltos")
    p.locator("button", has_text="Guardar nota").click()
    p.wait_for_timeout(500)
    assert "Nota del domicilio" in p.text_content(".consola__detalle")

    # La central telefónica abre /central?tel=… y el número vuelve a aparecer como llamada anterior.
    pagina.ir("/halcones/central?tel=955550001", 1200)
    assert p.input_value("#telefono") == "955550001"
    p.click("#direccion")
    p.keyboard.type("Independencia 3499", delay=20)
    p.wait_for_timeout(2200)
    p.keyboard.press("Enter")
    p.wait_for_timeout(800)
    texto = p.locator(".ui-modal").last.inner_text()
    assert "Este número llamó 1 vez" in texto
    assert "Perros sueltos" in texto
    pagina.sin_errores()
