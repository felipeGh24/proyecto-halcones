/**
 * Tipificación automática de las observaciones que escriben los equipos de terreno.
 *
 * No usa inteligencia artificial ni servicios externos: busca palabras clave (sin tildes ni mayúsculas, con
 * plurales y conjugaciones comunes) y asigna una o más categorías. Es gratis, inmediato, funciona sin internet
 * y el equipo puede agregar palabras propias a cada categoría (se guardan en este navegador).
 * Más adelante se puede sumar un modelo de lenguaje para los textos que ninguna regla reconoce.
 */

export interface CategoriaTipificacion {
  id: string;
  nombre: string;
  color: string;
  /** Raíces o frases (sin tildes, en minúsculas). Una raíz termina en «*» para aceptar terminaciones: «rob*» → robo, robaron. */
  palabras: string[];
}

/** Orden = prioridad: si un texto cae en varias, la primera es la principal. */
export const CATEGORIAS_BASE: CategoriaTipificacion[] = [
  { id: "graves", nombre: "Delitos graves contra personas", color: "#55160C", palabras: ["homicidio*", "muerto*", "fallecid*", "secuestro*", "rapto*", "violacion*", "abuso sexual", "suicidio*", "cadaver*"] },
  { id: "armas", nombre: "Disparos o armas", color: "#7A271A", palabras: ["disparo*", "balazo*", "balacera*", "arma*", "pistola*", "revolver*", "cuchillo*", "arma blanca", "explosivo*"] },
  { id: "vif", nombre: "Violencia intrafamiliar", color: "#9F1239", palabras: ["vif", "intrafamiliar", "violencia de pareja", "agrede a su pareja", "maltrato a su"] },
  { id: "robo", nombre: "Robos y hurtos", color: "#B42318", palabras: ["rob*", "hurt*", "asalt*", "portonazo*", "encerrona*", "lanzazo*", "sustrae*", "sustraccion*", "turbazo*", "escalamiento"] },
  { id: "rina", nombre: "Riñas y agresiones", color: "#C4320A", palabras: ["riña*", "rina*", "pelea*", "pelean*", "golpe*", "agresi*", "agred*", "amenaz*", "discusion*", "lesiones"] },
  { id: "drogas_alcohol", nombre: "Alcohol o drogas en vía pública", color: "#7C3AED", palabras: ["alcohol*", "ebri*", "bebiendo", "beben", "cerveza*", "droga*", "marihuana", "pasta base", "consum*", "fumando", "trafico", "microtrafico"] },
  { id: "grupos", nombre: "Grupos o desórdenes", color: "#2E90FA", palabras: ["grupo* en esquina", "grupo de jovenes", "grupo de personas", "desorden*", "aglomeracion*", "carrera* clandestina*", "piques", "protesta*", "huelga*", "paro", "saqueo*", "barricada*"] },
  { id: "sospechoso", nombre: "Personas, vehículos o alarmas sospechosas", color: "#C11574", palabras: ["sospechos*", "merodea*", "alarma*", "actitud sospechosa"] },
  { id: "ruidos", nombre: "Ruidos molestos", color: "#DD2590", palabras: ["ruido*", "musica fuerte", "musica alta", "fiesta*", "parlante*", "bocina*"] },
  { id: "transito", nombre: "Accidentes y tránsito", color: "#F79009", palabras: ["choque*", "colision*", "accidente*", "atropell*", "volcamiento", "mal estacionad*", "estacionado en", "bloquea* el paso", "taco*", "obstaculo* via publica", "obstaculo* en la via"] },
  { id: "vehiculo_abandonado", nombre: "Vehículo abandonado o sospechoso", color: "#D444F1", palabras: ["vehiculo abandonado", "auto abandonado", "auto sospechoso", "vehiculo sospechoso", "abandonado en"] },
  { id: "calle", nombre: "Personas en situación de calle", color: "#475467", palabras: ["situacion de calle", "ruco*", "indigente*", "pernocta*", "persona en calle", "situacion calle"] },
  { id: "salud", nombre: "Salud o persona lesionada", color: "#0E9384", palabras: ["herid*", "lesionad*", "desmay*", "samu", "ambulancia", "convulsion*", "inconsciente", "caida de", "adulto mayor desorientado", "emergencia medica"] },
  { id: "incendio", nombre: "Incendio o quema", color: "#E04F16", palabras: ["incendio*", "fuego", "humo", "quema*", "amago"] },
  { id: "animales", nombre: "Animales", color: "#66C61C", palabras: ["perro*", "jauria*", "animal*", "mordedura*", "mordio", "gato*", "caballo*"] },
  { id: "comercio", nombre: "Comercio ambulante", color: "#0BA5EC", palabras: ["comercio ambulante", "comercio ilegal", "taller clandestino", "ambulante*", "venta ilegal", "coleros", "toldo*"] },
  { id: "incivilidades", nombre: "Daños, rayados y basura", color: "#854A0E", palabras: ["rayado*", "grafiti*", "graffiti*", "daño*", "dano*", "vandal*", "basura*", "microbasural*", "escombro*", "destrozo*"] },
  { id: "infraestructura", nombre: "Luminarias e infraestructura", color: "#EAAA08", palabras: ["luminaria*", "alumbrado", "poste", "semaforo* apagado*", "semaforo* en falla", "hoyo*", "bache*", "cable* cortado*", "cable* colgando", "tapa de camara", "arbol caido", "rama* caida*", "caida arbol", "desganche", "corte de energia", "rotura matriz", "tendido electrico", "alcantarillado", "calle anegada", "socavon"] },
  { id: "sin_novedad", nombre: "Sin novedad", color: "#12B76A", palabras: ["sin novedad", "sin observaciones", "sin novedades", "normalidad", "tranquil*", "normalizada", "no hay novedad", "solucionado en el lugar", "sin efecto"] },
];

export const SIN_CLASIFICAR = { id: "sin_clasificar", nombre: "Sin clasificar", color: "#D0D5DD" } as const;

const CLAVE_EXTRA = "plataforma.tipificacion-extra.v1";

/** Palabras que el equipo agregó a cada categoría (en este navegador). */
export function leerPalabrasExtra(): Record<string, string[]> {
  try {
    return (JSON.parse(localStorage.getItem(CLAVE_EXTRA) ?? "null") as Record<string, string[]> | null) ?? {};
  } catch {
    return {};
  }
}

export function guardarPalabrasExtra(extra: Record<string, string[]>) {
  try {
    localStorage.setItem(CLAVE_EXTRA, JSON.stringify(extra));
  } catch {
    /* sin almacenamiento */
  }
  compiladas = null;
}

function normalizar(t: string) {
  return ` ${t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim()} `;
}

function aExpresion(palabra: string): RegExp {
  // «grupo* en esquina» → cada palabra normalizada; las que terminan en «*» aceptan cualquier terminación.
  const partes = palabra
    .trim()
    .split(/\s+/)
    .map((w) => ({ raiz: w.endsWith("*"), w: normalizar(w.replace(/\*+$/, "")).trim() }))
    .filter((x) => x.w);
  const cuerpo = partes.map((x, i) => x.w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (x.raiz ? "[a-z0-9]*" : i === partes.length - 1 ? "(?:s|es)?" : "")).join(" ");
  return new RegExp(` ${cuerpo} `);
}

let compiladas: { c: CategoriaTipificacion; exps: RegExp[] }[] | null = null;
function reglas() {
  if (!compiladas) {
    const extra = typeof localStorage === "undefined" ? {} : leerPalabrasExtra();
    compiladas = CATEGORIAS_BASE.map((c) => ({ c, exps: [...c.palabras, ...(extra[c.id] ?? [])].filter((p) => p.trim().length >= 2).map(aExpresion) }));
  }
  return compiladas;
}

export interface Tipificacion {
  /** Categoría principal (la de mayor prioridad que coincide). */
  principal: string;
  /** Todas las categorías que coinciden, por prioridad. */
  categorias: string[];
}

/** Tipifica un texto libre. «Sin novedad» solo queda si no hay otra categoría. */
export function tipificar(texto: string): Tipificacion {
  const t = normalizar(texto);
  const encontradas = reglas()
    .filter(({ exps }) => exps.some((e) => e.test(t)))
    .map(({ c }) => c.id);
  const reales = encontradas.filter((id) => id !== "sin_novedad");
  const categorias = reales.length ? reales : encontradas;
  return { principal: categorias[0] ?? SIN_CLASIFICAR.id, categorias: categorias.length ? categorias : [SIN_CLASIFICAR.id] };
}

/** Nombre y color de una categoría (incluye «Sin clasificar»). */
export function categoria(id: string): { id: string; nombre: string; color: string } {
  return CATEGORIAS_BASE.find((c) => c.id === id) ?? SIN_CLASIFICAR;
}

/** Todas las categorías posibles, con «Sin clasificar» al final. */
export function todasLasCategorias(): { id: string; nombre: string; color: string }[] {
  return [...CATEGORIAS_BASE, SIN_CLASIFICAR];
}
