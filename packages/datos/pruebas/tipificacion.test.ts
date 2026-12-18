import { describe, expect, it } from "vitest";
import { tipificar } from "../src/tipificacion";

describe("tipificación automática de observaciones", () => {
  it("reconoce categorías sin importar tildes, mayúsculas ni plurales", () => {
    expect(tipificar("RIÑA ENTRE DOS SUJETOS EN LA PLAZA").principal).toBe("rina");
    expect(tipificar("se observan perros sueltos").principal).toBe("animales");
    expect(tipificar("Vecinos reportan luminaria apagada").principal).toBe("infraestructura");
    expect(tipificar("Vehículo abandonado en pasaje, se informa.").principal).toBe("vehiculo_abandonado");
    expect(tipificar("Grupo en esquina bebiendo alcohol").categorias).toEqual(expect.arrayContaining(["drogas_alcohol", "grupos"]));
  });

  it("«sin novedad» solo cuando no hay nada más", () => {
    expect(tipificar("SIN NOVEDAD A LA HORA").principal).toBe("sin_novedad");
    expect(tipificar("Sin novedad, salvo rayados en muro").principal).toBe("incivilidades");
  });

  it("la categoría más grave manda", () => {
    expect(tipificar("pelea con arma blanca").principal).toBe("armas");
  });

  it("sin coincidencias queda sin clasificar", () => {
    expect(tipificar("se conversa con encargado del recinto").principal).toBe("sin_clasificar");
  });

  it("no confunde palabras parecidas", () => {
    expect(tipificar("en la parte posterior del recinto").principal).toBe("sin_clasificar");
  });
});
