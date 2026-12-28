import { partesLocales } from "./formato";

/**
 * Rango horario del análisis, en horas enteras de Chile: desde (0–23) hasta (1–24, sin incluir).
 * Si `hasta` es menor o igual que `desde`, el rango cruza la medianoche (por ejemplo, de 22 a 7).
 */
export interface RangoHoras {
  desde: number;
  hasta: number;
}

/** Rangos de uso frecuente: los turnos de la Central y las franjas del día. */
export const RANGOS_HORARIOS: { id: string; texto: string; rango: RangoHoras }[] = [
  { id: "primer", texto: "Primer turno (07 a 14)", rango: { desde: 7, hasta: 14 } },
  { id: "segundo", texto: "Segundo turno (14 a 22)", rango: { desde: 14, hasta: 22 } },
  { id: "tercer", texto: "Tercer turno (22 a 07)", rango: { desde: 22, hasta: 7 } },
  { id: "madrugada", texto: "Madrugada (00 a 06)", rango: { desde: 0, hasta: 6 } },
  { id: "manana", texto: "Mañana (06 a 12)", rango: { desde: 6, hasta: 12 } },
  { id: "tarde", texto: "Tarde (12 a 19)", rango: { desde: 12, hasta: 19 } },
  { id: "noche", texto: "Noche (19 a 24)", rango: { desde: 19, hasta: 24 } },
];

const dos = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** «22:00 a 07:00». */
export function textoHorario(r: RangoHoras): string {
  return `${dos(r.desde)} a ${dos(r.hasta)}`;
}

/** Si una hora (0–23) está dentro del rango; acepta rangos que cruzan la medianoche. */
export function horaEnRango(h: number, r: RangoHoras): boolean {
  const desde = ((r.desde % 24) + 24) % 24;
  const hasta = r.hasta === 24 ? 24 : ((r.hasta % 24) + 24) % 24;
  if (desde === hasta) return true; // el día completo
  return desde < hasta ? h >= desde && h < hasta : h >= desde || h < hasta;
}

/** Si un instante (ISO o milisegundos) cae en el rango, en hora de Chile. Sin rango: siempre. */
export function enRangoHorario(t: string | number, r: RangoHoras | null | undefined): boolean {
  if (!r) return true;
  const iso = typeof t === "number" ? new Date(t).toISOString() : t;
  return horaEnRango(partesLocales(iso).hora, r);
}

/** Cantidad de hechos por hora del día (0–23), en hora de Chile. */
export function conteoPorHora(instantes: (string | number)[]): number[] {
  const c = Array.from({ length: 24 }, () => 0);
  for (const t of instantes) {
    const iso = typeof t === "number" ? new Date(t).toISOString() : t;
    if (!iso || Number.isNaN(Date.parse(iso))) continue;
    c[partesLocales(iso).hora]++;
  }
  return c;
}

export interface FranjaPico {
  rango: RangoHoras;
  n: number;
  /** Parte del total (0–1). */
  parte: number;
}

/**
 * La franja de `ancho` horas seguidas con más hechos (puede cruzar la medianoche).
 * Null si no hay hechos. En un empate gana la que empieza más temprano.
 */
export function franjaPico(porHora: number[], ancho = 4): FranjaPico | null {
  const total = porHora.reduce((a, b) => a + b, 0);
  if (!total) return null;
  let mejor = { desde: 0, n: -1 };
  for (let d = 0; d < 24; d++) {
    let n = 0;
    for (let k = 0; k < ancho; k++) n += porHora[(d + k) % 24];
    if (n > mejor.n) mejor = { desde: d, n };
  }
  const hasta = (mejor.desde + ancho) % 24 || 24;
  return { rango: { desde: mejor.desde, hasta }, n: mejor.n, parte: mejor.n / total };
}

/** Primera y última hora con hechos, por ejemplo para «los reportes van de 07:00 a 23:59». Null si no hay. */
export function horasConDatos(porHora: number[]): { primera: number; ultima: number } | null {
  const primera = porHora.findIndex((n) => n > 0);
  if (primera < 0) return null;
  let ultima = 23;
  while (ultima > 0 && porHora[ultima] === 0) ultima--;
  return { primera, ultima };
}
