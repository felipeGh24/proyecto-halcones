"""Análisis: filtro de rango horario (turno, franja o horas a elección) y su paso al informe."""
import re


def test_rango_horario_en_analisis_e_informe(pagina):
    p = pagina.page
    pagina.entrar("admin@demo.cl")
    pagina.abrir_turno_central("Admin Prueba", "1")
    pagina.ir("/halcones/central/ajustes", 700)
    p.click("text=Cargar datos de ejemplo")
    p.locator(".ui-modal button").last.click()
    p.wait_for_timeout(1500)

    pagina.ir("/analisis/panel", 1800)
    p.select_option("#filtro-mes", index=0)  # sin mes: periodo
    p.locator(".filtros button", has_text="Anual").click()
    p.wait_for_timeout(500)
    texto = pagina.texto()
    total = int(re.search(r"Último año · ([\d.]+) procedimientos", texto).group(1).replace(".", ""))

    # Tercer turno: cruza la medianoche y queda en el subtítulo.
    p.select_option("#filtro-horario", "tercer")
    p.wait_for_timeout(500)
    texto = pagina.texto()
    assert "de 22:00 a 07:00" in texto
    noche = int(re.search(r"de 22:00 a 07:00 · ([\d.]+) procedimientos", texto).group(1).replace(".", ""))
    assert 0 < noche < total

    # Horas a elección: de 08:00 a 12:00.
    p.select_option("#filtro-horario", "propio")
    p.wait_for_timeout(200)
    p.select_option("select[aria-label='Desde la hora']", "8")
    p.select_option("select[aria-label='Hasta la hora']", "12")
    p.wait_for_timeout(500)
    texto = pagina.texto()
    assert "de 08:00 a 12:00" in texto
    manana = int(re.search(r"de 08:00 a 12:00 · ([\d.]+) procedimientos", texto).group(1).replace(".", ""))
    assert manana < total

    # El informe lleva el rango horario y la franja con más hechos.
    p.locator("a", has_text="Informes").first.click()
    p.wait_for_timeout(1500)
    texto = pagina.texto()
    assert "Rango horario: de 08:00 a 12:00" in texto
    assert "Rango horario de los hechos" in texto
    assert "considera solo lo ocurrido de 08:00 a 12:00" in texto

    # Quitar filtros vuelve a las 24 horas.
    p.locator("button", has_text="Quitar filtros").click()
    p.wait_for_timeout(800)
    assert "Rango horario: las 24 horas" in pagina.texto()
    pagina.sin_errores()
