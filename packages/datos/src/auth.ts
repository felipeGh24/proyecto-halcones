import { borrarArchivoLocal } from "./archivo-local";
import { marcarDesconexion } from "./personal";
import type { Rol, Sesion, Sistema, Usuario } from "./tipos";
import { CLAVE_PUBLICA, MODO_SERVIDOR, URL_SERVIDOR, mensajeDeError, supabase } from "./servidor";

/**
 * Autenticación.
 * MODO DEMOSTRACIÓN: cuentas ficticias con una contraseña pública, solo para mostrar el producto.
 * No es autenticación real. Al conectar Supabase Auth, `iniciarSesion` valida contra el servidor,
 * el rol viene de la tabla `usuarios` y los permisos se aplican también en la base (RLS).
 */

export const ROLES: Record<Rol, { etiqueta: string; descripcion: string }> = {
  administrador: { etiqueta: "Administrador", descripcion: "Usuarios, catálogos, flota y auditoría" },
  jefatura: { etiqueta: "Jefatura / Dirección", descripcion: "Visión completa, informes y búsqueda de procedimientos" },
  supervisor: { etiqueta: "Supervisor de turno", descripcion: "Coordina el turno, reasigna y cierra" },
  operador: { etiqueta: "Operador de Central", descripcion: "Crea y despacha procedimientos" },
  patrullero: { etiqueta: "Patrullero", descripcion: "Atiende sus procedimientos desde el celular" },
  analista: { etiqueta: "Analista", descripcion: "Análisis de eventos: indicadores e informes, sin datos personales" },
};

/**
 * Separación de roles (definida por la Dirección, 07-12-2026):
 * - Patrullero: solo la app del patrullero.
 * - Central (operador y supervisor de turno): Central de Operaciones y Mapa en vivo.
 * - Jefatura: los tres sistemas (Central, Mapa en vivo y Análisis).
 * - Analista: solo Análisis de eventos.
 * - Administrador: todo (configuración).
 */
export const ACCESO: Record<Sistema, Rol[]> = {
  halcones: ["administrador", "jefatura", "supervisor", "operador", "patrullero"],
  georreferenciado: ["administrador", "jefatura", "supervisor", "operador"],
  analisis: ["administrador", "jefatura", "analista"],
};

export type Accion =
  | "crear_procedimiento"
  | "despachar"
  | "cancelar_procedimiento"
  | "cambiar_estado"
  | "exportar"
  | "configurar"
  | "ver_datos_personales";

const PERMISOS: Record<Rol, Accion[]> = {
  administrador: ["crear_procedimiento", "despachar", "cancelar_procedimiento", "cambiar_estado", "exportar", "configurar", "ver_datos_personales"],
  jefatura: ["exportar", "ver_datos_personales"],
  supervisor: ["crear_procedimiento", "despachar", "cancelar_procedimiento", "cambiar_estado", "exportar", "ver_datos_personales"],
  operador: ["crear_procedimiento", "despachar", "cancelar_procedimiento", "cambiar_estado", "ver_datos_personales"],
  patrullero: ["cambiar_estado"],
  analista: ["exportar"],
};

/**
 * Acceso total (desactivado): antes la demo dejaba a cualquier cuenta entrar a todo. Desde el 07-12-2026 los
 * roles se separan también en la demo y mandan ACCESO, ROLES_MODO y PERMISOS. Para probar todo con una sola
 * cuenta está «admin@demo.cl». Se deja la opción solo para pruebas.
 */
let accesoTotal = false;
export const accesoTotalActivo = () => accesoTotal;
/** Solo para pruebas y para el modo producción. */
export function configurarAccesoTotal(activo: boolean) {
  accesoTotal = activo;
}

/** Cómo se puede iniciar en Halcones según el rol. Esta regla se aplica siempre, también en la demostración. */
export type ModoHalcones = "central" | "patrulla";
export const ROLES_MODO: Record<ModoHalcones, readonly Rol[]> = {
  central: ["administrador", "jefatura", "supervisor", "operador"],
  patrulla: ["administrador", "patrullero"],
};
/** Uno o varios roles (doble rol): los permisos se suman. */
export type Roles = Rol | readonly Rol[];
const lista = (r: Roles): readonly Rol[] => (typeof r === "string" ? [r] : r);

/** Orden de alcance: el primero que tenga la persona es su rol «de más alcance». */
export const ORDEN_ROLES: readonly Rol[] = ["administrador", "jefatura", "supervisor", "operador", "patrullero", "analista"];

/** Todos los roles de una persona (principal + adicionales), del de más alcance al de menos. */
export function rolesDe(u: Pick<Usuario, "rol" | "rolesExtra">): Rol[] {
  const todos = new Set<Rol>([u.rol, ...(u.rolesExtra ?? [])]);
  return ORDEN_ROLES.filter((r) => todos.has(r));
}

/** El rol con que trabaja en un módulo: en la app del patrullero, «patrullero»; en la Central, su rol de Central. */
export function rolParaModo(u: Pick<Usuario, "rol" | "rolesExtra">, modo: ModoHalcones | null): Rol {
  const todos = rolesDe(u);
  if (modo === "patrulla" && todos.includes("patrullero") && !todos.includes("administrador")) return "patrullero";
  if (modo) {
    const r = todos.find((x) => ROLES_MODO[modo].includes(x));
    if (r) return r;
  }
  return todos[0] ?? u.rol;
}

export function puedeIniciarComo(rol: Roles, modo: ModoHalcones): boolean {
  return lista(rol).some((r) => ROLES_MODO[modo].includes(r));
}

export function puede(rol: Roles, accion: Accion): boolean {
  return accesoTotal || lista(rol).some((r) => PERMISOS[r].includes(accion));
}

export function tieneAcceso(rol: Roles, sistema: Sistema): boolean {
  return accesoTotal || lista(rol).some((r) => ACCESO[sistema].includes(r));
}

/** ¿Puede este rol abrir una pantalla restringida a ciertos roles? */
export function permiteRoles(rol: Roles, roles?: readonly Rol[]): boolean {
  return accesoTotal || !roles || lista(rol).some((r) => roles.includes(r));
}

/** Módulos a los que entra un rol, en palabras (para el ingreso y la ayuda). */
export function modulosDe(rol: Roles): string[] {
  const m: string[] = [];
  if (puedeIniciarComo(rol, "central")) m.push("Central");
  if (puedeIniciarComo(rol, "patrulla")) m.push("App patrullero");
  if (tieneAcceso(rol, "georreferenciado")) m.push("Mapa en vivo");
  if (tieneAcceso(rol, "analisis")) m.push("Análisis");
  return m;
}

/** Nombre de la plataforma unificada: un solo ingreso y módulos según el rol. */
export const PLATAFORMA = { nombre: "Plataforma de Seguridad Pública", organizacion: "Municipalidad de Conchalí" } as const;

/** ¿Puede entrar a la plataforma (a algún módulo)? */
export function tieneAlgunAcceso(rol: Roles): boolean {
  return (Object.keys(SISTEMAS) as Sistema[]).some((s) => tieneAcceso(rol, s));
}

export const SISTEMAS: Record<Sistema, { nombre: string; descripcion: string; puertoDev: number }> = {
  halcones: { nombre: "Halcones", descripcion: "Central de Operaciones y patrulleros", puertoDev: 5173 },
  georreferenciado: { nombre: "Mapa en vivo", descripcion: "Georreferenciado: la comuna en tiempo real", puertoDev: 5174 },
  analisis: { nombre: "Análisis de eventos", descripcion: "Indicadores e informes para jefatura", puertoDev: 5175 },
};

/* ---------------- Modo demostración ---------------- */

export const CONTRASENA_DEMO = "demo2026";

export const USUARIOS_DEMO: Usuario[] = [
  { id: "u-admin", nombre: "Admin Demo", correo: "admin@demo.cl", rol: "administrador" },
  { id: "u-jefa", nombre: "Jefatura Demo", correo: "jefatura@demo.cl", rol: "jefatura" },
  { id: "u-super", nombre: "Supervisor Demo", correo: "supervisor@demo.cl", rol: "supervisor" },
  { id: "u-oper", nombre: "Operador Demo", correo: "operador@demo.cl", rol: "operador" },
  { id: "u-patr", nombre: "Patrullero Demo", correo: "patrullero@demo.cl", rol: "patrullero", movilId: "MOVIL-03" },
  { id: "u-patr2", nombre: "Patrullera Dos Demo", correo: "patrullero2@demo.cl", rol: "patrullero" },
  { id: "u-anal", nombre: "Analista Demo", correo: "analista@demo.cl", rol: "analista" },
];

/** Cuentas que se ofrecen en la pantalla de ingreso. «Patrullera Dos» existe solo para probar dos unidades a la vez. */
export const USUARIOS_DEMO_VISIBLES: Usuario[] = USUARIOS_DEMO.filter((u) => u.id !== "u-patr2");

const CLAVE_SESION = "plataforma.sesion.v1";
/** Central: 2 horas sin tocar la pantalla (con aviso 5 minutos antes). */
const INACTIVIDAD_MS = 2 * 60 * 60 * 1000;
export const AVISO_INACTIVIDAD_MS = 5 * 60 * 1000;
const INACTIVIDAD_PATRULLA_MS = 14 * 60 * 60 * 1000;
const MAX_INTENTOS = 5;
const BLOQUEO_MS = 5 * 60 * 1000;
const CLAVE_INTENTOS = "plataforma.intentos.v1";

interface SesionGuardada extends Sesion {
  ultimaActividad: number;
}

function leer<T>(clave: string): T | null {
  try {
    const raw = localStorage.getItem(clave);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function escribir(clave: string, valor: unknown) {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* almacenamiento lleno o bloqueado: la sesión dura solo en memoria */
  }
}

export type ResultadoIngreso =
  | { ok: true; sesion: Sesion }
  | { ok: false; error: string; bloqueadoHasta?: number; acceso?: EstadoAcceso };

/* ---------------- Modo servidor (cuentas reales) ---------------- */

/** Situación de la cuenta conectada: sin sesión, esperando aprobación, rechazada, desactivada o con acceso. */
export type EstadoAcceso =
  | { tipo: "sin_sesion" }
  | { tipo: "pendiente"; correo: string; nombre: string; cargo: string }
  | { tipo: "rechazada"; correo: string; motivo?: string }
  | { tipo: "inactivo"; correo: string }
  | { tipo: "activo"; sesion: Sesion };

interface RespuestaAcceso {
  usuario: { id: string; nombre: string; correo: string | null; rol: Rol; rolesExtra?: Rol[]; activo: boolean; movilId: string | null; nombreUsuario?: string | null } | null;
  solicitud: { estado: "pendiente" | "aprobada" | "rechazada"; nombre: string; cargo: string; motivo: string | null } | null;
}

/** Pregunta al servidor qué acceso tiene la cuenta conectada y, si está activa, guarda la sesión. */
export async function consultarAcceso(): Promise<EstadoAcceso> {
  if (!supabase) return { tipo: "sin_sesion" };
  const { data: s } = await supabase.auth.getSession();
  const cuenta = s.session?.user;
  if (!cuenta) return { tipo: "sin_sesion" };
  const correo = cuenta.email ?? "";
  const { data, error } = await supabase.rpc("mi_acceso");
  if (error) throw new Error(mensajeDeError(error));
  const r = data as RespuestaAcceso;
  if (r.usuario?.activo) {
    const usuario: Usuario = {
      id: r.usuario.id,
      nombre: r.usuario.nombre,
      correo: r.usuario.correo ?? correo,
      rol: r.usuario.rol,
      ...(r.usuario.movilId ? { movilId: r.usuario.movilId } : {}),
      ...(r.usuario.rolesExtra?.length ? { rolesExtra: r.usuario.rolesExtra } : {}),
      ...(r.usuario.nombreUsuario ? { nombreUsuario: r.usuario.nombreUsuario } : {}),
    };
    // Con doble rol, la sesión parte con el de más alcance; cada módulo usa el que le corresponde.
    usuario.rol = rolesDe(usuario)[0] ?? usuario.rol;
    const previa = leer<SesionGuardada>(CLAVE_SESION);
    const sesion: SesionGuardada = {
      usuario,
      iniciadaEn: previa?.usuario.id === usuario.id ? previa.iniciadaEn : new Date().toISOString(),
      modo: "supabase",
      ultimaActividad: Date.now(),
    };
    escribir(CLAVE_SESION, sesion);
    return { tipo: "activo", sesion };
  }
  borrarSesionLocal();
  if (r.usuario && !r.usuario.activo) return { tipo: "inactivo", correo };
  if (r.solicitud?.estado === "rechazada") return { tipo: "rechazada", correo, ...(r.solicitud.motivo ? { motivo: r.solicitud.motivo } : {}) };
  return { tipo: "pendiente", correo, nombre: r.solicitud?.nombre ?? "", cargo: r.solicitud?.cargo ?? "" };
}

/** Crea la cuenta y deja la solicitud de acceso pendiente de aprobación. */
export async function registrarCuenta(d: { nombre: string; correo: string; contrasena: string; cargo: string }): Promise<{ ok: true; acceso: EstadoAcceso; revisarCorreo: boolean } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: "La plataforma no está conectada al servidor." };
  if (d.nombre.trim().length < 3) return { ok: false, error: "Escribe tu nombre completo." };
  const correo = normalizarCorreo(d.correo);
  if (/[^\x21-\x7e]/.test(correo)) return { ok: false, error: "El correo no puede tener tildes, ñ ni espacios. Revísalo (por ejemplo: nombre@gmail.com)." };
  if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(correo)) return { ok: false, error: "Escribe un correo válido (por ejemplo: nombre@gmail.com)." };
  if (d.contrasena.length < 8) return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
  const { data, error } = await supabase.auth.signUp({
    email: correo,
    password: d.contrasena,
    options: { data: { nombre: d.nombre.trim(), cargo: d.cargo.trim() }, emailRedirectTo: urlIngreso() },
  });
  if (error) return { ok: false, error: mensajeDeError(error) };
  if (!data.session) return { ok: true, revisarCorreo: true, acceso: { tipo: "sin_sesion" } };
  return { ok: true, revisarCorreo: false, acceso: await consultarAcceso() };
}

/** Ingreso con la cuenta de Google: abre Google y vuelve a la pantalla de ingreso. */
export async function ingresarConGoogle(): Promise<{ ok: false; error: string } | { ok: true }> {
  if (!supabase) return { ok: false, error: "La plataforma no está conectada al servidor." };
  try {
    sessionStorage.removeItem("plataforma.salio");
  } catch {
    /* nada */
  }
  const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: urlIngreso(), queryParams: { prompt: "select_account" } } });
  return error ? { ok: false, error: mensajeDeError(error) } : { ok: true };
}

/** La persona completa su nombre y cargo mientras espera la aprobación. */
export async function completarSolicitud(nombre: string, cargo: string): Promise<string | null> {
  if (!supabase) return null;
  const { error } = await supabase.rpc("completar_mi_solicitud", { p_nombre: nombre, p_cargo: cargo });
  return error ? mensajeDeError(error) : null;
}

/** Quita espacios (también los invisibles que agrega el autocompletado) y pasa a minúsculas. */
export function normalizarCorreo(c: string): string {
  return c.normalize("NFC").replace(/[\s\u200B-\u200D\uFEFF]/g, "").toLowerCase();
}

function urlIngreso(): string {
  return typeof location === "undefined" ? "" : `${location.origin}/halcones/ingreso`;
}

export async function iniciarSesion(correo: string, contrasena: string, sistema: Sistema): Promise<ResultadoIngreso> {
  const intentos = leer<{ n: number; hasta?: number }>(CLAVE_INTENTOS) ?? { n: 0 };
  if (intentos.hasta && intentos.hasta > Date.now()) {
    return { ok: false, error: "Demasiados intentos fallidos. Espera unos minutos.", bloqueadoHasta: intentos.hasta };
  }
  if (supabase) {
    try {
      sessionStorage.removeItem("plataforma.salio");
    } catch {
      /* nada */
    }
    const identificador = normalizarCorreo(correo);
    const { error } = identificador.includes("@")
      ? await supabase.auth.signInWithPassword({ email: identificador, password: contrasena })
      : await ingresarConUsuario(identificador, contrasena);
    if (error) {
      const n = intentos.n + 1;
      escribir(CLAVE_INTENTOS, n >= MAX_INTENTOS ? { n: 0, hasta: Date.now() + BLOQUEO_MS } : { n });
      return { ok: false, error: mensajeDeError(error) };
    }
    localStorage.removeItem(CLAVE_INTENTOS);
    try {
      const acceso = await consultarAcceso();
      if (acceso.tipo === "activo") return { ok: true, sesion: acceso.sesion };
      return { ok: false, error: "", acceso };
    } catch (e) {
      return { ok: false, error: mensajeDeError(e) };
    }
  }
  // Pequeña espera para que el formulario muestre su estado de carga.
  await new Promise((r) => setTimeout(r, 350));

  const usuario = USUARIOS_DEMO.find((u) => u.correo === correo.trim().toLowerCase());
  if (!usuario || contrasena !== CONTRASENA_DEMO) {
    const n = intentos.n + 1;
    escribir(CLAVE_INTENTOS, n >= MAX_INTENTOS ? { n: 0, hasta: Date.now() + BLOQUEO_MS } : { n });
    return { ok: false, error: "Correo o contraseña incorrectos." };
  }
  // Ingreso único: basta con tener acceso a algún módulo; cada módulo vuelve a revisar su permiso.
  void sistema;
  if (!tieneAlgunAcceso(usuario.rol)) {
    return { ok: false, error: `Tu rol (${ROLES[usuario.rol].etiqueta}) no tiene acceso a la plataforma.` };
  }
  localStorage.removeItem(CLAVE_INTENTOS);
  const sesion: SesionGuardada = { usuario, iniciadaEn: new Date().toISOString(), modo: "demo", ultimaActividad: Date.now() };
  escribir(CLAVE_SESION, sesion);
  return { ok: true, sesion };
}

export function sesionActual(): Sesion | null {
  const s = leer<SesionGuardada>(CLAVE_SESION);
  if (!s) return null;
  // En modo servidor solo valen las sesiones reales; en demostración, solo las de demostración.
  if ((s.modo === "supabase") !== MODO_SERVIDOR) {
    borrarSesionLocal();
    return null;
  }
  // El patrullero puede pasar mucho rato sin tocar el celular durante el turno: su sesión dura la jornada.
  const limite = s.usuario.rol === "patrullero" ? INACTIVIDAD_PATRULLA_MS : INACTIVIDAD_MS;
  if (Date.now() - s.ultimaActividad > limite) {
    cerrarSesion();
    return null;
  }
  return s;
}

/** Milisegundos que quedan antes del cierre por inactividad (null si no hay sesión). */
export function restanteSesion(): number | null {
  const s = leer<SesionGuardada>(CLAVE_SESION);
  if (!s) return null;
  const limite = s.usuario.rol === "patrullero" ? INACTIVIDAD_PATRULLA_MS : INACTIVIDAD_MS;
  return limite - (Date.now() - s.ultimaActividad);
}

export function registrarActividad() {
  const s = leer<SesionGuardada>(CLAVE_SESION);
  if (s) escribir(CLAVE_SESION, { ...s, ultimaActividad: Date.now() });
}

function borrarSesionLocal() {
  try {
    localStorage.removeItem(CLAVE_SESION);
  } catch {
    /* nada que limpiar */
  }
}

export function cerrarSesion() {
  borrarSesionLocal();
  // La copia del archivo de Análisis guardada en este equipo es de esta sesión: se quita al salir.
  void borrarArchivoLocal();
  if (supabase) {
    // Mientras el servidor confirma la salida, la pantalla de ingreso no debe volver a entrar sola.
    try {
      sessionStorage.setItem("plataforma.salio", "1");
    } catch {
      /* nada */
    }
    // Primero deja de aparecer «en línea» (con la sesión todavía válida) y después cierra la sesión.
    const sb = supabase;
    void marcarDesconexion().finally(() => void sb.auth.signOut());
  }
}

/** ¿Se acaba de cerrar sesión en esta pestaña? (para no reingresar solo con la sesión anterior). */
export function recienSalio(): boolean {
  try {
    const salio = sessionStorage.getItem("plataforma.salio") === "1";
    // Si se vuelve de Google (?code=…), es un ingreso nuevo.
    if (salio && new URLSearchParams(location.search).has("code")) {
      sessionStorage.removeItem("plataforma.salio");
      return false;
    }
    return salio;
  } catch {
    return false;
  }
}

/* ---------- Ingreso con nombre de usuario ---------- */

/**
 * El servidor busca el correo de ese usuario y valida la contraseña (función «ingresar-usuario»):
 * el equipo nunca conoce el correo de nadie, solo recibe la sesión si la contraseña es correcta.
 */
async function ingresarConUsuario(usuario: string, contrasena: string): Promise<{ error: { message: string } | null }> {
  if (!supabase || !URL_SERVIDOR) return { error: { message: "Sin servidor" } };
  try {
    const r = await fetch(`${URL_SERVIDOR}/functions/v1/ingresar-usuario`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: CLAVE_PUBLICA ?? "" },
      body: JSON.stringify({ usuario, contrasena }),
    });
    const d = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error?: string };
    if (!r.ok || !d.access_token || !d.refresh_token) return { error: { message: d.error ?? "Usuario o contraseña incorrectos." } };
    const { error } = await supabase.auth.setSession({ access_token: d.access_token, refresh_token: d.refresh_token });
    return { error: error ? { message: error.message } : null };
  } catch (e) {
    return { error: { message: (e as Error).message || "network" } };
  }
}

/** Cambia el nombre de usuario propio (o el de otra persona, si es administrador). Vacío lo quita. */
export async function fijarNombreUsuario(usuarioId: string, nombre: string): Promise<void> {
  if (!supabase) throw new Error("Solo con cuentas reales.");
  const { error } = await supabase.rpc("fijar_nombre_usuario", { p_usuario: usuarioId, p_nombre: nombre });
  if (error) throw new Error(mensajeDeError(error));
}

/* ---------- Recuperar contraseña por correo y recordar la cuenta ---------- */

const CLAVE_CORREO = "plataforma.ultimoCorreo";

/** Correo o usuario recordado en este equipo (nunca la contraseña: esa la guarda el llavero del teléfono). */
export function correoRecordado(): string {
  try {
    return localStorage.getItem(CLAVE_CORREO) ?? "";
  } catch {
    return "";
  }
}

export function recordarCorreo(correo: string | null) {
  try {
    if (correo) localStorage.setItem(CLAVE_CORREO, normalizarCorreo(correo));
    else localStorage.removeItem(CLAVE_CORREO);
  } catch {
    /* sin almacenamiento */
  }
}

/**
 * Envía el enlace para crear una contraseña nueva. Por seguridad la respuesta es la misma exista o no la cuenta.
 * El enlace debe abrirse en el mismo equipo y navegador donde se pidió.
 */
export async function pedirRecuperacion(correo: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: "La recuperación por correo funciona solo con cuentas reales." };
  const email = normalizarCorreo(correo);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Escribe tu correo para enviarte el enlace." };
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${urlIngreso()}?recuperar=1` });
  if (error) return { ok: false, error: mensajeDeError(error) };
  return { ok: true };
}

/** ¿La página se abrió desde el enlace de recuperación? */
export function vieneDeRecuperacion(): boolean {
  try {
    return new URLSearchParams(location.search).has("recuperar") || /recuperar/.test(location.hash);
  } catch {
    return false;
  }
}
