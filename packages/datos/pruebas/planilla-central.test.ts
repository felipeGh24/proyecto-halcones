import { describe, expect, it } from "vitest";
import { BARRIOS, claveDeTipoPlanilla, claveRadialDeTipo, esClavePlanilla, etiquetaClave, infoDeClave, filasPlanilla, idPlanilla, leerFilasPlanilla, obtenerClave, procedimientoDesdePlanilla, reporteDesdePlanilla, type FilaLeida } from "../src";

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

describe("hechos de la planilla como procedimientos", () => {
  const rep = (tipo: string, extra: Partial<Record<string, string>> = {}) =>
    reporteDesdePlanilla(leerFilasPlanilla([{ hoja: "Diciembre", filas: [fila({ "TIPO PROCEDIMIENTO": tipo, ...extra })] }], BARRIOS, new Set()).reportes[0], "u1");

  it("«SIN NOVEDAD» no es un procedimiento; un hecho sí, cerrado y con su clave", () => {
    expect(procedimientoDesdePlanilla(rep("SIN NOVEDAD"))).toBeNull();
    const p = procedimientoDesdePlanilla(rep("RIÑA PÚBLICA", { "HORA TERMINO": "01:40" }))!;
    expect(p.origen).toBe("planilla");
    expect(p.estado).toBe("finalizado");
    expect(obtenerClave(p.claveNumero)?.nombre).toBe("Riña pública");
    expect(infoDeClave(p.claveNumero).semaforo).toBe("rojo");
    // Recibido 00:55, término 01:40 → 45 minutos después.
    expect((Date.parse(p.eventos[1].en) - Date.parse(p.eventos[0].en)) / 60000).toBe(45);
  });

  it("cada tipo tiene su nombre y la prioridad de la clave radial más parecida", () => {
    const n = (t: string) => obtenerClave(claveRadialDeTipo(t))?.nombre;
    expect(n("ROBO LUGAR HABITADO")).toBe("Robo");
    expect(n("ROBO CON VIOLENCIA O INTIMIDACIÓN")).toBe("Asalto mano armada");
    expect(n("VIOLENCIA INTRAFAMILIAR")).toBe("Agresión");
    expect(n("ALUMBRADO PÚBLICO FUERA DE SERVICIO")).toBe("Normalice los servicios");
    const a = claveDeTipoPlanilla("ALUMBRADO PÚBLICO FUERA DE SERVICIO");
    expect(a).toBe(claveDeTipoPlanilla("alumbrado público fuera de servicio"));
    expect(etiquetaClave(a)).toBe("Alumbrado público fuera de servicio");
    expect(infoDeClave(a).semaforo).toBe("verde");
    expect(esClavePlanilla(a)).toBe(true);
  });

  it("no se repiten en la planilla de transcripción", () => {
    const r = rep("HURTO");
    const p = procedimientoDesdePlanilla(r)!;
    expect(filasPlanilla([p], [r])).toHaveLength(1);
  });
});
