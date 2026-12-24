import { describe, expect, it } from "vitest";
import { contar, csvServicios, filasServiciosDe, tablaPorIngreso, tablaPuntosFijos, tipoPuntoFijo, type Reporte } from "../src";

let n = 0;
function r(hora: string, tipoReporte: string, extra: Partial<Reporte> & { ingreso?: string; proc?: string } = {}): Reporte {
  const { ingreso = "SERVICIOS_ESPECIALES", proc = "SIN NOVEDAD", ...resto } = extra;
  return {
    id: `PLN-${String(++n).padStart(14, "0")}`,
    folio: "",
    creadoEn: new Date(`2026-11-${hora}-03:00`).toISOString(),
    usuarioId: "planilla-central",
    patrullero: "H1",
    halcon: "",
    unidad: "",
    tipo: "otro",
    direccion: "",
    ubicacion: null,
    unidadVecinal: 10,
    barrio: "Barrio Sur",
    procedimientoId: null,
    observaciones: "",
    adjuntos: [],
    complementos: [],
    leidoPorCentral: true,
    origen: "planilla",
    clasificacion: { tipoIngreso: ingreso, tipoReporte, tipoProcedimiento: proc },
    ...resto,
  } as Reporte;
}
const NOV = [Date.parse("2026-11-01T03:00:00Z"), Date.parse("2026-12-01T03:00:00Z")] as const;

describe("tabla de servicios de la planilla", () => {
  it("reconoce el tipo de punto fijo por el nombre", () => {
    expect(tipoPuntoFijo("METRO CONCHALÍ")).toBe("METRO");
    expect(tipoPuntoFijo("LICEO ALBERTO BLEST GANA")).toBe("COLEGIO");
    expect(tipoPuntoFijo("PASARELA ERNESTO RIED")).toBe("PASARELA");
    expect(tipoPuntoFijo("LOGROÑO 3980")).toBe("DOMICILIO EN CUSTODIA");
    expect(tipoPuntoFijo("ERNESTO RIED 5982")).toBe("OTRO PUNTO FIJO");
  });

  it("en Metro, varios halcones en el mismo turno y día son un solo servicio", () => {
    const filas = filasServiciosDe(
      [
        r("07T08:00", "PUNTO ESTÁTICO", { direccion: "METRO CONCHALÍ", patrullero: "A" }),
        r("07T09:30", "PUNTO ESTÁTICO", { direccion: "Metro Conchalí", patrullero: "B" }),
        r("07T15:00", "PUNTO ESTÁTICO", { direccion: "METRO CONCHALÍ", patrullero: "A" }),
      ],
      ...NOV,
    );
    const c = contar(filas);
    expect(c.total).toEqual({ s: 2, r: 3 });
    expect(c.porTurno["PRIMER TURNO"]).toEqual({ s: 1, r: 2 });
  });

  it("en otros puntos fijos el servicio es por halcón; patrulla mixta agrupa y patrullaje no", () => {
    const filas = filasServiciosDe(
      [
        r("07T08:00", "PUNTO ESTÁTICO", { direccion: "AV. EL GUANACO CON CALLE G", patrullero: "A" }),
        r("07T09:00", "PUNTO ESTÁTICO", { direccion: "EL GUANACO CON CALLE G", patrullero: "B" }),
        r("07T09:10", "PATRULLA MIXTA", { patrullero: "A" }),
        r("07T10:10", "PATRULLA MIXTA", { patrullero: "A" }),
        r("07T10:20", "PATRULLAJE PREVENTIVO", { ingreso: "ACCIÓN_PREVENTIVA" }),
        r("07T10:30", "PATRULLAJE PREVENTIVO", { ingreso: "ACCIÓN_PREVENTIVA" }),
      ],
      ...NOV,
    );
    const t = tablaPorIngreso(filas);
    const esp = t.find((g) => g.ingreso === "SERVICIOS_ESPECIALES")!;
    expect(esp.tipos.find((x) => x.tipo === "PUNTO ESTÁTICO")!.conteo.total).toEqual({ s: 2, r: 2 });
    expect(esp.tipos.find((x) => x.tipo === "PATRULLA MIXTA")!.conteo.total).toEqual({ s: 1, r: 2 });
    expect(t.find((g) => g.ingreso === "ACCIÓN_PREVENTIVA")!.total.total).toEqual({ s: 2, r: 2 });
    expect(tablaPuntosFijos(filas)).toHaveLength(1);
    expect(tablaPuntosFijos(filas)[0].punto).toBe("EL GUANACO CON CALLE G");
  });

  it("la madrugada es del turno de la noche anterior", () => {
    const filas = filasServiciosDe(
      [
        r("06T23:00", "PUNTO ESTÁTICO", { direccion: "METRO VIVACETA" }),
        r("07T02:00", "PUNTO ESTÁTICO", { direccion: "METRO VIVACETA" }),
      ],
      ...NOV,
    );
    expect(contar(filas).porTurno["TERCER TURNO"]).toEqual({ s: 1, r: 2 });
  });

  it("deja fuera lo que no es de la planilla o está fuera del periodo, y exporta sin nombres", () => {
    const filas = filasServiciosDe([r("07T08:00", "OTROS SERVICIOS"), { ...r("07T08:00", "OTROS SERVICIOS"), origen: "app" }, r("30T23:30", "OTROS SERVICIOS")], ...NOV);
    expect(contar(filas).total.r).toBe(2);
    const csv = csvServicios(filas);
    expect(csv.split("\r\n")[0]).toContain("SERVICIOS;REPORTES");
    expect(csv).not.toContain("H1");
  });
});
