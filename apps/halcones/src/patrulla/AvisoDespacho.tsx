import { useEffect, useRef, useState } from "react";
import { distanciaMetros, obtenerClave, obtenerCliente, unidadesActivas, type Procedimiento, type Punto, type UnidadAsignada } from "@plataforma/datos";
import { Mapa } from "@plataforma/mapa";
import { Boton, Icono, Semaforo, useUsuario } from "@plataforma/ui";
import { cerrarAlertaSistema, mostrarAlertaSistema, pedirPermisoAlertas } from "../appInstalable";
import { sonarSirena } from "../comun/sirena";

/** Sirena de alerta (despachos, apoyo, pruebas). */
export function sonarAlerta() {
  sonarSirena(3.5);
}

/** Pide permiso de notificaciones (al iniciar turno): así el aviso llega aunque la app esté en segundo plano. */
export function pedirPermisoNotificaciones() {
  void pedirPermisoAlertas();
}

const REPETIR_MS = 4000;
const MAXIMO_MS = 120_000;

function vibrar() {
  try {
    navigator.vibrate?.([600, 200, 600, 200, 1200]);
  } catch {
    /* sin vibración */
  }
}

function enlaceWaze(p: Punto) {
  return `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`;
}
function enlaceMaps(p: Punto) {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`;
}

/**
 * Aviso de despacho al estilo de las apps de bomberos: ocupa toda la pantalla, suena y vibra cada 4 segundos
 * hasta que el patrullero responde (máximo 2 minutos), muestra el punto en el mapa y la distancia, y abre
 * Waze o Google Maps. Si la app está en segundo plano, además llega como notificación del sistema.
 * La Central ve cuándo cada unidad confirmó el aviso.
 */
export function AvisoDespacho({
  procedimiento: p,
  unidad,
  desde,
  onVoyEnCamino,
  iniciarRechazo = false,
}: {
  procedimiento: Procedimiento;
  unidad: UnidadAsignada;
  /** Posición actual de la unidad (GPS o última conocida), para la distancia. */
  desde?: Punto | null;
  onVoyEnCamino: () => void;
  /** Se abrió desde «Rechazar» en la notificación: muestra de inmediato los motivos. */
  iniciarRechazo?: boolean;
}) {
  const [rechazando, setRechazando] = useState(iniciarRechazo);
  const [motivo, setMotivo] = useState("");
  const usuario = useUsuario();
  const clave = obtenerClave(p.claveNumero);
  const otras = unidadesActivas(p).filter((u) => u.id !== unidad.id);
  const [silenciado, setSilenciado] = useState(false);
  const inicio = useRef(Date.now());
  const distancia = desde ? distanciaMetros(desde, p.ubicacion) : null;
  const titulo = `${unidad.aCargo ? "Te despacharon" : "Apoyo"}: ${p.claveNumero} · ${clave?.nombre ?? ""}`;

  useEffect(() => {
    const alerta = { procedimientoId: p.id, titulo, cuerpo: `${p.direccion}${distancia != null ? ` · a ${textoDistancia(distancia)}` : ""}`, lat: p.ubicacion.lat, lng: p.ubicacion.lng };
    const avisar = () => {
      if (silenciado) return;
      sonarAlerta();
      vibrar();
    };
    avisar();
    if (document.visibilityState !== "visible") void mostrarAlertaSistema(alerta);
    const t = window.setInterval(() => {
      if (Date.now() - inicio.current > MAXIMO_MS) return window.clearInterval(t);
      avisar();
    }, REPETIR_MS);
    // Si el patrullero sale de la app con el aviso abierto, le llega la notificación del sistema.
    const alSalir = () => document.visibilityState === "hidden" && void mostrarAlertaSistema(alerta);
    document.addEventListener("visibilitychange", alSalir);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", alSalir);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id, unidad.id, silenciado]);

  function entendido(yVoy: boolean) {
    obtenerCliente().confirmarAviso(p.id, unidad.id, usuario);
    void cerrarAlertaSistema(p.id);
    if (yVoy) onVoyEnCamino();
  }

  return (
    <div className="alerta" role="alertdialog" aria-modal="true" aria-labelledby="alerta-titulo" aria-describedby="alerta-dir">
      <header className="alerta__banda">
        <span className="alerta__pulso" aria-hidden="true" />
        <Icono nombre="sirena" tamano={22} />
        <span>{unidad.aCargo ? "Te despacharon · vas a cargo" : "Te enviaron de apoyo"}</span>
        <button type="button" className="alerta__silencio" onClick={() => setSilenciado(true)} disabled={silenciado} aria-label="Silenciar la alerta">
          {silenciado ? "Silenciada" : "Silenciar"}
        </button>
      </header>
      <div className="alerta__cuerpo">
        <Semaforo claveNumero={p.claveNumero} />
        <h1 id="alerta-titulo">
          <span className="alerta__clave">{p.claveNumero}</span> {clave?.nombre}
        </h1>
        <p id="alerta-dir" className="alerta__dir">
          <Icono nombre="pin" /> {p.direccion}
          {distancia != null && <span className="alerta__distancia">a {textoDistancia(distancia)}</span>}
        </p>
        {p.descripcion && <p className="alerta__desc">{p.descripcion}</p>}
        {otras.length > 0 && (
          <p className="pequeno texto-2">
            También van: {otras.map((o) => `${o.nombre}${o.aCargo ? " (a cargo)" : ""}`).join(", ")}
          </p>
        )}
        <div className="alerta__mapa">
          <Mapa procedimientos={[p]} enfocar={p.ubicacion} marcador={p.ubicacion} compacto marcas={desde ? [{ id: "yo", punto: desde, tipo: "personal", texto: "Yo", titulo: "Tu ubicación" }] : []} />
        </div>
        <div className="alerta__navegar">
          <a className="ui-boton ui-boton--secundario ui-boton--grande" href={enlaceWaze(p.ubicacion)} target="_blank" rel="noreferrer noopener">
            <Icono nombre="navegar" /> Waze
          </a>
          <a className="ui-boton ui-boton--secundario ui-boton--grande" href={enlaceMaps(p.ubicacion)} target="_blank" rel="noreferrer noopener">
            <Icono nombre="navegar" /> Google Maps
          </a>
        </div>
      </div>
      <footer className="alerta__pie">
        <Boton variante="primario" grande bloque icono="check" onClick={() => entendido(true)}>
          Entendido · voy en camino
        </Boton>
        <Boton grande bloque onClick={() => entendido(false)}>
          Solo entendido
        </Boton>
        <Boton variante="peligro" grande bloque onClick={() => setRechazando(true)}>
          Rechazar
        </Boton>
      </footer>
      {rechazando && (
        <div className="alerta__rechazo" role="dialog" aria-modal="true" aria-labelledby="rechazo-titulo">
          <h2 id="rechazo-titulo">¿Por qué rechazas el despacho?</h2>
          <p className="pequeno texto-2">La Central lo ve de inmediato y asigna otra unidad.</p>
          <div className="alerta__motivos">
            {MOTIVOS_RECHAZO.map((m) => (
              <button key={m} type="button" className={`alerta__motivo${motivo === m ? " alerta__motivo--activo" : ""}`} onClick={() => setMotivo(m)}>
                {m}
              </button>
            ))}
          </div>
          <input className="ui-entrada" value={MOTIVOS_RECHAZO.includes(motivo) ? "" : motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Otro motivo" aria-label="Otro motivo" />
          <div className="alerta__rechazo-pie">
            <Boton grande onClick={() => setRechazando(false)}>Volver</Boton>
            <Boton
              variante="peligro"
              grande
              disabled={!motivo.trim()}
              onClick={() => {
                obtenerCliente().rechazarDespacho(p.id, unidad.id, motivo, usuario);
                void cerrarAlertaSistema(p.id);
              }}
            >
              Rechazar despacho
            </Boton>
          </div>
        </div>
      )}
    </div>
  );
}

const MOTIVOS_RECHAZO = ["Estoy en otro procedimiento", "Estoy muy lejos", "Problema con el móvil", "Sin combustible", "Colación / servicio"];

function textoDistancia(m: number) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
}
