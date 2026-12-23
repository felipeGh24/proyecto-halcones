/** Planilla de transcripción y estados propios del patrullero. */
import { obtenerCliente } from "../src/cliente";
import { USUARIOS_DEMO } from "../src/auth";
import { bonito, CATEGORIAS_PLANILLA, categoriaDeSubgrupo, rangoHorario, TIPOS_INGRESO } from "../src/planilla";
import { TURNOS } from "../src/formato";

const operador = USUARIOS_DEMO.find((u) => u.rol === "operador")!;
const patrullero = USUARIOS_DEMO.find((u) => u.rol === "patrullero")!;
const punto = { lat: -33.385, lng: -70.672 };

describe("listas de la planilla", () => {
  it("trae los 4 tipos de ingreso y las 8 categorías con sus tipos de procedimiento", () => {
    expect(TIPOS_INGRESO.map((t) => t.codigo)).toEqual(["CENTRAL_DE_SEGURIDAD_PÚBLICA_1425", "ACCIÓN_PREVENTIVA", "DEMANDA_ESPONTANEA", "SERVICIOS_ESPECIALES"]);
    expect(CATEGORIAS_PLANILLA).toHaveLength(8);
    expect(categoriaDeSubgrupo("ROBO LUGAR HABITADO")).toBe("DELITOS CONTRA LA PROPIEDAD NO VIOLENTOS");
    expect(bonito("SERVICIO TRANSITO MTT")).toBe("Servicio transito MTT");
  });

  it("rango horario y turnos con los nombres de la planilla", () => {
    expect(rangoHorario("2026-12-18T03:30:00-03:00")).toBe("MADRUGADA");
    expect(rangoHorario("2026-12-18T10:00:00-03:00")).toBe("MAÑANA");
    expect(rangoHorario("2026-12-18T15:00:00-03:00")).toBe("TARDE");
    expect(rangoHorario("2026-12-18T21:00:00-03:00")).toBe("NOCHE");
    expect([TURNOS.manana.etiqueta, TURNOS.tarde.etiqueta, TURNOS.noche.etiqueta]).toEqual(["A-1", "B-1", "N-1"]);
  });
});

describe("clasificación de procedimientos", () => {
  const c = obtenerCliente();
  beforeAll(() => c.reiniciar("vacio"));

  it("sugiere el tipo de procedimiento por la clave y guarda lo que manda la Central", () => {
    const p = c.crearProcedimiento({ claveNumero: 27, descripcion: "", direccion: "Plaza", ubicacion: punto, clasificacion: { tipoIngreso: "DEMANDA_ESPONTANEA", lugar: "VÍA PÚBLICA", reportante: { nombre: "Vecino de ejemplo", run: "", telefono: "" } } }, operador);
    expect(p.clasificacion).toEqual({ tipoProcedimiento: "CONSUMO ALCOHOL VÍA PÚBLICA", tipoIngreso: "DEMANDA_ESPONTANEA", lugar: "VÍA PÚBLICA", reportante: { nombre: "Vecino de ejemplo" } });
  });

  it("al clasificar queda en la auditoría qué cambió", () => {
    const p = c.instantanea().procedimientos[0];
    c.clasificar(p.id, { estado: "TRANSFERIDO", transferidoA: "CARABINEROS" }, operador);
    const x = c.instantanea().procedimientos.find((q) => q.id === p.id)!;
    expect(x.clasificacion?.estado).toBe("TRANSFERIDO");
    expect(x.clasificacion?.lugar).toBe("VÍA PÚBLICA");
    expect(c.instantanea().auditoria[0].detalle).toContain("Planilla · estado: Transferido");
  });
});

describe("estados propios del patrullero", () => {
  const c = obtenerCliente();
  beforeAll(() => {
    c.reiniciar("vacio");
    c.iniciarTurno("MOVIL-03", { patrullero: "Patrullero Demo", acompanante: "", kmInicial: 1000, combustible: "3/4", observaciones: [] }, patrullero, punto);
  });

  it("en colación no se le propone ni se le puede despachar", () => {
    c.fijarActividad("MOVIL-03", { tipo: "colacion" }, patrullero);
    const m = c.instantanea().moviles.find((x) => x.id === "MOVIL-03")!;
    expect(m.actividad?.tipo).toBe("colacion");
    expect(m.actividad?.porCentral).toBe(false);
    const p = c.crearProcedimiento({ claveNumero: 2, descripcion: "", direccion: "X", ubicacion: punto }, operador);
    expect(() => c.despachar(p.id, "MOVIL-03", operador)).toThrow();
  });

  it("la Central le asigna un servicio especial y después lo deja disponible", () => {
    c.fijarActividad("MOVIL-03", { tipo: "servicio_especial", detalle: "FISCALIZACIÓN VEHICULAR" }, operador);
    expect(c.instantanea().moviles.find((x) => x.id === "MOVIL-03")!.actividad).toMatchObject({ tipo: "servicio_especial", detalle: "FISCALIZACIÓN VEHICULAR", porCentral: true });
    c.fijarActividad("MOVIL-03", null, operador);
    expect(c.instantanea().moviles.find((x) => x.id === "MOVIL-03")!.actividad).toBeNull();
  });

  it("un patrullero no puede cambiar el estado de otra unidad", () => {
    const otro = { ...patrullero, id: "otro-patrullero" };
    expect(() => c.fijarActividad("MOVIL-03", { tipo: "tramite" }, otro)).toThrow();
  });
});

import { codigoBarrio, filasPlanilla, leerFilasPlanilla, valoresFila } from "../src/planilla-filas";

describe("filas de la planilla, exportar e importar", () => {
  const BARRIOS = ["Barrio Vivaceta-Barón", "Barrio El Cortijo", "Barrio Sur"];

  it("códigos de barrio como en la planilla", () => {
    expect(codigoBarrio("Barrio Vivaceta-Barón")).toBe("VIVACETA_BARON");
    expect(codigoBarrio("Barrio El Cortijo")).toBe("EL_CORTIJO");
  });

  it("lee filas llenas, ignora las vacías de la plantilla y no repite las ya importadas", () => {
    const filas = [
      { FECHA: new Date(Date.UTC(2026, 0, 15)), HORA: new Date(Date.UTC(1899, 11, 30, 22, 40)), TURNO: "N-1", HALCON: "D3-Funcionario Ejemplo", "DIRECCIÓN": "Pasaje Ejemplo 1234", LUGAR: "VÍA PÚBLICA", BARRIO: "EL_CORTIJO", "UNIDAD VECINAL": 32, "TIPO DE INGRESO": "DEMANDA_ESPONTANEA", "TIPO REPORTE": "PATRULLAJE PREVENTIVO", "TIPO PROCEDIMIENTO": "RUIDOS MOLESTOS", ESTADO: "SOLUCIONADO", OBSERVACION: "Se solicita bajar el volumen" },
      { BARRIO: "JUANITA_AGUIRRE", "UNIDAD VECINAL": 28, "TIPO DE INGRESO": "DEMANDA_ESPONTANEA", ESTADO: "PENDIENTE" },
      { FECHA: "16-01-2026", HORA: "08:05", "DIRECCIÓN": "Av. Ejemplo 500", "TIPO REPORTE": "PUNTO ESTÁTICO", "TIPO DE INGRESO": "SERVICIOS_ESPECIALES" },
    ];
    const ya = new Set<string>();
    const r = leerFilasPlanilla([{ hoja: "Enero", filas }], BARRIOS, ya);
    expect(r.reportes).toHaveLength(2);
    const [a, b] = r.reportes;
    expect(a.barrio).toBe("Barrio El Cortijo");
    expect(a.halcon).toBe("D3");
    expect(a.tipo).toBe("procedimiento");
    expect(a.clasificacion.tipoProcedimiento).toBe("RUIDOS MOLESTOS");
    expect(new Date(a.creadoEn).toISOString()).toBe("2026-01-16T01:40:00.000Z");
    expect(b.tipo).toBe("punto_estatico");
    expect(leerFilasPlanilla([{ hoja: "Enero", filas }], BARRIOS, ya).reportes).toHaveLength(0);
  });

  it("al importar quedan como filas «planilla anterior» con sus valores", () => {
    const c = obtenerCliente();
    c.reiniciar("vacio");
    const { reportes } = leerFilasPlanilla([{ hoja: "Enero", filas: [{ FECHA: "15-01-2026", HORA: "10:00", TURNO: "A-1", "DIRECCIÓN": "Calle Ejemplo 1", BARRIO: "SUR", "UNIDAD VECINAL": 3, "TIPO DE INGRESO": "ACCIÓN_PREVENTIVA", "TIPO REPORTE": "PATRULLAJE PREVENTIVO", "TIPO PROCEDIMIENTO": "SIN NOVEDAD", ESTADO: "SOLUCIONADO", NOMBRE: "Vecino Ejemplo" }] }], ["Barrio Sur"], new Set());
    expect(c.importarReportes(reportes, operador)).toBe(1);
    expect(c.importarReportes(reportes, operador)).toBe(0);
    const [fila] = filasPlanilla(c.instantanea().procedimientos, c.instantanea().reportes);
    expect(fila.origen).toBe("importado");
    const v = valoresFila(fila, false);
    expect(v.slice(2, 5)).toEqual(["MAÑANA", "A-1", ""]);
    expect(v[11]).toBe("SUR");
    // Los datos del vecino se quedan en la planilla: no se importan (decisión 23-12-2026).
    expect(valoresFila(fila, true)[4]).toBe("");
  });
});

describe("apoyo: suena en toda la flota y cualquiera puede sumarse", () => {
  const c = obtenerCliente();
  c.reiniciar("vacio");
  const otro = { ...patrullero, id: "u-otro", nombre: "Patrullero Dos" };

  it("otro patrullero en colación se suma: deja la colación y queda en camino", () => {
    c.reiniciar("vacio");
    c.iniciarTurno("MOVIL-03", { patrullero: "Patrullero Uno", acompanante: "", kmInicial: 1000, combustible: "3/4", observaciones: [] }, patrullero, punto);
    c.iniciarTurno("MOVIL-04", { patrullero: "Patrullero Dos", acompanante: "", kmInicial: 2000, combustible: "3/4", observaciones: [] }, otro, punto);
    c.fijarActividad("MOVIL-04", { tipo: "colacion" }, otro);
    const p = c.pedirApoyo("MOVIL-03", patrullero, { lat: -33.391024, lng: -70.674514 });
    expect(p.direccion).toBe("Avenida Independencia 4009"); // calle y número desde el GPS, no «Ubicación de…»
    c.sumarseApoyo(p.id, "MOVIL-04", otro);
    const x = c.instantanea().procedimientos.find((q) => q.id === p.id)!;
    expect(x.estado).toBe("en_desplazamiento");
    expect(x.unidades?.find((u) => u.id === "MOVIL-04")?.aCargo).toBe(true);
    expect(c.instantanea().moviles.find((m) => m.id === "MOVIL-04")!.actividad).toBeNull();
    expect(() => c.sumarseApoyo(p.id, "MOVIL-03", patrullero)).toThrow("propia");
  });

  it("al cerrar el turno se puede corregir un km inicial mal escrito", () => {
    c.reiniciar("vacio");
    c.iniciarTurno("MOVIL-05", { patrullero: "Patrullero Uno", acompanante: "", kmInicial: 842500, combustible: "3/4", observaciones: [] }, patrullero, punto);
    expect(() => c.cerrarTurno("MOVIL-05", patrullero, { kmFinal: 84300 })).toThrow("menor");
    c.cerrarTurno("MOVIL-05", patrullero, { kmFinal: 84300, kmInicialErroneo: true });
    expect(c.instantanea().moviles.find((m) => m.id === "MOVIL-05")!.turno).toBeNull();
    expect(c.instantanea().auditoria[0].detalle).toContain("estaba mal");
  });
});
