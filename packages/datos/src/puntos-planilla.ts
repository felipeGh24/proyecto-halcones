import { MODO_SERVIDOR, exigirServidor } from "./servidor";
import type { Punto, Reporte } from "./tipos";

/** Un registro de la Planilla central reducido a lo que necesita el mapa de calor. */
export interface PuntoPlanilla {
  t: number;
  ubicacion: Punto;
  uv: number | null;
  barrio: string | null;
}

/** Desde los reportes que ya tiene el cliente (modo demostración o Análisis). */
export function puntosPlanillaDe(reportes: Reporte[]): PuntoPlanilla[] {
  return reportes
    .filter((r) => r.origen === "planilla" && r.ubicacion)
    .map((r) => ({ t: Date.parse(r.creadoEn), ubicacion: r.ubicacion!, uv: r.unidadVecinal, barrio: r.barrio }));
}

/**
 * Desde el archivo de Análisis en el servidor (solo administración y jefatura pueden leerlo):
 * se piden solo fecha, punto, UV y barrio, sin textos ni nombres.
 */
export async function cargarPuntosPlanilla(): Promise<PuntoPlanilla[]> {
  if (!MODO_SERVIDOR) return [];
  const sb = exigirServidor();
  const out: PuntoPlanilla[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb
      .from("archivo")
      .select("id, u:datos->ubicacion, t:datos->>creadoEn, uv:datos->unidadVecinal, b:datos->>barrio")
      .eq("coleccion", "reportes")
      .eq("datos->>origen", "planilla")
      .order("id")
      .range(i, i + 999);
    if (error) throw error;
    const filas = (data ?? []) as unknown as { u: Punto | null; t: string; uv: number | null; b: string | null }[];
    for (const f of filas) if (f.u && typeof f.u.lat === "number") out.push({ t: Date.parse(f.t), ubicacion: f.u, uv: typeof f.uv === "number" ? f.uv : null, barrio: f.b });
    if (filas.length < 1000) break;
  }
  return out;
}
