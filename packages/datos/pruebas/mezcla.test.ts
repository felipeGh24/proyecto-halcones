import { describe, expect, it } from "vitest";
import { mezclarProcedimiento } from "../src/cliente-servidor";
import type { Procedimiento } from "../src/tipos";

const base: Procedimiento = {
  id: "p1", folio: "P-1", claveNumero: 1, descripcion: "x", direccion: "Calle 1", ubicacion: { lat: 0, lng: 0 },
  unidadVecinal: null, barrio: null, estado: "asignado", movilId: "M1", creadoEn: "2026-12-22T10:00:00.000Z",
  unidades: [{ id: "M1", tipo: "movil", nombre: "M1", patrullero: "A", aCargo: true, estado: "asignado", asignadoEn: "2026-12-22T10:01:00.000Z", actualizadoEn: "2026-12-22T10:01:00.000Z" }],
  eventos: [{ estado: "asignado", en: "2026-12-22T10:01:00.000Z", porUsuarioId: "c", porNombre: "Central" }],
} as Procedimiento;

describe("mezclarProcedimiento (cambios casi simultáneos en dos equipos)", () => {
  it("conserva la corrección de la Central y el avance del patrullero", () => {
    const local = { ...base, direccion: "Calle 2" };
    const remoto: Procedimiento = {
      ...base,
      estado: "en_el_lugar",
      unidades: [{ ...base.unidades![0], estado: "en_el_lugar", actualizadoEn: "2026-12-22T10:05:00.000Z" }],
      eventos: [...base.eventos, { estado: "en_el_lugar", en: "2026-12-22T10:05:00.000Z", porUsuarioId: "a", porNombre: "A" }],
    };
    const r = mezclarProcedimiento(local, remoto);
    expect(r.direccion).toBe("Calle 2");
    expect(r.estado).toBe("en_el_lugar");
    expect(r.eventos).toHaveLength(2);
    expect(r.unidades![0].estado).toBe("en_el_lugar");
  });

  it("si lo último lo hizo este equipo, manda su estado", () => {
    const local: Procedimiento = { ...base, estado: "finalizado", eventos: [...base.eventos, { estado: "finalizado", en: "2026-12-22T10:09:00.000Z", porUsuarioId: "c", porNombre: "Central" }] };
    const remoto: Procedimiento = { ...base, estado: "en_desplazamiento", eventos: [...base.eventos, { estado: "en_desplazamiento", en: "2026-12-22T10:04:00.000Z", porUsuarioId: "a", porNombre: "A" }] };
    const r = mezclarProcedimiento(local, remoto);
    expect(r.estado).toBe("finalizado");
    expect(r.eventos.map((e) => e.estado)).toEqual(["asignado", "en_desplazamiento", "finalizado"]);
  });

  it("sin nada nuevo devuelve la versión local tal cual", () => {
    expect(mezclarProcedimiento(base, { ...base })).toBe(base);
  });
});
