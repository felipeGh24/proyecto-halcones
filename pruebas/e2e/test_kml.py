"""Importar el mapa de Google My Maps (KML) desde la Central: los recintos quedan exactos y las capas nuevas tienen filtro."""

KML = """<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Conchalí</name>
<Folder><name>GAMAS</name>
  <Placemark><name>GAMA 4</name><Point><coordinates>-70.6672,-33.3912,0</coordinates></Point></Placemark>
</Folder>
<Folder><name>Ferias libres</name>
  <Placemark><name>Feria Pedro Fontova</name><Point><coordinates>-70.6600,-33.3750,0</coordinates></Point></Placemark>
  <Placemark><name>Feria Diego Silva</name><Point><coordinates>-70.6640,-33.3800,0</coordinates></Point></Placemark>
</Folder>
</Document></kml>"""


def test_importar_kml_en_la_central(pagina, tmp_path):
    p = pagina.page
    f = tmp_path / "conchali.kml"
    f.write_text(KML, encoding="utf-8")
    pagina.entrar("supervisor@demo.cl")
    pagina.abrir_turno_central("Supervisora KML", "4")
    pagina.ir("/halcones/central/lugares", 800)
    p.click("text=Importar de Google My Maps")
    p.locator(".kml input[type=file]").set_input_files(str(f))
    p.wait_for_timeout(400)
    assert "3 lugares" in pagina.texto()
    assert p.locator("select[aria-label='Destino de la capa GAMAS']").input_value() == "gama"
    assert p.locator("select[aria-label='Destino de la capa Ferias libres']").input_value() == "capa"
    p.click("text=Importar 3 lugares")
    p.wait_for_timeout(400)
    assert "GAMA 4" in pagina.texto()
    assert "2 lugares nuevos" in pagina.texto()
    p.click("text=Listo")
    # En el tablero, la capa nueva aparece como filtro.
    pagina.ir("/halcones/central", 1200)
    p.click(".filtros-mapa__boton")
    assert "Ferias libres" in p.text_content(".filtros-mapa__panel")
    pagina.sin_errores()
