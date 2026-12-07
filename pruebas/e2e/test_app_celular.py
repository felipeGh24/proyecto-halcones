"""Halcones como app del celular: manifest e íconos, service worker y alerta de despacho a pantalla completa."""
import json
from conftest import URL


def test_manifest_e_iconos(pagina):
    p = pagina.page
    r = p.request.get(f"{URL}/halcones/manifest.webmanifest")
    assert r.ok
    m = json.loads(r.text())
    assert m["short_name"] == "Halcones"
    assert m["display"] == "standalone"
    assert m["start_url"].startswith("/halcones/patrulla")
    for icono in m["icons"]:
        assert p.request.get(f"{URL}/halcones/{icono['src']}").ok, icono["src"]


def test_service_worker_se_registra(pagina):
    p = pagina.page
    pagina.ir("/halcones/ingreso", 1500)
    activo = p.evaluate("""async () => {
      const r = await navigator.serviceWorker.getRegistration('/halcones/');
      if (!r) return null;
      await navigator.serviceWorker.ready;
      return r.active ? r.active.state : 'sin-activo';
    }""")
    assert activo in ("activated", "activating")


def test_alerta_de_despacho_y_voy_en_camino(pagina):
    p = pagina.page
    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    p.select_option("#movil", "MOVIL-08")
    p.fill("#halcon", "08")
    p.fill("#km", "500")
    p.click("text=Iniciar turno >> nth=-1")
    p.wait_for_timeout(1200)

    p.set_viewport_size({"width": 1440, "height": 950})
    pagina.entrar("operador@demo.cl")
    pagina.abrir_turno_central("Operadora Alerta", "6")
    p.click("text=Nuevo procedimiento")
    p.fill("[role=combobox] >> nth=0", "robo")
    p.keyboard.press("Enter")
    p.click("#direccion")
    p.keyboard.type("Independencia 3499", delay=20)
    p.wait_for_timeout(2000)
    p.keyboard.press("Enter")
    p.wait_for_timeout(600)
    p.locator("button", has_text="Crear y despachar a Móvil 08").click()
    p.wait_for_timeout(800)

    p.set_viewport_size({"width": 390, "height": 844})
    pagina.entrar("patrullero@demo.cl")
    p.wait_for_timeout(800)
    alerta = p.locator(".alerta")
    assert alerta.count() == 1
    texto = alerta.text_content()
    assert "Te despacharon" in texto and "Robo" in texto
    assert p.locator(".alerta a", has_text="Waze").get_attribute("href").startswith("https://waze.com/ul?ll=")
    assert "google.com/maps/dir" in p.locator(".alerta a", has_text="Google Maps").get_attribute("href")
    p.click("text=Silenciar")
    assert "Silenciada" in p.text_content(".alerta__silencio")
    p.click("text=Entendido · voy en camino")
    p.wait_for_timeout(900)
    assert p.locator(".alerta").count() == 0
    assert "En camino" in pagina.texto() or "Llegué al lugar" in pagina.texto()
    # En Mi turno está la tarjeta para instalar la app y activar alertas.
    p.click(".patrulla__pestanas >> text=Mi turno")
    assert "Alertas de despacho" in pagina.texto()
    pagina.sin_errores()


def test_notificacion_del_sistema_con_botones(pagina):
    p = pagina.page
    p.context.grant_permissions(["notifications"], origin=URL)
    pagina.ir("/halcones/ingreso", 1500)
    r = p.evaluate("""async () => {
      const reg = await navigator.serviceWorker.ready;
      reg.active.postMessage({ tipo: 'alerta-despacho', alerta: { procedimientoId: 'p1', titulo: 'Te despacharon: 67 · Robo', cuerpo: 'Independencia 3499', lat: -33.38, lng: -70.67 } });
      for (let i = 0; i < 20; i++) {
        const ns = await reg.getNotifications({ tag: 'despacho-p1' });
        if (ns.length) return { titulo: ns[0].title, acciones: (ns[0].actions || []).map(a => a.title), fija: ns[0].requireInteraction };
        await new Promise(ok => setTimeout(ok, 100));
      }
      return null;
    }""")
    assert r is not None, "no se mostró la notificación"
    assert r["titulo"].startswith("Te despacharon")
    assert r["fija"] is True
