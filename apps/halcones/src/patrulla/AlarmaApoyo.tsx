import { useEffect, useRef, useState } from "react";
import { distanciaMetros, esActivo, hace, obtenerCliente, useDatos, type Procedimiento, type Punto } from "@plataforma/datos";
import { Mapa } from "@plataforma/mapa";
import { avisar, Boton, Icono, useUsuario } from "@plataforma/ui";
import { cerrarAlertaSistema, mostrarAlertaSistema } from "../appInstalable";
import { sonarTutGrave, vibrarApoyo } from "../comun/sirena";

const VIGENCIA_MS = 20 * 60_000; // una solicitud de apoyo suena en la flota durante 20 minutos
const REPETIR_MS = 3500; // 3 s de pitidos graves y medio segundo de pausa
const MAXIMO_MS = 120_000;
const CLAVE = (usuarioId: string) => `halcones.apoyo-visto.${usuarioId}`;

function vistos(usuarioId: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLAVE(usuarioId)) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function marcarVisto(usuarioId: string, id: string) {
  try {
    const s = vistos(usuarioId);
    s.add(id);
    localStorage.setItem(CLAVE(usuarioId), JSON.stringify([...s].slice(-50)));
  } catch {
    /* sin almacenamiento */
  }
}

const textoDistancia = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);

/**
 * Cuando un patrullero pide apoyo, suena la sirena en TODOS los celulares con turno abierto (no solo en la Central):
 * pantalla roja con quién pide, dónde y a qué distancia. Cada uno responde «Voy en apoyo» (queda enviado en camino
 * y la Central lo ve) o «No puedo ir». Si la app está en segundo plano, llega como notificación del sistema.
 */
export function AlarmaApoyo({ unidadId, desde }: { unidadId: string; desde: Punto | null }) {
  const { procedimientos } = useDatos();
  const usuario = useUsuario();
  const [, refrescar] = useState(0);
  const ahora = Date.now();
  const yaVistos = vistos(usuario.id);
  const p: Procedimiento | undefined = procedimientos.find(
    (x) =>
      x.apoyoDe &&
      x.apoyoDe.unidadId !== unidadId &&
      esActivo(x.estado) &&
      ahora - Date.parse(x.creadoEn) < VIGENCIA_MS &&
      !yaVistos.has(x.id) &&
      !(x.unidades ?? []).some((u) => u.id === unidadId && u.estado !== "liberado"),
  );
  const [silenciado, setSilenciado] = useState(false);
  const inicio = useRef(Date.now());
  const distancia = p && desde ? distanciaMetros(desde, p.ubicacion) : null;

  useEffect(() => {
    if (!p) return;
    inicio.current = Date.now();
    setSilenciado(false);
    const alerta = { procedimientoId: p.id, titulo: `🚨 ${p.apoyoDe!.unidad} pide apoyo`, cuerpo: `${p.direccion}${distancia != null ? ` · a ${textoDistancia(distancia)}` : ""} · ${p.apoyoDe!.patrullero}`, lat: p.ubicacion.lat, lng: p.ubicacion.lng };
    if (document.visibilityState !== "visible") void mostrarAlertaSistema(alerta);
    const alSalir = () => document.visibilityState === "hidden" && void mostrarAlertaSistema(alerta);
    document.addEventListener("visibilitychange", alSalir);
    return () => document.removeEventListener("visibilitychange", alSalir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.id]);

  useEffect(() => {
    if (!p || silenciado) return;
    const sonar = () => {
      sonarTutGrave(3);
      vibrarApoyo();
    };
    sonar();
    const t = window.setInterval(() => {
      if (Date.now() - inicio.current > MAXIMO_MS) return window.clearInterval(t);
      sonar();
    }, REPETIR_MS);
    return () => window.clearInterval(t);
  }, [p?.id, silenciado]);

  if (!p) return null;

  function cerrar() {
    marcarVisto(usuario.id, p!.id);
    void cerrarAlertaSistema(p!.id);
    refrescar((n) => n + 1);
  }

  return (
    <div className="alerta alerta--apoyo" role="alertdialog" aria-modal="true" aria-labelledby="apoyo-titulo" aria-describedby="apoyo-dir">
      <header className="alerta__banda">
        <span className="alerta__pulso" aria-hidden="true" />
        <Icono nombre="sirena" tamano={22} />
        <span>Solicitud de apoyo · {hace(p.creadoEn)}</span>
        <button type="button" className="alerta__silencio" onClick={() => setSilenciado(true)} disabled={silenciado} aria-label="Silenciar la sirena">
          {silenciado ? "Silenciada" : "Silenciar"}
        </button>
      </header>
      <div className="alerta__cuerpo">
        <h1 id="apoyo-titulo">
          <Icono nombre="personas" tamano={30} /> {p.apoyoDe!.unidad} pide apoyo
        </h1>
        <p id="apoyo-dir" className="alerta__dir alerta__dir--grande">
          <Icono nombre="pin" /> {p.direccion}
          {distancia != null && <span className="alerta__distancia">a {textoDistancia(distancia)}</span>}
        </p>
        <p className="alerta__desc">
          {p.apoyoDe!.patrullero}
          {p.unidadVecinal != null ? ` · UV ${String(p.unidadVecinal).padStart(2, "0")}` : ""}
          {p.barrio ? ` · ${p.barrio.replace(/^Barrio /, "")}` : ""}
        </p>
        <div className="alerta__mapa">
          <Mapa procedimientos={[p]} enfocar={p.ubicacion} marcador={p.ubicacion} compacto marcas={desde ? [{ id: "yo", punto: desde, tipo: "personal", texto: "Yo", titulo: "Tu ubicación" }] : []} />
        </div>
        <div className="alerta__navegar">
          <a className="ui-boton ui-boton--secundario ui-boton--grande" href={`https://waze.com/ul?ll=${p.ubicacion.lat},${p.ubicacion.lng}&navigate=yes`} target="_blank" rel="noreferrer noopener">
            <Icono nombre="navegar" /> Waze
          </a>
          <a className="ui-boton ui-boton--secundario ui-boton--grande" href={`https://www.google.com/maps/dir/?api=1&destination=${p.ubicacion.lat},${p.ubicacion.lng}&travelmode=driving`} target="_blank" rel="noreferrer noopener">
            <Icono nombre="navegar" /> Google Maps
          </a>
        </div>
      </div>
      <footer className="alerta__pie">
        <Boton
          variante="peligro"
          grande
          bloque
          icono="navegar"
          onClick={() => {
            try {
              obtenerCliente().sumarseApoyo(p.id, unidadId, usuario);
              avisar("Vas en apoyo: la Central ya lo ve.");
              cerrar();
            } catch (e) {
              avisar(e instanceof Error ? e.message : "No se pudo sumar al apoyo");
            }
          }}
        >
          Voy en apoyo
        </Boton>
        <Boton grande bloque onClick={cerrar}>
          No puedo ir
        </Boton>
      </footer>
    </div>
  );
}
