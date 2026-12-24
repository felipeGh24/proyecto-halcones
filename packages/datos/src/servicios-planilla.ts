import { MODO_SERVIDOR, exigirServidor } from "./servidor";
import type { Reporte } from "./tipos";

/**
 * Tabla de servicios de la Planilla central (la «tabla dinámica» de la planilla, dentro de la plataforma).
 * El cálculo vive en la base (`tabla_servicios`, migración 0026); `filasServiciosDe` hace lo mismo con los
 * reportes que ya tiene el navegador (modo demostración y pruebas). Las reglas deben coincidir en ambos.
 */

export const TURNOS_SERVICIO = ["PRIMER TURNO", "SEGUNDO TURNO", "TERCER TURNO"] as const;
export type TurnoServicio = (typeof TURNOS_SERVICIO)[number];
export const HORARIO_TURNO: Record<TurnoServicio, string> = { "PRIMER TURNO": "07 a 14", "SEGUNDO TURNO": "14 a 22", "TERCER TURNO": "22 a 07" };

export const TIPOS_PUNTO_FIJO = ["METRO", "COLEGIO", "DOMICILIO EN CUSTODIA", "PASARELA", "PASO BAJO NIVEL", "OTRO PUNTO FIJO"] as const;

/** Un grupo de la tabla: categorías y conteos, sin nombres ni textos libres. */
export interface FilaServicio {
  tipoIngreso: string;
  tipoReporte: string;
  turno: TurnoServicio;
  tipoPunto: string | null;
  punto: string | null;
  barrio: string | null;
  uv: number | null;
  novedad: boolean;
  reportes: number;
  servicios: number;
}

export function puntoFijoNormalizado(t: string | null | undefined): string | null {
  const s = (t ?? "").toUpperCase().replace(/^\s*(AVENIDA|AV\.?)\s+/, "").replace(/\s+/g, " ").trim();
  return s || null;
}

export function tipoPuntoFijo(p: string | null): string | null {
  if (!p) return null;
  if (/^METRO\b|ESTACI[OÓ]N METRO/.test(p)) return "METRO";
  if (/COLEGIO|ESCUELA|LICEO|JARD[IÍ]N|INSTITUTO|SALA CUNA|COMPLEJO EDUCACIONAL/.test(p)) return "COLEGIO";
  if (/PASARELA/.test(p)) return "PASARELA";
  if (/BAJO NIVEL/.test(p)) return "PASO BAJO NIVEL";
  if (p === "LOGROÑO 3980" || p === "LOGRONO 3980") return "DOMICILIO EN CUSTODIA";
  return "OTRO PUNTO FIJO";
}

const SERVICIO_POR_HALCON = /^PATRULLA MIXTA|^PATRULLAJE MIXTO|FISCALIZACI|^SERVICIO |COPAMIENTO/;
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });

/** Hora y «fecha del turno» en Chile (lo de 00:00–06:59 es del turno de la noche anterior). */
function turnoDe(t: number): { turno: TurnoServicio; fecha: string } {
  const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const h = Number(p.hour);
  const turno: TurnoServicio = h >= 7 && h < 14 ? "PRIMER TURNO" : h >= 14 && h < 22 ? "SEGUNDO TURNO" : "TERCER TURNO";
  let fecha = `${p.year}-${p.month}-${p.day}`;
  if (h < 7) {
    const d = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) - 1));
    fecha = d.toISOString().slice(0, 10);
  }
  return { turno, fecha };
}

/** Lo mismo que `tabla_servicios` en la base, con los reportes de la planilla que ya están en el navegador. */
export function filasServiciosDe(reportes: Reporte[], desde: number, hasta: number): FilaServicio[] {
  const fila = reportes
    .filter((r) => r.origen === "planilla")
    .map((r) => ({ r, t: Date.parse(r.creadoEn) }))
    .filter(({ t }) => t >= desde && t < hasta)
    .sort((a, b) => a.t - b.t || a.r.id.localeCompare(b.r.id));
  const vistos = new Set<string>();
  const grupos = new Map<string, FilaServicio>();
  for (const { r, t } of fila) {
    const c = r.clasificacion ?? {};
    const ti = (c.tipoIngreso || "SIN TIPO DE INGRESO").toUpperCase();
    const tr = (c.tipoReporte || "SIN TIPO DE REPORTE").toUpperCase();
    const novedad = (c.tipoProcedimiento || "SIN NOVEDAD").toUpperCase() !== "SIN NOVEDAD";
    const h = r.patrullero || "?";
    const { turno, fecha } = turnoDe(t);
    const punto = tr === "PUNTO ESTÁTICO" ? (puntoFijoNormalizado(r.direccion) ?? "SIN DIRECCIÓN") : null;
    const tipoPunto = tipoPuntoFijo(punto);
    const clave =
      tr === "PUNTO ESTÁTICO" && (tipoPunto === "METRO" || tipoPunto === "DOMICILIO EN CUSTODIA")
        ? ["P", punto, fecha, turno].join("|")
        : tr === "PUNTO ESTÁTICO"
          ? ["P", punto, fecha, turno, h].join("|")
          : SERVICIO_POR_HALCON.test(tr)
            ? ["S", tr, fecha, turno, h].join("|")
            : r.id;
    const primero = !vistos.has(clave);
    vistos.add(clave);
    const k = [ti, tr, turno, tipoPunto, punto, r.barrio, r.unidadVecinal, novedad].join("¦");
    const g = grupos.get(k) ?? { tipoIngreso: ti, tipoReporte: tr, turno, tipoPunto, punto, barrio: r.barrio ?? null, uv: r.unidadVecinal ?? null, novedad, reportes: 0, servicios: 0 };
    g.reportes++;
    if (primero) g.servicios++;
    grupos.set(k, g);
  }
  return [...grupos.values()];
}

const cache = new Map<string, { en: number; filas: FilaServicio[] }>();

/** Desde la base (5 minutos en memoria por periodo). En demostración, desde los reportes del navegador. */
export async function cargarTablaServicios(desde: number, hasta: number, reportesLocales: Reporte[]): Promise<FilaServicio[]> {
  if (!MODO_SERVIDOR) return filasServiciosDe(reportesLocales, desde, hasta);
  const k = `${desde}-${hasta}`;
  const c = cache.get(k);
  if (c && Date.now() - c.en < 5 * 60_000) return c.filas;
  const { data, error } = await exigirServidor().rpc("tabla_servicios", { p_desde: new Date(desde).toISOString(), p_hasta: new Date(hasta).toISOString() });
  if (error) throw error;
  const filas = ((data ?? []) as Record<string, unknown>[]).map((d) => ({
    tipoIngreso: String(d.tipo_ingreso),
    tipoReporte: String(d.tipo_reporte),
    turno: d.turno as TurnoServicio,
    tipoPunto: (d.tipo_punto as string | null) ?? null,
    punto: (d.punto as string | null) ?? null,
    barrio: (d.barrio as string | null) ?? null,
    uv: (d.uv as number | null) ?? null,
    novedad: !!d.novedad,
    reportes: Number(d.reportes),
    servicios: Number(d.servicios),
  }));
  cache.set(k, { en: Date.now(), filas });
  return filas;
}

/** Servicios y reportes de un grupo, por turno y en total. */
export interface Conteo {
  porTurno: Record<TurnoServicio, { s: number; r: number }>;
  total: { s: number; r: number };
}
const conteoVacio = (): Conteo => ({
  porTurno: { "PRIMER TURNO": { s: 0, r: 0 }, "SEGUNDO TURNO": { s: 0, r: 0 }, "TERCER TURNO": { s: 0, r: 0 } },
  total: { s: 0, r: 0 },
});
function sumar(c: Conteo, f: FilaServicio) {
  c.porTurno[f.turno].s += f.servicios;
  c.porTurno[f.turno].r += f.reportes;
  c.total.s += f.servicios;
  c.total.r += f.reportes;
}
export function contar(filas: FilaServicio[]): Conteo {
  const c = conteoVacio();
  for (const f of filas) sumar(c, f);
  return c;
}

/** Tipo de ingreso → tipo de reporte, ordenados por reportes (mayor primero). */
export function tablaPorIngreso(filas: FilaServicio[]): { ingreso: string; total: Conteo; tipos: { tipo: string; conteo: Conteo }[] }[] {
  const m = new Map<string, Map<string, Conteo>>();
  for (const f of filas) {
    const porTipo = m.get(f.tipoIngreso) ?? new Map<string, Conteo>();
    const c = porTipo.get(f.tipoReporte) ?? conteoVacio();
    sumar(c, f);
    porTipo.set(f.tipoReporte, c);
    m.set(f.tipoIngreso, porTipo);
  }
  return [...m.entries()]
    .map(([ingreso, porTipo]) => {
      const tipos = [...porTipo.entries()].map(([tipo, conteo]) => ({ tipo, conteo })).sort((a, b) => b.conteo.total.r - a.conteo.total.r);
      const total = conteoVacio();
      for (const t of tipos) for (const tu of TURNOS_SERVICIO) {
        total.porTurno[tu].s += t.conteo.porTurno[tu].s;
        total.porTurno[tu].r += t.conteo.porTurno[tu].r;
      }
      total.total.s = tipos.reduce((n, t) => n + t.conteo.total.s, 0);
      total.total.r = tipos.reduce((n, t) => n + t.conteo.total.r, 0);
      return { ingreso, total, tipos };
    })
    .sort((a, b) => b.total.total.r - a.total.total.r);
}

/** Puntos fijos: un punto por fila con su tipo, barrio y UV más frecuentes. */
export function tablaPuntosFijos(filas: FilaServicio[]): { tipoPunto: string; punto: string; barrio: string | null; uv: number | null; conteo: Conteo }[] {
  const m = new Map<string, { tipoPunto: string; punto: string; conteo: Conteo; barrios: Map<string, number>; uvs: Map<number, number> }>();
  for (const f of filas) {
    if (!f.punto) continue;
    const e = m.get(f.punto) ?? { tipoPunto: f.tipoPunto ?? "OTRO PUNTO FIJO", punto: f.punto, conteo: conteoVacio(), barrios: new Map(), uvs: new Map() };
    sumar(e.conteo, f);
    if (f.barrio) e.barrios.set(f.barrio, (e.barrios.get(f.barrio) ?? 0) + f.reportes);
    if (f.uv != null) e.uvs.set(f.uv, (e.uvs.get(f.uv) ?? 0) + f.reportes);
    m.set(f.punto, e);
  }
  const masFrecuente = <K,>(mm: Map<K, number>): K | null => [...mm.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const orden = (t: string) => (TIPOS_PUNTO_FIJO as readonly string[]).indexOf(t);
  return [...m.values()]
    .map((e) => ({ tipoPunto: e.tipoPunto, punto: e.punto, barrio: masFrecuente(e.barrios), uv: masFrecuente(e.uvs), conteo: e.conteo }))
    .sort((a, b) => orden(a.tipoPunto) - orden(b.tipoPunto) || b.conteo.total.r - a.conteo.total.r);
}

/** CSV (separado por «;», como lo abre Excel en Chile) de las filas de la tabla. */
export function csvServicios(filas: FilaServicio[]): string {
  const cab = ["TIPO DE INGRESO", "TIPO REPORTE", "TURNO", "TIPO DE PUNTO FIJO", "PUNTO FIJO", "BARRIO", "UNIDAD VECINAL", "CON NOVEDAD", "SERVICIOS", "REPORTES"];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cab, ...filas.map((f) => [f.tipoIngreso, f.tipoReporte, f.turno, f.tipoPunto, f.punto, f.barrio, f.uv, f.novedad ? "SÍ" : "NO", f.servicios, f.reportes])]
    .map((l) => l.map(esc).join(";"))
    .join("\r\n");
}
