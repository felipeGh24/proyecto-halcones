import { describe, expect, it } from "vitest";
import { BARRIOS, idPlanilla, leerFilasPlanilla, reporteDesdePlanilla, type FilaLeida } from "../src";

const fila = (extra: Partial<Record<string, string>> = {}): FilaLeida =>
  ({
    FECHA: "22/12/2026",
    HORA: "00:55",
    "RANGO HORARIO": "MADRUGADA",
    TURNO: "N-1",
    NOMBRE: "Vecino Ejemplo",
    RUN: "11.111.111-1",
    TELEFONO: "+56 9 0000 0000",
    HALCON: "PRUEBA EJEMPLO",
    "DIRECCIÓN": "CALLE EJEMPLO 123",
    BARRIO: "JUANITA_AGUIRRE",
    "UNIDAD VECINAL": "29",
    "TIPO DE INGRESO": "ACCIÓN_PREVENTIVA",
    "TIPO REPORTE": "PATRULLAJE PREVENTIVO",
    "TIPO PROCEDIMIENTO": "SIN NOVEDAD",
    ESTADO: "SOLUCIONADO",
    OBSERVACION: "Texto de ejemplo",
    ...extra,
  }) as FilaLeida;

describe("planilla central → archivo de Análisis", () => {
  it("la misma fila da siempre el mismo id", () => {
    const a = leerFilasPlanilla([{ hoja: "Diciembre", filas: [fila()] }], BARRIOS, new Set()).reportes[0];
    const b = leerFilasPlanilla([{ hoja: "Diciembre", filas: [fila()] }], BARRIOS, new Set()).reportes[0];
    expect(idPlanilla(a.huella)).toBe(idPlanilla(b.huella));
    expect(idPlanilla(a.huella)).toMatch(/^PLN-[0-9a-z]{14}$/);
    expect(idPlanilla(a.huella)).not.toBe(idPlanilla(a.huella + "x"));
  });

  it("nunca lleva NOMBRE, RUN ni TELÉFONO del vecino", () => {
    const r = leerFilasPlanilla([{ hoja: "Diciembre", filas: [fila()] }], BARRIOS, new Set()).reportes[0];
    const rep = reporteDesdePlanilla(r, "u1");
    expect(JSON.stringify(rep)).not.toMatch(/Vecino Ejemplo|11\.111\.111|0000 0000/);
    expect(rep.clasificacion?.reportante).toBeUndefined();
  });

  it("sin coordenadas, se ubica en el centro de su unidad vecinal", () => {
    const r = leerFilasPlanilla([{ hoja: "Diciembre", filas: [fila()] }], BARRIOS, new Set()).reportes[0];
    const rep = reporteDesdePlanilla(r, "u1");
    expect(rep.ubicacion).not.toBeNull();
    expect(rep.ubicacionAproximada).toBe(true);
    expect(rep.origen).toBe("planilla");
    expect(rep.barrio).toBe("Barrio Juanita Aguirre");
  });
});
