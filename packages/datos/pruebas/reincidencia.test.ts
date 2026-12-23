import { describe, expect, it } from "vitest";
import { lugaresReincidentes, normalizarDireccion, respuestaPorSector } from "../src/reincidencia";
import type { Procedimiento } from "../src/tipos";

const t0 = Date.parse("2026-11-10T15:00:00.000Z");
const iso = (dias: number, min = 0) => new Date(t0 + dias * 86400000 + min * 60000).toISOString();
let k = 0;
const proc = (c: Partial<Procedimiento>): Procedimiento =>
  ({ id: `p${++k}`, folio: `P-${k}`, claveNumero: 13, descripcion: "", direccion: "", ubicacion: { lat: -33.38, lng: -70.67 }, unidadVecinal: 5, barrio: "Sur",
     estado: "finalizado", movilId: "M1", creadoEn: iso(0), eventos: [], ...c }) as Procedimiento;

describe("lugares reincidentes", () => {
  it("normaliza variantes de la misma dirección", () => {
    expect(normalizarDireccion("Av. Independencia #4.520")).toBe(normalizarDireccion("av independencia 4 520"));
    expect(normalizarDireccion("Pasaje Los Álamos N° 123")).toBe("pasaje los alamos 123");
  });

  it("agrupa por dirección exacta desde 3 procedimientos", () => {
    const ps = [
      proc({ direccion: "Pasaje Los Álamos 123", creadoEn: iso(0) }),
      proc({ direccion: "pasaje los alamos #123", creadoEn: iso(3) }),
      proc({ direccion: "Pasaje Los Alamos N° 123", creadoEn: iso(9), claveNumero: 1 }),
      proc({ direccion: "Pasaje Los Álamos 125", creadoEn: iso(9) }),
    ];
    const r = lugaresReincidentes(ps, { hasta: t0 + 10 * 86400000 });
    expect(r).toHaveLength(1);
    expect(r[0].n).toBe(3);
    expect(r[0].exacta).toBe(true);
    expect(r[0].diasDistintos).toBe(3);
  });

  it("con datos anonimizados agrupa por cuadra", () => {
    const ps = [0, 1, 2].map((d) => proc({ direccion: "", creadoEn: iso(d), ubicacion: { lat: -33.381, lng: -70.671 } }));
    const r = lugaresReincidentes(ps);
    expect(r[0].exacta).toBe(false);
    expect(r[0].etiqueta).toBe("Cuadra en Barrio Sur, UV 05");
  });

  it("no cuenta cancelados ni duplicados", () => {
    const ps = [proc({ direccion: "Calle 1 10" }), proc({ direccion: "Calle 1 10", estado: "cancelado" }), proc({ direccion: "Calle 1 10", duplicadoDe: "x" })];
    expect(lugaresReincidentes(ps)).toHaveLength(0);
  });
});

describe("tiempos de respuesta por sector", () => {
  it("calcula medianas y cumplimiento de la meta por unidad vecinal", () => {
    const u = (min: number) => [{ id: "M1", tipo: "movil", nombre: "M1", patrullero: "", aCargo: true, estado: "liberado", asignadoEn: iso(0, 1), recibidoEn: iso(0, 2), actualizadoEn: iso(0, min) }];
    const ev = (min: number) => [{ estado: "en_el_lugar", en: iso(0, min), porUsuarioId: "a", porNombre: "A" }];
    const ps = [
      proc({ unidadVecinal: 5, unidades: u(4) as never, eventos: ev(4) as never }),
      proc({ unidadVecinal: 5, unidades: u(12) as never, eventos: ev(12) as never }),
      proc({ unidadVecinal: 7, unidades: u(3) as never, eventos: ev(3) as never }),
    ];
    const r = respuestaPorSector(ps);
    expect(r.porSector[0].nombre).toBe("UV 05");
    expect(r.porSector[0].llegada).toBe(8);
    expect(r.comuna.n).toBe(3);
    expect(r.porSector.find((x) => x.nombre === "UV 07")!.cumplimiento).toBe(1);
  });
});

describe("puntos sin dirección", () => {
  it("«Sector UV…» se agrupa por cuadra y no como dirección", () => {
    const ps = [0, 1, 2].map((d) => proc({ direccion: "Sector UV 30, Barrio El Cortijo", creadoEn: iso(d), ubicacion: { lat: -33.3801, lng: -70.6702 } }));
    expect(lugaresReincidentes(ps)[0].exacta).toBe(false);
  });
});

describe("esquinas", () => {
  it("«A / B» y «B con A» son el mismo lugar", async () => {
    const { lugaresReincidentes } = await import("../src");
    const base = { estado: "finalizado", eventos: [], claveNumero: 64, ubicacion: { lat: -33.38, lng: -70.67 }, unidadVecinal: 30, barrio: null, movilId: null, descripcion: "" };
    const ps = ["MARSELLA / BRISTOL", "Bristol con Marsella", "MARSELLA ESQ. BRISTOL"].map((d, i) => ({ ...base, id: `p${i}`, folio: `${i}`, direccion: d, creadoEn: `2026-12-0${i + 1}T12:00:00Z` }));
    const l = lugaresReincidentes(ps as never, { minimo: 3, hasta: Date.parse("2026-12-20") });
    expect(l).toHaveLength(1);
    expect(l[0].n).toBe(3);
  });
});
