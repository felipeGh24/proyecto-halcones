import { describe, expect, it } from "vitest";
import { desplazamientos, SEPARACION_MIN } from "../src/separar";

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("separar íconos encimados", () => {
  it("un ícono solo no se mueve", () => {
    expect(desplazamientos([{ x: 10, y: 10 }, { x: 200, y: 200 }])).toEqual([[0, 0], [0, 0]]);
  });

  it("los que caen en el mismo lugar se abren en abanico sin tocarse", () => {
    const pts = [{ x: 100, y: 100 }, { x: 101, y: 102 }, { x: 99, y: 98 }, { x: 103, y: 100 }];
    const d = desplazamientos(pts);
    const fin = pts.map((p, i) => ({ x: p.x + d[i][0], y: p.y + d[i][1] }));
    for (let i = 0; i < fin.length; i++) for (let j = i + 1; j < fin.length; j++) expect(dist(fin[i], fin[j])).toBeGreaterThanOrEqual(SEPARACION_MIN - 2);
  });

  it("también separa cadenas de íconos cercanos", () => {
    const pts = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 40, y: 0 }];
    const d = desplazamientos(pts);
    const fin = pts.map((p, i) => ({ x: p.x + d[i][0], y: p.y + d[i][1] }));
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(dist(fin[i], fin[j])).toBeGreaterThanOrEqual(SEPARACION_MIN - 2);
  });
});
