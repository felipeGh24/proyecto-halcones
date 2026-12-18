import { resumen } from "./indicadores";
import type { Movil, Procedimiento, RegistroTurno, Reporte } from "./tipos";

/* ---------- Tiempos por grupo (turno, barrio, móvil…) ---------- */

export interface FilaTiempos {
  grupo: string;
  n: number;
  despacho: number | null;
  llegada: number | null;
  respuesta: number | null;
  cumplimiento: number | null;
  /** Mismo grupo en el periodo anterior (para comparar). */
  anterior: { n: number; respuesta: number | null; cumplimiento: number | null };
}

/**
 * Tiempos de despacho, llegada y respuesta (medianas) y cumplimiento de meta por grupo, con el periodo anterior al lado.
 * `grupos` puede devolver varios (un procedimiento con dos móviles cuenta para ambos).
 */
export function tiemposPorGrupo(actual: Procedimiento[], anterior: Procedimiento[], grupos: (p: Procedimiento) => string[], orden?: string[]): FilaTiempos[] {
  const agrupar = (ps: Procedimiento[]) => {
    const m = new Map<string, Procedimiento[]>();
    for (const p of ps) {
      if (p.estado === "cancelado") continue;
      for (const g of grupos(p)) if (g) m.set(g, [...(m.get(g) ?? []), p]);
    }
    return m;
  };
  const a = agrupar(actual);
  const b = agrupar(anterior);
  const nombres = orden ?? [...a.keys()].sort((x, y) => (a.get(y)?.length ?? 0) - (a.get(x)?.length ?? 0));
  return nombres.map((grupo) => {
    const r = resumen(a.get(grupo) ?? []);
    const ra = resumen(b.get(grupo) ?? []);
    return {
      grupo,
      n: r.total,
      despacho: r.despachoMediana,
      llegada: r.llegadaMediana,
      respuesta: r.respuestaMediana,
      cumplimiento: r.cumplimiento,
      anterior: { n: ra.total, respuesta: ra.respuestaMediana, cumplimiento: ra.cumplimiento },
    };
  });
}

/** Nombres de las unidades que atendieron un procedimiento (todas las enviadas, o el móvil a cargo). */
export function unidadesDe(p: Procedimiento, nombreMovil: Map<string, string>): string[] {
  const n = new Set((p.unidades ?? []).map((u) => u.nombre));
  if (n.size === 0 && p.movilId) n.add(nombreMovil.get(p.movilId) ?? p.movilId);
  return [...n];
}

/* ---------- Carga de trabajo por móvil y por patrullero ---------- */

export interface FilaCarga {
  nombre: string;
  /** Unidad (si se agrupa por patrullero, las que usó). */
  detalle: string;
  turnos: number;
  horas: number;
  procedimientos: number;
  porTurno: number | null;
  /** Horas atendiendo procedimientos (desde la asignación hasta el cierre, dentro del turno). */
  horasEnProcedimientos: number;
  /** Parte del turno en procedimientos (0–1). */
  enProcedimientos: number | null;
  /** Parte del turno libre para patrullaje preventivo (0–1). */
  preventivo: number | null;
  reportesPreventivos: number;
}

export interface CargaDeTrabajo {
  porMovil: FilaCarga[];
  porPatrullero: FilaCarga[];
  /** Toda la flota: parte del tiempo de turno en patrullaje preventivo. */
  preventivoFlota: number | null;
  horasTurno: number;
  horasEnProcedimientos: number;
}

const instante = (p: Procedimiento, e: string) => {
  const x = p.eventos.find((ev) => ev.estado === e)?.en;
  return x ? Date.parse(x) : null;
};

/**
 * Cuánto trabajo tuvo cada móvil y cada patrullero, y qué parte del turno quedó para patrullaje preventivo.
 * Un procedimiento se asigna al turno cuya unidad lo atendió y dentro de cuyo horario fue recibido.
 */
export function cargaDeTrabajo(turnos: RegistroTurno[], procedimientos: Procedimiento[], reportes: Reporte[], moviles: Movil[], desde: number, hasta: number): CargaDeTrabajo {
  const nombreMovil = new Map(moviles.map((m) => [m.id, m.nombre]));
  const ts = turnos.filter((t) => {
    const x = Date.parse(t.iniciadoEn);
    return x >= desde && x < hasta && t.cerradoEn;
  });
  const procs = procedimientos.filter((p) => p.estado !== "cancelado").map((p) => ({ p, unidades: unidadesDe(p, nombreMovil), t: Date.parse(p.creadoEn) }));

  interface Acum { turnos: number; horas: number; procs: Set<string>; horasProc: number; reportes: number; unidades: Set<string> }
  const nuevo = (): Acum => ({ turnos: 0, horas: 0, procs: new Set(), horasProc: 0, reportes: 0, unidades: new Set() });
  const porMovil = new Map<string, Acum>();
  const porPersona = new Map<string, Acum>();
  let horasTurno = 0;
  let horasEnProc = 0;

  for (const t of ts) {
    const ini = Date.parse(t.iniciadoEn);
    const fin = Date.parse(t.cerradoEn);
    if (!(fin > ini)) continue;
    const horas = (fin - ini) / 3600000;
    // Tramos ocupados en procedimientos (se unen los que se superponen para no contar dos veces).
    const tramos: [number, number][] = [];
    const ids: string[] = [];
    for (const x of procs) {
      if (x.t < ini || x.t >= fin || !x.unidades.includes(t.unidad)) continue;
      ids.push(x.p.id);
      const a = instante(x.p, "asignado") ?? x.t;
      const b = instante(x.p, "finalizado") ?? instante(x.p, "en_el_lugar");
      if (b == null) continue;
      tramos.push([Math.max(ini, a), Math.min(fin, b)]);
    }
    tramos.sort((x, y) => x[0] - y[0]);
    let ocupado = 0;
    let fila: [number, number] | null = null;
    for (const tr of tramos) {
      if (tr[1] <= tr[0]) continue;
      if (fila && tr[0] <= fila[1]) fila[1] = Math.max(fila[1], tr[1]);
      else {
        if (fila) ocupado += fila[1] - fila[0];
        fila = [...tr];
      }
    }
    if (fila) ocupado += fila[1] - fila[0];
    const horasProc = ocupado / 3600000;
    const reps = reportes.filter((r) => r.tipo !== "procedimiento" && r.unidad === t.unidad && Date.parse(r.creadoEn) >= ini && Date.parse(r.creadoEn) < fin).length;
    horasTurno += horas;
    horasEnProc += horasProc;
    const persona = t.halcon ? `${t.halcon} · ${t.patrullero}` : t.patrullero;
    for (const [mapa, clave, otro] of [
      [porMovil, t.unidad, persona],
      [porPersona, persona, t.unidad],
    ] as const) {
      const acc = mapa.get(clave) ?? nuevo();
      acc.turnos++;
      acc.horas += horas;
      ids.forEach((i) => acc.procs.add(i));
      acc.horasProc += horasProc;
      acc.reportes += reps;
      acc.unidades.add(otro);
      mapa.set(clave, acc);
    }
  }
  const filas = (m: Map<string, Acum>, etiquetaOtro: string): FilaCarga[] =>
    [...m.entries()]
      .map(([nombre, a]) => ({
        nombre,
        detalle: `${a.unidades.size} ${etiquetaOtro}${a.unidades.size === 1 ? "" : "s"}`,
        turnos: a.turnos,
        horas: a.horas,
        procedimientos: a.procs.size,
        porTurno: a.turnos ? a.procs.size / a.turnos : null,
        horasEnProcedimientos: a.horasProc,
        enProcedimientos: a.horas ? Math.min(1, a.horasProc / a.horas) : null,
        preventivo: a.horas ? Math.max(0, 1 - a.horasProc / a.horas) : null,
        reportesPreventivos: a.reportes,
      }))
      .sort((x, y) => y.procedimientos - x.procedimientos || x.nombre.localeCompare(y.nombre, "es", { numeric: true }));
  return {
    porMovil: filas(porMovil, "patrullero"),
    porPatrullero: filas(porPersona, "unidad"),
    preventivoFlota: horasTurno ? Math.max(0, 1 - horasEnProc / horasTurno) : null,
    horasTurno,
    horasEnProcedimientos: horasEnProc,
  };
}

/** Diferencia de minutos frente al periodo anterior: «▼ 1:20 vs anterior» (menos es mejor). */
export function cambioMinutos(actual: number | null, anterior: number | null): { texto: string; mejor: boolean | null } {
  if (actual == null || anterior == null) return { texto: "sin periodo anterior", mejor: null };
  const d = actual - anterior;
  if (Math.abs(d) < 0.05) return { texto: "igual que el periodo anterior", mejor: null };
  const m = Math.abs(d);
  const txt = m >= 1 ? `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, "0")} min` : `${Math.round(m * 60)} s`;
  return { texto: `${d < 0 ? "▼" : "▲"} ${txt} vs periodo anterior`, mejor: d < 0 };
}

/** Diferencia en puntos porcentuales: «▲ 6 pts vs anterior» (más es mejor). */
export function cambioPuntos(actual: number | null, anterior: number | null): { texto: string; mejor: boolean | null } {
  if (actual == null || anterior == null) return { texto: "sin periodo anterior", mejor: null };
  const d = Math.round((actual - anterior) * 100);
  if (d === 0) return { texto: "igual que el periodo anterior", mejor: null };
  return { texto: `${d > 0 ? "▲" : "▼"} ${Math.abs(d)} pts vs periodo anterior`, mejor: d > 0 };
}

