import { mediana, tiemposDe } from "./indicadores";
import type { Movil, Procedimiento, RegistroTurno } from "./tipos";

/**
 * Análisis → Flota: todo lo que el patrullero declara en el checklist (inicio y término de turno)
 * y lo que hizo cada móvil, por periodo. Solo turnos en móvil.
 */

export interface FlotaMovil {
  unidad: string;
  ppu: string | null;
  turnos: number;
  horas: number;
  km: number;
  kmPorTurno: number | null;
  procedimientos: number;
  llegadaMediana: number | null;
  /** Turnos en que el móvil se recibió o se entregó con alguna observación. */
  turnosConNovedad: number;
  /** Ítems con observación y en cuántos turnos aparecieron. */
  fallas: { item: string; n: number }[];
  /** Cierres con combustible en reserva o 1/4. */
  cierresCombustibleBajo: number;
  ultimoTurno: string | null;
  /** Observaciones del último checklist (término si hay, si no inicio). */
  ultimasNovedades: string[];
}

export interface FilaChecklist {
  id: string;
  unidad: string;
  ppu: string | null;
  patrullero: string;
  iniciadoEn: string;
  cerradoEn: string;
  kmInicial: number | null;
  kmFinal: number | null;
  combustibleInicial: string | null;
  combustibleFinal: string | null;
  novedadesInicio: string[];
  novedadesTermino: string[];
  observaciones: string;
}

export interface AnalisisFlota {
  turnos: number;
  km: number;
  horas: number;
  turnosConNovedad: number;
  moviles: FlotaMovil[];
  /** Ítems del checklist con más observaciones en el periodo, y qué móviles los tienen. */
  porItem: { item: string; n: number; moviles: string[] }[];
  /** Fallas que se repiten: mismo ítem en el mismo móvil en 3 o más turnos y en al menos el 15 % de sus turnos. */
  repetidas: { unidad: string; item: string; n: number }[];
  filas: FilaChecklist[];
}

/** «Neumáticos: Regular» → «Neumáticos». */
export const itemDeNovedad = (n: string) => n.split(":")[0].trim();

const BAJO = new Set(["Reserva", "1/4"]);

export function analizarFlota(turnos: RegistroTurno[], procedimientos: Procedimiento[], moviles: Movil[], desde: number, hasta: number): AnalisisFlota {
  const ts = turnos
    .filter((t) => t.modalidad === "movil")
    .filter((t) => {
      const x = Date.parse(t.iniciadoEn);
      return x >= desde && x < hasta;
    })
    .sort((a, b) => b.iniciadoEn.localeCompare(a.iniciadoEn));
  const nombreMovil = new Map(moviles.map((m) => [m.id, m.nombre]));
  const procsPorUnidad = new Map<string, Procedimiento[]>();
  for (const p of procedimientos) {
    const x = Date.parse(p.creadoEn);
    if (x < desde || x >= hasta || p.estado === "cancelado") continue;
    const nombres = new Set<string>((p.unidades ?? []).map((u) => u.nombre));
    if (nombres.size === 0 && p.movilId) nombres.add(nombreMovil.get(p.movilId) ?? p.movilId);
    for (const n of nombres) procsPorUnidad.set(n, [...(procsPorUnidad.get(n) ?? []), p]);
  }

  const km = (t: RegistroTurno) => (t.kmFinal != null && t.kmInicial != null ? Math.max(0, t.kmFinal - t.kmInicial) : 0);
  const horas = (t: RegistroTurno) => Math.max(0, Date.parse(t.cerradoEn) - Date.parse(t.iniciadoEn)) / 3600000;
  const novedadesDe = (t: RegistroTurno) => [...new Set([...(t.novedadesInicio ?? []), ...(t.novedadesChecklist ?? [])].map(itemDeNovedad))];

  const porUnidad = new Map<string, RegistroTurno[]>();
  for (const t of ts) porUnidad.set(t.unidad, [...(porUnidad.get(t.unidad) ?? []), t]);

  const movilesOut: FlotaMovil[] = [...porUnidad.entries()].map(([unidad, lista]) => {
    const fallas = new Map<string, number>();
    lista.forEach((t) => novedadesDe(t).forEach((i) => fallas.set(i, (fallas.get(i) ?? 0) + 1)));
    const kmTotal = lista.reduce((s, t) => s + km(t), 0);
    const conKm = lista.filter((t) => t.kmFinal != null && t.kmInicial != null).length;
    const procs = procsPorUnidad.get(unidad) ?? [];
    const ultimo = lista[0];
    return {
      unidad,
      ppu: lista.find((t) => t.ppu)?.ppu ?? null,
      turnos: lista.length,
      horas: lista.reduce((s, t) => s + horas(t), 0),
      km: kmTotal,
      kmPorTurno: conKm ? kmTotal / conKm : null,
      procedimientos: procs.length,
      llegadaMediana: mediana(procs.map((p) => tiemposDe(p).llegada).filter((x): x is number => x != null)),
      turnosConNovedad: lista.filter((t) => novedadesDe(t).length > 0).length,
      fallas: [...fallas.entries()].map(([item, n]) => ({ item, n })).sort((a, b) => b.n - a.n),
      cierresCombustibleBajo: lista.filter((t) => t.combustibleFinal && BAJO.has(t.combustibleFinal)).length,
      ultimoTurno: ultimo?.cerradoEn ?? null,
      ultimasNovedades: ultimo ? (ultimo.novedadesChecklist?.length ? ultimo.novedadesChecklist : (ultimo.novedadesInicio ?? [])) : [],
    };
  });
  movilesOut.sort((a, b) => b.turnosConNovedad - a.turnosConNovedad || a.unidad.localeCompare(b.unidad, "es", { numeric: true }));

  const items = new Map<string, { n: number; moviles: Set<string> }>();
  for (const t of ts)
    for (const i of novedadesDe(t)) {
      const e = items.get(i) ?? { n: 0, moviles: new Set<string>() };
      e.n++;
      e.moviles.add(t.unidad);
      items.set(i, e);
    }

  return {
    turnos: ts.length,
    km: ts.reduce((s, t) => s + km(t), 0),
    horas: ts.reduce((s, t) => s + horas(t), 0),
    turnosConNovedad: ts.filter((t) => novedadesDe(t).length > 0).length,
    moviles: movilesOut,
    porItem: [...items.entries()]
      .map(([item, e]) => ({ item, n: e.n, moviles: [...e.moviles].sort((a, b) => a.localeCompare(b, "es", { numeric: true })) }))
      .sort((a, b) => b.n - a.n),
    repetidas: movilesOut
      .flatMap((m) => m.fallas.filter((f) => f.n >= 3 && f.n / m.turnos >= 0.15).map((f) => ({ unidad: m.unidad, item: f.item, n: f.n })))
      .sort((a, b) => b.n - a.n),
    filas: ts.map((t) => ({
      id: t.id,
      unidad: t.unidad,
      ppu: t.ppu ?? null,
      patrullero: t.patrullero,
      iniciadoEn: t.iniciadoEn,
      cerradoEn: t.cerradoEn,
      kmInicial: t.kmInicial,
      kmFinal: t.kmFinal,
      combustibleInicial: t.combustibleInicial ?? null,
      combustibleFinal: t.combustibleFinal,
      novedadesInicio: t.novedadesInicio ?? [],
      novedadesTermino: t.novedadesChecklist ?? [],
      observaciones: t.observaciones,
    })),
  };
}
