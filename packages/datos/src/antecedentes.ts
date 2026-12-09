import { esActivo } from "./estados";
import { distanciaMetros } from "./geo";
import type { NotaDomicilio, Procedimiento, Punto } from "./tipos";

/**
 * Antecedentes de una llamada, como en un CAD: qué pasó antes en esa dirección, si ya hay un procedimiento
 * por el mismo hecho (duplicado) y si el número que llama ya llamó antes.
 */

const DIA = 24 * 3600 * 1000;

/** Número chileno en 9 dígitos (sin +56). Devuelve null si no parece un teléfono. */
export function normalizarTelefono(t: string): string | null {
  let d = t.replace(/\D/g, "");
  if (d.startsWith("56") && d.length >= 11) d = d.slice(2);
  if (d.length === 8) d = `2${d}`; // fijo antiguo de Santiago sin el 2
  return d.length >= 8 && d.length <= 9 ? d : null;
}

/** +56 9 1234 5678 o +56 2 2345 6789. */
export function formatearTelefono(t: string): string {
  const d = normalizarTelefono(t) ?? t;
  if (d.length !== 9) return t;
  return `+56 ${d[0]} ${d.slice(1, 5)} ${d.slice(5)}`;
}

/** Para listados y análisis: solo los últimos 4 dígitos. */
export function ocultarTelefono(t: string): string {
  const d = normalizarTelefono(t) ?? t;
  return `···· ${d.slice(-4)}`;
}

const minusculas = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(avenida|av|pasaje|psje|calle)\b\.?/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Procedimientos anteriores en la misma dirección: a menos de `metros` del punto o con el mismo texto de dirección. */
export function historialDireccion(todos: Procedimiento[], punto: Punto, direccion = "", { dias = 90, metros = 40, excluirId, ahora = Date.now() }: { dias?: number; metros?: number; excluirId?: string; ahora?: number } = {}) {
  const desde = ahora - dias * DIA;
  const texto = minusculas(direccion);
  const lista = todos
    .filter((p) => p.id !== excluirId && !p.duplicadoDe && new Date(p.creadoEn).getTime() >= desde)
    // Mismo punto, o la misma dirección escrita a menos de 300 m (el punto puede haberse marcado distinto).
    .filter((p) => {
      const d = distanciaMetros(p.ubicacion, punto);
      return d <= metros || (d <= 300 && /\b[a-z]{3,} \d{1,5}\b/.test(texto) && minusculas(p.direccion) === texto);
    })
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  return { lista, dias, metros };
}

/**
 * Posibles duplicados: procedimientos activos, o creados hace poco, cerca del punto.
 * Si se da la clave, los de la misma clave van primero.
 */
export function posiblesDuplicados(todos: Procedimiento[], punto: Punto, { clave, minutos = 45, metros = 250, excluirId, ahora = Date.now() }: { clave?: number | null; minutos?: number; metros?: number; excluirId?: string; ahora?: number } = {}) {
  const desde = ahora - minutos * 60000;
  return todos
    .filter((p) => p.id !== excluirId && !p.duplicadoDe && p.estado !== "cancelado")
    .filter((p) => esActivo(p.estado) || new Date(p.creadoEn).getTime() >= desde)
    .map((p) => ({ p, metros: distanciaMetros(p.ubicacion, punto) }))
    .filter((x) => x.metros <= metros)
    .sort((a, b) => Number(b.p.claveNumero === clave) - Number(a.p.claveNumero === clave) || a.metros - b.metros)
    .slice(0, 3);
}

/** Llamadas anteriores del mismo número (procedimientos creados con él o llamadas unidas). */
export function llamadasDelNumero(todos: Procedimiento[], telefono: string, { dias = 90, excluirId, ahora = Date.now() }: { dias?: number; excluirId?: string; ahora?: number } = {}) {
  const tel = normalizarTelefono(telefono);
  if (!tel) return [];
  const desde = ahora - dias * DIA;
  return todos
    .filter((p) => p.id !== excluirId && new Date(p.creadoEn).getTime() >= desde)
    .filter((p) => p.telefono === tel || (p.llamadasExtra ?? []).some((l) => l.telefono === tel))
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
}

/** Notas de alerta a menos de `metros` del punto. */
export function notasCerca(notas: NotaDomicilio[], punto: Punto, metros = 60) {
  return notas.filter((n) => distanciaMetros(n.ubicacion, punto) <= metros);
}
