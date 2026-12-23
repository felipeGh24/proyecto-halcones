import { describe, expect, it } from "vitest";
import { convertirHojaPlanilla, filtrarCalor, FILTRO_CALOR_INICIAL, puntosPlanillaDe, reporteDesdePlanilla, leerFilasPlanilla, BARRIOS } from "../src";

const CAB = ["FECHA", "HORA", "RANGO HORARIO", "TURNO", "NOMBRE", "RUN", "TELEFONO", "HALCON", "OPERADOR (RA) CENTRAL", "DIRECCIÓN", "LUGAR", "BARRIO", "UNIDAD VECINAL", "TIPO DE INGRESO", "TIPO REPORTE", "TIPO PROCEDIMIENTO", "ESTADO", "OBSERVACION", "HORA TERMINO"];
const fila = (fecha: string, hora: string, tipo: string) => [fecha, hora, "", "N-1", "Vecino Ejemplo", "11.111.111-1", "+56 9 0000 0000", "PRUEBA EJEMPLO", "", "CALLE EJEMPLO 123", "VÍA PÚBLICA", "SUR", "30", "ACCIÓN_PREVENTIVA", "PATRULLAJE PREVENTIVO", tipo, "SOLUCIONADO", "texto", ""];

describe("sincronización con la planilla central", () => {
  it("convierte una hoja mensual sin datos del vecino y con el mes en hora de Chile", () => {
    const r = convertirHojaPlanilla("Diciembre", [CAB, fila("22/12/2026", "00:55", "RIÑA PÚBLICA"), fila("", "", ""), fila("23/12/2026", "10:00", "SIN NOVEDAD")]);
    expect(r.registros).toHaveLength(2);
    expect(JSON.stringify(r)).not.toMatch(/Vecino Ejemplo|11\.111|0000 0000/);
    expect(r.desde).toBe("2026-12-01T03:00:00.000Z");
    expect(r.hasta).toBe("2027-01-01T03:00:00.000Z");
  });

  it("da los mismos ids que la importación desde Excel (no duplica lo ya importado)", () => {
    const desdeHoja = convertirHojaPlanilla("Diciembre", [CAB, fila("22/12/2026", "00:55", "RIÑA PÚBLICA")]).registros[0];
    const f = Object.fromEntries(CAB.map((k, i) => [k, fila("22/12/2026", "00:55", "RIÑA PÚBLICA")[i]]));
    const desdeExcel = reporteDesdePlanilla(leerFilasPlanilla([{ hoja: "Diciembre", filas: [f] }], BARRIOS, new Set()).reportes[0], "x");
    expect(desdeHoja.id).toBe(desdeExcel.id);
  });

  it("una hoja que no es de un mes no borra nada", () => {
    const r = convertirHojaPlanilla("Matriz", [CAB, fila("22/12/2026", "00:55", "HURTO")]);
    expect(r.desde).toBeNull();
  });

  it("filtros del mapa de calor: tipo, horario y solo con novedad", () => {
    const regs = convertirHojaPlanilla("Diciembre", [CAB, fila("20/12/2026", "02:00", "RIÑA PÚBLICA"), fila("20/12/2026", "15:00", "HURTO"), fila("20/12/2026", "16:00", "SIN NOVEDAD")]).registros;
    const ps = puntosPlanillaDe(regs);
    const ahora = Date.parse("2026-12-23T12:00:00Z");
    expect(filtrarCalor(ps, FILTRO_CALOR_INICIAL, ahora)).toHaveLength(2);
    expect(filtrarCalor(ps, { ...FILTRO_CALOR_INICIAL, soloNovedad: false }, ahora)).toHaveLength(3);
    expect(filtrarCalor(ps, { ...FILTRO_CALOR_INICIAL, rango: "MADRUGADA" }, ahora)).toHaveLength(1);
    expect(filtrarCalor(ps, { ...FILTRO_CALOR_INICIAL, tipo: "HURTO" }, ahora)).toHaveLength(1);
  });
});

describe("tope de tiempo para ubicar direcciones", () => {
  it("sin tiempo, deja el centro de la UV marcado como pendiente y no lo guarda", async () => {
    const { limitarTiempoUbicacion } = await import("../src");
    limitarTiempoUbicacion(-1);
    const r = convertirHojaPlanilla("Diciembre", [CAB, fila("21/12/2026", "11:00", "HURTO").map((v, i) => (i === 9 ? "PASAJE INVENTADO 987" : v))]);
    limitarTiempoUbicacion(null);
    expect(r.pendientes).toBe(1);
    expect(r.registros[0].ubicacionPendiente).toBe(true);
    const otra = convertirHojaPlanilla("Diciembre", [CAB, fila("21/12/2026", "11:00", "HURTO").map((v, i) => (i === 9 ? "PASAJE INVENTADO 987" : v))]);
    expect(otra.pendientes).toBe(0);
  });
});
