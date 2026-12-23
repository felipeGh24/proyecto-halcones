import { distanciaMetros } from "./geo";
import { MODO_SERVIDOR, exigirServidor } from "./servidor";
import type { Punto, Reporte } from "./tipos";

/** Un registro de la Planilla central reducido a lo que necesitan los mapas (sin textos ni nombres). */
export interface PuntoPlanilla {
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
}
export const FILTRO_CALOR_INICIAL: FiltroCalor = { dias: 365, tipo: "todos", rango: "todos", estado: "todos", soloNovedad: true, puntos: true };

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
      (f.estado === "todos" || (p.estado ?? "").toUpperCase() === f.estado.toUpperCase()),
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
      t: Date.parse(r.creadoEn),
      ubicacion: r.ubicacion!,
      uv: r.unidadVecinal,
      barrio: r.barrio,
      tipo: r.clasificacion?.tipoProcedimiento ?? null,
      estado: r.clasificacion?.estado ?? null,
      novedad: esNovedad(r.clasificacion?.tipoProcedimiento),
      rango: rangoDe(Date.parse(r.creadoEn)),
    }));
}

let cache: { en: number; datos: PuntoPlanilla[] } | null = null;

/** Desde el servidor (puntos_planilla): personal de la Central, jefatura, administración y analistas. Se guarda 10 min. */
export async function cargarPuntosPlanilla(): Promise<PuntoPlanilla[]> {
  if (!MODO_SERVIDOR) return [];
  if (cache && Date.now() - cache.en < 10 * 60_000) return cache.datos;
  const sb = exigirServidor();
  const out: PuntoPlanilla[] = [];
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
