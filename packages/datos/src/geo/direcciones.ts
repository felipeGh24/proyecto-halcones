import type { Punto } from "../tipos";
import { buscarCalle, calles, metros, puntoMasCercano, type Calle } from "./callejero";
import { DIRECCIONES_OSM } from "./direcciones-osm";

/**
 * Direcciones reales de Conchalí (calle + número + punto de la casa) tomadas de OpenStreetMap y embebidas en el sistema.
 * Sirven para ubicar un número exacto y, entre dos números conocidos, para calcular el punto de los demás.
 * Se actualizan con scripts/direcciones-osm.mjs.
 */
export interface DireccionConocida {
  /** Calle del callejero a la que pertenece (nombre oficial). */
  calle: string;
  /** Número tal como viene («1234», «1234-A»). */
  textoNumero: string;
  /** Parte numérica (NaN si no tiene). */
  numero: number;
  punto: Punto;
  /** Nombre del lugar, si tiene (colegio, banco, CESFAM…). */
  nombre: string;
}

let cache: DireccionConocida[] | null = null;
let porCalle: Map<string, DireccionConocida[]> | null = null;

/** Decide a qué calle del callejero corresponde cada nombre de calle de las direcciones (por nombre y cercanía). */
function resolverCalle(nombre: string, punto: Punto, candidatas: Map<string, Calle[]>): Calle | null {
  let lista = candidatas.get(nombre);
  if (!lista) {
    const exacta = calles().get(nombre);
    lista = exacta ? [exacta] : [];
    for (const c of buscarCalle(nombre, 4)) if (c.puntaje >= 0.7 && !lista.includes(c.calle)) lista.push(c.calle);
    candidatas.set(nombre, lista);
  }
  let mejor: { c: Calle; d: number } | null = null;
  for (const c of lista) {
    const d = puntoMasCercano(c, punto).distancia;
    if (d <= 90 && (!mejor || d < mejor.d - 5)) mejor = { c, d };
  }
  return mejor?.c ?? null;
}

/** Todas las direcciones conocidas (se decodifican la primera vez que se usan). */
export function direccionesConocidas(): DireccionConocida[] {
  if (cache) return cache;
  const corte = DIRECCIONES_OSM.indexOf("\n");
  const nombres = JSON.parse(DIRECCIONES_OSM.slice(0, corte)) as string[];
  const candidatas = new Map<string, Calle[]>();
  cache = [];
  for (const fila of DIRECCIONES_OSM.slice(corte + 1).split(";")) {
    const [c, num, y, x, ...resto] = fila.split(",");
    const punto = { lat: parseInt(y, 36) / 1e5 - 33.5, lng: parseInt(x, 36) / 1e5 - 70.8 };
    const calle = resolverCalle(nombres[parseInt(c, 36)], punto, candidatas);
    if (!calle) continue;
    cache.push({ calle: calle.nombre, textoNumero: num, numero: parseInt(num, 10), punto, nombre: resto.join(",").trim() });
  }
  return cache;
}

/** Direcciones con número de una calle, ordenadas por número. */
export function direccionesDeCalle(calle: string): DireccionConocida[] {
  if (!porCalle) {
    porCalle = new Map();
    for (const d of direccionesConocidas()) {
      if (Number.isNaN(d.numero)) continue;
      const l = porCalle.get(d.calle) ?? [];
      l.push(d);
      porCalle.set(d.calle, l);
    }
    for (const l of porCalle.values()) l.sort((a, b) => a.numero - b.numero);
  }
  return porCalle.get(calle) ?? [];
}

/** Dirección conocida más cercana a un punto (para nombrar un clic en el mapa). */
export function direccionCercana(p: Punto, maximoMetros = 30): { direccion: DireccionConocida; distancia: number } | null {
  let mejor: { direccion: DireccionConocida; distancia: number } | null = null;
  for (const d of direccionesConocidas()) {
    if (Number.isNaN(d.numero)) continue;
    if (Math.abs(d.punto.lat - p.lat) > 0.0005 || Math.abs(d.punto.lng - p.lng) > 0.0006) continue;
    const dist = metros(d.punto, p);
    if (dist <= maximoMetros && (!mejor || dist < mejor.distancia)) mejor = { direccion: d, distancia: dist };
  }
  return mejor;
}
