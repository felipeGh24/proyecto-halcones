import { obtenerClave } from "./claves";
import { distanciaMetros, UNIDADES_VECINALES } from "./geo";
import type { Procedimiento, Punto, Reporte } from "./tipos";

/**
 * Inteligencia heurística (explicable) sobre los hechos de la operación y de la Planilla central:
 *  · pronosticoSemana: dónde y en qué turno es más probable un hecho los próximos 7 días, con su precisión medida
 *    contra la semana pasada (se pronostica con lo que se sabía hace 7 días y se compara con lo que pasó).
 *  · explicarAlza: qué tipos de hecho explican el alza de una unidad vecinal.
 *  · evaluarPuntosFijos: hechos cerca de cada punto fijo los días con servicio frente a los días sin servicio.
 * Todo con reglas simples que se pueden revisar; orienta la decisión, no la reemplaza.
 */

const DIA = 86400000;
export const TURNOS_PRONOSTICO = ["PRIMER TURNO", "SEGUNDO TURNO", "TERCER TURNO"] as const;
export type TurnoPronostico = (typeof TURNOS_PRONOSTICO)[number];
export const HORARIO_TURNO_PRONOSTICO: Record<TurnoPronostico, string> = { "PRIMER TURNO": "07–14", "SEGUNDO TURNO": "14–22", "TERCER TURNO": "22–07" };

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
function partes(t: number) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { h: Number(p.hour), dia: `${p.year}-${p.month}-${p.day}` };
}
export function turnoDeHora(h: number): TurnoPronostico {
  return h >= 7 && h < 14 ? "PRIMER TURNO" : h >= 14 && h < 22 ? "SEGUNDO TURNO" : "TERCER TURNO";
}

/** Hechos útiles para el análisis: no cancelados ni duplicados, con unidad vecinal. */
function hechos(procs: Procedimiento[]) {
  return procs.filter((p) => p.estado !== "cancelado" && !p.duplicadoDe);
}

export interface CeldaPronostico {
  uv: number;
  barrio: string | null;
  turno: TurnoPronostico;
  /** Hechos esperados en los próximos 7 días en esa UV y turno. */
  esperado: number;
  /** Probabilidad de al menos un hecho (Poisson). */
  probabilidad: number;
  /** Lo más frecuente ahí en ese turno (últimas 12 semanas). */
  tipos: string[];
  /** Punto medio de los hechos de esa UV (para ubicarla en el mapa). */
  centro: Punto | null;
}

export interface Pronostico {
  celdas: CeldaPronostico[];
  /** Precisión medida: pronóstico hecho hace 7 días frente a lo que pasó después. */
  precision: { previstas: number; conHechos: number; capturados: number; totalSemana: number; partTerritorio: number } | null;
}

function calcular(procs: Procedimiento[], T: number): CeldaPronostico[] {
  const semanas = 12;
  const desde = T - semanas * 7 * DIA;
  const lista = hechos(procs).filter((p) => p.unidadVecinal != null && Date.parse(p.creadoEn) >= desde && Date.parse(p.creadoEn) < T);
  if (!lista.length) return [];
  const porUV = new Map<number, { pesos: number[]; turnos: Record<TurnoPronostico, number>; n: number; barrio: string | null; tipos: Record<TurnoPronostico, Map<string, number>>; lat: number; lng: number }>();
  const global: Record<TurnoPronostico, number> = { "PRIMER TURNO": 0, "SEGUNDO TURNO": 0, "TERCER TURNO": 0 };
  for (const p of lista) {
    const t = Date.parse(p.creadoEn);
    const k = Math.min(semanas - 1, Math.floor((T - t) / (7 * DIA)));
    const tu = turnoDeHora(partes(t).h);
    const e =
      porUV.get(p.unidadVecinal!) ??
      { pesos: Array(semanas).fill(0), turnos: { "PRIMER TURNO": 0, "SEGUNDO TURNO": 0, "TERCER TURNO": 0 }, n: 0, barrio: p.barrio, tipos: { "PRIMER TURNO": new Map(), "SEGUNDO TURNO": new Map(), "TERCER TURNO": new Map() }, lat: 0, lng: 0 };
    e.pesos[k]++;
    e.turnos[tu]++;
    e.n++;
    e.lat += p.ubicacion.lat;
    e.lng += p.ubicacion.lng;
    const nombre = obtenerClave(p.claveNumero)?.nombre ?? "";
    if (nombre) e.tipos[tu].set(nombre, (e.tipos[tu].get(nombre) ?? 0) + 1);
    global[tu]++;
    porUV.set(p.unidadVecinal!, e);
  }
  const totalGlobal = lista.length;
  const nUV = Math.max(1, UNIDADES_VECINALES.features.length);
  const mediaUV = totalGlobal / semanas / nUV;
  const out: CeldaPronostico[] = [];
  for (const [uv, e] of porUV) {
    // Semanas recientes pesan más (vida media de 4 semanas); con pocos datos se acerca al promedio de la comuna.
    let suma = 0;
    let w = 0;
    e.pesos.forEach((c, k) => {
      const peso = Math.pow(0.5, k / 4);
      suma += peso * c;
      w += peso;
    });
    const alfa = 1;
    const semanal = (suma + alfa * mediaUV) / (w + alfa);
    for (const tu of TURNOS_PRONOSTICO) {
      const beta = 5;
      const parte = (e.turnos[tu] + (beta * global[tu]) / totalGlobal) / (e.n + beta);
      const esperado = semanal * parte;
      out.push({
        uv,
        barrio: e.barrio,
        turno: tu,
        esperado,
        probabilidad: 1 - Math.exp(-esperado),
        tipos: [...e.tipos[tu].entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n),
        centro: e.n ? { lat: e.lat / e.n, lng: e.lng / e.n } : null,
      });
    }
  }
  return out.sort((a, b) => b.esperado - a.esperado);
}

/** Pronóstico de los próximos 7 días por unidad vecinal y turno, con su precisión de la semana pasada. */
export function pronosticoSemana(procs: Procedimiento[], ahora = Date.now(), top = 12): Pronostico {
  const celdas = calcular(procs, ahora);
  // Prueba honesta: con lo que se sabía hace 7 días, ¿las zonas previstas tuvieron hechos?
  const antes = calcular(procs, ahora - 7 * DIA).slice(0, top);
  let precision: Pronostico["precision"] = null;
  if (antes.length) {
    const semana = hechos(procs).filter((p) => p.unidadVecinal != null && Date.parse(p.creadoEn) >= ahora - 7 * DIA && Date.parse(p.creadoEn) < ahora);
    if (semana.length) {
      const cuenta = new Map<string, number>();
      for (const p of semana) {
        const k = `${p.unidadVecinal}|${turnoDeHora(partes(Date.parse(p.creadoEn)).h)}`;
        cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
      }
      const ks = antes.map((c) => `${c.uv}|${c.turno}`);
      precision = {
        previstas: antes.length,
        conHechos: ks.filter((k) => (cuenta.get(k) ?? 0) > 0).length,
        capturados: ks.reduce((n, k) => n + (cuenta.get(k) ?? 0), 0),
        totalSemana: semana.length,
        partTerritorio: antes.length / (Math.max(1, UNIDADES_VECINALES.features.length) * 3),
      };
    }
  }
  return { celdas: celdas.slice(0, top), precision };
}

export interface ExplicacionAlza {
  tipo: string;
  ahora: number;
  habitual: number;
}

/** Qué tipos explican un alza: hechos de los últimos 14 días frente a lo habitual (las 4 semanas anteriores, llevado a 14 días). */
export function explicarAlza(procsUV: Procedimiento[], ahora = Date.now(), n = 3): ExplicacionAlza[] {
  const rec = new Map<string, number>();
  const prev = new Map<string, number>();
  for (const p of hechos(procsUV)) {
    const t = Date.parse(p.creadoEn);
    const nombre = obtenerClave(p.claveNumero)?.nombre;
    if (!nombre) continue;
    if (t >= ahora - 14 * DIA && t < ahora) rec.set(nombre, (rec.get(nombre) ?? 0) + 1);
    else if (t >= ahora - 42 * DIA && t < ahora - 14 * DIA) prev.set(nombre, (prev.get(nombre) ?? 0) + 1);
  }
  return [...rec.entries()]
    .map(([tipo, a]) => ({ tipo, ahora: a, habitual: (prev.get(tipo) ?? 0) / 2 }))
    .filter((x) => x.ahora - x.habitual >= 1)
    .sort((a, b) => b.ahora - b.habitual - (a.ahora - a.habitual))
    .slice(0, n);
}

export interface EvaluacionPuntoFijo {
  punto: string;
  ubicacion: Punto;
  uv: number | null;
  barrio: string | null;
  diasCon: number;
  diasSin: number;
  /** Hechos con novedad a menos de `metros` por día, con y sin servicio. */
  tasaCon: number;
  tasaSin: number;
  /** (con − sin) / sin; negativo = menos hechos los días con punto fijo. */
  cambio: number | null;
  hechos: number;
}

const normalizar = (t: string) =>
  t
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^\s*(AVENIDA|AV\.?)\s+/, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();

/**
 * ¿Funcionan los puntos fijos? Para cada punto con servicios de la planilla (PUNTO ESTÁTICO, ubicación exacta),
 * compara los hechos con novedad a menos de 250 m los días en que hubo servicio y los días en que no (últimos 180 días).
 * Es una comparación, no una prueba de causa: un punto se pone donde ya hay problemas.
 */
export function evaluarPuntosFijos(reportes: Reporte[], procs: Procedimiento[], ahora = Date.now(), { metros = 250, dias = 180, minDias = 10 } = {}): EvaluacionPuntoFijo[] {
  const desde = ahora - dias * DIA;
  const servicios = reportes.filter(
    (r) => r.origen === "planilla" && (r.clasificacion?.tipoReporte ?? "").toUpperCase().startsWith("PUNTO EST") && r.ubicacion && !r.ubicacionAproximada && Date.parse(r.creadoEn) >= desde && Date.parse(r.creadoEn) < ahora,
  );
  const puntos = new Map<string, { ubicacion: Punto; dias: Set<string>; uv: number | null; barrio: string | null; nombre: string }>();
  for (const r of servicios) {
    const k = normalizar(r.direccion || "");
    if (!k) continue;
    const e = puntos.get(k) ?? { ubicacion: r.ubicacion!, dias: new Set<string>(), uv: r.unidadVecinal, barrio: r.barrio, nombre: r.direccion };
    e.dias.add(partes(Date.parse(r.creadoEn)).dia);
    puntos.set(k, e);
  }
  const lista = hechos(procs).filter((p) => !p.ubicacionAproximada && Date.parse(p.creadoEn) >= desde && Date.parse(p.creadoEn) < ahora);
  // Días con datos: desde el primer registro del periodo.
  const primero = Math.max(desde, Math.min(...lista.map((p) => Date.parse(p.creadoEn)), ...servicios.map((r) => Date.parse(r.creadoEn))));
  const totalDias = Math.max(1, Math.round((ahora - primero) / DIA));
  const out: EvaluacionPuntoFijo[] = [];
  for (const e of puntos.values()) {
    const diasCon = e.dias.size;
    const diasSin = totalDias - diasCon;
    if (diasCon < minDias || diasSin < minDias) continue;
    let con = 0;
    let sin = 0;
    for (const p of lista) {
      if (distanciaMetros(p.ubicacion, e.ubicacion) > metros) continue;
      if (e.dias.has(partes(Date.parse(p.creadoEn)).dia)) con++;
      else sin++;
    }
    if (con + sin < 3) continue;
    const tasaCon = con / diasCon;
    const tasaSin = sin / diasSin;
    out.push({ punto: e.nombre, ubicacion: e.ubicacion, uv: e.uv, barrio: e.barrio, diasCon, diasSin, tasaCon, tasaSin, cambio: tasaSin > 0 ? (tasaCon - tasaSin) / tasaSin : null, hechos: con + sin });
  }
  return out.sort((a, b) => b.diasCon - a.diasCon);
}
