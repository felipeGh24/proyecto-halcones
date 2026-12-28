import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bonito, mensajeDeError, type FichaRegistro, type PuntoPlanilla } from "@plataforma/datos";

const fmtFecha = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", weekday: "short", day: "numeric", month: "short", year: "numeric" });
const fmtHora = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fmtCorta = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "2-digit" });

const nombreBarrio = (b: string | null | undefined) => (b ? b.replace(/^Barrio /, "").replace(/_/g, " ") : "");
const texto = (v: string | null | undefined) => (v ? bonito(v.replace(/_/g, " ")) : "");

/**
 * Ficha de un punto del mapa: se abre al tocar un registro. Fecha y hora, tipo, estado, dirección, UV, descripción
 * y lo que pasó antes en el mismo lugar (se puede abrir cada uno). Va dentro del contenedor del mapa.
 */
export function FichaPunto({ ficha, cargando, error, onCerrar, onAbrir }: { ficha: FichaRegistro | null; cargando: boolean; error: string | null; onCerrar: () => void; onAbrir: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [ficha?.id]);
  if (!ficha && !cargando && !error) return null;
  const t = ficha ? new Date(ficha.en) : null;
  const conNovedad = (v: string | null) => !!v && v.trim().toUpperCase() !== "SIN NOVEDAD";
  return (
    <div className="ficha-punto" role="dialog" aria-label="Ficha del punto" tabIndex={-1} ref={ref} onKeyDown={(e) => e.key === "Escape" && onCerrar()}>
      <div className="ficha-punto__cabeza">
        <div>
          <span className="ficha-punto__origen">{ficha?.titulo ?? "Cargando…"}</span>
          <strong className="ficha-punto__tipo">{cargando ? "Cargando la ficha…" : ficha ? texto(ficha.tipo) || "Sin tipo" : "No se pudo abrir"}</strong>
        </div>
        <button type="button" className="ficha-punto__cerrar" onClick={onCerrar} aria-label="Cerrar la ficha">
          ×
        </button>
      </div>
      {error && <p className="ficha-punto__error">{error}</p>}
      {ficha && t && (
        <>
          <dl className="ficha-punto__datos">
            <div>
              <dt>Fecha</dt>
              <dd>
                {fmtFecha.format(t)} · {fmtHora.format(t)}
                {ficha.horaTermino ? ` a ${ficha.horaTermino.includes("T") ? fmtHora.format(new Date(ficha.horaTermino)) : ficha.horaTermino}` : ""}
              </dd>
            </div>
            <div>
              <dt>Dirección</dt>
              <dd>
                {ficha.direccion || "—"}
                {ficha.aproximada && <span className="ficha-punto__marca"> ubicación aproximada</span>}
              </dd>
            </div>
            {(ficha.barrio || ficha.uv != null) && (
              <div>
                <dt>Sector</dt>
                <dd>
                  {nombreBarrio(ficha.barrio)}
                  {ficha.uv != null ? ` · UV ${ficha.uv}` : ""}
                  {ficha.lugar ? ` · ${texto(ficha.lugar)}` : ""}
                </dd>
              </div>
            )}
            {(ficha.tipoReporte || ficha.tipoIngreso) && (
              <div>
                <dt>Reporte</dt>
                <dd>{[texto(ficha.tipoReporte), texto(ficha.tipoIngreso)].filter(Boolean).join(" · ")}</dd>
              </div>
            )}
            {(ficha.estado || ficha.turno) && (
              <div>
                <dt>Estado</dt>
                <dd>{[texto(ficha.estado), texto(ficha.turno)].filter(Boolean).join(" · ")}</dd>
              </div>
            )}
            {ficha.halcon && (
              <div>
                <dt>Halcón</dt>
                <dd>{bonito(ficha.halcon)}</dd>
              </div>
            )}
          </dl>
          {ficha.descripcion && (
            <div className="ficha-punto__descripcion">
              <span className="ficha-punto__subtitulo">Descripción</span>
              <p>{ficha.descripcion}</p>
            </div>
          )}
          <div className="ficha-punto__antes">
            <span className="ficha-punto__subtitulo">
              {ficha.anteriores.length ? `En el mismo lugar: ${ficha.anteriores.length}${ficha.anteriores.length === 15 ? " o más" : ""} registros en 2 años` : "Sin otros registros en el mismo lugar (2 años)"}
            </span>
            {ficha.anteriores.length > 0 && (
              <ul>
                {ficha.anteriores.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => onAbrir(a.id)} className={conNovedad(a.tipo) ? "ficha-punto__novedad" : ""}>
                      <span>{fmtCorta.format(new Date(a.en))}</span>
                      <span>{texto(a.tipo) || texto(a.tipoReporte) || "—"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {ficha.ubicacion && (
            <a className="ficha-punto__enlace" href={`https://www.google.com/maps/search/?api=1&query=${ficha.ubicacion.lat},${ficha.ubicacion.lng}`} target="_blank" rel="noreferrer">
              Abrir en Google Maps
            </a>
          )}
        </>
      )}
    </div>
  );
}

/** Estado de la ficha para una página: `abrir(id)` al tocar un punto; `panel` va dentro del contenedor del mapa. */
export function useFichaPunto(cargar: (id: string) => Promise<FichaRegistro | null>) {
  const [id, setId] = useState<string | null>(null);
  const [ficha, setFicha] = useState<FichaRegistro | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cargarRef = useRef(cargar);
  cargarRef.current = cargar;
  const turno = useRef(0);
  const abrir = useCallback((nuevo: string) => {
    const n = ++turno.current;
    setId(nuevo);
    setCargando(true);
    setError(null);
    cargarRef
      .current(nuevo)
      .then((f) => {
        if (n !== turno.current) return;
        setFicha(f);
        if (!f) setError("Este registro ya no está en el archivo.");
      })
      .catch((e) => n === turno.current && setError(mensajeDeError(e)))
      .finally(() => n === turno.current && setCargando(false));
  }, []);
  const cerrar = useCallback(() => {
    turno.current++;
    setId(null);
    setFicha(null);
    setError(null);
    setCargando(false);
  }, []);
  const panel = id ? <FichaPunto ficha={ficha} cargando={cargando} error={error} onCerrar={cerrar} onAbrir={abrir} /> : null;
  return { id, abrir, cerrar, panel };
}

/* ---------- Avance en el tiempo ---------- */

const DIA = 86400000;
export type VentanaReproduccion = 1 | 7 | 30 | "acumulado";

/**
 * Reproduce los registros en el tiempo, como una película: un cursor recorre el periodo día a día y el mapa muestra
 * solo lo de la ventana elegida (ese día, los 7 o 30 días anteriores, o todo lo acumulado hasta ese día).
 * Mientras no se activa, devuelve los puntos tal cual.
 */
export function useReproduccion(puntos: PuntoPlanilla[]) {
  const [activo, setActivo] = useState(false);
  const [jugando, setJugando] = useState(false);
  const [ventana, setVentana] = useState<VentanaReproduccion>(7);
  const [velocidad, setVelocidad] = useState(1);
  const rango = useMemo(() => {
    if (!puntos.length) return null;
    let min = Infinity;
    let max = -Infinity;
    for (const p of puntos) {
      if (p.t < min) min = p.t;
      if (p.t > max) max = p.t;
    }
    const ini = Math.floor(min / DIA) * DIA;
    return { ini, fin: Math.ceil(max / DIA) * DIA, dias: Math.max(1, Math.ceil((max - ini) / DIA)) };
  }, [puntos]);
  const [dia, setDia] = useState(0);
  useEffect(() => {
    if (!jugando || !rango) return;
    const h = setInterval(() => {
      setDia((d) => {
        if (d >= rango.dias) {
          setJugando(false);
          return d;
        }
        return d + 1;
      });
    }, 450 / velocidad);
    return () => clearInterval(h);
  }, [jugando, rango, velocidad]);
  useEffect(() => {
    if (rango && dia > rango.dias) setDia(rango.dias);
  }, [rango, dia]);

  const visibles = useMemo(() => {
    if (!activo || !rango) return puntos;
    const hasta = rango.ini + (dia + 1) * DIA;
    const desde = ventana === "acumulado" ? -Infinity : hasta - ventana * DIA;
    return puntos.filter((p) => p.t >= desde && p.t < hasta);
  }, [activo, rango, dia, ventana, puntos]);

  const fecha = rango ? new Date(rango.ini + dia * DIA + DIA / 2) : null;
  const control = (
    <div className={`reproductor${activo ? " reproductor--activo" : ""}`} role="group" aria-label="Avance en el tiempo">
      {!activo ? (
        <button type="button" className="reproductor__abrir" disabled={!rango} onClick={() => (setActivo(true), setDia(0), setJugando(true))}>
          ▶ Ver el avance en el tiempo
        </button>
      ) : (
        <>
          <button type="button" className="reproductor__boton" onClick={() => (rango && dia >= rango.dias ? (setDia(0), setJugando(true)) : setJugando(!jugando))} aria-label={jugando ? "Pausar" : "Reproducir"}>
            {jugando ? "❚❚" : "▶"}
          </button>
          <div className="reproductor__linea">
            <input
              type="range"
              min={0}
              max={rango?.dias ?? 0}
              value={dia}
              onChange={(e) => (setJugando(false), setDia(Number(e.target.value)))}
              aria-label="Día"
            />
            <span className="reproductor__fecha">
              {fecha ? fmtFecha.format(fecha) : ""} · {visibles.length} registros
            </span>
          </div>
          <select className="ui-entrada reproductor__sel" value={String(ventana)} onChange={(e) => setVentana(e.target.value === "acumulado" ? "acumulado" : (Number(e.target.value) as 1 | 7 | 30))} aria-label="Qué se muestra">
            <option value="1">Solo ese día</option>
            <option value="7">Últimos 7 días</option>
            <option value="30">Últimos 30 días</option>
            <option value="acumulado">Acumulado</option>
          </select>
          <select className="ui-entrada reproductor__sel" value={velocidad} onChange={(e) => setVelocidad(Number(e.target.value))} aria-label="Velocidad">
            <option value={0.5}>Lento</option>
            <option value={1}>Normal</option>
            <option value={3}>Rápido</option>
          </select>
          <button type="button" className="reproductor__cerrar" onClick={() => (setActivo(false), setJugando(false))}>
            Ver todo
          </button>
        </>
      )}
    </div>
  );
  return { visibles, control, activo };
}

/* ---------- Ruta sugerida ---------- */

/** Orden de visita de los puntos: parte del primero y va siempre al más cercano que falta (vecino más próximo). */
export function ordenarRuta<T extends { punto: { lat: number; lng: number } }>(puntos: T[]): T[] {
  if (puntos.length < 3) return puntos.slice();
  const resto = puntos.slice(1);
  const out = [puntos[0]];
  const d = (a: T, b: T) => Math.hypot((a.punto.lat - b.punto.lat) * 111000, (a.punto.lng - b.punto.lng) * 93000);
  while (resto.length) {
    const ult = out[out.length - 1];
    let k = 0;
    for (let i = 1; i < resto.length; i++) if (d(ult, resto[i]) < d(ult, resto[k])) k = i;
    out.push(resto.splice(k, 1)[0]);
  }
  return out;
}

/** Enlace de Google Maps con la ruta (hasta 10 puntos: origen, paradas y destino). */
export function enlaceRutaGoogle(puntos: { lat: number; lng: number }[]): string {
  const p = puntos.slice(0, 10).map((x) => `${x.lat.toFixed(5)},${x.lng.toFixed(5)}`);
  if (p.length < 2) return "";
  const [origen, ...resto] = p;
  const destino = resto.pop()!;
  const paradas = resto.length ? `&waypoints=${encodeURIComponent(resto.join("|"))}` : "";
  return `https://www.google.com/maps/dir/?api=1&origin=${origen}&destination=${destino}${paradas}&travelmode=driving`;
}
