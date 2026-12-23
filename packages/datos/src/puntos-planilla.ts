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
    for (const f of filas) out.push({ t: Date.parse(f.t), ubicacion: { lat: f.lat, lng: f.lng }, uv: f.uv, barrio: f.barrio, tipo: f.tipo, estado: f.estado, novedad: f.novedad });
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
