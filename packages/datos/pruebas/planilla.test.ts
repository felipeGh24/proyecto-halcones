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
  c.reiniciar("vacio");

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
  c.reiniciar("vacio");
  c.iniciarTurno("MOVIL-03", { patrullero: "Patrullero Demo", acompanante: "", kmInicial: 1000, combustible: "3/4", observaciones: [] }, patrullero, punto);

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
