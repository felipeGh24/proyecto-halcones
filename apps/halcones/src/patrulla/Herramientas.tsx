import { useEffect, useRef, useState } from "react";
import { direccionDe, hora, obtenerCliente, unidadVecinalDe, useDatos, type Mensaje, type Punto, type TipoReporte, type Usuario } from "@plataforma/datos";
import { avisar, Boton, Icono, Modal } from "@plataforma/ui";
import { sonarAlerta } from "./AvisoDespacho";
import { enviarOGuardar, type Pendiente } from "./colaEnvios";
import { posicionActual, type TurnoActual } from "./turnoActual";

/* ------------------------------------------------------------------ */
/* Conexión y envíos pendientes */
/* ------------------------------------------------------------------ */

export function BannerConexion({ conexion, pendientes }: { conexion: boolean; pendientes: Pendiente[] }) {
  const [ver, setVer] = useState(false);
  if (conexion && !pendientes.length) return null;
  return (
    <>
      <button type="button" className={`conexion${conexion ? " conexion--enviando" : ""}`} onClick={() => setVer(true)} aria-live="polite">
        <span className="conexion__punto" aria-hidden="true" />
        {conexion ? `Enviando ${pendientes.length} pendiente${pendientes.length === 1 ? "" : "s"}…` : `Sin señal${pendientes.length ? ` · ${pendientes.length} por enviar` : ""}. Todo queda guardado.`}
      </button>
      {ver && (
        <Modal titulo="Envíos pendientes" subtitulo="Se envían solos y en orden apenas vuelve la conexión." onCerrar={() => setVer(false)} pie={<Boton onClick={() => setVer(false)}>Cerrar</Boton>}>
          {pendientes.length ? (
            <ul className="pendientes-lista">
              {pendientes.map((p) => (
                <li key={p.id}>
                  <strong>{p.etiqueta}</strong>
                  <span className="pequeno texto-3">guardado a las {hora(p.creadoEn)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="texto-2">No hay nada pendiente.</p>
          )}
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Modo noche */
/* ------------------------------------------------------------------ */

export type PreferenciaNoche = "auto" | "siempre" | "nunca";

/** Noche automática de 20:00 a 07:00. */
export function temaNocheActivo(pref: PreferenciaNoche, hora = new Date().getHours()) {
  return pref === "siempre" || (pref === "auto" && (hora >= 20 || hora < 7));
}
const CLAVE_NOCHE = "plataforma.modo-noche.v1";

/** Tema oscuro: automático de 20:00 a 07:00, siempre o nunca. */
export function useModoNoche() {
  const [pref, setPref] = useState<PreferenciaNoche>(() => {
    try {
      return localStorage.getItem(CLAVE_NOCHE) === "siempre" ? "siempre" : "nunca";
    } catch {
      return "auto";
    }
  });
  const [ahora, setAhora] = useState(() => new Date().getHours());
  useEffect(() => {
    const t = window.setInterval(() => setAhora(new Date().getHours()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const activo = temaNocheActivo(pref, ahora);
  return {
    pref,
    activo,
    cambiar(p: PreferenciaNoche) {
      // Transición suave solo durante el cambio.
      const raiz = document.documentElement;
      raiz.classList.add("tema-cambiando");
      window.setTimeout(() => raiz.classList.remove("tema-cambiando"), 350);
      setPref(p);
      try {
        localStorage.setItem(CLAVE_NOCHE, p);
      } catch {
        /* sin almacenamiento */
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Batería: se informa a la Central al cambiar 5 puntos o al conectar/desconectar el cargador */
/* ------------------------------------------------------------------ */

interface BateriaNavegador {
  level: number;
  charging: boolean;
  addEventListener: (t: string, f: () => void) => void;
  removeEventListener: (t: string, f: () => void) => void;
}

export function useBateria(unidadId: string | null, por: Usuario) {
  const [nivel, setNivel] = useState<{ nivel: number; cargando: boolean } | null>(null);
  const quien = useRef(por);
  quien.current = por;
  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BateriaNavegador> };
    if (!unidadId || !nav.getBattery) return;
    let b: BateriaNavegador | null = null;
    let ultimo = -100;
    let ultimoCargando: boolean | null = null;
    const informar = () => {
      if (!b) return;
      const n = Math.round(b.level * 100);
      setNivel({ nivel: n, cargando: b.charging });
      if (Math.abs(n - ultimo) >= 5 || b.charging !== ultimoCargando) {
        ultimo = n;
        ultimoCargando = b.charging;
        obtenerCliente().reportarBateria(unidadId, n, b.charging, quien.current);
      }
    };
    void nav.getBattery().then((x) => {
      b = x;
      informar();
      x.addEventListener("levelchange", informar);
      x.addEventListener("chargingchange", informar);
    });
    return () => {
      b?.removeEventListener("levelchange", informar);
      b?.removeEventListener("chargingchange", informar);
    };
  }, [unidadId, por.id]);
  return nivel;
}

/* ------------------------------------------------------------------ */
/* Dictado por voz (Web Speech API, español de Chile) */
/* ------------------------------------------------------------------ */

type Reconocedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function crearReconocedor(): Reconocedor | null {
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

export const dictadoDisponible = () => typeof window !== "undefined" && !!((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);

/** Botón de micrófono: lo que se dicta se agrega al final del texto. */
export function BotonDictar({ onTexto }: { onTexto: (t: string) => void }) {
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState("");
  const rec = useRef<Reconocedor | null>(null);
  if (!dictadoDisponible()) return null;

  function alternar() {
    if (escuchando) {
      rec.current?.stop();
      return;
    }
    setError("");
    const r = crearReconocedor();
    if (!r) return;
    r.lang = "es-CL";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onTexto(e.results[i][0].transcript.trim());
    };
    r.onerror = (e) => setError(e.error === "not-allowed" ? "Permite el micrófono para dictar." : e.error === "no-speech" ? "No se escuchó nada." : "No se pudo dictar.");
    r.onend = () => setEscuchando(false);
    rec.current = r;
    r.start();
    setEscuchando(true);
  }

  return (
    <span className="dictar">
      <button type="button" className={`dictar__boton${escuchando ? " dictar__boton--activo" : ""}`} onClick={alternar} aria-pressed={escuchando}>
        <Icono nombre="microfono" tamano={18} /> {escuchando ? "Escuchando… toca para terminar" : "Dictar"}
      </button>
      {error && <span className="pequeno dictar__error">{error}</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Avisos de la Central a toda la flota */
/* ------------------------------------------------------------------ */

const CLAVE_VISTOS = "plataforma.avisos-vistos.v1";

export function useAvisosFlota(desde: string) {
  const { mensajes } = useDatos();
  const avisos = mensajes.filter((m) => m.procedimientoId === null && m.deCentral && m.en >= desde).sort((a, b) => b.en.localeCompare(a.en));
  const [vistos, setVistos] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_VISTOS) ?? "[]");
    } catch {
      return [];
    }
  });
  const nuevo = avisos.find((a) => !vistos.includes(a.id)) ?? null;
  return {
    avisos,
    nuevo,
    marcarVisto(id: string) {
      const l = [...vistos, id].slice(-200);
      setVistos(l);
      try {
        localStorage.setItem(CLAVE_VISTOS, JSON.stringify(l));
      } catch {
        /* sin almacenamiento */
      }
    },
  };
}

/** Aviso nuevo de la Central: suena si es urgente y queda arriba hasta tocar «Recibido». */
export function AvisoFlotaNuevo({ aviso, onVisto }: { aviso: Mensaje; onVisto: () => void }) {
  useEffect(() => {
    if (aviso.urgente) sonarAlerta();
    try {
      navigator.vibrate?.(aviso.urgente ? [400, 150, 400] : 200);
    } catch {
      /* sin vibración */
    }
  }, [aviso.id, aviso.urgente]);
  return (
    <div className={`aviso-flota${aviso.urgente ? " aviso-flota--urgente" : ""}`} role="alert">
      <span className="aviso-flota__de">
        <Icono nombre="megafono" tamano={16} /> {aviso.urgente ? "AVISO URGENTE DE LA CENTRAL" : "Aviso de la Central"} · {hora(aviso.en)}
      </span>
      <p className="aviso-flota__texto">{aviso.texto}</p>
      <Boton bloque onClick={onVisto}>
        Recibido
      </Boton>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Resumen del turno */
/* ------------------------------------------------------------------ */

export function ResumenTurno({ unidadId, usuarioId, desde, km }: { unidadId: string; usuarioId: string; desde: string; km?: number | null }) {
  const { procedimientos, reportes } = useDatos();
  const procs = procedimientos.filter((p) => p.creadoEn >= desde && (p.unidades ?? []).some((u) => u.id === unidadId));
  const finalizados = procs.filter((p) => p.estado === "finalizado").length;
  const reps = reportes.filter((r) => r.usuarioId === usuarioId && r.creadoEn >= desde).length;
  const horas = Math.max(0, (Date.now() - new Date(desde).getTime()) / 3_600_000);
  const conKm = km != null && km >= 0.1;
  return (
    <dl className="resumen-turno" aria-label="Resumen de tu turno" style={{ gridTemplateColumns: `repeat(${conKm ? 4 : 3}, minmax(0, 1fr))` }}>
      <div>
        <dt>En turno</dt>
        <dd>{horas < 1 ? `${Math.round(horas * 60)} min` : `${horas.toFixed(1).replace(".", ",")} h`}</dd>
      </div>
      <div>
        <dt title="Procedimientos finalizados de los recibidos">Atendidos</dt>
        <dd>
          {finalizados}
          <small>/{procs.length}</small>
        </dd>
      </div>
      <div>
        <dt>Reportes</dt>
        <dd>{reps}</dd>
      </div>
      {conKm && (
        <div>
          <dt>Recorrido</dt>
          <dd>
            {km!.toFixed(1).replace(".", ",")}
            <small> km</small>
          </dd>
        </div>
      )}
    </dl>
  );
}

/** Distancia recorrida según el GPS del turno (suma de tramos del recorrido). */
export function kmRecorridos(puntos: Punto[] | undefined, distancia: (a: Punto, b: Punto) => number): number | null {
  if (!puntos || puntos.length < 2) return null;
  let m = 0;
  for (let i = 1; i < puntos.length; i++) m += distancia(puntos[i - 1], puntos[i]);
  return m / 1000;
}

/* ------------------------------------------------------------------ */
/* Reporte rápido: «sin novedad» en 3 toques, con la dirección del GPS */
/* ------------------------------------------------------------------ */


export function ReporteRapido({ turno, por, onCerrar }: { turno: TurnoActual; por: Usuario; onCerrar: () => void }) {
  const [tipo, setTipo] = useState<TipoReporte>(turno.puesto?.modalidad === "punto_fijo" ? "punto_estatico" : "patrullaje_preventivo");
  const [lugar, setLugar] = useState<{ punto: Punto | null; direccion: string }>({ punto: null, direccion: "" });
  const [buscando, setBuscando] = useState(true);
  const [texto, setTexto] = useState("SIN NOVEDAD A LA HORA");

  useEffect(() => {
    let vivo = true;
    void posicionActual().then(async (p) => {
      const punto = p ?? turno.movil?.posicion ?? turno.puesto?.ubicacion ?? null;
      const dir = punto ? ((await direccionDe(punto)) ?? "") : "";
      if (vivo) {
        setLugar({ punto, direccion: dir || turno.puesto?.lugar || "" });
        setBuscando(false);
      }
    });
    return () => {
      vivo = false;
    };
  }, [turno]);

  function enviar() {
    const r = enviarOGuardar(
      { tipo: "reporte", datos: { tipo, halcon: turno.halcon, unidad: turno.unidad, patrullero: turno.patrullero, direccion: lugar.direccion, ubicacion: lugar.punto, procedimientoId: null, observaciones: texto, adjuntos: [] } },
      por,
      `Reporte rápido · ${lugar.direccion}`,
    );
    avisar(r.enviado ? "Reporte enviado a la Central" : "Sin señal: el reporte quedó guardado y se enviará solo");
    onCerrar();
  }

  const uv = lugar.punto ? unidadVecinalDe(lugar.punto) : null;
  return (
    <Modal
      titulo="Reporte rápido"
      subtitulo="Con tu ubicación actual. Para fotos u observaciones largas usa el reporte con detalle."
      onCerrar={onCerrar}
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" icono="enviar" disabled={buscando || lugar.direccion.trim().length < 3} onClick={enviar}>
            Enviar
          </Boton>
        </>
      }
    >
      <div className="form-patrulla">
        <div className="rapido__tipos" role="radiogroup" aria-label="Tipo de reporte">
          {(["patrullaje_preventivo", "punto_estatico"] as TipoReporte[]).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tipo === t} className="rapido__tipo" onClick={() => setTipo(t)}>
              {t === "patrullaje_preventivo" ? "Patrullaje preventivo" : "Punto estático"}
            </button>
          ))}
        </div>
        <label className="ui-campo">
          <span className="ui-campo__etiqueta">Dirección</span>
          <input className="ui-entrada" value={buscando ? "Buscando tu ubicación…" : lugar.direccion} disabled={buscando} onChange={(e) => setLugar({ ...lugar, direccion: e.target.value })} />
          {uv && (
            <span className="ui-campo__ayuda">
              UV {String(uv.uv).padStart(2, "0")} · {uv.barrio}
            </span>
          )}
        </label>
        <label className="ui-campo">
          <span className="ui-campo__etiqueta">Observaciones</span>
          <textarea className="ui-entrada" rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <BotonDictar onTexto={(t) => setTexto((x) => (x && x !== "SIN NOVEDAD A LA HORA" ? `${x} ${t}` : t))} />
        </label>
      </div>
    </Modal>
  );
}
