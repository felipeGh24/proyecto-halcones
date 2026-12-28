import { distanciaMetros } from "./geo";
import { MODO_SERVIDOR, exigirServidor } from "./servidor";
import { obtenerClave } from "./claves";
import { claveRadialDeTipo } from "./planilla-filas";
import type { Prioridad, Procedimiento, Punto, Reporte } from "./tipos";

/** Un registro de la Planilla central reducido a lo que necesitan los mapas (sin textos ni nombres). */
export interface PuntoPlanilla {
  /** Id del registro (planilla) o «proc:<id>» (procedimiento de la operación): abre su ficha al tocar el punto. */
  id?: string;
  t: number;
  ubicacion: Punto;
  uv: number | null;
  barrio: string | null;
  tipo: string | null;
  estado: string | null;
  /** false para «SIN NOVEDAD» (patrullajes y puntos estáticos). */
  novedad: boolean;
  /** MADRUGADA (0–6), MAÑANA (6–12), TARDE (12–20) o NOCHE (20–24), hora de Chile. */
  rango: RangoHorario;
  /** Prioridad ya conocida (procedimientos de la operación); si falta, se deduce del tipo. */
  prioridad?: Prioridad;
  /** Tipo de reporte de la planilla (patrullaje, punto estático, requerimiento 1425…). */
  tipoReporte?: string | null;
}

export type RangoHorario = "MADRUGADA" | "MAÑANA" | "TARDE" | "NOCHE";
const fmtHora = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", hourCycle: "h23" });
function rangoDe(t: number): RangoHorario {
  const h = Number(fmtHora.format(new Date(t)));
  return h < 6 ? "MADRUGADA" : h < 12 ? "MAÑANA" : h < 20 ? "TARDE" : "NOCHE";
}

/** Filtros de los mapas de calor (Mapa en vivo, Histórico, Central). */
export interface FiltroCalor {
  dias: number;
  tipo: string;
  rango: RangoHorario | "todos";
  estado: string;
  soloNovedad: boolean;
  /** Mostrar cada registro como un punto sobre las zonas de calor. */
  puntos: boolean;
  /** Los hechos graves pesan más en las zonas de calor (crítico ×3, alto ×2, medio ×1,3, bajo ×1). */
  gravedad: boolean;
  /** Tamaño de las zonas: amplias (sectores), normal o detalle (cuadra a cuadra). */
  radio: RadioCalor;
  /** Solo un barrio («todos» o vacío = todos). */
  barrio?: string;
  /** Solo una unidad vecinal (null = todas). */
  uv?: number | null;
  /** Solo un tipo de reporte de la planilla («todos» o vacío = todos). */
  tipoReporte?: string;
}
export type RadioCalor = "amplio" | "normal" | "detalle";
export const FILTRO_CALOR_INICIAL: FiltroCalor = { dias: 365, tipo: "todos", rango: "todos", estado: "todos", soloNovedad: true, puntos: true, gravedad: true, radio: "normal" };

/** Un registro listo para el mapa de calor: dónde, qué decir al pasar el mouse, cuánto pesa y de qué color va su punto. */
export interface PuntoCalor {
  id?: string;
  ubicacion: Punto;
  etiqueta?: string;
  peso?: number;
  tono?: Prioridad | "sin";
}

const PESO: Record<Prioridad, number> = { critica: 3, alta: 2, media: 1.3, baja: 1 };

/** Prioridad del tipo de hecho (por la clave radial más parecida). «SIN NOVEDAD» no tiene. */
export function prioridadDeTipo(tipo: string | null | undefined): Prioridad | null {
  if (!esNovedad(tipo)) return null;
  return obtenerClave(claveRadialDeTipo(tipo ?? ""))?.prioridad ?? "media";
}

/** Registros de la planilla (o de la operación) para el componente Mapa, con peso por gravedad. */
export function calorDe(puntos: PuntoPlanilla[], gravedad = true): PuntoCalor[] {
  return puntos.map((p) => {
    const pr = p.prioridad ?? prioridadDeTipo(p.tipo);
    return { id: p.id, ubicacion: p.ubicacion, etiqueta: etiquetaPunto(p), peso: gravedad ? (pr ? PESO[pr] : 0.4) : 1, tono: pr ?? "sin" };
  });
}

/** Procedimientos para el mapa de calor, con folio y tipo al pasar el mouse y peso por su prioridad. */
export function calorDeProcedimientos(ps: Procedimiento[], gravedad = true): PuntoCalor[] {
  return ps
    .filter((p) => p.ubicacion)
    .map((p) => {
      const c = obtenerClave(p.claveNumero);
      const pr = c?.prioridad ?? "media";
      return { id: `proc:${p.id}`, ubicacion: p.ubicacion, etiqueta: `${p.folio} · ${c?.nombre ?? ""}`, peso: gravedad ? PESO[pr] : 1, tono: pr };
    });
}

/** Procedimientos de la operación (no los traídos de la planilla) como registros del mapa de calor. */
export function puntosDeProcedimientos(ps: Procedimiento[]): PuntoPlanilla[] {
  return ps
    .filter((p) => p.origen !== "planilla" && p.ubicacion)
    .map((p) => {
      const t = Date.parse(p.creadoEn);
      return {
        id: `proc:${p.id}`,
        t,
        ubicacion: p.ubicacion,
        uv: p.unidadVecinal,
        barrio: p.barrio,
        tipo: obtenerClave(p.claveNumero)?.nombre ?? null,
        estado: p.clasificacion?.estado ?? null,
        novedad: true,
        rango: rangoDe(t),
        prioridad: obtenerClave(p.claveNumero)?.prioridad ?? "media",
      };
    });
}

/** Un foco: la zona de ~200 m con más registros (ponderados por gravedad). */
export interface FocoCalor {
  punto: Punto;
  n: number;
  peso: number;
  tipo: string | null;
  uv: number | null;
  barrio: string | null;
}

/**
 * Los focos del mapa de calor: se agrupan los registros en celdas de ~`metros` y se toman las más cargadas,
 * sin repetir celdas vecinas (cada foco queda a más de 1,5 celdas del anterior).
 */
export function focosCalor(puntos: PuntoPlanilla[], { metros = 200, max = 8, gravedad = true } = {}): FocoCalor[] {
  const dLat = metros / 111000;
  const dLng = metros / 93000;
  const celdas = new Map<string, { lat: number; lng: number; n: number; peso: number; tipos: Map<string, number>; uvs: Map<number, number>; barrios: Map<string, number> }>();
  for (const p of puntos) {
    const k = `${Math.floor(p.ubicacion.lat / dLat)}:${Math.floor(p.ubicacion.lng / dLng)}`;
    const c = celdas.get(k) ?? { lat: 0, lng: 0, n: 0, peso: 0, tipos: new Map(), uvs: new Map(), barrios: new Map() };
    const pr = p.prioridad ?? prioridadDeTipo(p.tipo);
    c.n++;
    c.peso += gravedad ? (pr ? PESO[pr] : 0.4) : 1;
    c.lat += p.ubicacion.lat;
    c.lng += p.ubicacion.lng;
    if (p.tipo && p.novedad) c.tipos.set(p.tipo.toUpperCase(), (c.tipos.get(p.tipo.toUpperCase()) ?? 0) + 1);
    if (p.uv != null) c.uvs.set(p.uv, (c.uvs.get(p.uv) ?? 0) + 1);
    if (p.barrio) c.barrios.set(p.barrio, (c.barrios.get(p.barrio) ?? 0) + 1);
    celdas.set(k, c);
  }
  const top = <K,>(m: Map<K, number>): K | null => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const orden = [...celdas.values()].sort((a, b) => b.peso - a.peso);
  const out: FocoCalor[] = [];
  for (const c of orden) {
    if (out.length >= max || c.n < 3) break;
    const punto = { lat: c.lat / c.n, lng: c.lng / c.n };
    if (out.some((f) => distanciaMetros(f.punto, punto) < metros * 1.5)) continue;
    out.push({ punto, n: c.n, peso: Math.round(c.peso * 10) / 10, tipo: top(c.tipos), uv: top(c.uvs), barrio: top(c.barrios) });
  }
  return out;
}

/** Texto del punto en el mapa: «Riña pública · 16 dic 2026 · madrugada». */
export function etiquetaPunto(p: PuntoPlanilla): string {
  const tipo = (p.tipo ?? "Registro").toLowerCase().replace(/^./, (c) => c.toUpperCase()).replace(/_/g, " ");
  const fecha = new Date(p.t).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Santiago" });
  return `${tipo} · ${fecha} · ${p.rango.toLowerCase()}${p.estado ? ` · ${p.estado.toLowerCase()}` : ""}`;
}

export function filtrarCalor(puntos: PuntoPlanilla[], f: FiltroCalor, ahora = Date.now()): PuntoPlanilla[] {
  const desde = ahora - f.dias * 86400000;
  const tipo = f.tipo.toUpperCase();
  return puntos.filter(
    (p) =>
      p.t >= desde &&
      p.t <= ahora &&
      (!f.soloNovedad || p.novedad) &&
      (f.tipo === "todos" || (p.tipo ?? "").toUpperCase() === tipo) &&
      (f.rango === "todos" || p.rango === f.rango) &&
      (f.estado === "todos" || (p.estado ?? "").toUpperCase() === f.estado.toUpperCase()) &&
      (!f.barrio || f.barrio === "todos" || p.barrio === f.barrio) &&
      (f.uv == null || p.uv === f.uv) &&
      (!f.tipoReporte || f.tipoReporte === "todos" || (p.tipoReporte ?? "").toUpperCase() === f.tipoReporte.toUpperCase()),
  );
}

/** Tipos presentes, del más al menos frecuente (para el selector). */
export function tiposEnPuntos(puntos: PuntoPlanilla[]): { tipo: string; n: number }[] {
  const m = new Map<string, number>();
  for (const p of puntos) if (p.tipo && p.novedad) m.set(p.tipo.toUpperCase(), (m.get(p.tipo.toUpperCase()) ?? 0) + 1);
  return [...m.entries()].map(([tipo, n]) => ({ tipo, n })).sort((a, b) => b.n - a.n);
}

const esNovedad = (tipo: string | null | undefined) => !!tipo && tipo.trim().toUpperCase() !== "SIN NOVEDAD";

/** Desde los reportes que ya tiene el cliente (modo demostración o Análisis). */
export function puntosPlanillaDe(reportes: Reporte[]): PuntoPlanilla[] {
  return reportes
    .filter((r) => r.origen === "planilla" && r.ubicacion)
    .map((r) => ({
      id: r.id,
      t: Date.parse(r.creadoEn),
      ubicacion: r.ubicacion!,
      uv: r.unidadVecinal,
      barrio: r.barrio,
      tipo: r.clasificacion?.tipoProcedimiento ?? null,
      estado: r.clasificacion?.estado ?? null,
      novedad: esNovedad(r.clasificacion?.tipoProcedimiento),
      rango: rangoDe(Date.parse(r.creadoEn)),
      tipoReporte: r.clasificacion?.tipoReporte ?? null,
    }));
}

let cache: { en: number; datos: PuntoPlanilla[] } | null = null;

/** Desde el servidor (puntos_planilla): personal de la Central, jefatura, administración y analistas. Se guarda 10 min. */
export async function cargarPuntosPlanilla(): Promise<PuntoPlanilla[]> {
  if (!MODO_SERVIDOR) return [];
  if (cache && Date.now() - cache.en < 10 * 60_000) return cache.datos;
  const sb = exigirServidor();
  const out: PuntoPlanilla[] = [];
  // Todo el año en una sola respuesta compacta (desde el resumen de la planilla, migración 0031).
  const lote = await sb.rpc("puntos_planilla_lote");
  if (!lote.error && Array.isArray(lote.data)) {
    for (const f of lote.data as [string, string, number, number, number | null, string | null, string | null, string | null, string | null][]) {
      const t = Date.parse(f[1]);
      out.push({ id: f[0], t, ubicacion: { lat: f[2], lng: f[3] }, uv: f[4], barrio: f[5], tipo: f[6], estado: f[7], novedad: esNovedad(f[6]), rango: rangoDe(t), tipoReporte: f[8] });
    }
  } else {
    for (let i = 0; ; i += 1000) {
      const { data, error } = await sb.rpc("puntos_planilla").order("t").range(i, i + 999);
      if (error) throw error;
      const filas = (data ?? []) as { t: string; lat: number; lng: number; uv: number | null; barrio: string | null; tipo: string | null; estado: string | null; novedad: boolean }[];
      for (const f of filas) {
        const t = Date.parse(f.t);
        out.push({ t, ubicacion: { lat: f.lat, lng: f.lng }, uv: f.uv, barrio: f.barrio, tipo: f.tipo, estado: f.estado, novedad: f.novedad, rango: rangoDe(t) });
      }
      if (filas.length < 1000) break;
    }
  }
  cache = { en: Date.now(), datos: out };
  return out;
}

export interface AntecedentePlanilla {
  en: string;
  tipo: string;
  estado: string;
  direccion: string;
  exacta: boolean;
}

/** Hechos anteriores de la planilla en un lugar (con novedad), del más reciente al más antiguo. */
export async function antecedentesPlanilla(punto: Punto, direccion: string, reportesLocales: Reporte[] = []): Promise<AntecedentePlanilla[]> {
  if (MODO_SERVIDOR) {
    const { data, error } = await exigirServidor().rpc("antecedentes_planilla", { p_lat: punto.lat, p_lng: punto.lng, p_direccion: direccion ?? "" });
    if (error) throw error;
    return ((data ?? []) as AntecedentePlanilla[]).map((a) => ({ ...a, tipo: a.tipo ?? "", estado: a.estado ?? "", direccion: a.direccion ?? "" }));
  }
  const comparable = (t: string) =>
    t
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\b(avenida|av|calle|pasaje|psje)\b\.?/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const dir = comparable(direccion ?? "");
  return reportesLocales
    .filter((r) => r.origen === "planilla" && r.ubicacion && esNovedad(r.clasificacion?.tipoProcedimiento))
    .filter((r) => (!r.ubicacionAproximada && distanciaMetros(r.ubicacion!, punto) <= 60) || (dir.length >= 6 && comparable(r.direccion) === dir))
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
    .slice(0, 20)
    .map((r) => ({ en: r.creadoEn, tipo: r.clasificacion?.tipoProcedimiento ?? "", estado: r.clasificacion?.estado ?? "", direccion: r.direccion, exacta: !r.ubicacionAproximada }));
}
