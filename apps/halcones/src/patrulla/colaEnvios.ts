import { useEffect, useState } from "react";
import { obtenerCliente, type EstadoProcedimiento, type EstadoUnidad, type NuevoReporte, type Punto, type Usuario } from "@plataforma/datos";

/**
 * Envíos del patrullero que no se pierden sin señal.
 * Si no hay conexión (o el envío falla por la red), la operación queda guardada en el celular
 * y se envía sola, en orden, apenas vuelve la conexión. Las fotos y videos ya viven en el equipo (IndexedDB).
 */

export type Operacion =
  | { tipo: "reporte"; datos: NuevoReporte }
  | { tipo: "estado"; procedimientoId: string; estado: EstadoProcedimiento; extra: { ubicacion?: Punto; resultado?: string; nota?: string } }
  | { tipo: "estado_unidad"; procedimientoId: string; unidadId: string; estado: EstadoUnidad }
  | { tipo: "mensaje"; procedimientoId: string; texto: string; unidadId: string };

export interface Pendiente {
  id: string;
  op: Operacion;
  por: Usuario;
  creadoEn: string;
  /** Texto para mostrar: «Reporte de patrullaje preventivo», «Estado: en el lugar»… */
  etiqueta: string;
}

const CLAVE = "plataforma.cola-envios.v1";
const oyentes = new Set<() => void>();

function leer(): Pendiente[] {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as Pendiente[];
  } catch {
    return [];
  }
}
function guardar(l: Pendiente[]) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(l));
  } catch {
    /* sin almacenamiento */
  }
  oyentes.forEach((f) => f());
}

/** ¿Hay conexión? (navigator.onLine; en pruebas se puede simular sin señal). */
export const hayConexion = () => (typeof navigator === "undefined" ? true : navigator.onLine);

function ejecutarAhora(op: Operacion, por: Usuario) {
  const c = obtenerCliente();
  switch (op.tipo) {
    case "reporte":
      return c.enviarReporte(op.datos, por);
    case "estado":
      return c.cambiarEstado(op.procedimientoId, op.estado, por, op.extra);
    case "estado_unidad":
      return c.actualizarUnidad(op.procedimientoId, op.unidadId, op.estado, por);
    case "mensaje":
      return c.enviarMensaje({ procedimientoId: op.procedimientoId, texto: op.texto, unidadId: op.unidadId }, por, false);
  }
}

const esErrorDeRed = (e: unknown) => e instanceof TypeError || (e instanceof Error && /network|fetch|conexi|offline/i.test(e.message));

/**
 * Envía ahora si hay señal; si no, guarda en la cola. Devuelve { enviado: true, resultado } o { enviado: false }.
 * Los errores que no son de red (por ejemplo, un dato inválido) se lanzan para mostrarlos al patrullero.
 */
export function enviarOGuardar<T = unknown>(op: Operacion, por: Usuario, etiqueta: string): { enviado: true; resultado: T } | { enviado: false } {
  if (hayConexion() && !leer().length) {
    try {
      return { enviado: true, resultado: ejecutarAhora(op, por) as T };
    } catch (e) {
      if (!esErrorDeRed(e)) throw e;
    }
  }
  guardar([...leer(), { id: `env-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, op, por, creadoEn: new Date().toISOString(), etiqueta }]);
  return { enviado: false };
}

let enviando = false;
/** Envía lo pendiente en orden. Se detiene en el primer error de red y reintenta después. */
export function vaciarCola(): number {
  if (enviando || !hayConexion()) return 0;
  enviando = true;
  let enviados = 0;
  try {
    let lista = leer();
    while (lista.length) {
      const [primero, ...resto] = lista;
      try {
        ejecutarAhora(primero.op, primero.por);
      } catch (e) {
        if (esErrorDeRed(e)) break;
        // Un error de datos (por ejemplo, el procedimiento ya se cerró) no debe bloquear la cola: se descarta.
      }
      enviados++;
      lista = resto;
      guardar(lista);
    }
  } finally {
    enviando = false;
  }
  return enviados;
}

/** Pendientes y estado de conexión, actualizados solos. Vacía la cola al volver la señal. */
export function useColaEnvios(alVaciar?: (n: number) => void) {
  const [pendientes, setPendientes] = useState<Pendiente[]>(leer);
  const [conexion, setConexion] = useState(hayConexion());
  useEffect(() => {
    const refrescar = () => setPendientes(leer());
    oyentes.add(refrescar);
    const intentar = () => {
      setConexion(hayConexion());
      const n = vaciarCola();
      if (n && alVaciar) alVaciar(n);
    };
    window.addEventListener("online", intentar);
    window.addEventListener("offline", intentar);
    const t = window.setInterval(intentar, 15_000);
    intentar();
    return () => {
      oyentes.delete(refrescar);
      window.removeEventListener("online", intentar);
      window.removeEventListener("offline", intentar);
      window.clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { pendientes, conexion };
}
