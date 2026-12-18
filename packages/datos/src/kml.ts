import { normalizarTexto, unidadVecinalDe } from "./geo";
import { guardarPuntoFijo, leerPuntosFijos } from "./puntos-fijos";
import { guardarPuntosPropios, leerPuntosInteres, RECINTOS_CONCHALI, ubicarPunto, type GrupoPunto, type PuntoInteres, type TipoPunto } from "./puntos-interes";
import type { Punto } from "./tipos";

/**
 * Importación del mapa de Google My Maps exportado como KML.
 * Cada carpeta (capa) del mapa se asigna a un grupo del sistema (GAMA, SAPU/SAR, Carabineros, bomberos, metro,
 * puntos fijos) o queda como capa propia con su propio filtro. Los lugares que ya existen reciben la ubicación exacta.
 */

export type DestinoKml = "gama" | "salud" | "policia" | "bomberos" | "metro" | "fijos" | "capa" | "omitir";

export const DESTINOS_KML: Record<DestinoKml, string> = {
  gama: "Recintos municipales (GAMA)",
  salud: "SAPU y SAR",
  policia: "Carabineros",
  bomberos: "Bomberos",
  metro: "Metro",
  fijos: "Puntos fijos / estáticos",
  capa: "Capa propia (con su filtro)",
  omitir: "No importar",
};

export interface PuntoKml {
  nombre: string;
  descripcion: string;
  carpeta: string;
  punto: Punto;
}

export interface CarpetaKml {
  nombre: string;
  cantidad: number;
  sugerido: DestinoKml;
}

export interface LecturaKml {
  puntos: PuntoKml[];
  carpetas: CarpetaKml[];
  /** Líneas y áreas (por ejemplo cuadrantes): se informan, todavía no se importan. */
  otrasFormas: number;
  /** Puntos que quedan fuera de los límites de Conchalí. */
  fueraDeComuna: number;
}

const ETIQUETAS = /<(\/?)(Folder|Document|Placemark|name|description|coordinates|Point|LineString|Polygon)\b[^>]*?(\/?)>/g;

function limpiar(texto: string): string {
  return texto
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
}

/** Lee un KML (texto). No necesita el navegador: funciona igual en pruebas y en el servidor. */
export function leerKml(texto: string): LecturaKml {
  if (!/<kml[\s>]/i.test(texto)) throw new Error("El archivo no parece un KML. En Google My Maps usa «Exportar a KML/KMZ» y marca «Exportar a un archivo .KML».");
  const puntos: PuntoKml[] = [];
  const carpetas: string[] = [];
  let otrasFormas = 0;
  let enPlacemark = false;
  let actual: { nombre: string; descripcion: string; coords: string | null; forma: "punto" | "otra" | null } | null = null;
  let ultimoNombre = "";
  let posTexto = 0;
  let abierta: string | null = null;
  let m: RegExpExecArray | null;
  ETIQUETAS.lastIndex = 0;
  while ((m = ETIQUETAS.exec(texto))) {
    const [, cierre, etiqueta, autocierre] = m;
    if (!cierre && !autocierre) {
      if (etiqueta === "Folder") carpetas.push("");
      if (etiqueta === "Placemark") {
        enPlacemark = true;
        actual = { nombre: "", descripcion: "", coords: null, forma: null };
      }
      if (etiqueta === "Point" && actual) actual.forma = actual.forma ?? "punto";
      if ((etiqueta === "LineString" || etiqueta === "Polygon") && actual) actual.forma = "otra";
      if (etiqueta === "name" || etiqueta === "description" || etiqueta === "coordinates") {
        abierta = etiqueta;
        posTexto = m.index + m[0].length;
      }
      continue;
    }
    if (cierre && abierta === etiqueta) {
      const valor = limpiar(texto.slice(posTexto, m.index));
      abierta = null;
      if (etiqueta === "name") {
        if (enPlacemark && actual && !actual.nombre) actual.nombre = valor;
        else if (!enPlacemark && carpetas.length && !carpetas[carpetas.length - 1]) carpetas[carpetas.length - 1] = valor;
        else if (!enPlacemark) ultimoNombre = valor;
      }
      if (etiqueta === "description" && enPlacemark && actual) actual.descripcion = valor;
      if (etiqueta === "coordinates" && actual && actual.forma === "punto" && actual.coords === null) actual.coords = valor;
      continue;
    }
    if (cierre && etiqueta === "Folder") carpetas.pop();
    if (cierre && etiqueta === "Placemark" && actual) {
      if (actual.forma === "otra") otrasFormas++;
      else if (actual.coords) {
        const [lng, lat] = actual.coords.split(/[\s]+/)[0].split(",").map(Number);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          puntos.push({ nombre: actual.nombre || "Sin nombre", descripcion: actual.descripcion, carpeta: carpetas.filter(Boolean).join(" › ") || ultimoNombre || "Mapa importado", punto: { lat, lng } });
        }
      }
      enPlacemark = false;
      actual = null;
    }
  }
  const porCarpeta = new Map<string, PuntoKml[]>();
  for (const p of puntos) porCarpeta.set(p.carpeta, [...(porCarpeta.get(p.carpeta) ?? []), p]);
  return {
    puntos,
    carpetas: [...porCarpeta.entries()].map(([nombre, lista]) => ({ nombre, cantidad: lista.length, sugerido: sugerirDestino(nombre, lista.map((x) => x.nombre)) })),
    otrasFormas,
    fueraDeComuna: puntos.filter((p) => !unidadVecinalDe(p.punto)).length,
  };
}

/** Propone el grupo según el nombre de la carpeta (o de sus lugares, si la carpeta no dice nada). */
export function sugerirDestino(carpeta: string, nombres: string[] = []): DestinoKml {
  const probar = (t: string): DestinoKml | null => {
    const n = normalizarTexto(t);
    if (/\bgama\b|municipal|recinto/.test(n)) return "gama";
    if (/\bsapu\b|\bsar\b|cesfam|salud|urgencia|consultorio|hospital/.test(n)) return "salud";
    if (/carabiner|comisaria|reten|\bpdi\b|policia/.test(n)) return "policia";
    if (/bomber|compania/.test(n)) return "bomberos";
    if (/\bmetro\b|estacion/.test(n)) return "metro";
    if (/punto fijo|puntos fijos|punto estatico|puntos estaticos|\bpf\b|\bpe\b/.test(n)) return "fijos";
    return null;
  };
  const porCarpeta = probar(carpeta);
  if (porCarpeta) return porCarpeta;
  const votos = nombres.map(probar).filter(Boolean) as DestinoKml[];
  const masComun = votos.sort((a, b) => votos.filter((x) => x === b).length - votos.filter((x) => x === a).length)[0];
  return masComun && votos.filter((x) => x === masComun).length >= Math.ceil(nombres.length / 2) ? masComun : "capa";
}

const TIPO: Record<Exclude<DestinoKml, "fijos" | "omitir">, { tipo: TipoPunto; grupo: GrupoPunto }> = {
  gama: { tipo: "municipal", grupo: "recintos_municipales" },
  salud: { tipo: "salud", grupo: "asistenciales_noche" },
  policia: { tipo: "policia", grupo: "emergencias" },
  bomberos: { tipo: "bomberos", grupo: "emergencias" },
  metro: { tipo: "metro", grupo: "emergencias" },
  capa: { tipo: "otro", grupo: "propios" },
};

/** «GAMA 1», «gama1», «Gama-01» → «gama 1», para reconocer recintos aunque se escriban distinto. */
function clave(t: string): string {
  return normalizarTexto(t)
    .replace(/(gama)\s*-?\s*0*(\d+)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function coincide(existente: PuntoInteres, p: PuntoKml): boolean {
  const k = clave(p.nombre);
  if (existente.codigo && (k === clave(existente.codigo) || k.startsWith(`${clave(existente.codigo)} `))) return true;
  const n = clave(existente.nombre);
  return k === n || (k.length >= 6 && (n.includes(k) || k.includes(n)));
}

export interface ResultadoImportacion {
  actualizados: string[];
  nuevos: number;
  fijos: number;
  omitidos: number;
}

/** Guarda lo leído según el destino de cada carpeta. Los lugares existentes quedan con la ubicación exacta del KML. */
export function importarKml(lectura: LecturaKml, destinos: Record<string, DestinoKml>): ResultadoImportacion {
  const r: ResultadoImportacion = { actualizados: [], nuevos: 0, fijos: 0, omitidos: 0 };
  const existentes = leerPuntosInteres();
  // Lo que no es del catálogo del municipio son puntos propios (planilla o KML anteriores).
  const catalogo = new Set(RECINTOS_CONCHALI.map((s) => s.id));
  const propios = existentes.filter((p) => !catalogo.has(p.id));
  const nuevosPropios = [...propios];
  const fijos = leerPuntosFijos();
  for (const p of lectura.puntos) {
    const destino = destinos[p.carpeta] ?? "capa";
    if (destino === "omitir") {
      r.omitidos++;
      continue;
    }
    if (destino === "fijos") {
      const previo = fijos.find((f) => clave(f.nombre) === clave(p.nombre) || clave(f.nombre).includes(clave(p.nombre)));
      guardarPuntoFijo({ id: previo?.id, nombre: previo?.nombre ?? p.nombre, direccion: previo?.direccion || p.descripcion.split("\n")[0] || "", ubicacion: p.punto, activo: true });
      r.fijos++;
      continue;
    }
    const t = TIPO[destino];
    const igual = existentes.find((e) => (destino === "capa" ? e.capa === p.carpeta : e.tipo === t.tipo || e.grupo === t.grupo) && coincide(e, p));
    if (igual && !nuevosPropios.some((x) => x.id === igual.id)) {
      ubicarPunto(igual.id, p.punto);
      r.actualizados.push(igual.codigo ? `${igual.codigo} · ${igual.nombre}` : igual.nombre);
      continue;
    }
    const id = `kml-${clave(`${p.carpeta}-${p.nombre}`).replace(/[^a-z0-9]+/g, "-").slice(0, 60)}`;
    const nuevo: PuntoInteres = {
      id,
      nombre: p.nombre,
      corto: p.nombre.match(/gama\s*-?\s*0*(\d+)/i) ? `G${p.nombre.match(/gama\s*-?\s*0*(\d+)/i)![1]}` : undefined,
      tipo: t.tipo,
      grupo: t.grupo,
      direccion: p.descripcion.split("\n")[0]?.slice(0, 140) ?? "",
      ubicacion: p.punto,
      estimado: false,
      unidadVecinal: unidadVecinalDe(p.punto)?.uv ?? null,
      ...(destino === "capa" ? { capa: p.carpeta } : {}),
    };
    const i = nuevosPropios.findIndex((x) => x.id === id);
    if (i >= 0) nuevosPropios[i] = nuevo;
    else {
      nuevosPropios.push(nuevo);
      r.nuevos++;
    }
  }
  guardarPuntosPropios(nuevosPropios);
  return r;
}
