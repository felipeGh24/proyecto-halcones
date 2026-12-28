import { obtenerClave } from "./claves";
import { distanciaMetros } from "./geo";
import { MODO_SERVIDOR, exigirServidor } from "./servidor";
import type { Procedimiento, Punto, Reporte } from "./tipos";

/**
 * Ficha de un punto del mapa: lo que se ve al tocar un registro de la planilla o un procedimiento de la operación.
 * Nunca datos del vecino (no se guardan). Para el analista, el servidor la entrega sin descripción ni nombres.
 */
export interface FichaRegistro {
  id: string;
  origen: "planilla" | "operacion";
  /** Folio (operación) o «Planilla central». */
  titulo: string;
  en: string;
  direccion: string;
  lugar?: string | null;
  barrio: string | null;
  uv: number | null;
  tipoIngreso?: string | null;
  tipoReporte?: string | null;
  /** Tipo de hecho (tipo de procedimiento de la planilla o clave radial). */
  tipo: string | null;
  estado: string | null;
  turno?: string | null;
  horaTermino?: string | null;
  descripcion?: string | null;
  halcon?: string | null;
  ubicacion: Punto | null;
  aproximada: boolean;
  /** Hechos anteriores en el mismo lugar (misma dirección o a menos de 40 m), del más reciente al más antiguo. */
  anteriores: { id: string; en: string; tipo: string | null; tipoReporte?: string | null; estado: string | null; direccion: string }[];
}

const normalizar = (t: string | null | undefined) =>
  (t ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(avenida|av|calle|pasaje|psje)\b\.?/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function anterioresLocales(id: string, punto: Punto | null, aproximada: boolean, direccion: string, reportes: Reporte[]): FichaRegistro["anteriores"] {
  const dir = normalizar(direccion);
  const hace2 = Date.now() - 730 * 86400000;
  return reportes
    .filter(
      (r) =>
        r.origen === "planilla" &&
        r.id !== id &&
        Date.parse(r.creadoEn) >= hace2 &&
        ((dir.length >= 4 && normalizar(r.direccion) === dir) ||
          (punto && !aproximada && r.ubicacion && !r.ubicacionAproximada && distanciaMetros(punto, r.ubicacion) <= 40)),
    )
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
    .slice(0, 15)
    .map((r) => ({ id: r.id, en: r.creadoEn, tipo: r.clasificacion?.tipoProcedimiento ?? null, tipoReporte: r.clasificacion?.tipoReporte ?? null, estado: r.clasificacion?.estado ?? null, direccion: r.direccion }));
}

/** Ficha con lo que ya está en el navegador (Análisis tiene el archivo completo). */
export function fichaLocal(id: string, reportes: Reporte[], procedimientos: Procedimiento[]): FichaRegistro | null {
  if (id.startsWith("proc:")) {
    const p = procedimientos.find((x) => x.id === id.slice(5));
    if (!p) return null;
    const c = obtenerClave(p.claveNumero);
    return {
      id,
      origen: "operacion",
      titulo: p.folio,
      en: p.creadoEn,
      direccion: p.direccion,
      lugar: p.clasificacion?.lugar ?? null,
      barrio: p.barrio,
      uv: p.unidadVecinal,
      tipoIngreso: p.clasificacion?.tipoIngreso ?? null,
      tipoReporte: p.clasificacion?.tipoReporte ?? null,
      tipo: c ? `${c.numero} · ${c.nombre}` : null,
      estado: p.clasificacion?.estado ?? p.estado,
      descripcion: [p.descripcion, p.resultado].filter(Boolean).join(" · ") || null,
      ubicacion: p.ubicacion,
      aproximada: !!p.ubicacionAproximada,
      anteriores: anterioresLocales(id, p.ubicacion, !!p.ubicacionAproximada, p.direccion, reportes),
    };
  }
  const r = reportes.find((x) => x.id === id);
  if (!r) return null;
  return {
    id,
    origen: "planilla",
    titulo: r.origen === "planilla" ? "Planilla central" : `Reporte ${r.folio}`,
    en: r.creadoEn,
    direccion: r.direccion,
    lugar: r.clasificacion?.lugar ?? null,
    barrio: r.barrio,
    uv: r.unidadVecinal,
    tipoIngreso: r.clasificacion?.tipoIngreso ?? null,
    tipoReporte: r.clasificacion?.tipoReporte ?? null,
    tipo: r.clasificacion?.tipoProcedimiento ?? null,
    estado: r.clasificacion?.estado ?? null,
    turno: (r as Reporte & { turnoPlanilla?: string }).turnoPlanilla ?? null,
    horaTermino: (r as Reporte & { horaTerminoPlanilla?: string }).horaTerminoPlanilla ?? null,
    descripcion: r.observaciones || null,
    halcon: r.patrullero || null,
    ubicacion: r.ubicacion,
    aproximada: !!r.ubicacionAproximada,
    anteriores: anterioresLocales(id, r.ubicacion, !!r.ubicacionAproximada, r.direccion, reportes),
  };
}

/** La ficha de un punto: del navegador si está, si no del servidor (Mapa en vivo, Histórico, Central). */
export async function cargarFicha(id: string, reportes: Reporte[] = [], procedimientos: Procedimiento[] = []): Promise<FichaRegistro | null> {
  const local = fichaLocal(id, reportes, procedimientos);
  if (local || !MODO_SERVIDOR || id.startsWith("proc:")) return local;
  const { data, error } = await exigirServidor().rpc("ficha_planilla", { p_id: id });
  if (error) throw error;
  if (!data) return null;
  const d = data as Omit<FichaRegistro, "origen" | "titulo">;
  return { ...d, origen: "planilla", titulo: "Planilla central", anteriores: d.anteriores ?? [] };
}
