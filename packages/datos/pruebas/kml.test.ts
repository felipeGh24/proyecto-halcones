import { beforeEach, describe, expect, it } from "vitest";
import { importarKml, leerKml, sugerirDestino } from "../src/kml";
import { leerPuntosInteres } from "../src/puntos-interes";
import { leerPuntosFijos } from "../src/puntos-fijos";

// localStorage mínimo para las pruebas (Node no lo trae).
class Memoria {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

// Ejemplo con la forma en que Google My Maps exporta: Document › Folder (capa) › Placemark.
const KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Conchalí Seguridad</name>
<Folder><name>GAMAS</name>
  <Placemark><name>GAMA 1</name><description><![CDATA[Municipalidad<br>Independencia con La Palma]]></description><Point><coordinates>-70.6741,-33.3846,0</coordinates></Point></Placemark>
  <Placemark><name>Gama-02 DIMAO</name><Point><coordinates>-70.6690,-33.3901,0</coordinates></Point></Placemark>
</Folder>
<Folder><name>SAPU y SAR</name>
  <Placemark><name>SAPU Alberto Bachelet</name><Point><coordinates>-70.6521,-33.3802,0</coordinates></Point></Placemark>
</Folder>
<Folder><name>Puntos estáticos</name>
  <Placemark><name>Paso Bajo Nivel</name><Point><coordinates>-70.6612,-33.3955,0</coordinates></Point></Placemark>
</Folder>
<Folder><name>Ferias libres</name>
  <Placemark><name>Feria Pedro Fontova</name><Point><coordinates>-70.6600,-33.3750,0</coordinates></Point></Placemark>
  <Placemark><name>Cuadrante 1</name><Polygon><outerBoundaryIs><LinearRing><coordinates>-70.67,-33.38,0 -70.66,-33.38,0 -70.66,-33.39,0 -70.67,-33.38,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
</Folder>
</Document></kml>`;

describe("importar KML de Google My Maps", () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: Memoria }).localStorage = new Memoria();
    (globalThis as unknown as { window: { dispatchEvent: () => void } }).window = { dispatchEvent: () => undefined } as never;
    (globalThis as unknown as { CustomEvent: unknown }).CustomEvent = class {} as never;
  });

  it("lee carpetas, puntos y cuenta las áreas aparte", () => {
    const l = leerKml(KML);
    expect(l.puntos).toHaveLength(5);
    expect(l.otrasFormas).toBe(1);
    expect(l.carpetas.map((c) => [c.nombre, c.sugerido])).toEqual([
      ["GAMAS", "gama"],
      ["SAPU y SAR", "salud"],
      ["Puntos estáticos", "fijos"],
      ["Ferias libres", "capa"],
    ]);
    expect(l.puntos[0].descripcion).toBe("Municipalidad\nIndependencia con La Palma");
  });

  it("rechaza archivos que no son KML", () => {
    expect(() => leerKml("hola")).toThrow(/KML/);
  });

  it("sugiere el grupo por los nombres si la carpeta es genérica", () => {
    expect(sugerirDestino("Capa sin nombre", ["5ª Comisaría", "Retén Eneas Gonel"])).toBe("policia");
  });

  it("ubica exacto los recintos existentes, crea la capa propia y actualiza el punto fijo", () => {
    const l = leerKml(KML);
    const r = importarKml(l, Object.fromEntries(l.carpetas.map((c) => [c.nombre, c.sugerido])));
    expect(r.actualizados).toEqual(expect.arrayContaining(["GAMA 1 · Municipalidad (edificio consistorial)", "GAMA 2 · Dirección de Medio Ambiente, Aseo y Ornato (DIMAO)"]));
    const todos = leerPuntosInteres();
    const g1 = todos.find((p) => p.id === "gama-1")!;
    expect(g1.ubicacion).toEqual({ lat: -33.3846, lng: -70.6741 });
    expect(g1.estimado).toBe(false);
    expect(todos.find((p) => p.id === "sapu-bachelet")!.ubicacion).toEqual({ lat: -33.3802, lng: -70.6521 });
    const feria = todos.find((p) => p.capa === "Ferias libres")!;
    expect(feria.nombre).toBe("Feria Pedro Fontova");
    const pbn = leerPuntosFijos().find((p) => p.id === "pf-paso-bajo-nivel")!;
    expect(pbn.ubicacion).toEqual({ lat: -33.3955, lng: -70.6612 });
    expect(pbn.estimado).toBe(false);
    // Importar dos veces no duplica.
    importarKml(l, Object.fromEntries(l.carpetas.map((c) => [c.nombre, c.sugerido])));
    expect(leerPuntosInteres().filter((p) => p.capa === "Ferias libres")).toHaveLength(1);
  });
});
