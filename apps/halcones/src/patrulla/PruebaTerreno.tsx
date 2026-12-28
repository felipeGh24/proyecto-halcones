import { useEffect, useRef, useState, type ReactNode } from "react";
import { mensajeDeError, MODO_SERVIDOR, obtenerCliente, supabase } from "@plataforma/datos";
import { avisar, Boton, useUsuario } from "@plataforma/ui";
import { estaInstalada, permisoAlertas, sistema } from "../appInstalable";
import { sonarAlerta } from "./AvisoDespacho";

/**
 * Prueba de terreno: guía al patrullero por lo que no se puede probar desde un computador (aviso con la app cerrada,
 * GPS con la pantalla bloqueada, trabajo sin señal, sonido de apoyo) y registra cada resultado sola. Al final se
 * envía el resumen a la Central como mensaje (que de paso prueba el mensaje del patrullero a la Central).
 */

type Estado = "pendiente" | "ok" | "falla";
interface Resultados {
  permisos?: { estado: Estado; detalle: string };
  aviso?: { estado: Estado; detalle: string };
  gps?: { estado: Estado; detalle: string };
  senal?: { estado: Estado; detalle: string };
  sonido?: { estado: Estado; detalle: string };
}
const CLAVE = "plataforma.prueba-terreno.v1";
const leer = (): Resultados => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? "{}") as Resultados;
  } catch {
    return {};
  }
};

async function suscripcionPush(): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    return !!(await reg?.pushManager.getSubscription());
  } catch {
    return false;
  }
}
async function permisoUbicacion(): Promise<string> {
  try {
    const p = await navigator.permissions.query({ name: "geolocation" as PermissionName });
    return p.state;
  } catch {
    return "desconocido";
  }
}
async function avisoRecibido(): Promise<{ recibido: number; enviadoEn: string | null } | null> {
  try {
    const c = await caches.open("prueba-terreno");
    const r = await c.match(`${import.meta.env.BASE_URL}__prueba-aviso`);
    return r ? ((await r.json()) as { recibido: number; enviadoEn: string | null }) : null;
  } catch {
    return null;
  }
}
async function borrarAviso() {
  try {
    const c = await caches.open("prueba-terreno");
    await c.delete(`${import.meta.env.BASE_URL}__prueba-aviso`);
  } catch {
    /* nada */
  }
}

const ICONO: Record<Estado, string> = { pendiente: "○", ok: "✓", falla: "✗" };

export function PruebaTerreno({ unidadId }: { unidadId: string }) {
  const usuario = useUsuario();
  const [abierta, setAbierta] = useState(false);
  const [res, setRes] = useState<Resultados>(leer);
  const guardar = (r: Resultados) => {
    setRes(r);
    try {
      localStorage.setItem(CLAVE, JSON.stringify(r));
    } catch {
      /* nada */
    }
  };
  const fijar = <K extends keyof Resultados>(k: K, v: Resultados[K]) => guardar({ ...leer(), [k]: v });

  // 1) Permisos y app instalada.
  async function revisarPermisos() {
    const inst = estaInstalada();
    const notif = permisoAlertas();
    const push = await suscripcionPush();
    const ubic = await permisoUbicacion();
    const ok = notif === "concedido" && push && ubic !== "denied";
    fijar("permisos", {
      estado: ok ? "ok" : "falla",
      detalle: `App ${inst ? "instalada" : "sin instalar"} · notificaciones ${notif} · aviso push ${push ? "registrado" : "sin registrar"} · ubicación ${ubic} · ${sistema()}`,
    });
  }

  // 2) Aviso con la app cerrada.
  const [esperandoAviso, setEsperandoAviso] = useState(false);
  async function pedirAviso() {
    if (!MODO_SERVIDOR || !supabase) return avisar("La prueba de aviso funciona solo con cuentas reales.");
    await borrarAviso();
    const { data, error } = await supabase.rpc("probar_aviso", { p_retraso: 20 });
    if (error || !data) return avisar(error ? mensajeDeError(error) : "Los avisos no están configurados en el servidor.");
    setEsperandoAviso(true);
    fijar("aviso", { estado: "pendiente", detalle: `Pedido a las ${new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}: cierra la app o bloquea la pantalla y espera.` });
  }
  useEffect(() => {
    // Al volver a la app, revisa si el aviso llegó.
    const revisar = async () => {
      if (document.hidden) return;
      const a = await avisoRecibido();
      if (!a) return;
      const tarda = a.enviadoEn ? Math.round((a.recibido - Date.parse(a.enviadoEn)) / 1000) : null;
      const previo = leer().aviso;
      if (previo?.estado === "ok") return;
      fijar("aviso", { estado: "ok", detalle: `Llegó${tarda != null ? ` ${tarda} s después de pedirlo (20 s de espera incluidos)` : ""}.` });
      setEsperandoAviso(false);
    };
    void revisar();
    document.addEventListener("visibilitychange", revisar);
    return () => document.removeEventListener("visibilitychange", revisar);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 3) GPS con la pantalla bloqueada.
  const [midiendo, setMidiendo] = useState<{ desde: number; fijos: number } | null>(null);
  const medicion = useRef<{ fijos: number[]; ocultoDesde: number | null; oculto: [number, number][]; id: number | null; fin: number | null }>({ fijos: [], ocultoDesde: null, oculto: [], id: null, fin: null });
  function iniciarGps() {
    if (!navigator.geolocation) return fijar("gps", { estado: "falla", detalle: "Este equipo no tiene ubicación." });
    const m = medicion.current;
    m.fijos = [];
    m.oculto = [];
    m.ocultoDesde = document.hidden ? Date.now() : null;
    m.id = navigator.geolocation.watchPosition(
      () => {
        m.fijos.push(Date.now());
        setMidiendo((x) => (x ? { ...x, fijos: m.fijos.length } : x));
      },
      (e) => fijar("gps", { estado: "falla", detalle: `Error de ubicación: ${e.message}` }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
    );
    m.fin = window.setTimeout(terminarGps, 3 * 60_000);
    setMidiendo({ desde: Date.now(), fijos: 0 });
  }
  function terminarGps() {
    const m = medicion.current;
    if (m.id != null) navigator.geolocation.clearWatch(m.id);
    if (m.fin != null) clearTimeout(m.fin);
    m.id = null;
    m.fin = null;
    if (m.ocultoDesde != null) m.oculto.push([m.ocultoDesde, Date.now()]);
    m.ocultoDesde = null;
    const segOculto = Math.round(m.oculto.reduce((s, [a, b]) => s + (b - a), 0) / 1000);
    const fijosOculto = m.fijos.filter((t) => m.oculto.some(([a, b]) => t >= a && t <= b)).length;
    const huecos = m.fijos.slice(1).map((t, i) => t - m.fijos[i]);
    const mayorHueco = Math.round(Math.max(0, ...huecos) / 1000);
    const ok = m.fijos.length >= 6 && (segOculto < 20 || fijosOculto > 0);
    fijar("gps", {
      estado: ok ? "ok" : "falla",
      detalle:
        `${m.fijos.length} posiciones; mayor salto ${mayorHueco} s.` +
        (segOculto >= 20 ? ` Con pantalla bloqueada ${segOculto} s: ${fijosOculto} posiciones${fijosOculto === 0 ? " (el GPS se detiene al bloquear)" : ""}.` : " No se bloqueó la pantalla durante la prueba."),
    });
    setMidiendo(null);
  }
  useEffect(() => {
    const vis = () => {
      const m = medicion.current;
      if (m.id == null) return;
      if (document.hidden) m.ocultoDesde = Date.now();
      else if (m.ocultoDesde != null) {
        m.oculto.push([m.ocultoDesde, Date.now()]);
        m.ocultoDesde = null;
      }
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      const m = medicion.current;
      if (m.id != null) navigator.geolocation.clearWatch(m.id);
      if (m.fin != null) clearTimeout(m.fin);
    };
  }, []);

  // 4) Sin señal: se registra al ver la conexión caer y volver.
  const [vioSinSenal, setVioSinSenal] = useState(false);
  useEffect(() => {
    if (!abierta) return;
    const off = () => setVioSinSenal(true);
    const on = () => {
      setVioSinSenal((v) => {
        if (v) fijar("senal", { estado: "ok", detalle: `Se cortó y volvió la conexión a las ${new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}; lo pendiente se envía solo.` });
        return false;
      });
    };
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, [abierta]); // eslint-disable-line react-hooks/exhaustive-deps

  // 6) Enviar el resumen a la Central.
  function enviarResumen() {
    if (!usuario) return;
    const nombres: Record<keyof Resultados, string> = { permisos: "Permisos", aviso: "Aviso con app cerrada", gps: "GPS", senal: "Sin señal", sonido: "Sonido de apoyo" };
    const lineas = (Object.keys(nombres) as (keyof Resultados)[]).map((k) => `${nombres[k]}: ${res[k] ? `${ICONO[res[k]!.estado]} ${res[k]!.detalle}` : "sin probar"}`);
    try {
      obtenerCliente().enviarMensaje({ procedimientoId: null, unidadId, texto: `Prueba de terreno (${sistema()}):\n${lineas.join("\n")}` }, usuario, false);
      avisar("Resultado enviado a la Central");
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No se pudo enviar el resultado");
    }
  }

  const pasos: { k: keyof Resultados; titulo: string; como: string; accion: ReactNode }[] = [
    { k: "permisos", titulo: "1. Permisos y app", como: "Revisa notificaciones, aviso push y ubicación.", accion: <Boton variante="secundario" onClick={() => void revisarPermisos()}>Revisar</Boton> },
    {
      k: "aviso",
      titulo: "2. Aviso con la app cerrada",
      como: "Toca «Enviarme un aviso», cierra la app o bloquea la pantalla y espera unos 20 s. Cuando llegue, ábrelo.",
      accion: (
        <Boton variante="secundario" onClick={() => void pedirAviso()} disabled={esperandoAviso}>
          {esperandoAviso ? "Esperando el aviso…" : "Enviarme un aviso"}
        </Boton>
      ),
    },
    {
      k: "gps",
      titulo: "3. GPS con la pantalla bloqueada",
      como: "Toca «Medir», bloquea la pantalla al menos 1 minuto y vuelve. La medición dura 3 minutos.",
      accion: midiendo ? (
        <Boton variante="secundario" onClick={terminarGps}>
          Terminar ({midiendo.fijos} posiciones)
        </Boton>
      ) : (
        <Boton variante="secundario" onClick={iniciarGps}>
          Medir 3 minutos
        </Boton>
      ),
    },
    { k: "senal", titulo: "4. Trabajar sin señal", como: vioSinSenal ? "Sin señal ahora: vuelve a activar los datos." : "Activa el modo avión 10 segundos y vuelve a desactivarlo.", accion: null },
    {
      k: "sonido",
      titulo: "5. Sonido de solicitud de apoyo",
      como: "Suena el tono de apoyo con el volumen del teléfono. ¿Se escuchó bien?",
      accion: (
        <span className="prueba-terreno__botones">
          <Boton variante="secundario" onClick={sonarAlerta}>
            Sonar
          </Boton>
          <Boton variante="fantasma" onClick={() => fijar("sonido", { estado: "ok", detalle: "Se escuchó bien." })}>
            Sí
          </Boton>
          <Boton variante="fantasma" onClick={() => fijar("sonido", { estado: "falla", detalle: "No se escuchó o se escuchó bajo." })}>
            No
          </Boton>
        </span>
      ),
    },
  ];
  const hechos = pasos.filter((p) => res[p.k] && res[p.k]!.estado !== "pendiente").length;

  return (
    <section className="ui-tarjeta prueba-terreno" aria-labelledby="prueba-terreno-t">
      <div className="prueba-terreno__cabeza">
        <div>
          <h3 id="prueba-terreno-t">Prueba de terreno</h3>
          <p className="pequeno texto-2">Comprueba en este teléfono avisos, GPS, señal y sonido. {hechos ? `${hechos} de ${pasos.length} pasos hechos.` : "Toma unos 5 minutos."}</p>
        </div>
        <Boton variante={abierta ? "fantasma" : "secundario"} onClick={() => setAbierta(!abierta)}>
          {abierta ? "Cerrar" : "Empezar"}
        </Boton>
      </div>
      {abierta && (
        <>
          <ol className="prueba-terreno__pasos">
            {pasos.map((p) => {
              const r = res[p.k];
              return (
                <li key={p.k} className={`prueba-terreno__paso prueba-terreno__paso--${r?.estado ?? "pendiente"}`}>
                  <span className="prueba-terreno__icono" aria-hidden>
                    {ICONO[r?.estado ?? "pendiente"]}
                  </span>
                  <div>
                    <strong>{p.titulo}</strong>
                    <p className="pequeno texto-2">{p.como}</p>
                    {r && <p className="pequeno">{r.detalle}</p>}
                    {p.accion}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="prueba-terreno__pie">
            <Boton onClick={enviarResumen} disabled={!hechos}>
              Enviar el resultado a la Central
            </Boton>
            <Boton variante="fantasma" onClick={() => guardar({})}>
              Empezar de nuevo
            </Boton>
          </div>
        </>
      )}
    </section>
  );
}
