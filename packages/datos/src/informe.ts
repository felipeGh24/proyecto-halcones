import { obtenerClave } from "./claves";
import { partesLocales, turnoDe } from "./formato";
import { unidadVecinalDe } from "./geo";
import { mediana, resumen, tiemposDe, type Resumen } from "./indicadores";
import { mejorFranja, textoFranja, topClaves, topDias, type Franja } from "./patrones";
import { infoDeClave } from "./semaforo";
import type { Procedimiento, Punto, Reporte, Turno } from "./tipos";

/**
 * Zonas de calor del informe de gestión: las calcula el sistema a partir de dónde ocurrieron los procedimientos.
 * Se cuenta en celdas de ~250 m y cada zona suma su celda y las 8 vecinas (~750 m × 750 m),
 * así un foco partido por el borde de una celda no se pierde. Las zonas elegidas no se solapan.
 */
const TAM_LAT = 0.00225;
const TAM_LNG = 0.0027;
/** Radio aproximado de una zona, en metros (para dibujarla). */
export const RADIO_ZONA_M = 380;

export interface ZonaCalor {
  rango: number;
  centro: Punto;
  uv: number | null;
  barrio: string | null;
  /** «UV 36 · Barrio Vivaceta-Barón» */
  nombre: string;
  n: number;
  /** Parte del total del periodo (0 a 1). */
  participacion: number;
  anterior: number;
  /** Cambio frente al periodo anterior (0,2 = +20 %); null si antes no hubo casos. */
  variacion: number | null;
  rojos: number;
  franja: Franja;
  diasTop: number[];
  claves: { numero: number; n: number }[];
  respuestaMediana: number | null;
  cumplimiento: number | null;
  /** Reportes de patrullaje preventivo o punto estático dentro de la zona en el periodo. */
  presencia: number;
}

const celdaDe = (p: Punto) => [Math.floor(p.lat / TAM_LAT), Math.floor(p.lng / TAM_LNG)] as const;
const vecinas = (f: number, c: number) => {
  const r: string[] = [];
  for (let df = -1; df <= 1; df++) for (let dc = -1; dc <= 1; dc++) r.push(`${f + df}:${c + dc}`);
  return r;
};

function agrupar<T>(items: T[], punto: (x: T) => Punto | null) {
  const m = new Map<string, T[]>();
  for (const x of items) {
    const p = punto(x);
    if (!p) continue;
    const [f, c] = celdaDe(p);
    const k = `${f}:${c}`;
    const lista = m.get(k);
    if (lista) lista.push(x);
    else m.set(k, [x]);
  }
  return m;
}

export function zonasDeCalor(actual: Procedimiento[], anterior: Procedimiento[], reportes: Reporte[] = [], limite = 5): ZonaCalor[] {
  const validos = actual.filter((p) => p.estado !== "cancelado");
  const total = validos.length;
  if (total === 0) return [];
  const celdas = agrupar(validos, (p) => p.ubicacion);
  const previas = agrupar(
    anterior.filter((p) => p.estado !== "cancelado"),
    (p) => p.ubicacion,
  );
  const presencia = agrupar(
    reportes.filter((r) => r.tipo === "patrullaje_preventivo" || r.tipo === "punto_estatico"),
    (r) => r.ubicacion,
  );
  const suma = <T,>(m: Map<string, T[]>, ids: string[]) => ids.flatMap((id) => m.get(id) ?? []);

  // Candidatas: cada celda con casos, puntuada por su vecindario 3 × 3.
  const candidatas = [...celdas.keys()]
    .map((k) => {
      const [f, c] = k.split(":").map(Number);
      const ids = vecinas(f, c);
      return { k, f, c, ids, n: suma(celdas, ids).length };
    })
    .sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));

  const usadas = new Set<string>();
  const zonas: ZonaCalor[] = [];
  // Mínimo de casos para llamarla «zona de calor»: 3, o el 2 % del periodo si es más.
  const minimo = Math.max(3, Math.round(total * 0.02));
  for (const cand of candidatas) {
    if (zonas.length >= limite || cand.n < minimo) break;
    if (cand.ids.some((id) => usadas.has(id))) continue;
    cand.ids.forEach((id) => usadas.add(id));
    const procs = suma(celdas, cand.ids);
    const porHora = Array(24).fill(0) as number[];
    const porDia = Array(7).fill(0) as number[];
    let lat = 0;
    let lng = 0;
    let rojos = 0;
    const resp: number[] = [];
    const meta: boolean[] = [];
    for (const p of procs) {
      const { hora, dia } = partesLocales(p.creadoEn);
      porHora[hora]++;
      porDia[dia]++;
      lat += p.ubicacion.lat;
      lng += p.ubicacion.lng;
      if (infoDeClave(p.claveNumero).semaforo === "rojo") rojos++;
      const t = tiemposDe(p);
      if (t.respuesta != null) resp.push(t.respuesta);
      if (t.dentroDeMeta !== null) meta.push(t.dentroDeMeta);
    }
    const centro = { lat: lat / procs.length, lng: lng / procs.length };
    const uv = unidadVecinalDe(centro);
    const ant = suma(previas, cand.ids).length;
    zonas.push({
      rango: zonas.length + 1,
      centro,
      uv: uv?.uv ?? null,
      barrio: uv?.barrio ?? null,
      nombre: `${uv ? `UV ${String(uv.uv).padStart(2, "0")}` : "Sector sin UV"}${uv?.barrio ? ` · ${uv.barrio}` : ""}`,
      n: procs.length,
      participacion: procs.length / total,
      anterior: ant,
      variacion: ant > 0 ? procs.length / ant - 1 : null,
      rojos,
      franja: mejorFranja(porHora, 3),
      diasTop: topDias(porDia),
      claves: topClaves(procs),
      respuestaMediana: mediana(resp),
      cumplimiento: meta.length ? meta.filter(Boolean).length / meta.length : null,
      presencia: suma(presencia, cand.ids).length,
    });
  }
  return zonas;
}

export interface CambioClave {
  numero: number;
  nombre: string;
  n: number;
  anterior: number;
  variacion: number | null;
}

/** Las claves más frecuentes del periodo con su cambio frente al anterior. */
export function clavesConCambio(actual: Procedimiento[], anterior: Procedimiento[], limite = 10): CambioClave[] {
  const contar = (ps: Procedimiento[]) => {
    const m = new Map<number, number>();
    ps.filter((p) => p.estado !== "cancelado").forEach((p) => m.set(p.claveNumero, (m.get(p.claveNumero) ?? 0) + 1));
    return m;
  };
  const a = contar(actual);
  const b = contar(anterior);
  return [...a.entries()]
    .map(([numero, n]) => {
      const ant = b.get(numero) ?? 0;
      return { numero, nombre: obtenerClave(numero)?.nombre ?? `Clave ${numero}`, n, anterior: ant, variacion: ant > 0 ? n / ant - 1 : null };
    })
    .sort((x, y) => y.n - x.n || x.numero - y.numero)
    .slice(0, limite);
}

export interface PorTurno {
  turno: Turno;
  n: number;
  cumplimiento: number | null;
  respuestaMediana: number | null;
}

export function porTurno(procs: Procedimiento[]): PorTurno[] {
  return (["manana", "tarde", "noche"] as Turno[]).map((turno) => {
    const ps = procs.filter((p) => p.estado !== "cancelado" && turnoDe(p.creadoEn) === turno);
    const r: Resumen = resumen(ps);
    return { turno, n: ps.length, cumplimiento: r.cumplimiento, respuestaMediana: r.respuestaMediana };
  });
}

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)} %`;
const cambio = (v: number | null) => (v == null ? "sin casos en el periodo anterior" : v === 0 ? "igual que el periodo anterior" : `${v > 0 ? "+" : "−"}${pct(v)} frente al periodo anterior`);
export const textoCambio = cambio;

/** Frases del resumen ejecutivo, escritas a partir de los datos (sin opiniones). */
export function frasesResumen(actual: Procedimiento[], anterior: Procedimiento[], zonas: ZonaCalor[], claves: CambioClave[]): string[] {
  const f: string[] = [];
  const n = actual.filter((p) => p.estado !== "cancelado").length;
  const m = anterior.filter((p) => p.estado !== "cancelado").length;
  if (n === 0) return ["No se registraron procedimientos en el periodo."];
  f.push(
    m > 0
      ? `Se registraron ${n} procedimientos, ${n === m ? "la misma cantidad que" : `${pct(n / m - 1)} ${n > m ? "más" : "menos"} que`} el periodo anterior (${m}).`
      : `Se registraron ${n} procedimientos. No hay datos del periodo anterior para comparar.`,
  );
  const z = zonas[0];
  if (z) {
    const clave = z.claves[0] ? obtenerClave(z.claves[0].numero)?.nombre.toLowerCase() : null;
    f.push(
      `La principal zona de calor está en ${z.nombre}: ${z.n} procedimientos (${pct(z.participacion)} del total)${clave ? `, sobre todo ${clave}` : ""}, entre ${textoFranja(z.franja)} h.`,
    );
  }
  const alza = claves.filter((c) => c.n >= 5 && c.variacion != null && c.variacion >= 0.15).sort((a, b) => (b.variacion ?? 0) - (a.variacion ?? 0))[0];
  if (alza) f.push(`Mayor alza: ${alza.nombre.toLowerCase()}, de ${alza.anterior} a ${alza.n} casos (+${pct(alza.variacion ?? 0)}).`);
  const baja = claves.filter((c) => c.anterior >= 5 && c.variacion != null && c.variacion <= -0.15).sort((a, b) => (a.variacion ?? 0) - (b.variacion ?? 0))[0];
  if (baja) f.push(`Mayor baja: ${baja.nombre.toLowerCase()}, de ${baja.anterior} a ${baja.n} casos (−${pct(baja.variacion ?? 0)}).`);
  const r = resumen(actual);
  if (r.cumplimiento != null) f.push(`El ${pct(r.cumplimiento)} de los procedimientos con meta tuvo un móvil en el lugar dentro del tiempo esperado.`);
  const sinPresencia = zonas.filter((x) => x.presencia === 0);
  if (zonas.length > 0 && sinPresencia.length > 0)
    f.push(
      `${sinPresencia.length === 1 ? "Una zona de calor" : `${sinPresencia.length} zonas de calor`} no ${sinPresencia.length === 1 ? "registra" : "registran"} patrullaje preventivo ni punto estático en el periodo (${sinPresencia.map((x) => `zona ${x.rango}`).join(", ")}).`,
    );
  return f;
}
