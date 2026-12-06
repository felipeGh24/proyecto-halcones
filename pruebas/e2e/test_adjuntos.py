"""Fotos en un reporte: llevan sello de evidencia y se ven en el visor a pantalla completa."""


def test_reporte_con_fotos_selladas_y_visor(pagina, foto, tmp_path):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    p.select_option("#movil", "MOVIL-11")
    p.fill("#halcon", "11")
    p.fill("#km", "800")
    p.click("text=Iniciar turno >> nth=-1")
    p.wait_for_timeout(1200)
    p.click("text=Reporte preventivo o punto estático")
    p.wait_for_timeout(400)
    otra = tmp_path / "foto2.png"
    otra.write_bytes(open(foto, "rb").read())
    p.locator(".ui-modal input[data-origen=galeria]").set_input_files([str(foto), str(otra)])
    p.wait_for_timeout(1500)
    assert "sello con fecha" in pagina.texto()
    assert p.locator(".ui-modal .adjuntos__item").count() == 2
    p.locator(".ui-modal .adjuntos__mini").first.click()
    p.wait_for_timeout(300)
    assert p.locator(".visor").count() == 1
    assert "1 / 2" in p.text_content(".visor__barra")
    p.click(".visor [aria-label=Siguiente]")
    assert "2 / 2" in p.text_content(".visor__barra")
    p.keyboard.press("Escape")
    assert p.locator(".visor").count() == 0
    # El sello quedó guardado en los datos del adjunto.
    sello = p.evaluate("""async () => {
      const r = indexedDB.open('plataforma-adjuntos', 1);
      const db = await new Promise(ok => r.onsuccess = () => ok(r.result));
      const tx = db.transaction('archivos'); const st = tx.objectStore('archivos');
      const claves = await new Promise(ok => { const q = st.getAllKeys(); q.onsuccess = () => ok(q.result); });
      const blob = await new Promise(ok => { const q = st.get(claves[claves.length - 1]); q.onsuccess = () => ok(q.result); });
      return blob.type;
    }""")
    assert sello == "image/jpeg"
    pagina.sin_errores()
