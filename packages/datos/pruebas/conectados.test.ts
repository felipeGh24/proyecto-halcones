import { describe, expect, it } from "vitest";
import { estaEnLinea, haceCuanto } from "../src/personal";

const AHORA = Date.parse("2026-12-28T16:00:00Z");
const hace = (min: number) => new Date(AHORA - min * 60_000).toISOString();

describe("conectados", () => {
  it("en línea si avisó hace menos de 3 minutos y no salió", () => {
    expect(estaEnLinea({ ultimaEn: hace(1), salioEn: null }, AHORA)).toBe(true);
    expect(estaEnLinea({ ultimaEn: hace(4), salioEn: null }, AHORA)).toBe(false);
  });

  it("al cerrar sesión deja de estar en línea aunque haya avisado recién", () => {
    expect(estaEnLinea({ ultimaEn: hace(1), salioEn: hace(0.5) }, AHORA)).toBe(false);
  });

  it("si volvió a entrar después de salir, está en línea", () => {
    expect(estaEnLinea({ ultimaEn: hace(0.5), salioEn: hace(2) }, AHORA)).toBe(true);
  });

  it("dice hace cuánto fue la última conexión", () => {
    expect(haceCuanto(hace(0.2), AHORA)).toBe("recién");
    expect(haceCuanto(hace(12), AHORA)).toBe("hace 12 min");
    expect(haceCuanto(hace(150), AHORA)).toBe("hace 3 h");
    expect(haceCuanto(hace(60 * 24), AHORA)).toBe("hace 1 día");
    expect(haceCuanto(hace(60 * 72), AHORA)).toBe("hace 3 días");
  });
});
