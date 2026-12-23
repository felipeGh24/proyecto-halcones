import { obtenerClave } from "./claves";
import { turnoDe } from "./formato";
import { mediana } from "./indicadores";
import { respuestaEnVivo } from "./respuesta";
import { infoDeClave } from "./semaforo";
import type { Procedimiento, Punto, Turno } from "./tipos";

/**
 * Lugares reincidentes: domicilios o esquinas que generan varios procedimientos en el periodo.
 * Con la dirección completa (administrador, jefatura) se agrupa por dirección; en el archivo
 * anonimizado (analista) la dirección viene vacía y el punto redondeado a ~100 m, así que se
 * agrupa por cuadra.
 */

export interface LugarReincidente {
  clave: string;
  /** Dirección («Av. Independencia 4520») o «Cuadra en Barrio Sur (UV 11)». */
  etiqueta: string;
  /** true = dirección exacta; false = cuadra aproximada (datos anonimizados). */
  exacta: boolean;
  ubicacion: Punto | null;
  n: number;
  /** Procedimientos en los últimos 30 días del periodo. */
  recientes: number;
  diasDistintos: number;
  primera: string;
  ultima: string;
  /** Procedimientos de prioridad roja (crítica o alta). */
  rojos: number;
  claves: { numero: number; nombre: string; n: number }[];
  turno: Turno;
  unidadVecinal: number | null;
  barrio: string | null;
  ids: string[];
}

/** Minúsculas, sin tildes ni signos, espacios simples; «#», «N°» y «número» quedan fuera. */
export function normalizarDireccion(d: string): string {
  return d
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(n[°ºo]?\.?|numero|#)\s*(?=\d)/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** «A / B», «A con B», «A esq. B»: la misma esquina se escribe en cualquier orden. */
function esquina(texto: string): string | null {
  const partes = texto.split(/\s*\/\s*|\s+(?:con|esq\.?|esquina(?:\s+de)?)\s+/i).map(normalizarDireccion).filter((x) => x.length >= 3);
  if (partes.length !== 2 || partes.some((x) => /\d/.test(x))) return null;
  return partes.sort().join(" con ");
}

const claveDe = (p: Procedimiento) => {
  const e = esquina(p.direccion ?? "");
  if (e) return { clave: `d:${e}`, exacta: true };
  const d = normalizarDireccion(p.direccion ?? "");
  // Una dirección exacta trae calle y número; «Sector UV 05…» (punto marcado en el mapa sin dirección) no lo es.
  if (d.length >= 4 && /[a-z]{3,}.*\d/.test(d) && !/^sector uv \d+/.test(d)) return { clave: `d:${d}`, exacta: true };
  // Lo traído de la planilla sin dirección ubicable no se agrupa por su punto (sería el centro de la UV): solo por su texto.
  if (p.ubicacionAproximada) return d.length >= 6 && /[a-z]{4,}/.test(d) && !/^sector uv \d+/.test(d) ? { clave: `d:${d}`, exacta: true } : null;
  if (p.ubicacion) return { clave: `c:${p.ubicacion.lat.toFixed(3)},${p.ubicacion.lng.toFixed(3)}`, exacta: false };
  return null;
};

const rojo = (p: Procedimiento) => {
  const pr = infoDeClave(p.claveNumero).prioridad;
  return pr === "critica" || pr === "alta";
};

export function lugaresReincidentes(procs: Procedimiento[], opciones: { minimo?: number; hasta?: number } = {}): LugarReincidente[] {
  const minimo = opciones.minimo ?? 3;
  const hasta = opciones.hasta ?? Date.now();
  const grupos = new Map<string, { exacta: boolean; ps: Procedimiento[] }>();
  for (const p of procs) {
    if (p.estado === "cancelado" || p.duplicadoDe) continue;
    const k = claveDe(p);
    if (!k) continue;
    const g = grupos.get(k.clave) ?? { exacta: k.exacta, ps: [] };
    g.ps.push(p);
    grupos.set(k.clave, g);
  }
  const lugares: LugarReincidente[] = [];
  for (const [clave, { exacta, ps }] of grupos) {
    if (ps.length < minimo) continue;
    ps.sort((a, b) => a.creadoEn.localeCompare(b.creadoEn));
    const conPunto = ps.filter((p) => p.ubicacion);
    const ubicacion = conPunto.length
      ? { lat: conPunto.reduce((s, p) => s + p.ubicacion!.lat, 0) / conPunto.length, lng: conPunto.reduce((s, p) => s + p.ubicacion!.lng, 0) / conPunto.length }
      : null;
    const porClave = new Map<number, number>();
    for (const p of ps) porClave.set(p.claveNumero, (porClave.get(p.claveNumero) ?? 0) + 1);
    const porTurno = new Map<Turno, number>();
    for (const p of ps) porTurno.set(turnoDe(p.creadoEn), (porTurno.get(turnoDe(p.creadoEn)) ?? 0) + 1);
    const uv = ps.find((p) => p.unidadVecinal != null)?.unidadVecinal ?? null;
    const barrio = ps.find((p) => p.barrio)?.barrio ?? null;
    const sector = [barrio ? `Barrio ${barrio.replace(/^Barrio\s+/i, "")}` : null, uv != null ? `UV ${String(uv).padStart(2, "0")}` : null].filter(Boolean).join(", ");
    lugares.push({
      clave,
      etiqueta: exacta ? ps[ps.length - 1].direccion.trim() : `Cuadra en ${sector || "sector sin identificar"}`,
      exacta,
      ubicacion,
      n: ps.length,
      recientes: ps.filter((p) => hasta - Date.parse(p.creadoEn) <= 30 * 86400000).length,
      diasDistintos: new Set(ps.map((p) => p.creadoEn.slice(0, 10))).size,
      primera: ps[0].creadoEn,
      ultima: ps[ps.length - 1].creadoEn,
      rojos: ps.filter(rojo).length,
      claves: [...porClave].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([numero, n]) => ({ numero, nombre: obtenerClave(numero)?.nombre ?? `Clave ${numero}`, n })),
      turno: [...porTurno].sort((a, b) => b[1] - a[1])[0][0],
      unidadVecinal: uv,
      barrio,
      ids: ps.map((p) => p.id),
    });
  }
  return lugares.sort((a, b) => b.n - a.n || b.recientes - a.recientes || b.rojos - a.rojos);
}

/* ---------- Tiempos de respuesta por sector y por turno ---------- */

export interface FilaRespuesta {
  /** «UV 05» o «Mañana (A-1)». */
  nombre: string;
  clave: string;
  n: number;
  /** Medianas en minutos (null sin datos). */
  despacho: number | null;
  aceptacion: number | null;
  llegada: number | null;
  /** Porcentaje que llegó dentro de la meta de su clave (null sin metas aplicables). */
  cumplimiento: number | null;
  conLlegada: number;
}

export interface AnalisisRespuesta {
  comuna: FilaRespuesta;
  porSector: FilaRespuesta[];
  porTurno: FilaRespuesta[];
}

function fila(nombre: string, clave: string, ps: Procedimiento[]): FilaRespuesta {
  const t = ps.map((p) => respuestaEnVivo(p, Date.parse(p.creadoEn) + 86400000));
  const conMeta = t.filter((x) => x.meta != null && x.llegada != null);
  const val = (k: "despacho" | "aceptacion" | "llegada") => mediana(t.map((x) => x[k]).filter((v): v is number => v != null));
  return {
    nombre,
    clave,
    n: ps.length,
    despacho: val("despacho"),
    aceptacion: val("aceptacion"),
    llegada: val("llegada"),
    cumplimiento: conMeta.length ? conMeta.filter((x) => x.llegada! <= x.meta!).length / conMeta.length : null,
    conLlegada: t.filter((x) => x.llegada != null).length,
  };
}

/** Bajo este número de procedimientos, un sector se muestra como «pocos casos». */
export const MINIMO_CONFIABLE = 5;

const NOMBRE_TURNO: Record<Turno, string> = { manana: "Mañana (07–14 h)", tarde: "Tarde (14–22 h)", noche: "Noche (22–07 h)" };

export function respuestaPorSector(procs: Procedimiento[]): AnalisisRespuesta {
  const validos = procs.filter((p) => p.estado !== "cancelado" && !p.duplicadoDe && (p.unidades?.length || p.movilId));
  const porUv = new Map<string, Procedimiento[]>();
  for (const p of validos) {
    const k = p.unidadVecinal != null ? `UV ${String(p.unidadVecinal).padStart(2, "0")}` : "Sin unidad vecinal";
    porUv.set(k, [...(porUv.get(k) ?? []), p]);
  }
  const porTurno = new Map<Turno, Procedimiento[]>();
  for (const p of validos) porTurno.set(turnoDe(p.creadoEn), [...(porTurno.get(turnoDe(p.creadoEn)) ?? []), p]);
  return {
    comuna: fila("Comuna", "comuna", validos),
    // Los sectores más lentos primero (con al menos MINIMO_CONFIABLE casos); los de pocos casos al final, porque una sola llegada lenta los distorsiona.
    porSector: [...porUv]
      .map(([k, ps]) => fila(k, k, ps))
      .sort((a, b) => Number(b.n >= MINIMO_CONFIABLE) - Number(a.n >= MINIMO_CONFIABLE) || (b.llegada ?? -1) - (a.llegada ?? -1)),
    porTurno: (["manana", "tarde", "noche"] as Turno[]).filter((t) => porTurno.has(t)).map((t) => fila(NOMBRE_TURNO[t], t, porTurno.get(t)!)),
  };
}
