import { buscarLocal, centroideUV, unidadVecinalCercana } from "./geo";
import type { Punto } from "./tipos";

/**
 * Puntos fijos: lugares donde el municipio deja personal apostado durante el turno (estaciones de metro,
 * pasos bajo nivel, pasarelas, plazas…). El patrullero elige uno al iniciar turno a pie o en punto fijo, y la
 * Central lo ve en el mapa y puede despacharlo desde ahí.
 *
 * En la demo se guardan en este navegador; con la base de datos serán la tabla puntos_fijos y los verá todo el equipo.
 */
export interface PuntoFijo {
  id: string;
  nombre: string;
  direccion: string;
  /** null = falta marcarlo en el mapa. */
  ubicacion: Punto | null;
  unidadVecinal: number | null;
  /** Observaciones para el personal (horario, con quién coordinar, etc.). */
  notas?: string;
  activo: boolean;
  /** true si el punto es aproximado y falta confirmarlo en el mapa (Central › Lugares y puntos fijos). */
  estimado?: boolean;
}

/** Puntos fijos (estáticos) del municipio. 07-12-2026: son 4; Metro Vivaceta dejó de ser punto estático (sigue en el mapa como estación). */
const INICIALES: { id: string; nombre: string; direccion: string; ubicarCon?: string; uvAproximada?: number }[] = [
  { id: "pf-metro-conchali", nombre: "Metro Conchalí", direccion: "Av. Independencia con Av. Dorsal" },
  { id: "pf-metro-cardenal-caro", nombre: "Metro Cardenal Caro", direccion: "Av. Independencia con Av. Cardenal José María Caro" },
  // Sin dirección exacta todavía: se ubica aproximado (Independencia con Américo Vespucio) hasta confirmarlo.
  { id: "pf-paso-bajo-nivel", nombre: "Paso Bajo Nivel", direccion: "Paso bajo nivel (ubicación por confirmar)", ubicarCon: "Independencia con Americo Vespucio" },
  // Informado el 28-11-2026: «Módulo de Prevención Pasarela Mall», UV 10, Barrio Sur. Punto aproximado al centro de la UV 10.
  { id: "pf-pasarela", nombre: "Pasarela Mall", direccion: "Módulo de Prevención Pasarela Mall · UV 10, Barrio Sur", uvAproximada: 10 },
];

const CLAVE = "plataforma.puntos-fijos.v1";
/** Puntos que el municipio retiró: se quitan también de las listas ya guardadas en los equipos. */
const RETIRADOS = new Set(["pf-metro-vivaceta"]);

function ubicar(direccion: string): Punto | null {
  if (!direccion.trim()) return null;
  const r = buscarLocal(direccion, 3).find((x) => x.tipo === "esquina" || x.tipo === "direccion");
  return r && unidadVecinalCercana(r.punto) ? r.punto : null;
}

function conUV(p: Omit<PuntoFijo, "unidadVecinal">): PuntoFijo {
  return { ...p, unidadVecinal: p.ubicacion ? unidadVecinalCercana(p.ubicacion)?.uv ?? null : null };
}

function inicial(i: (typeof INICIALES)[number]): PuntoFijo {
  const exacta = i.ubicarCon ? null : ubicar(i.direccion);
  const aprox = exacta ?? (i.ubicarCon ? ubicar(i.ubicarCon) : null) ?? (i.uvAproximada ? centroideUV(i.uvAproximada) : null);
  return conUV({ id: i.id, nombre: i.nombre, direccion: i.direccion, ubicacion: aprox, activo: true, estimado: !exacta && !!aprox });
}

function iniciales(): PuntoFijo[] {
  return INICIALES.map(inicial);
}

export function leerPuntosFijos(): PuntoFijo[] {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as PuntoFijo[] | null;
    if (Array.isArray(g)) {
      // Los puntos iniciales que quedaron guardados sin ubicación reciben la aproximada (y el nombre actualizado).
      return g.filter((p) => !RETIRADOS.has(p.id)).map((p) => {
        const i = INICIALES.find((x) => x.id === p.id);
        if (!i || p.ubicacion) return p;
        const n = inicial(i);
        return { ...p, nombre: n.nombre, direccion: p.direccion || n.direccion, ubicacion: n.ubicacion, unidadVecinal: n.unidadVecinal, estimado: n.estimado };
      });
    }
  } catch {
    /* sin almacenamiento */
  }
  return iniciales();
}

function escribir(lista: PuntoFijo[]) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
    window.dispatchEvent(new CustomEvent("plataforma-puntos"));
  } catch {
    /* sin espacio */
  }
}

/** Crea o actualiza un punto fijo; calcula la unidad vecinal desde el punto. */
export function guardarPuntoFijo(p: Omit<PuntoFijo, "unidadVecinal" | "id"> & { id?: string }): PuntoFijo {
  const lista = leerPuntosFijos();
  const id = p.id ?? `pf-${Date.now().toString(36)}`;
  // Guardado desde la Central: el punto queda confirmado.
  const nuevo = conUV({ ...p, id, nombre: p.nombre.trim(), direccion: p.direccion.trim(), estimado: false });
  escribir(lista.some((x) => x.id === id) ? lista.map((x) => (x.id === id ? nuevo : x)) : [...lista, nuevo]);
  return nuevo;
}

export function eliminarPuntoFijo(id: string) {
  escribir(leerPuntosFijos().filter((x) => x.id !== id));
}

/** Vuelve a la lista inicial (solo demo). */
export function restablecerPuntosFijos() {
  escribir(iniciales());
}
