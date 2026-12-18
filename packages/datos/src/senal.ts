import { hace } from "./formato";
import type { EstadoUbicacionEnVivo } from "./tipos";

/** Minutos sin posición del celular a partir de los cuales se considera que la unidad perdió la señal. */
export const SIN_SENAL_MS = 2 * 60_000;

export interface Senal {
  /** vivo: GPS del celular reciente; sin: con turno pero sin GPS o señal antigua; otro: sin información. */
  tipo: "vivo" | "sin" | "otro";
  texto: string;
}

/** Texto corto para la Central y Georreferenciado sobre de dónde viene la posición de una unidad. */
export function describirSenal(u: { ubicacionEnVivo?: EstadoUbicacionEnVivo; ultimaSenal?: string; precision?: number }, ahora = Date.now()): Senal {
  const reciente = !!u.ultimaSenal && ahora - new Date(u.ultimaSenal).getTime() < SIN_SENAL_MS;
  if (u.ubicacionEnVivo === "activa") {
    if (reciente) return { tipo: "vivo", texto: `GPS en vivo${u.precision ? ` · ± ${u.precision} m` : ""} · ${hace(u.ultimaSenal!)}` };
    return { tipo: "sin", texto: `GPS sin señal · último dato ${u.ultimaSenal ? hace(u.ultimaSenal) : "—"}` };
  }
  if (u.ubicacionEnVivo === "denegada") return { tipo: "sin", texto: "Sin GPS (el patrullero no dio permiso) · posición estimada" };
  if (u.ubicacionEnVivo === "no_disponible") return { tipo: "sin", texto: "Sin GPS en el equipo · posición estimada" };
  return { tipo: "otro", texto: u.ultimaSenal ? `Señal ${hace(u.ultimaSenal)}` : "Sin señal" };
}
