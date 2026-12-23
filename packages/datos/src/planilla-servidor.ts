/**
 * Conversión de una hoja de la Planilla central (Google Sheets) a registros del archivo de Análisis.
 * Lo usa la sincronización en vivo (función «planilla-sincronizar» de Supabase) a través de dist/lib/planilla-v1.js,
 * que se arma en cada build con scripts/biblioteca-planilla.mjs. No depende del navegador ni de Supabase.
 */
import { BARRIOS, buscarLocal } from "./geo";
import { leerFilasPlanilla, limitarTiempoUbicacion, reporteDesdePlanilla, sembrarUbicaciones, type FilaLeida } from "./planilla-filas";
export { limitarTiempoUbicacion, sembrarUbicaciones };

/** Arma los índices del callejero antes de medir el tiempo (la primera búsqueda tarda unos 300 ms). */
export function prepararCallejero() {
  buscarLocal("independencia 1000", 1);
  buscarLocal("independencia con dorsal", 1);
}
import type { Reporte } from "./tipos";

export const MESES_PLANILLA = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
const RESERVADAS = new Set(["NOMBRE", "RUN", "TELEFONO", "TELÉFONO"]);

export interface HojaConvertida {
  /** Registros listos para el archivo (sin datos del vecino). */
  registros: Reporte[];
  omitidas: number;
  /** Registros que quedaron en el centro de su UV porque no alcanzó el tiempo para buscar su dirección. */
  pendientes: number;
  /** Mes calendario de la hoja, en hora de Chile, para reemplazar lo que había de ese mes. */
  desde: string | null;
  hasta: string | null;
}

const desplazamiento = (mes: number) => (mes >= 5 && mes <= 8 ? "-04:00" : "-03:00");
const inicioMes = (anio: number, mes: number) => new Date(`${anio}-${String(mes).padStart(2, "0")}-01T00:00:00${desplazamiento(mes)}`).toISOString();

/**
 * `valores`: la hoja tal como se ve (fila 1 = encabezados). Las columnas NOMBRE, RUN y TELEFONO se descartan aquí mismo.
 * La hoja debe llamarse como un mes («Diciembre»); el año sale de las fechas de sus filas.
 */
export function convertirHojaPlanilla(hoja: string, valores: unknown[][]): HojaConvertida {
  const mes = MESES_PLANILLA.indexOf(hoja.trim().toUpperCase()) + 1;
  const cab = (valores[0] ?? []).map((c) => String(c ?? "").trim().toUpperCase());
  const filas = valores.slice(1).map((fila) => {
    const f: Record<string, unknown> = {};
    cab.forEach((k, i) => {
      const v = fila[i];
      if (k && !RESERVADAS.has(k) && v !== undefined && v !== null && v !== "") f[k] = v;
    });
    return f as FilaLeida;
  });
  const { reportes, omitidas } = leerFilasPlanilla([{ hoja, filas }], BARRIOS, new Set());
  const registros = reportes.map((r) => reporteDesdePlanilla(r, "planilla-central"));
  const pendientes = registros.filter((r) => r.ubicacionPendiente).length;
  if (!mes || !registros.length) return { registros, omitidas: omitidas.length, pendientes, desde: null, hasta: null };
  // Año: el que más se repite entre las filas de ese mes.
  const anios = new Map<number, number>();
  for (const r of registros) {
    const d = new Date(Date.parse(r.creadoEn) - 3 * 3600_000);
    if (d.getUTCMonth() + 1 === mes) anios.set(d.getUTCFullYear(), (anios.get(d.getUTCFullYear()) ?? 0) + 1);
  }
  const anio = [...anios.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!anio) return { registros, omitidas: omitidas.length, pendientes, desde: null, hasta: null };
  return { registros, omitidas: omitidas.length, pendientes, desde: inicioMes(anio, mes), hasta: mes === 12 ? inicioMes(anio + 1, 1) : inicioMes(anio, mes + 1) };
}
