"""Mapa punto a punto: tocar un registro abre su ficha; avance en el tiempo y ruta por los focos (Patrones)."""


def _tocar_un_punto(p):
    """Acerca el mapa sobre un punto de calor y lo toca. Devuelve True si había alguno."""
    return p.evaluate(
        """async () => {
          const mapa = [...document.querySelectorAll('div')].map(d => d.__mapa).find(Boolean);
          if (!mapa) return false;
          const fuente = mapa.getSource('calor');
          const datos = fuente && fuente._data && (fuente._data.geojson || fuente._data);
          const f = datos && datos.features && datos.features.find(x => x.properties.id);
          if (!f) return false;
          mapa.jumpTo({ center: f.geometry.coordinates, zoom: 16 });
          await new Promise(r => setTimeout(r, 900));
          const xy = mapa.project(f.geometry.coordinates);
          const r = mapa.getCanvas().getBoundingClientRect();
          window.__xy = { x: r.left + xy.x, y: r.top + xy.y };
          return true;
        }"""
    )


def test_ficha_tiempo_y_ruta_en_patrones(pagina):
    p = pagina.page
    pagina.entrar("admin@demo.cl")
    pagina.abrir_turno_central("Admin Prueba", "1")
    pagina.ir("/halcones/central/ajustes", 700)
    p.click("text=Cargar datos de ejemplo")
    p.locator(".ui-modal button").last.click()
    p.wait_for_timeout(1500)
    pagina.ir("/analisis/patrones", 2500)
    # Filtros: se puede elegir barrio y quitar filtros.
    texto = pagina.texto()
    assert "toca un punto para ver su ficha" in texto
    # Ficha: tocar un punto del calor.
    assert _tocar_un_punto(p), "no hay puntos de calor en el mapa"
    xy = p.evaluate("window.__xy")
    p.mouse.click(xy["x"], xy["y"])
    p.wait_for_selector(".ficha-punto", timeout=5000)
    ficha = p.locator(".ficha-punto").inner_text()
    assert "Fecha" in ficha and "Dirección" in ficha, ficha
    p.screenshot(path="/tmp/ficha.png")
    p.click(".ficha-punto__cerrar")
    assert p.locator(".ficha-punto").count() == 0
    # Avance en el tiempo.
    p.click("text=Ver el avance en el tiempo")
    p.wait_for_timeout(1200)
    assert "registros" in p.locator(".reproductor").inner_text()
    p.click(".reproductor__cerrar")
    # Ruta por los focos (si hay 2 o más).
    if p.locator("text=Ruta por los focos").count():
        p.click("text=Ruta por los focos")
        assert p.locator("a", has_text="Abrir en Google Maps").first.get_attribute("href").startswith("https://www.google.com/maps/dir/")
    pagina.sin_errores()
