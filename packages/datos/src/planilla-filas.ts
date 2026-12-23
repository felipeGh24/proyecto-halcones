import { TURNOS, turnoDe } from "./formato";
import { categoriaDeSubgrupo, rangoHorario, type Clasificacion } from "./planilla";
import { TIPOS_INGRESO } from "./planilla-listas";
import type { Procedimiento, Reporte, TipoReporte } from "./tipos";
import { CLAVES, obtenerClave, registrarClavePlanilla } from "./claves";
import { bonito, CATEGORIAS_PLANILLA } from "./planilla";
import { buscarLocal, centroideUV, distanciaMetros, unidadVecinalDe } from "./geo";

/** Columnas de la planilla de transcripción, en su orden. */
export const COLUMNAS_PLANILLA = [
  "FECHA",
  "HORA",
  "RANGO HORARIO",
  "TURNO",
  "NOMBRE",
  "RUN",
  "TELEFONO",
  "HALCON",
  "OPERADOR (RA) CENTRAL",
  "DIRECCIÓN",
  "LUGAR",
  "BARRIO",
  "UNIDAD VECINAL",
  "TIPO DE INGRESO",
  "TIPO REPORTE",
  "TIPO PROCEDIMIENTO",
  "ESTADO",
  "OBSERVACION",
  "HORA TERMINO",
] as const;

/** Columnas con datos del vecino (reservadas). */
export const COLUMNAS_RESERVADAS = new Set(["NOMBRE", "RUN", "TELEFONO"]);

export interface FilaPlanilla {
  /** Id del procedimiento o reporte de origen. */
  id: string;
  origen: "central" | "terreno" | "reporte" | "importado";
  /** Instante (ms) de la fila. */
  t: number;
  folio: string;
  turno: string;
  rango: string;
  halcon: string;
  operador: string;
  direccion: string;
  barrio: string;
  uv: number | null;
  /** Clave radial (solo procedimientos), para mostrar. */
  clave: string;
  c: Clasificacion;
  categoria: string | null;
  observacion: string;
  horaTermino: string | null;
  /** Dónde ocurrió (para el mapa). En lo traído de la planilla puede ser aproximado. */
  ubicacion: import("./tipos").Punto | null;
  ubicacionAproximada: boolean;
}

const fmtFecha = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric" });
const fmtHora = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** «Barrio Vivaceta-Barón» → «VIVACETA_BARON» (como lo escribe la planilla). */
export function codigoBarrio(barrio: string | null | undefined): string {
  if (!barrio) return "";
  return barrio
    .replace(/^Barrio /, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

/** «VIVACETA_BARON» → «Barrio Vivaceta-Barón» (nombres del sistema). */
export function barrioDeCodigo(codigo: string | null | undefined, barrios: string[]): string | null {
  if (!codigo) return null;
  const c = String(codigo).trim().toUpperCase().replace(/\s+/g, "_");
  return barrios.find((b) => codigoBarrio(b) === c) ?? null;
}

/**
 * Una fila por atención: cada procedimiento (con su reporte de terreno, si lo hay) y cada reporte sin procedimiento
 * (patrullaje preventivo, punto estático, servicios) o traído desde una planilla anterior.
 */
export function filasPlanilla(procedimientos: Procedimiento[], reportes: Reporte[]): FilaPlanilla[] {
  const reportePorProc = new Map<string, Reporte>();
  for (const r of reportes) if (r.procedimientoId && !reportePorProc.has(r.procedimientoId)) reportePorProc.set(r.procedimientoId, r);
  const filas: FilaPlanilla[] = [];
  for (const p of procedimientos) {
    // Los derivados de la planilla ya están como fila (su reporte).
    if (p.estado === "cancelado" || p.duplicadoDe || p.origen === "planilla") continue;
    const r = reportePorProc.get(p.id);
    const c: Clasificacion = { ...(r?.clasificacion ?? {}), ...(p.clasificacion ?? {}) };
    if (!c.reportante && r?.clasificacion?.reportante) c.reportante = r.clasificacion.reportante;
    // Lo que informó terreno al cerrar (estado, resolución) completa lo que la Central dejó vacío.
    for (const k of ["estado", "transferidoA", "resolucion", "lugar", "tipoProcedimiento"] as const) if (!p.clasificacion?.[k] && r?.clasificacion?.[k]) (c as Record<string, unknown>)[k] = r.clasificacion[k];
    const fin = p.eventos.find((e) => e.estado === "finalizado")?.en ?? null;
    const unidad = (p.unidades ?? []).find((u) => u.aCargo);
    filas.push({
      id: p.id,
      origen: p.origen === "terreno" ? "terreno" : "central",
      t: Date.parse(p.creadoEn),
      folio: p.folio,
      turno: TURNOS[turnoDe(p.creadoEn)].etiqueta,
      rango: rangoHorario(p.creadoEn),
      halcon: r ? `${r.halcon ? `${r.halcon}-` : ""}${r.patrullero}` : unidad ? unidad.patrullero : "",
      operador: p.origen === "terreno" ? "" : (p.eventos[0]?.porNombre ?? ""),
      direccion: p.direccion,
      barrio: codigoBarrio(p.barrio),
      uv: p.unidadVecinal,
      clave: `${p.claveNumero} · ${obtenerClave(p.claveNumero)?.nombre ?? ""}`,
      c: { ...c, estado: c.estado ?? (p.estado === "finalizado" ? "SOLUCIONADO" : "PENDIENTE") },
      categoria: categoriaDeSubgrupo(c.tipoProcedimiento),
      observacion: [p.descripcion, p.resultado, r?.observaciones].filter((x, i, a) => x && a.indexOf(x) === i).join(" · "),
      horaTermino: fin,
      ubicacion: p.ubicacion ?? null,
      ubicacionAproximada: false,
    });
  }
  const idsProc = new Set(procedimientos.map((p) => p.id));
  for (const r of reportes) {
    if (r.procedimientoId && idsProc.has(r.procedimientoId)) continue;
    const c = r.clasificacion ?? {};
    filas.push({
      id: r.id,
      origen: r.origen === "planilla" ? "importado" : "reporte",
      t: Date.parse(r.creadoEn),
      folio: r.folio,
      turno: r.turnoPlanilla ?? TURNOS[turnoDe(r.creadoEn)].etiqueta,
      rango: r.rangoPlanilla ?? rangoHorario(r.creadoEn),
      halcon: `${r.halcon ? `${r.halcon}-` : ""}${r.patrullero}`.replace(/-$/, ""),
      operador: r.operadorPlanilla ?? "",
      direccion: r.direccion,
      barrio: codigoBarrio(r.barrio),
      uv: r.unidadVecinal,
      clave: "",
      c,
      categoria: categoriaDeSubgrupo(c.tipoProcedimiento),
      observacion: [r.observaciones, ...r.complementos.map((x) => x.texto)].filter(Boolean).join(" · "),
      horaTermino: r.horaTerminoPlanilla ?? null,
      ubicacion: r.ubicacion ?? null,
      ubicacionAproximada: !!r.ubicacionAproximada,
    });
  }
  return filas.sort((a, b) => b.t - a.t);
}

/** Valores de una fila en el orden de COLUMNAS_PLANILLA (fecha y horas como texto). Sin datos del vecino si no corresponde. */
export function valoresFila(f: FilaPlanilla, conDatosPersonales: boolean): (string | number)[] {
  const d = new Date(f.t);
  const r = conDatosPersonales ? f.c.reportante : undefined;
  return [
    fmtFecha.format(d),
    fmtHora.format(d),
    f.rango,
    f.turno,
    r?.nombre ?? "",
    r?.run ?? "",
    r?.telefono ?? "",
    f.halcon,
    f.operador,
    f.direccion,
    f.c.lugar ?? "",
    f.barrio,
    f.uv ?? "",
    f.c.tipoIngreso ?? "",
    f.c.tipoReporte ?? "",
    f.c.tipoProcedimiento ?? "",
    f.c.estado ?? "",
    f.observacion,
    f.horaTermino ? (f.horaTermino.includes("T") ? fmtHora.format(new Date(f.horaTermino)) : f.horaTermino) : "",
  ];
}

/* ---------- Importar una planilla llena ---------- */

/** Una fila leída de la planilla (valores crudos por nombre de columna). */
export type FilaLeida = Partial<Record<(typeof COLUMNAS_PLANILLA)[number], unknown>>;

export interface ResultadoLectura {
  reportes: ReporteImportado[];
  omitidas: { fila: number; hoja: string; motivo: string }[];
}

/** Lo necesario para crear un reporte desde una fila de la planilla. */
export interface ReporteImportado {
  creadoEn: string;
  tipo: TipoReporte;
  halcon: string;
  patrullero: string;
  direccion: string;
  unidadVecinal: number | null;
  barrio: string | null;
  observaciones: string;
  clasificacion: Clasificacion;
  turno: string;
  rango: string;
  operador: string;
  horaTermino: string;
  /** Clave para no importar dos veces la misma fila. */
  huella: string;
}

const texto = (v: unknown) => (v == null ? "" : v instanceof Date ? "" : typeof v === "object" && "text" in (v as object) ? String((v as { text: unknown }).text) : String(v)).trim();

/** Fecha y hora de la planilla (Date de Excel, número de serie o texto dd-mm-aaaa / hh:mm) → ISO en hora de Santiago. */
export function fechaHoraPlanilla(fecha: unknown, hora: unknown): string | null {
  let y: number, m: number, d: number;
  if (fecha instanceof Date) {
    y = fecha.getUTCFullYear();
    m = fecha.getUTCMonth() + 1;
    d = fecha.getUTCDate();
  } else if (typeof fecha === "number") {
    const dt = new Date(Math.round((fecha - 25569) * 86400000));
    y = dt.getUTCFullYear();
    m = dt.getUTCMonth() + 1;
    d = dt.getUTCDate();
  } else {
    const x = texto(fecha).match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/) ?? null;
    const iso = texto(fecha).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    else if (x) [d, m, y] = [Number(x[1]), Number(x[2]), Number(x[3].length === 2 ? `20${x[3]}` : x[3])];
    else return null;
  }
  let hh = 0,
    mm = 0;
  if (hora instanceof Date) {
    hh = hora.getUTCHours();
    mm = hora.getUTCMinutes();
  } else if (typeof hora === "number") {
    const min = Math.round((hora % 1) * 1440);
    hh = Math.floor(min / 60);
    mm = min % 60;
  } else {
    const h = texto(hora).match(/^(\d{1,2})[:.](\d{2})/);
    if (h) [hh, mm] = [Number(h[1]), Number(h[2])];
  }
  if (!(y > 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  // Chile continental: UTC−3 en verano (sep–abr) y UTC−4 en invierno (abr–sep). Aproximación suficiente para análisis.
  const invierno = m >= 5 && m <= 8;
  const off = invierno ? "-04:00" : "-03:00";
  return new Date(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00${off}`).toISOString();
}

function tipoDeReporte(tipoReporte: string, tipoProcedimiento: string): TipoReporte {
  if (/PUNTO EST/i.test(tipoReporte)) return "punto_estatico";
  if (/PATRULLAJE/i.test(tipoReporte) && (!tipoProcedimiento || /SIN NOVEDAD/i.test(tipoProcedimiento))) return "patrullaje_preventivo";
  return tipoProcedimiento ? "procedimiento" : "patrullaje_preventivo";
}

/** Convierte las filas leídas de una planilla en reportes, sin repetir las que ya están. */
export function leerFilasPlanilla(hojas: { hoja: string; filas: FilaLeida[] }[], barrios: string[], ya: Set<string>): ResultadoLectura {
  const reportes: ReporteImportado[] = [];
  const omitidas: ResultadoLectura["omitidas"] = [];
  const codigosIngreso = new Set(TIPOS_INGRESO.map((t) => t.codigo));
  for (const { hoja, filas } of hojas) {
    filas.forEach((f, i) => {
      const fila = i + 2;
      const tieneDatos = ["FECHA", "DIRECCIÓN", "OBSERVACION", "TIPO PROCEDIMIENTO", "HALCON"].some((k) => texto(f[k as keyof FilaLeida]));
      if (!tieneDatos) return; // fila de plantilla vacía
      const creadoEn = fechaHoraPlanilla(f.FECHA, f.HORA);
      if (!creadoEn) {
        omitidas.push({ hoja, fila, motivo: "sin fecha válida" });
        return;
      }
      const tipoIngreso = texto(f["TIPO DE INGRESO"]).toUpperCase().replace(/\s+/g, "_");
      const tipoReporte = texto(f["TIPO REPORTE"]).toUpperCase();
      const tipoProcedimiento = texto(f["TIPO PROCEDIMIENTO"]).toUpperCase();
      const halconTxt = texto(f.HALCON);
      const [halcon, ...nombre] = halconTxt.includes("-") ? halconTxt.split("-") : ["", halconTxt];
      const uvNum = Number(texto(f["UNIDAD VECINAL"]));
      const estado = texto(f.ESTADO).toUpperCase();
      const r: ReporteImportado = {
        creadoEn,
        tipo: tipoDeReporte(tipoReporte, tipoProcedimiento),
        halcon: halcon.trim(),
        patrullero: nombre.join("-").trim() || halconTxt,
        direccion: texto(f["DIRECCIÓN"]),
        unidadVecinal: uvNum >= 1 && uvNum <= 48 ? uvNum : null,
        barrio: barrioDeCodigo(texto(f.BARRIO), barrios),
        observaciones: texto(f.OBSERVACION),
        clasificacion: {
          ...(codigosIngreso.has(tipoIngreso) ? { tipoIngreso } : {}),
          ...(tipoReporte ? { tipoReporte } : {}),
          ...(tipoProcedimiento ? { tipoProcedimiento } : {}),
          ...(texto(f.LUGAR) ? { lugar: texto(f.LUGAR).toUpperCase() } : {}),
          ...(["SOLUCIONADO", "PENDIENTE", "TRANSFERIDO"].includes(estado) ? { estado: estado as "SOLUCIONADO" } : {}),
          ...(texto(f.NOMBRE) || texto(f.RUN) || texto(f.TELEFONO) ? { reportante: { nombre: texto(f.NOMBRE), run: texto(f.RUN), telefono: texto(f.TELEFONO) } } : {}),
        },
        turno: texto(f.TURNO).toUpperCase(),
        rango: texto(f["RANGO HORARIO"]).toUpperCase(),
        operador: texto(f["OPERADOR (RA) CENTRAL"]),
        horaTermino: f["HORA TERMINO"] instanceof Date ? `${String((f["HORA TERMINO"] as Date).getUTCHours()).padStart(2, "0")}:${String((f["HORA TERMINO"] as Date).getUTCMinutes()).padStart(2, "0")}` : texto(f["HORA TERMINO"]),
        huella: "",
      };
      r.huella = [creadoEn, r.direccion.toUpperCase(), tipoReporte, tipoProcedimiento, halconTxt.toUpperCase()].join("|");
      if (ya.has(r.huella)) {
        omitidas.push({ hoja, fila, motivo: "ya estaba importada" });
        return;
      }
      ya.add(r.huella);
      reportes.push(r);
    });
  }
  return { reportes, omitidas };
}

/* ---------- Registro de la plataforma a partir de una fila de la planilla ---------- */

/** Huella corta y estable (dos FNV-1a de 32 bits): la misma fila de la planilla da siempre el mismo id. */
export function idPlanilla(huella: string): string {
  let a = 0x811c9dc5,
    b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < huella.length; i++) {
    const c = huella.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return `PLN-${a.toString(36).padStart(7, "0")}${b.toString(36).padStart(7, "0")}`;
}

/**
 * Reporte listo para guardar, desde una fila de la planilla central.
 * Nunca lleva datos del vecino (NOMBRE, RUN, TELEFONO quedan en la planilla).
 * La planilla no trae coordenadas: se ubica la dirección con el callejero propio (sin internet) y, si no se encuentra
 * o cae lejos de la unidad vecinal anotada, en el centro de esa unidad vecinal (marcado como aproximado).
 */
export function reporteDesdePlanilla(r: ReporteImportado, usuarioId: string): Reporte {
  const id = idPlanilla(r.huella);
  const { reportante: _fuera, ...clasificacion } = r.clasificacion;
  const lugar = ubicarDireccionPlanilla(r.direccion, r.unidadVecinal);
  return {
    id,
    folio: `PL-${id.slice(4, 10).toUpperCase()}`,
    creadoEn: r.creadoEn,
    usuarioId,
    patrullero: r.patrullero,
    halcon: r.halcon,
    unidad: "",
    tipo: r.tipo,
    direccion: r.direccion,
    ubicacion: lugar?.punto ?? null,
    ...(lugar?.aproximado ? { ubicacionAproximada: true } : {}),
    ...(lugar && "pendiente" in lugar && lugar.pendiente ? { ubicacionPendiente: true } : {}),
    unidadVecinal: r.unidadVecinal,
    barrio: r.barrio,
    procedimientoId: null,
    observaciones: r.observaciones,
    adjuntos: [],
    complementos: [],
    leidoPorCentral: true,
    clasificacion,
    origen: "planilla",
    ...(r.turno ? { turnoPlanilla: r.turno } : {}),
    ...(r.rango ? { rangoPlanilla: r.rango } : {}),
    ...(r.operador ? { operadorPlanilla: r.operador } : {}),
    ...(r.horaTermino ? { horaTerminoPlanilla: r.horaTermino } : {}),
    huellaPlanilla: r.huella,
  };
}

/** Formas de escribir la dirección que el callejero entiende mejor («#», «NRO.», «entre … y …», textos agregados). */
export function variantesDireccion(texto: string): string[] {
  const t = texto
    .toUpperCase()
    .replace(/\s+/g, " ")
    .replace(/\b(N[°º]|NRO\.?|NUM\.?|NÚMERO|#)\s*[;:.]?\s*(?=\d)/g, " ")
    .replace(/\bFRENTE AL?\s*(?=\d)/g, " ")
    .trim();
  const v: string[] = [];
  const agregar = (x: string | undefined) => {
    const y = (x ?? "").replace(/\s+/g, " ").replace(/^[\s,./-]+|[\s,./-]+$/g, "").trim();
    if (y.length >= 3 && !v.includes(y)) v.push(y);
  };
  const sinParentesis = t.replace(/\([^)]*\)/g, " ");
  const entre = sinParentesis.match(/^(.+?)\s+ENTRE\s+(.+?)\s+Y\s+(.+)$/);
  if (entre) agregar(`${entre[1]} CON ${entre[2]}`);
  const conNumero = sinParentesis.match(/^(.*?[A-ZÁÉÍÓÚÑ.]{3,}.*?\s\d{1,5})\b/);
  if (conNumero) agregar(conNumero[1]);
  agregar(sinParentesis.split(/[,;]| - |\bSERVICIO\b/)[0]);
  agregar(sinParentesis);
  for (const m of t.matchAll(/\(([^)]+)\)/g)) agregar(m[1]);
  return v.slice(0, 5);
}

const cacheUbicacion = new Map<string, { punto: import("./tipos").Punto; aproximado: boolean } | null>();

/**
 * Ubicaciones ya calculadas antes (por ejemplo, las que están en el archivo): la sincronización no vuelve a buscar
 * en el callejero las direcciones conocidas, que es lo que más tiempo toma.
 */
export function sembrarUbicaciones(conocidas: { direccion: string; uv: number | null; punto: import("./tipos").Punto | null; aproximado: boolean }[]) {
  for (const c of conocidas) {
    const clave = `${c.uv ?? ""}|${c.direccion.trim().toUpperCase()}`;
    if (!cacheUbicacion.has(clave)) cacheUbicacion.set(clave, c.punto ? { punto: c.punto, aproximado: c.aproximado } : null);
  }
}

/**
 * Punto para una dirección de la planilla, confirmado con su unidad vecinal.
 * Exacto: número, esquina o lugar conocido dentro de la UV (o a menos de 700 m de su centro).
 * Aproximado: solo la calle, o el centro de la UV si no se encontró.
 */
/** Hasta cuándo (ms de reloj) se puede seguir buscando direcciones; después se deja el centro de la UV, marcado pendiente. */
let buscarHasta: number | null = null;

/** Limita el tiempo total de búsqueda de direcciones (la función del servidor tiene un tope de CPU). */
export function limitarTiempoUbicacion(ms: number | null) {
  buscarHasta = ms == null ? null : Date.now() + ms;
}

export function ubicarDireccionPlanilla(direccion: string, uv: number | null): { punto: import("./tipos").Punto; aproximado: boolean; pendiente?: boolean } | null {
  const clave = `${uv ?? ""}|${direccion.trim().toUpperCase()}`;
  if (cacheUbicacion.has(clave)) return cacheUbicacion.get(clave)!;
  const centro = uv ? centroideUV(uv) : null;
  // Sin tiempo: se deja el centro de la UV por ahora (sin guardarlo) y la próxima sincronización la vuelve a intentar.
  if (buscarHasta != null && Date.now() > buscarHasta && direccion.trim()) return centro ? { punto: centro, aproximado: true, pendiente: true } : null;
  const calza = (p: import("./tipos").Punto) => !uv || unidadVecinalDe(p)?.uv === uv || (!!centro && distanciaMetros(centro, p) < 700);
  let calle: { punto: import("./tipos").Punto; aproximado: boolean } | null = null;
  let res: { punto: import("./tipos").Punto; aproximado: boolean } | null = null;
  for (const t of direccion.trim().length > 140 ? [] : variantesDireccion(direccion)) {
    for (const s of buscarLocal(t, 4)) {
      if (!calza(s.punto)) continue;
      if (s.tipo === "calle") calle ??= { punto: s.punto, aproximado: true };
      else {
        res = { punto: s.punto, aproximado: !!s.aproximado };
        break;
      }
    }
    if (res) break;
  }
  res ??= calle ?? (centro ? { punto: centro, aproximado: true } : null);
  cacheUbicacion.set(clave, res);
  return res;
}

/* ---------- Procedimientos derivados de la planilla (para los indicadores de Análisis) ---------- */

/** TIPO PROCEDIMIENTO de la planilla → clave radial más parecida (de ella sale la prioridad y el semáforo). */
const CLAVE_DE_TIPO: [RegExp, string][] = [
  [/HOMICIDIO|FEMICIDIO/, "Homicidio"],
  [/MUERTE|CADAVER/, "Muerto"],
  [/SUICIDIO/, "Suicidio"],
  [/VIOLACI[OÓ]N|ABUSO SEXUAL|ACOSO/, "Violación"],
  [/SECUESTRO|RAPTO/, "Secuestro"],
  [/DISPAROS/, "Disparos"],
  [/ARMA/, "Armamento"],
  [/INCENDIO|EMANACI[OÓ]N/, "Incendio"],
  [/ROBO CON VIOLENCIA|PORTONAZO|ASALTO/, "Asalto mano armada"],
  [/ROBO/, "Robo"],
  [/HURTO/, "Hurto"],
  [/ACCIDENTE|SEGURIDAD VIAL/, "Accidente"],
  [/LESIONES|EMERGENCIA M[EÉ]DICA|LESIONADO/, "Lesionado"],
  [/VIOLENCIA INTRAFAMILIAR|AMENAZAS|AGRESI[OÓ]N/, "Agresión"],
  [/RIÑA/, "Riña"],
  [/DESORDEN|ALTERACI[OÓ]N ORDEN|RUIDOS|OFENSAS|BARRICADA|FUEGOS/, "Desorden"],
  [/DROGAS/, "Drogas"],
  [/ALCOHOL|EBRIO/, "Ebrios"],
  [/DAÑOS/, "Daños"],
  [/ALARMA/, "Alarma"],
  [/SOSPECHOS/, "Grupo o individuo sospechoso"],
  [/VEH[IÍ]CULO ABANDONADO/, "Vehículo abandonado"],
  [/COMERCIO|AMBULANTE|TALLER CLANDESTINO/, "Comerciante ambulante"],
  [/TENDIDO EL[EÉ]CTRICO ENERGIZADO/, "Adopte medidas de seguridad"],
  [/CORTE DE TR[AÁ]NSITO|CA[IÍ]DA [AÁ]RBOL|OBST[AÁ]CULO|SOCAV[OÓ]N/, "Obstáculo vía pública"],
  [/ORDEN JUDICIAL|ENCARGO|USURPACI[OÓ]N/, "Aplique procedimiento"],
  // Servicios municipales y situaciones sociales: prioridad baja (verde).
  [/ALUMBRADO|ENERG[IÍ]A|ROTURA MATRIZ|TENDIDO|MICROBASURAL|ALCANTARILLADO|ANEGADA|DESGANCHE|RUCO|SITUACI[OÓ]N CALLE|MAL ESTACIONADO|MEDIDOR/, "Normalice los servicios"],
];
const PORNOMBRE = new Map(CLAVES.map((c) => [c.nombre, c.numero]));
/** Orden fijo de los tipos de la planilla oficial: el mismo tipo tiene siempre el mismo número (100 + posición). */
const TIPOS_OFICIALES = CATEGORIAS_PLANILLA.flatMap((c) => c.subgrupos).filter((t) => t !== "SIN NOVEDAD");
const NUMERO_TIPO = new Map<string, number>(TIPOS_OFICIALES.map((t, i) => [t, 100 + i]));
let siguiente = 100 + TIPOS_OFICIALES.length + 50;

/** Clave radial a la que se parece un tipo de la planilla (para la prioridad). */
export function claveRadialDeTipo(tipo: string | undefined): number {
  const t = (tipo ?? "").toUpperCase();
  const nombre = CLAVE_DE_TIPO.find(([re]) => re.test(t))?.[1];
  return (nombre && PORNOMBRE.get(nombre)) || PORNOMBRE.get("Reclamo") || 0;
}

/**
 * Número de «clave» para un TIPO PROCEDIMIENTO de la planilla: un tipo propio (100 en adelante) con el nombre de la planilla
 * y la prioridad de la clave radial más parecida. Así los rankings muestran «Riña pública» o «Robo lugar habitado», no «Reclamo».
 */
export function claveDeTipoPlanilla(tipo: string | undefined): number {
  const t = (tipo ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  if (!t) return claveRadialDeTipo(t);
  let n = NUMERO_TIPO.get(t);
  if (n == null) {
    n = siguiente++;
    NUMERO_TIPO.set(t, n);
  }
  if (!obtenerClave(n)) {
    const radial = obtenerClave(claveRadialDeTipo(t));
    registrarClavePlanilla({ numero: n, nombre: bonito(t), prioridad: radial?.prioridad ?? "media" });
  }
  return n;
}

const ESTADOS_ABIERTOS = new Set(["PENDIENTE"]);

/**
 * Un hecho de la planilla (con TIPO PROCEDIMIENTO distinto de «SIN NOVEDAD») como procedimiento, para que entre en el
 * panel de jefatura, patrones, reincidencia, informes y búsqueda. No tiene tiempos de despacho ni llegada: solo
 * recepción y, si la planilla tiene HORA TERMINO, cierre. Queda marcado con origen «planilla».
 */
export function procedimientoDesdePlanilla(r: Reporte): Procedimiento | null {
  const c = r.clasificacion ?? {};
  const tipo = c.tipoProcedimiento?.trim();
  if (r.origen !== "planilla" || !tipo || /^SIN NOVEDAD$/i.test(tipo) || !r.ubicacion) return null;
  const quien = r.patrullero || r.halcon || "Planilla central";
  let fin: string | null = null;
  const ht = r.horaTerminoPlanilla?.match(/^(\d{1,2}):(\d{2})/);
  if (ht) {
    const ini = new Date(r.creadoEn);
    const f = new Date(ini);
    // La hora de término es la hora de Chile del mismo día (o del siguiente si es menor).
    const local = new Date(ini.getTime() - 3 * 3600_000);
    const delta = (Number(ht[1]) * 60 + Number(ht[2]) - (local.getUTCHours() * 60 + local.getUTCMinutes()) + 1440) % 1440;
    f.setTime(ini.getTime() + delta * 60_000);
    fin = f.toISOString();
  }
  const abierto = ESTADOS_ABIERTOS.has((c.estado ?? "").toUpperCase());
  return {
    id: `proc-${r.id}`,
    folio: r.folio,
    claveNumero: claveDeTipoPlanilla(tipo),
    descripcion: r.observaciones,
    direccion: r.direccion,
    ubicacion: r.ubicacion,
    ...(r.ubicacionAproximada ? { ubicacionAproximada: true } : {}),
    unidadVecinal: r.unidadVecinal,
    barrio: r.barrio,
    // Lo histórico no queda «activo»: el estado de la planilla (pendiente, transferido) va en la clasificación.
    estado: "finalizado",
    movilId: null,
    origen: "planilla",
    clasificacion: c,
    creadoEn: r.creadoEn,
    resultado: abierto ? "Pendiente según la planilla" : undefined,
    eventos: [
      { estado: "recibido", en: r.creadoEn, porUsuarioId: "", porNombre: r.operadorPlanilla || "Planilla central" },
      { estado: "finalizado", en: fin ?? r.creadoEn, porUsuarioId: "", porNombre: quien },
    ],
  };
}

const cachePlanilla = new WeakMap<Reporte[], Procedimiento[]>();
/** Todos los procedimientos derivados de la planilla (se recalculan solo si cambia la lista de reportes). */
export function procedimientosDePlanilla(reportes: Reporte[]): Procedimiento[] {
  const hit = cachePlanilla.get(reportes);
  if (hit) return hit;
  const out: Procedimiento[] = [];
  for (const r of reportes) {
    const p = procedimientoDesdePlanilla(r);
    if (p) out.push(p);
  }
  cachePlanilla.set(reportes, out);
  return out;
}
