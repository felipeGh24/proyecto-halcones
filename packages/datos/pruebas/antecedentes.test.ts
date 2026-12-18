/** Antecedentes de una llamada: teléfono, historial de la dirección, duplicados y notas de domicilio. */
import { obtenerCliente } from "../src/cliente";
import { USUARIOS_DEMO } from "../src/auth";
import { formatearTelefono, historialDireccion, llamadasDelNumero, normalizarTelefono, notasCerca, ocultarTelefono, posiblesDuplicados } from "../src/antecedentes";

const operador = USUARIOS_DEMO.find((u) => u.rol === "operador")!;
const punto = { lat: -33.3861, lng: -70.6712 };
const cerca = { lat: -33.38625, lng: -70.67128 }; // ~20 m
const lejos = { lat: -33.395, lng: -70.66 };

describe("teléfonos", () => {
  it("normaliza números chilenos con o sin +56", () => {
    expect(normalizarTelefono("+56 9 1234 5678")).toBe("912345678");
    expect(normalizarTelefono("912345678")).toBe("912345678");
    expect(normalizarTelefono("22345678")).toBe("222345678");
    expect(normalizarTelefono("123")).toBeNull();
    expect(formatearTelefono("912345678")).toBe("+56 9 1234 5678");
    expect(ocultarTelefono("912345678")).toBe("···· 5678");
  });
});

describe("antecedentes en el cliente", () => {
  const c = obtenerCliente();
  c.reiniciar("vacio");

  it("guarda el número y encuentra las llamadas anteriores del mismo número", () => {
    const a = c.crearProcedimiento({ claveNumero: 66, descripcion: "", direccion: "Calle Ejemplo 123", ubicacion: punto, telefono: "+56 9 5555 0001" }, operador);
    expect(a.telefono).toBe("955550001");
    const previas = llamadasDelNumero(c.instantanea().procedimientos, "9 5555 0001");
    expect(previas.map((p) => p.id)).toEqual([a.id]);
    expect(llamadasDelNumero(c.instantanea().procedimientos, "9 5555 0001", { excluirId: a.id })).toEqual([]);
  });

  it("detecta un posible duplicado cerca y reciente, pero no uno lejano", () => {
    const ps = c.instantanea().procedimientos;
    expect(posiblesDuplicados(ps, cerca, { clave: 66 })).toHaveLength(1);
    expect(posiblesDuplicados(ps, lejos, { clave: 66 })).toHaveLength(0);
  });

  it("suma una llamada al mismo hecho sin crear otro procedimiento", () => {
    const a = c.instantanea().procedimientos[0];
    const antes = c.instantanea().procedimientos.length;
    c.agregarLlamada(a.id, { telefono: "9 5555 0002", descripcion: "Otro vecino" }, operador);
    const ahora = c.instantanea().procedimientos;
    expect(ahora).toHaveLength(antes);
    expect(ahora[0].llamadasExtra?.[0].telefono).toBe("955550002");
    expect(llamadasDelNumero(ahora, "955550002").map((p) => p.id)).toEqual([a.id]);
  });

  it("une un duplicado: se cierra y su llamada queda en el original", () => {
    const orig = c.instantanea().procedimientos[0];
    const dup = c.crearProcedimiento({ claveNumero: 66, descripcion: "Misma riña", direccion: "Calle Ejemplo 125", ubicacion: cerca, telefono: "955550003" }, operador);
    c.marcarDuplicado(dup.id, orig.id, operador);
    const ps = c.instantanea().procedimientos;
    const d = ps.find((p) => p.id === dup.id)!;
    expect(d.estado).toBe("cancelado");
    expect(d.duplicadoDe).toBe(orig.id);
    expect(ps.find((p) => p.id === orig.id)!.llamadasExtra?.some((l) => l.folio === dup.folio)).toBe(true);
    expect(() => c.marcarDuplicado(dup.id, orig.id, operador)).toThrow();
    // El duplicado no cuenta en el historial de la dirección.
    expect(historialDireccion(ps, punto).lista.map((p) => p.id)).toEqual([orig.id]);
  });

  it("guarda y quita notas de domicilio", () => {
    const n = c.agregarNotaDomicilio({ direccion: "Calle Ejemplo 123", ubicacion: punto, texto: "Perros sueltos" }, operador);
    expect(notasCerca(c.instantanea().notasDomicilio, cerca)).toHaveLength(1);
    expect(notasCerca(c.instantanea().notasDomicilio, lejos)).toHaveLength(0);
    expect(() => c.agregarNotaDomicilio({ direccion: "x", ubicacion: punto, texto: " " }, operador)).toThrow();
    c.quitarNotaDomicilio(n.id, operador);
    expect(c.instantanea().notasDomicilio).toHaveLength(0);
    expect(c.instantanea().auditoria.filter((a) => a.accion === "nota_domicilio")).toHaveLength(2);
  });
});

describe("historial por texto de dirección", () => {
  const base = { id: "", folio: "", claveNumero: 66, descripcion: "", unidadVecinal: 1, barrio: null, estado: "finalizado" as const, movilId: null, creadoEn: new Date().toISOString(), eventos: [] };
  it("une la misma calle y número aunque el punto esté corrido, pero no textos genéricos", () => {
    const a = { ...base, id: "a", direccion: "Av. Independencia 3499", ubicacion: { lat: -33.3861, lng: -70.6712 } };
    const b = { ...base, id: "b", direccion: "Sector UV 11, Barrio Sur", ubicacion: { lat: -33.3861, lng: -70.6712 } };
    const corrido = { lat: -33.3871, lng: -70.6712 }; // ~110 m
    expect(historialDireccion([a], corrido, "Independencia 3499").lista).toHaveLength(1);
    expect(historialDireccion([b], corrido, "Sector UV 11, Barrio Sur").lista).toHaveLength(0);
  });
});

describe("derivaciones", () => {
  const c = obtenerCliente();
  c.reiniciar("vacio");
  it("registra la derivación, la deja en la auditoría y arma la ficha sin el teléfono por defecto", async () => {
    const { textoDerivacion, institucionesSugeridas } = await import("../src/derivacion");
    const p = c.crearProcedimiento({ claveNumero: 13, descripcion: "Dos sujetos con arma", direccion: "Calle Ejemplo 123", ubicacion: punto, telefono: "955550009" }, operador);
    expect(institucionesSugeridas(13)).toContain("carabineros");
    const t = textoDerivacion(p, "carabineros");
    expect(t).toContain("Carabineros de Chile");
    expect(t).toContain(p.folio);
    expect(t).not.toContain("955550009");
    expect(textoDerivacion(p, "carabineros", { conTelefono: true })).toContain("+56 955550009");
    c.derivar(p.id, { institucion: "carabineros", medio: "telefono", referencia: "Parte 123" }, operador);
    expect(() => c.derivar(p.id, { institucion: "otra", medio: "correo" }, operador)).toThrow();
    const d = c.instantanea().procedimientos.find((x) => x.id === p.id)!.derivaciones!;
    expect(d).toHaveLength(1);
    expect(d[0].referencia).toBe("Parte 123");
    expect(c.instantanea().auditoria.some((a) => a.accion === "derivar" && a.procedimientoId === p.id)).toBe(true);
  });
});
