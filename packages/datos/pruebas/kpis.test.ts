import { describe, expect, it } from "vitest";
import { cambioMinutos, cambioPuntos, cargaDeTrabajo, tiemposPorGrupo } from "../src/kpis";
import type { Procedimiento, RegistroTurno } from "../src/tipos";

const H = 3600000;
const base = Date.parse("2026-12-10T08:00:00-03:00");
const iso = (ms: number) => new Date(ms).toISOString();

function proc(id: string, inicio: number, minAsignar: number, minLlegar: number, minFin: number, unidad: string, barrio: string): Procedimiento {
  return {
    id,
    folio: id,
    claveNumero: 66,
    creadoEn: iso(inicio),
    estado: "finalizado",
    barrio,
    unidades: [{ id: unidad, tipo: "movil", nombre: unidad }],
    movilId: null,
    eventos: [
      { estado: "recibido", en: iso(inicio) },
      { estado: "asignado", en: iso(inicio + minAsignar * 60000) },
      { estado: "en_el_lugar", en: iso(inicio + minLlegar * 60000) },
      { estado: "finalizado", en: iso(inicio + minFin * 60000) },
    ],
  } as unknown as Procedimiento;
}

const turno = (unidad: string, patrullero: string, ini: number, horas: number) =>
  ({ id: `${unidad}-${ini}`, unidad, patrullero, modalidad: "movil", iniciadoEn: iso(ini), cerradoEn: iso(ini + horas * H) }) as unknown as RegistroTurno;

describe("KPI de tiempos por grupo y carga de trabajo", () => {
  it("calcula medianas por grupo y compara con el periodo anterior", () => {
    const actual = [proc("a", base, 1, 5, 30, "Móvil 01", "Barrio Sur"), proc("b", base + H, 3, 9, 40, "Móvil 01", "Barrio Sur")];
    const anterior = [proc("c", base - 30 * 24 * H, 2, 12, 30, "Móvil 01", "Barrio Sur")];
    const [f] = tiemposPorGrupo(actual, anterior, (p) => [p.barrio ?? ""]);
    expect(f.grupo).toBe("Barrio Sur");
    expect(f.n).toBe(2);
    expect(f.despacho).toBe(2);
    expect(f.respuesta).toBe(7);
    expect(f.anterior.respuesta).toBe(12);
  });

  it("descuenta del turno el tiempo en procedimientos (sin contar dos veces los que se superponen)", () => {
    const procs = [proc("a", base + H, 0, 10, 60, "Móvil 01", "Barrio Sur"), proc("b", base + H + 30 * 60000, 0, 10, 60, "Móvil 01", "Barrio Sur")];
    const c = cargaDeTrabajo([turno("Móvil 01", "Ana", base, 8)], procs, [], [], base - H, base + 24 * H);
    expect(c.porMovil[0].procedimientos).toBe(2);
    expect(c.porMovil[0].horasEnProcedimientos).toBeCloseTo(1.5);
    expect(c.preventivoFlota).toBeCloseTo(1 - 1.5 / 8);
    expect(c.porPatrullero[0].nombre).toBe("Ana");
  });

  it("textos de comparación: menos minutos y más cumplimiento es mejor", () => {
    expect(cambioMinutos(4, 5.5)).toEqual({ texto: "▼ 1:30 min vs periodo anterior", mejor: true });
    expect(cambioPuntos(0.8, 0.74).mejor).toBe(true);
    expect(cambioPuntos(0.7, 0.74).texto).toBe("▼ 4 pts vs periodo anterior");
  });
});
