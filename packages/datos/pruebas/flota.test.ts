import { describe, expect, it } from "vitest";
import { analizarFlota, itemDeNovedad } from "../src";
import { generarDemo } from "../src/demo/semilla";

describe("Análisis → Flota", () => {
  const ahora = Date.UTC(2026, 10, 26, 18);
  const d = generarDemo(ahora);
  const f = analizarFlota(d.historialTurnos, d.procedimientos, d.moviles, ahora - 30 * 86400000, ahora + 1);

  it("el ejemplo trae checklist de inicio y término en cada turno", () => {
    expect(d.historialTurnos.every((t) => t.modalidad !== "movil" || (t.checklistInicio && t.checklistTermino))).toBe(true);
  });

  it("resume por móvil y detecta fallas que se repiten", () => {
    expect(f.turnos).toBeGreaterThan(50);
    expect(f.km).toBeGreaterThan(0);
    expect(f.moviles.length).toBeGreaterThan(5);
    expect(f.repetidas.some((r) => r.item === "Neumáticos")).toBe(true);
    expect(f.porItem[0].n).toBeGreaterThanOrEqual(f.porItem[f.porItem.length - 1].n);
    expect(f.filas.length).toBe(f.turnos);
  });

  it("toma el nombre del ítem antes de los dos puntos", () => {
    expect(itemDeNovedad("Neumáticos: Regular")).toBe("Neumáticos");
    expect(itemDeNovedad("Radio")).toBe("Radio");
  });
});
