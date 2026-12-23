/**
 * Modelo de datos común de la plataforma.
 * Es el mismo contrato que usan Halcones, Georreferenciado y Análisis,
 * y refleja las tablas de supabase/migrations/0001_esquema_inicial.sql.
 */

export type Prioridad = "critica" | "alta" | "media" | "baja";
export type Semaforo = "rojo" | "amarillo" | "verde";

export interface Clave {
  numero: number;
  nombre: string;
  prioridad: Prioridad;
}

/** Los 7 estados oficiales del procedimiento. */
export type EstadoProcedimiento =
  | "recibido"
  | "asignado"
  | "en_desplazamiento"
  | "en_el_lugar"
  | "en_procedimiento"
  | "finalizado"
  | "cancelado";

export interface Punto {
  lat: number;
  lng: number;
}

export interface EventoProcedimiento {
  estado: EstadoProcedimiento;
  /** ISO 8601 */
  en: string;
  porUsuarioId: string;
  porNombre: string;
  nota?: string;
  ubicacion?: Punto;
}

export interface Procedimiento {
  id: string;
  /** Folio legible, por ejemplo P-2026-000123 */
  folio: string;
  claveNumero: number;
  descripcion: string;
  direccion: string;
  ubicacion: Punto;
  /** Traído de la planilla sin dirección encontrada: el punto es la calle o el centro de la unidad vecinal. */
  ubicacionAproximada?: boolean;
  unidadVecinal: number | null;
  barrio: string | null;
  estado: EstadoProcedimiento;
  /** Móvil a cargo (si la unidad a cargo es un móvil). Se mantiene por compatibilidad con métricas y mapa. */
  movilId: string | null;
  /** Todas las unidades enviadas: la que está a cargo y los apoyos (móviles, puntos fijos o a pie). */
  unidades?: UnidadAsignada[];
  resultado?: string;
  /** «central»: lo creó la Central; «terreno»: lo inició un patrullero en la calle sin despacho previo. */
  origen?: "central" | "terreno" | "planilla";
  /** Solicitud de apoyo de un patrullero: la unidad que lo pidió (no se le ofrece ir a sí misma). */
  apoyoDe?: { unidadId: string; unidad: string; patrullero: string };
  /** Número del que llamó (solo para la Central; se muestra con dígitos ocultos en el análisis). */
  telefono?: string;
  /** Si se cerró por ser el mismo hecho que otro procedimiento: el id de ese otro. */
  duplicadoDe?: string;
  /** Otras llamadas por el mismo hecho, unidas a este procedimiento. */
  llamadasExtra?: LlamadaExtra[];
  /** Avisos a otras instituciones (Carabineros, PDI, SAMU, Bomberos u otra). */
  derivaciones?: Derivacion[];
  /** Campos de la planilla de transcripción (tipo de ingreso, tipo de reporte, tipo de procedimiento, lugar, estado…). */
  clasificacion?: import("./planilla").Clasificacion;
  /** ISO 8601 de la recepción (primer evento). */
  creadoEn: string;
  eventos: EventoProcedimiento[];
}

export interface LlamadaExtra {
  en: string;
  telefono?: string;
  descripcion?: string;
  /** Folio del procedimiento que se cerró como duplicado (si se creó antes de unirlo). */
  folio?: string;
  porNombre: string;
}

export type Institucion = "carabineros" | "pdi" | "samu" | "bomberos" | "otra";
export type MedioDerivacion = "telefono" | "radio" | "whatsapp" | "correo";

export interface Derivacion {
  institucion: Institucion;
  /** Nombre de la institución cuando es «otra» (por ejemplo, Seguridad Ciudadana de otra comuna, Fiscalía). */
  otra?: string;
  medio: MedioDerivacion;
  /** Número de parte, de atención o el nombre de quien recibió, si lo dan. */
  referencia?: string;
  nota?: string;
  en: string;
  porNombre: string;
}

/** Nota de alerta de un domicilio o lugar (por ejemplo «perros sueltos»), visible al crear procedimientos cerca. */
export interface NotaDomicilio {
  id: string;
  direccion: string;
  ubicacion: Punto;
  texto: string;
  porNombre: string;
  creadaEn: string;
}

export type EstadoUnidad = "asignado" | "en_camino" | "en_el_lugar" | "liberado";

export interface UnidadAsignada {
  /** Id del móvil (MOVIL-03) o del turno de punto fijo / a pie (pers-…). */
  id: string;
  tipo: "movil" | "personal";
  nombre: string;
  patrullero: string;
  /** La unidad a cargo avanza los estados del procedimiento; las demás son apoyo. */
  aCargo: boolean;
  estado: EstadoUnidad;
  asignadoEn: string;
  /** Cuando el patrullero tocó «Entendido» en el aviso. */
  recibidoEn?: string;
  /** El patrullero rechazó el despacho (con motivo). */
  rechazo?: { en: string; motivo: string };
  actualizadoEn: string;
}

export type TipoMovil = "Móvil" | "Alpha" | "RAM";
/** sin_turno: ningún patrullero ha iniciado turno en el móvil; no se le puede despachar. */
export type EstadoMovil = "sin_turno" | "disponible" | "asignado" | "en_procedimiento" | "fuera_de_servicio";

/** Turno abierto por el patrullero desde su app al salir en un móvil. */
export interface TurnoMovil {
  patrullero: string;
  /** Número o código de halcón del patrullero (opcional). */
  halcon?: string;
  acompanante: string;
  usuarioId: string;
  iniciadoEn: string;
  kmInicial: number | null;
  combustible: string;
  /** Ítems del checklist con observación (vacío = todo OK). */
  observaciones: string[];
  /** Detalle del checklist: descripción y fotos o videos por ítem con observación, más los generales. */
  checklistDetalle?: { item: string; descripcion: string; adjuntos: Adjunto[] }[];
  adjuntosGenerales?: Adjunto[];
  /** Patente del móvil (PPU) declarada al iniciar turno. */
  ppu?: string;
  /** Checklist completo con el formato oficial del municipio. */
  checklist?: import("./formatos-terreno").ChecklistMovil;
  /** Ubicación en tiempo real del celular del patrullero. */
  ubicacionEnVivo?: EstadoUbicacionEnVivo;
  bateria?: Bateria;
}

/**
 * Estado de la ubicación en tiempo real del celular durante el turno.
 * activa: el patrullero dio permiso y se envía su posición; denegada: no dio permiso;
 * no_disponible: el equipo o la vista no permite GPS. Solo se usa mientras el turno está abierto (Ley 21.719).
 */
export type EstadoUbicacionEnVivo = "activa" | "denegada" | "no_disponible";

/** Mensaje corto: dentro de un procedimiento, o aviso de la Central a toda la flota (procedimientoId null). */
export interface Mensaje {
  id: string;
  procedimientoId: string | null;
  deCentral: boolean;
  deUsuarioId: string;
  deNombre: string;
  /** Unidad que escribe (si es del patrullero). */
  unidadId?: string;
  texto: string;
  en: string;
  /** Aviso a la flota que suena como alerta (por ejemplo, vehículo robado). */
  urgente?: boolean;
}

/** Batería del celular de la unidad: la Central sabe si puede quedar sin GPS. */
export interface Bateria {
  nivel: number;
  cargando: boolean;
  en: string;
}

/** Suscripción push de un celular (Web Push): adónde mandar las alertas con la app cerrada. */
export interface SuscripcionPush {
  endpoint: string;
  p256dh: string;
  auth: string;
  dispositivo?: string;
}

/** Punto del recorrido reciente de una unidad (para el mapa de Georreferenciado). */
export interface PuntoRecorrido extends Punto {
  en: string;
}

/** Foto o video. El archivo vive en el almacenamiento (en la demo, en el navegador); aquí solo su referencia. */
export interface Adjunto {
  id: string;
  /** Ruta en el almacenamiento privado del servidor (modo servidor). */
  ruta?: string;
  nombre: string;
  tipo: "imagen" | "video";
  bytes: number;
  /** Cuándo se tomó (o la fecha del archivo si vino de la galería). */
  tomadaEn?: string;
  /** Dónde estaba el celular al adjuntarla, si compartía ubicación. */
  ubicacion?: Punto;
  /** Texto del sello impreso en la foto (fecha, halcón, dirección). */
  sello?: string;
}

export type TipoReporte = "patrullaje_preventivo" | "procedimiento" | "punto_estatico";

export interface EntradaReporte {
  en: string;
  texto: string;
  adjuntos: Adjunto[];
}

/** Reporte que el patrullero envía a la Central. */
export interface Reporte {
  id: string;
  folio: string;
  creadoEn: string;
  usuarioId: string;
  patrullero: string;
  /** Número o código de halcón del patrullero. */
  halcon: string;
  /** Unidad (móvil o puesto) desde donde se envía. */
  unidad: string;
  tipo: TipoReporte;
  direccion: string;
  ubicacion: Punto | null;
  /** La ubicación es el centro de la unidad vecinal (registro traído de la planilla, sin coordenadas). */
  ubicacionAproximada?: boolean;
  /** Aún no se buscó su dirección en el callejero (la sincronización lo hace en la próxima pasada). */
  ubicacionPendiente?: boolean;
  unidadVecinal: number | null;
  barrio: string | null;
  procedimientoId: string | null;
  observaciones: string;
  adjuntos: Adjunto[];
  /** Lo que se añade después al mismo reporte. */
  complementos: EntradaReporte[];
  leidoPorCentral: boolean;
  /** Otros reportes del mismo hecho (por ejemplo, dos móviles en el mismo lugar). */
  vinculados?: string[];
  /** Cambios hechos por su autor durante el turno: queda lo que decía antes. */
  ediciones?: { en: string; porNombre: string; antes: { tipo: TipoReporte; direccion: string; observaciones: string } }[];
  /** Campos de la planilla de transcripción. */
  clasificacion?: import("./planilla").Clasificacion;
  /** «planilla»: traído desde una planilla de transcripción anterior (Análisis → Planilla → Importar). */
  origen?: "app" | "planilla";
  /** Valores tal como venían en la planilla importada. */
  turnoPlanilla?: string;
  rangoPlanilla?: string;
  operadorPlanilla?: string;
  horaTerminoPlanilla?: string;
  huellaPlanilla?: string;
}

export interface Movil {
  id: string;
  nombre: string;
  tipo: TipoMovil;
  estado: EstadoMovil;
  posicion: Punto;
  /** ISO 8601 de la última posición recibida. */
  ultimaSenal: string;
  /** Precisión del GPS en metros, cuando la posición viene del celular. */
  precision?: number;
  /** De dónde viene la posición: GPS del celular o estimada (último lugar conocido). */
  fuentePosicion?: "gps" | "estimada";
  procedimientoId: string | null;
  turno: TurnoMovil | null;
  /** Actividad propia del turno (colación, servicio especial…): mientras dure no se le propone para despachos. */
  actividad?: Actividad | null;
}

export type TipoActividad = "colacion" | "servicio_especial" | "combustible_taller" | "tramite";

/** Actividad que informa el patrullero o que le asigna la Central. */
export interface Actividad {
  tipo: TipoActividad;
  /** Servicio especial: tipo de servicio de la planilla (Servicio estival, Fiscalización vehicular…). Otros: detalle libre. */
  detalle?: string;
  desde: string;
  porNombre: string;
  /** true si la asignó la Central (el patrullero la ve como aviso). */
  porCentral: boolean;
}

export type Rol = "administrador" | "jefatura" | "supervisor" | "operador" | "patrullero" | "analista";

export type Sistema = "halcones" | "georreferenciado" | "analisis";

export interface Usuario {
  id: string;
  nombre: string;
  correo: string;
  rol: Rol;
  /** Solo para patrulleros: móvil habitual. */
  movilId?: string;
  /** Doble rol: roles además del principal (p. ej. operador que también patrulla). Los permisos se suman. */
  rolesExtra?: Rol[];
  /** Nombre de usuario para ingresar sin escribir el correo (opcional). */
  nombreUsuario?: string;
}

export interface Sesion {
  usuario: Usuario;
  iniciadaEn: string;
  modo: "demo" | "supabase";
}

export type Turno = "manana" | "tarde" | "noche";

export type Modalidad = "movil" | "punto_fijo" | "a_pie";

/** Personal en terreno sin móvil: punto fijo o patrullaje a pie. */
export interface TurnoPersonal {
  id: string;
  usuarioId: string;
  patrullero: string;
  halcon?: string;
  acompanante: string;
  modalidad: "punto_fijo" | "a_pie";
  /** Recinto o sector, por ejemplo «GAMA 1 · Municipalidad» o «UV 12 · Barrio Sur». */
  lugar: string;
  puntoId?: string;
  ubicacion: Punto;
  iniciadoEn: string;
  /** Procedimiento al que fue enviado (a cargo o de apoyo). */
  procedimientoId?: string | null;
  ubicacionEnVivo?: EstadoUbicacionEnVivo;
  bateria?: Bateria;
  /** Última posición recibida del celular (ISO 8601) y su precisión en metros. */
  ultimaSenal?: string;
  precision?: number;
  actividad?: Actividad | null;
}

/** Turno ya cerrado, para la bitácora y el análisis de dotación. */
export interface RegistroTurno {
  id: string;
  usuarioId: string;
  patrullero: string;
  acompanante: string;
  modalidad: Modalidad;
  unidad: string;
  iniciadoEn: string;
  cerradoEn: string;
  kmInicial: number | null;
  kmFinal: number | null;
  combustibleFinal: string | null;
  /** Ítems del checklist con novedad al cierre. */
  novedadesChecklist: string[];
  observaciones: string;
  halcon?: string;
  ppu?: string;
  combustibleInicial?: string;
  /** Checklist de término con el formato oficial y su texto listo para compartir. */
  checklistTermino?: import("./formatos-terreno").ChecklistMovil;
  textoChecklist?: string;
  /** Checklist completo al iniciar el turno (pasa tal cual a Análisis → Flota). */
  checklistInicio?: import("./formatos-terreno").ChecklistMovil;
  /** Ítems con observación al iniciar el turno. */
  novedadesInicio?: string[];
  /** Detalle de las observaciones del inicio: descripción y cuántas fotos o videos se adjuntaron. */
  detalleInicio?: { item: string; descripcion: string; adjuntos: number }[];
}

export interface CierreTurno {
  kmFinal?: number | null;
  /** El patrullero indica que el km inicial estaba mal escrito: se acepta un km final menor y queda anotado. */
  kmInicialErroneo?: boolean;
  combustibleFinal?: string | null;
  novedadesChecklist?: string[];
  observaciones?: string;
  checklistTermino?: import("./formatos-terreno").ChecklistMovil;
  textoChecklist?: string;
}

/* ---------- Registro de acciones (auditoría visible) y turnos de la Central ---------- */

export type TipoAccion =
  | "aviso_flota"
  | "crear"
  | "despachar"
  | "estado"
  | "editar"
  | "cancelar"
  | "apoyo"
  | "turno_movil"
  | "turno_personal"
  | "reporte"
  | "reporte_leido"
  | "turno_central"
  | "datos_demo"
  | "descarga"
  | "duplicado"
  | "derivar"
  | "nota_domicilio"
  | "actividad";

/** Cada acción queda con quién, cuándo y qué cambió. No se edita ni se borra. */
export interface RegistroAccion {
  id: string;
  en: string;
  usuarioId: string;
  nombre: string;
  rol: Rol;
  accion: TipoAccion;
  detalle: string;
  procedimientoId?: string;
  folio?: string;
}

export interface ProcedimientoPendiente {
  id: string;
  folio: string;
  claveNumero: number;
  estado: EstadoProcedimiento;
  direccion: string;
  movil: string | null;
  creadoEn: string;
}

export interface ResumenTurnoCentral {
  desde: string;
  hasta: string;
  personas: { nombre: string; halcon: string; rol: Rol; desde: string; hasta: string | null }[];
  creados: number;
  despachados: number;
  finalizados: number;
  cancelados: number;
  editados: number;
  rojosCreados: number;
  despachoMedianaMin: number | null;
  activosQueSiguen: ProcedimientoPendiente[];
  reportesRecibidos: number;
  reportesSinLeer: number;
  movilesConTurno: string[];
  personalEnTerreno: number;
  acciones: RegistroAccion[];
}

export interface TurnoCentral {
  id: string;
  usuarioId: string;
  nombre: string;
  halcon: string;
  rol: Rol;
  turno: Turno;
  iniciadoEn: string;
  cerradoEn: string | null;
  /** Lo que la persona anotó al recibir el turno. */
  novedadesRecepcion: string;
  /** Lo que deja anotado para el turno siguiente. */
  novedadesEntrega: string;
  resumen: ResumenTurnoCentral | null;
}
