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


def test_derivar_a_carabineros(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 1440, "height": 950})
    pagina.entrar("operador@demo.cl")
    pagina.abrir_turno_central("Operadora Derivación", "8")
    nuevo(p, "asalto", "9 5555 0007")
    p.locator(".ui-modal").last.locator("button", has_text="Crear sin despachar").click()
    p.wait_for_timeout(800)
    detalle = p.locator(".consola__detalle")
    assert "Para esta clave se suele avisar a Carabineros" in detalle.inner_text()
    detalle.locator(".derivar__boton", has_text="Carabineros").click()
    modal = p.locator(".ui-modal").last
    ficha = modal.locator(".texto-compartir__texto").inner_text()
    assert "Derivación a Carabineros de Chile" in ficha and "955550007" not in ficha
    assert modal.locator("a", has_text="Llamar al 133").count() == 1
    assert "wa.me" in modal.locator("a", has_text="Abrir en WhatsApp").get_attribute("href")
    modal.locator("#der-ref").fill("Parte 4521")
    modal.locator("button", has_text="Registrar derivación").click()
    p.wait_for_timeout(600)
    texto = detalle.inner_text()
    assert "Derivado · Carabineros" in texto and "ref. Parte 4521" in texto
    pagina.ir("/halcones/central/bitacora", 800)
    assert "Derivado a Carabineros" in pagina.texto()
    pagina.sin_errores()
