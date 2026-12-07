import { describe, expect, it } from "vitest";
import { clavesConCambio, frasesResumen, porTurno, zonasDeCalor } from "../src";
import { generarDemo } from "../src/demo/semilla";
import type { Procedimiento } from "../src";

const DIA = 86400000;

function p(id: string, lat: number, lng: number, clave = 67, horasAtras = 5, ahora = Date.UTC(2026, 10, 26, 18)): Procedimiento {
  const en = new Date(ahora - horasAtras * 3600000).toISOString();
  return { id, folio: id, claveNumero: clave, descripcion: "", direccion: "", ubicacion: { lat, lng }, unidadVecinal: null, barrio: null, estado: "finalizado", movilId: null, creadoEn: en, eventos: [{ estado: "recibido", en, porUsuarioId: "u", porNombre: "U" }] };
}

describe("informe de gestión · zonas de calor", () => {
  it("junta los casos cercanos en una zona y no repite zonas que se solapan", () => {
    const foco = Array.from({ length: 8 }, (_, i) => p(`a${i}`, -33.383 + i * 0.0003, -70.672 + i * 0.0003));
    const otro = Array.from({ length: 4 }, (_, i) => p(`b${i}`, -33.395 + i * 0.0002, -70.655));
    const suelto = [p("c", -33.375, -70.665)];
    const z = zonasDeCalor([...foco, ...otro, ...suelto], [], [], 5);
    expect(z.map((x) => x.n)).toEqual([8, 4]);
    expect(z[0].rango).toBe(1);
    expect(z[0].variacion).toBeNull();
    expect(z[0].participacion).toBeCloseTo(8 / 13);
  });

  it("compara con el periodo anterior y cuenta la presencia preventiva", () => {
    const ahora = Date.UTC(2026, 10, 26, 18);
    const d = generarDemo(ahora);
    const desde = ahora - 30 * DIA;
    const act = d.procedimientos.filter((x) => Date.parse(x.creadoEn) >= desde);
    const ant = d.procedimientos.filter((x) => Date.parse(x.creadoEn) >= desde - 30 * DIA && Date.parse(x.creadoEn) < desde);
    const rep = d.reportes.filter((r) => Date.parse(r.creadoEn) >= desde);
    const z = zonasDeCalor(act, ant, rep);
    expect(z.length).toBeGreaterThan(0);
    expect(z.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < z.length; i++) expect(z[i - 1].n).toBeGreaterThanOrEqual(z[i].n);
    const claves = clavesConCambio(act, ant);
    expect(claves.length).toBeGreaterThan(0);
    const frases = frasesResumen(act, ant, z, claves);
    expect(frases[0]).toMatch(/Se registraron \d+ procedimientos/);
    expect(frases.join(" ")).toContain("zona de calor");
    expect(porTurno(act).reduce((s, t) => s + t.n, 0)).toBe(act.filter((x) => x.estado !== "cancelado").length);
  });

  it("sin procedimientos no inventa zonas", () => {
    expect(zonasDeCalor([], [])).toEqual([]);
    expect(frasesResumen([], [], [], [])).toEqual(["No se registraron procedimientos en el periodo."]);
  });
});
