import { infoDeClave } from "./semaforo";
import type { Procedimiento } from "./tipos";

/**
 * Tiempos de respuesta de un procedimiento, en vivo:
 * recepción → despacho → aceptación del patrullero → llegada al lugar.
 * La meta (recepción → en el lugar) sale de la prioridad de la clave (semaforo.ts).
 */

/** Minutos que la Central espera a que el patrullero acepte un despacho antes de marcarlo atrasado. */
export const MINUTOS_PARA_ACEPTAR = 3;

export type EtapaRespuesta = "sin_despachar" | "por_aceptar" | "en_camino" | "en_el_lugar" | "cerrado";
export type NivelRespuesta = "ok" | "aviso" | "atrasado";

export interface TiemposRespuesta {
  etapa: EtapaRespuesta;
  /** Minutos que lleva en la etapa actual. */
  minutosEtapa: number;
  /** Minutos desde que se recibió la llamada. */
  minutosTotal: number;
  /** Meta recepción → en el lugar (null = según disponibilidad). */
  meta: number | null;
  nivel: NivelRespuesta;
  /** Tramos ya cumplidos, en minutos (null si aún no ocurre). */
  despacho: number | null;
  aceptacion: number | null;
  llegada: number | null;
  /** Texto corto para la cola: «Por aceptar 4 min». */
  texto: string;
}

const min = (a: string, b: number | string) => (new Date(typeof b === "number" ? b : b).getTime() - new Date(a).getTime()) / 60000;

function primerEvento(p: Procedimiento, estados: string[]): string | null {
  return p.eventos.find((e) => estados.includes(e.estado))?.en ?? null;
}

export function respuestaEnVivo(p: Procedimiento, ahora = Date.now()): TiemposRespuesta {
  const unidades = p.unidades ?? [];
  const aCargo = unidades.find((u) => u.aCargo && u.estado !== "liberado") ?? unidades.find((u) => u.aCargo) ?? unidades[0];
  const despachoEn = aCargo?.asignadoEn ?? primerEvento(p, ["asignado"]);
  const aceptadoEn = aCargo?.recibidoEn ?? primerEvento(p, ["en_desplazamiento"]);
  const llegadaEn = primerEvento(p, ["en_el_lugar", "en_procedimiento"]);
  const meta = infoDeClave(p.claveNumero).metaMinutos;
  const total = min(p.creadoEn, ahora);

  const cerrado = p.estado === "finalizado" || p.estado === "cancelado";
  const etapa: EtapaRespuesta = cerrado
    ? "cerrado"
    : llegadaEn
      ? "en_el_lugar"
      : !despachoEn || p.estado === "recibido"
        ? "sin_despachar"
        : !aceptadoEn
          ? "por_aceptar"
          : "en_camino";
  const desde = etapa === "sin_despachar" ? p.creadoEn : etapa === "por_aceptar" ? despachoEn! : etapa === "en_camino" ? aceptadoEn! : (llegadaEn ?? p.creadoEn);
  const minutosEtapa = Math.max(0, min(desde, ahora));

  // Atraso: antes de llegar se compara con la meta; un despacho sin aceptar, con MINUTOS_PARA_ACEPTAR.
  let nivel: NivelRespuesta = "ok";
  if (etapa === "sin_despachar" || etapa === "por_aceptar" || etapa === "en_camino") {
    if (meta != null) nivel = total >= meta ? "atrasado" : total >= meta * 0.7 ? "aviso" : "ok";
    if (etapa === "por_aceptar") {
      const n: NivelRespuesta = minutosEtapa >= MINUTOS_PARA_ACEPTAR ? "atrasado" : minutosEtapa >= MINUTOS_PARA_ACEPTAR * 0.66 ? "aviso" : "ok";
      if (n === "atrasado" || (n === "aviso" && nivel === "ok")) nivel = n;
    }
  }

  const m = (x: number) => (x < 1 ? "< 1 min" : `${Math.round(x)} min`);
  const texto =
    etapa === "sin_despachar" ? `Sin despachar ${m(minutosEtapa)}`
    : etapa === "por_aceptar" ? `Por aceptar ${m(minutosEtapa)}`
    : etapa === "en_camino" ? `En camino ${m(minutosEtapa)}`
    : etapa === "en_el_lugar" ? `Llegó en ${m(min(p.creadoEn, llegadaEn!))}`
    : "Cerrado";

  return {
    etapa,
    minutosEtapa,
    minutosTotal: total,
    meta,
    nivel,
    despacho: despachoEn ? min(p.creadoEn, despachoEn) : null,
    aceptacion: despachoEn && aceptadoEn ? min(despachoEn, aceptadoEn) : null,
    llegada: llegadaEn ? min(p.creadoEn, llegadaEn) : null,
    texto,
  };
}
