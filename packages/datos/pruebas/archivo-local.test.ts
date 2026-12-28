import { describe, expect, it } from "vitest";
import { juntarFilas, marcaDe } from "../src/archivo-local";

const f = (id: string, t: string, v = 1) => ({ coleccion: "reportes", id, datos: { v }, borrado: false, actualizado_en: t });

describe("copia local del archivo de Análisis", () => {
  it("junta la copia con los cambios nuevos sin duplicar", () => {
    const base = [f("a", "2026-12-01T00:00:00Z"), f("b", "2026-12-02T00:00:00Z")];
    const r = juntarFilas(base, [f("b", "2026-12-28T00:00:00Z", 2), f("c", "2026-12-28T01:00:00Z")]);
    expect(r).toHaveLength(3);
    expect(r.find((x) => x.id === "b")?.datos).toEqual({ v: 2 });
  });
  it("sin cambios devuelve la misma copia", () => {
    const base = [f("a", "2026-12-01T00:00:00Z")];
    expect(juntarFilas(base, [])).toBe(base);
  });
  it("la marca es el cambio más reciente", () => {
    expect(marcaDe([f("a", "2026-12-01T00:00:00Z"), f("b", "2026-12-05T00:00:00Z")])).toBe("2026-12-05T00:00:00Z");
    expect(marcaDe([], "2026-12-03T00:00:00Z")).toBe("2026-12-03T00:00:00Z");
  });
});
