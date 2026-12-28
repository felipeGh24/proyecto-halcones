import { describe, expect, it } from "vitest";
import { evaluarPuntosFijos, explicarAlza, pronosticoSemana, type Procedimiento, type Reporte } from "../src";

const DIA = 86400000;
const AHORA = Date.parse("2026-12-28T15:00:00Z");
let n = 0;
function proc(diasAtras: number, horaChile: number, uv: number, clave = 1, lat = -33.38, lng = -70.67): Procedimiento {
  const t = AHORA - diasAtras * DIA;
  const d = new Date(t);
  // Hora de Chile (UTC−3 en verano).
  const iso = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), horaChile + 3, 0)).toISOString();
  return {
    id: `p${++n}`,
    folio: `P-${n}`,
    claveNumero: clave,
    descripcion: "",
    direccion: "",
    ubicacion: { lat, lng },
    unidadVecinal: uv,
    barrio: "Barrio Sur",
    estado: "finalizado",
    movilId: null,
    creadoEn: iso,
    eventos: [],
  } as unknown as Procedimiento;
}

describe("inteligencia heurística", () => {
  it("pronostica más hechos donde y en el turno en que se repiten, y mide la semana pasada", () => {
    const procs: Procedimiento[] = [];
    for (let s = 0; s < 12; s++) for (let i = 0; i < 4; i++) procs.push(proc(s * 7 + i, 23, 10));
    for (let s = 0; s < 12; s += 3) procs.push(proc(s * 7 + 1, 10, 22));
    const p = pronosticoSemana(procs, AHORA, 5);
    expect(p.celdas[0].uv).toBe(10);
    expect(p.celdas[0].turno).toBe("TERCER TURNO");
    expect(p.celdas[0].probabilidad).toBeGreaterThan(0.9);
    expect(p.precision).not.toBeNull();
    expect(p.precision!.conHechos).toBeGreaterThanOrEqual(1);
  });

  it("explica un alza por los tipos que subieron", () => {
    const procs = [proc(2, 12, 5, 7), proc(3, 12, 5, 7), proc(4, 12, 5, 7), proc(5, 12, 5, 7), proc(20, 12, 5, 7), proc(25, 12, 5, 3)];
    const ex = explicarAlza(procs, AHORA);
    expect(ex[0].ahora).toBe(4);
    expect(ex[0].habitual).toBe(0.5);
  });

  it("compara los hechos cerca de un punto fijo con y sin servicio", () => {
    const reportes: Reporte[] = [];
    // Servicio en el punto los días pares de los últimos 60 días.
    for (let d = 0; d < 60; d += 2) {
      reportes.push({
        id: `r${d}`,
        origen: "planilla",
        creadoEn: new Date(AHORA - d * DIA - 2 * 3600000).toISOString(),
        direccion: "METRO CONCHALÍ",
        ubicacion: { lat: -33.38, lng: -70.67 },
        unidadVecinal: 10,
        barrio: "Barrio Sur",
        clasificacion: { tipoReporte: "PUNTO ESTÁTICO", tipoProcedimiento: "SIN NOVEDAD" },
      } as unknown as Reporte);
    }
    // Hechos cerca solo los días impares (sin servicio).
    const procs: Procedimiento[] = [];
    for (let d = 1; d < 60; d += 2) procs.push(proc(d, 12, 10));
    const ev = evaluarPuntosFijos(reportes, procs, AHORA);
    expect(ev).toHaveLength(1);
    expect(ev[0].tasaCon).toBeLessThan(ev[0].tasaSin);
    expect(ev[0].cambio).toBeLessThan(0);
  });
});
