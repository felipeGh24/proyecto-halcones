import { describe, expect, it } from "vitest";
import { respuestaEnVivo } from "../src/respuesta";
import type { Procedimiento } from "../src/tipos";

const t0 = Date.parse("2026-12-22T10:00:00.000Z");
const iso = (m: number) => new Date(t0 + m * 60000).toISOString();
// Clave 1: buscamos una de prioridad conocida en el catálogo.
const base = (cambios: Partial<Procedimiento>): Procedimiento =>
  ({ id: "p", folio: "P-1", claveNumero: 1, descripcion: "", direccion: "", ubicacion: { lat: 0, lng: 0 }, unidadVecinal: null, barrio: null,
     estado: "recibido", movilId: null, creadoEn: iso(0), eventos: [{ estado: "recibido", en: iso(0), porUsuarioId: "c", porNombre: "C" }], ...cambios }) as Procedimiento;
const unidad = (asignado: number, recibido?: number) => ({ id: "M1", tipo: "movil" as const, nombre: "M1", patrullero: "A", aCargo: true, estado: "asignado" as const,
  asignadoEn: iso(asignado), actualizadoEn: iso(asignado), ...(recibido != null ? { recibidoEn: iso(recibido) } : {}) });

describe("tiempos de respuesta", () => {
  it("sin despachar cuenta desde la llamada", () => {
    const r = respuestaEnVivo(base({}), t0 + 2 * 60000);
    expect(r.etapa).toBe("sin_despachar");
    expect(Math.round(r.minutosEtapa)).toBe(2);
  });

  it("un despacho sin aceptar por más de 3 minutos queda atrasado", () => {
    const p = base({ estado: "asignado", unidades: [unidad(1)] });
    expect(respuestaEnVivo(p, t0 + 2 * 60000).etapa).toBe("por_aceptar");
    expect(respuestaEnVivo(p, t0 + 5 * 60000).nivel).toBe("atrasado");
  });

  it("aceptado: en camino, y al llegar mide el total", () => {
    const p = base({ estado: "en_desplazamiento", unidades: [unidad(1, 2)] });
    expect(respuestaEnVivo(p, t0 + 3 * 60000).etapa).toBe("en_camino");
    const llegado = base({ estado: "en_el_lugar", unidades: [unidad(1, 2)], eventos: [...p.eventos, { estado: "en_el_lugar", en: iso(7), porUsuarioId: "a", porNombre: "A" }] });
    const r = respuestaEnVivo(llegado, t0 + 20 * 60000);
    expect(r.etapa).toBe("en_el_lugar");
    expect(Math.round(r.llegada!)).toBe(7);
    expect(Math.round(r.aceptacion!)).toBe(1);
    expect(r.nivel).toBe("ok");
    expect(r.texto).toBe("Llegó en 7 min");
  });
});
