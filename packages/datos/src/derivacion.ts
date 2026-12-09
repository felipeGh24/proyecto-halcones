import { obtenerClave } from "./claves";
import { ESTADOS } from "./estados";
import { infoDeClave } from "./semaforo";
import type { Derivacion, Institucion, MedioDerivacion, Procedimiento } from "./tipos";

/** Instituciones a las que la Central deriva, con su número de emergencia en Chile. */
export const INSTITUCIONES: Record<Institucion, { nombre: string; corto: string; telefono?: string }> = {
  carabineros: { nombre: "Carabineros de Chile", corto: "Carabineros", telefono: "133" },
  pdi: { nombre: "Policía de Investigaciones", corto: "PDI", telefono: "134" },
  samu: { nombre: "SAMU", corto: "SAMU", telefono: "131" },
  bomberos: { nombre: "Bomberos", corto: "Bomberos", telefono: "132" },
  otra: { nombre: "Otra institución", corto: "Otra" },
};

export const MEDIOS: Record<MedioDerivacion, string> = {
  telefono: "Teléfono",
  radio: "Radio",
  whatsapp: "WhatsApp",
  correo: "Correo",
};

export function nombreDerivacion(d: Pick<Derivacion, "institucion" | "otra">): string {
  return d.institucion === "otra" ? d.otra?.trim() || "Otra institución" : INSTITUCIONES[d.institucion].corto;
}

/** Instituciones que suelen corresponder a cada clave (sugerencia; la Central decide). */
const SUGERIDAS: Record<number, Institucion[]> = {
  2: ["carabineros", "samu"],
  5: ["carabineros", "samu"],
  10: ["carabineros"],
  12: ["carabineros", "pdi"],
  13: ["carabineros"],
  14: ["carabineros", "samu"],
  25: ["carabineros"],
  26: ["carabineros", "pdi"],
  32: ["carabineros", "bomberos"],
  36: ["carabineros"],
  40: ["carabineros", "pdi", "samu"],
  41: ["bomberos", "samu"],
  44: ["samu"],
  47: ["carabineros", "pdi"],
  58: ["carabineros"],
  61: ["carabineros", "pdi"],
  66: ["carabineros"],
  69: ["carabineros", "pdi"],
  74: ["samu", "carabineros"],
  80: ["carabineros", "pdi", "samu"],
};

export function institucionesSugeridas(claveNumero: number): Institucion[] {
  return SUGERIDAS[claveNumero] ?? [];
}

const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * Texto de la derivación para leer por radio o teléfono, o enviar por WhatsApp o correo.
 * El número del que llamó solo va si la Central lo decide (es un dato personal).
 */
export function textoDerivacion(p: Procedimiento, institucion: Institucion, { otra, conTelefono = false, organizacion = "Municipalidad de Conchalí · Seguridad Pública" }: { otra?: string; conTelefono?: boolean; organizacion?: string } = {}): string {
  const clave = obtenerClave(p.claveNumero);
  const info = infoDeClave(p.claveNumero);
  const unidades = (p.unidades ?? []).filter((u) => u.estado !== "liberado");
  const lineas = [
    organizacion.toUpperCase(),
    `Derivación a ${institucion === "otra" ? otra?.trim() || "otra institución" : INSTITUCIONES[institucion].nombre}`,
    `Folio municipal: ${p.folio} · recibido ${fechaHora(p.creadoEn)}`,
    `Hecho: clave ${p.claveNumero} · ${clave?.nombre ?? ""} (prioridad ${info.etiqueta.toLowerCase()})`,
    `Dirección: ${p.direccion}${p.unidadVecinal ? ` (UV ${String(p.unidadVecinal).padStart(2, "0")}${p.barrio ? `, ${p.barrio}` : ""})` : ""}`,
    `Ubicación: https://www.google.com/maps?q=${p.ubicacion.lat.toFixed(6)},${p.ubicacion.lng.toFixed(6)}`,
    ...(p.descripcion ? [`Relato: ${p.descripcion}`] : []),
    `Estado: ${ESTADOS[p.estado].etiqueta}${unidades.length ? ` · en el lugar o en camino: ${unidades.map((u) => u.nombre).join(", ")}` : " · sin unidad municipal en el lugar"}`,
    ...(conTelefono && p.telefono ? [`Teléfono del denunciante: +56 ${p.telefono}`] : []),
  ];
  return lineas.join("\n");
}
