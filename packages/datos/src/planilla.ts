import { CATEGORIAS_PLANILLA, TIPOS_INGRESO, type EstadoPlanilla } from "./planilla-listas";

export * from "./planilla-listas";

/**
 * Clasificación de un procedimiento o reporte con los campos de la planilla de transcripción.
 * Todos son opcionales: se completan al crear, en terreno o al cerrar.
 */
export interface Clasificacion {
  /** TIPO DE INGRESO: código de TIPOS_INGRESO («DEMANDA_ESPONTANEA»…). */
  tipoIngreso?: string;
  /** TIPO REPORTE: uno de los tipos del ingreso («PATRULLAJE PREVENTIVO»…). */
  tipoReporte?: string;
  /** TIPO PROCEDIMIENTO: subgrupo de CATEGORIAS_PLANILLA («ROBO LUGAR HABITADO»…). */
  tipoProcedimiento?: string;
  /** LUGAR: establecimiento («VÍA PÚBLICA», «DOMICILIO PARTICULAR»…). */
  lugar?: string;
  /** ESTADO del caso. */
  estado?: EstadoPlanilla;
  /** Si se transfirió: a quién (Carabineros, Bomberos, DIMAO…). */
  transferidoA?: string;
  /** Resolución (inicio de procedimiento, derivado, orientación, no procede). */
  resolucion?: string;
  /** Datos del vecino que reporta. Reservados: solo los ven roles con datos personales. */
  reportante?: { nombre?: string; run?: string; telefono?: string };
}

/** «ROBO LUGAR HABITADO» → «Robo lugar habitado» (las siglas se mantienen). */
export function bonito(texto: string | undefined | null): string {
  if (!texto) return "";
  const t = texto.replace(/_/g, " ").toLowerCase().replace(/\s+/g, " ").trim();
  return t
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\b(mtt|dimao|bnup|vif|sosafe)\b/g, (s) => s.toUpperCase())
    .replace(/\b1425\b/, "1425");
}

/** Categoría a la que pertenece un TIPO PROCEDIMIENTO. */
export function categoriaDeSubgrupo(subgrupo: string | undefined): string | null {
  if (!subgrupo) return null;
  return CATEGORIAS_PLANILLA.find((c) => c.subgrupos.includes(subgrupo))?.nombre ?? null;
}

/** Tipos de reporte que admite un tipo de ingreso. */
export function tiposDeIngreso(codigo: string | undefined): string[] {
  return TIPOS_INGRESO.find((t) => t.codigo === codigo)?.tipos ?? [];
}

export function nombreIngreso(codigo: string | undefined): string {
  return TIPOS_INGRESO.find((t) => t.codigo === codigo)?.nombre ?? bonito(codigo);
}

/**
 * RANGO HORARIO de la planilla según la hora local (Santiago).
 * Supuesto mientras la municipalidad no confirme: madrugada 00:00–05:59, mañana 06:00–11:59, tarde 12:00–19:59, noche 20:00–23:59.
 */
export function rangoHorario(iso: string): "MADRUGADA" | "MAÑANA" | "TARDE" | "NOCHE" {
  const h = Number(new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", hourCycle: "h23" }).format(new Date(iso)));
  return h < 6 ? "MADRUGADA" : h < 12 ? "MAÑANA" : h < 20 ? "TARDE" : "NOCHE";
}

/** Sugerencias de TIPO PROCEDIMIENTO según el nombre de la clave radial (la Central puede cambiarlas). */
const POR_CLAVE: [RegExp, string][] = [
  [/^ebrios?$/i, "CONSUMO ALCOHOL VÍA PÚBLICA"],
  [/^drogas$/i, "CONSUMO DROGAS VÍA PÚBLICA"],
  [/^hurto$/i, "HURTO"],
  [/^riña$/i, "RIÑA PÚBLICA"],
  [/^accidente$/i, "ACCIDENTE TRÁNSITO"],
  [/^desorden$/i, "DESORDEN PÚBLICOS"],
  [/^agresión$/i, "LESIONES"],
  [/^lesionado$/i, "LESIONES"],
  [/asalto/i, "ROBO CON VIOLENCIA O INTIMIDACIÓN"],
  [/^disparos$/i, "DISPAROS INJUSTIFICADOS"],
  [/armado|armamento|explosivos/i, "PORTE/POSESIÓN DE ARMAS O EXPLOSIVOS"],
  [/^incendio$/i, "INCENDIO"],
  [/vehículo abandonado/i, "VEHÍCULO ABANDONADO"],
  [/ambulante/i, "COMERCIO ILEGAL"],
  [/^daños$/i, "DAÑOS A LA PROPIEDAD PÚBLICA O PRIVADA"],
  [/^alarma$/i, "ALARMA ACTIVADA"],
  [/sospechoso/i, "ACTIVIDAD SOSPECHOSA"],
  [/^homicidio$/i, "HOMICIDIOS"],
  [/^muerto$/i, "MUERTE Y HALLAZGO DE CADAVER"],
  [/^violación$/i, "VIOLACIÓN"],
  [/obstáculo/i, "CORTE DE TRÁNSITO"],
  [/no hay novedad|sin novedad/i, "SIN NOVEDAD"],
  [/ruidos/i, "RUIDOS MOLESTOS"],
];
export function sugerirTipoProcedimiento(nombreClave: string | undefined): string | undefined {
  if (!nombreClave) return undefined;
  return POR_CLAVE.find(([re]) => re.test(nombreClave.trim()))?.[1];
}

/** Quita campos vacíos (y el vecino si no trae nada). Devuelve undefined si no queda nada. */
export function limpiarClasificacion(c: Clasificacion | undefined): Clasificacion | undefined {
  if (!c) return undefined;
  const out: Clasificacion = {};
  for (const [k, v] of Object.entries(c) as [keyof Clasificacion, unknown][]) {
    if (k === "reportante") continue;
    if (typeof v === "string" && v.trim()) (out as Record<string, string>)[k] = v.trim();
  }
  const r = c.reportante;
  if (r) {
    const rr = Object.fromEntries(Object.entries(r).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, (v as string).trim()]));
    if (Object.keys(rr).length) out.reportante = rr;
  }
  return Object.keys(out).length ? out : undefined;
}
