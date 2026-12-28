import { describe, expect, it } from "vitest";
import { conteoPorHora, enRangoHorario, franjaPico, horaEnRango, horasConDatos, textoHorario } from "../src/rango-horario";

describe("rango horario", () => {
  it("rango dentro del mismo día", () => {
    const r = { desde: 7, hasta: 14 };
    expect(horaEnRango(7, r)).toBe(true);
    expect(horaEnRango(13, r)).toBe(true);
    expect(horaEnRango(14, r)).toBe(false);
    expect(horaEnRango(6, r)).toBe(false);
  });

  it("rango que cruza la medianoche", () => {
    const r = { desde: 22, hasta: 7 };
    expect(horaEnRango(23, r)).toBe(true);
    expect(horaEnRango(0, r)).toBe(true);
    expect(horaEnRango(6, r)).toBe(true);
    expect(horaEnRango(7, r)).toBe(false);
    expect(horaEnRango(21, r)).toBe(false);
  });

  it("hasta las 24 incluye las 23 y desde = hasta es el día completo", () => {
    expect(horaEnRango(23, { desde: 19, hasta: 24 })).toBe(true);
    expect(horaEnRango(0, { desde: 19, hasta: 24 })).toBe(false);
    expect(horaEnRango(3, { desde: 5, hasta: 5 })).toBe(true);
  });

  it("usa la hora de Chile", () => {
    // 2026-12-28 02:30 UTC = 23:30 del 27 en Chile (UTC-3 en verano).
    expect(enRangoHorario("2026-12-28T02:30:00Z", { desde: 22, hasta: 7 })).toBe(true);
    expect(enRangoHorario("2026-12-28T02:30:00Z", { desde: 0, hasta: 6 })).toBe(false);
    expect(enRangoHorario("2026-12-28T02:30:00Z", null)).toBe(true);
  });

  it("texto", () => {
    expect(textoHorario({ desde: 22, hasta: 7 })).toBe("22:00 a 07:00");
    expect(textoHorario({ desde: 19, hasta: 24 })).toBe("19:00 a 24:00");
  });

  it("franja con más hechos, también cruzando la medianoche", () => {
    const c = Array.from({ length: 24 }, () => 1);
    c[23] = 10;
    c[0] = 10;
    c[1] = 10;
    const f = franjaPico(c, 4)!;
    expect(f.rango).toEqual({ desde: 22, hasta: 2 });
    expect(f.n).toBe(31);
    expect(franjaPico(Array(24).fill(0))).toBeNull();
  });

  it("primera y última hora con datos y conteo por hora", () => {
    const c = conteoPorHora(["2026-12-28T11:10:00Z", "2026-12-28T11:50:00Z", "2026-12-28T20:00:00Z"]);
    expect(c[8]).toBe(2);
    expect(c[17]).toBe(1);
    expect(horasConDatos(c)).toEqual({ primera: 8, ultima: 17 });
  });
});
