import { exigirServidor, mensajeDeError, supabase } from "./servidor";
import type { Rol } from "./tipos";

/**
 * Personal y accesos (solo modo servidor).
 * Las altas, cambios de rol y bajas se hacen con funciones de la base que exigen rol administrador
 * y dejan registro en la auditoría; desde aquí solo se llaman.
 */

export interface PersonaConAcceso {
  id: string;
  nombre: string;
  correo: string;
  rol: Rol;
  /** Doble rol: roles además del principal. */
  rolesExtra: Rol[];
  /** Nombre de usuario para ingresar sin correo (opcional). */
  nombreUsuario: string | null;
  activo: boolean;
  movilId: string | null;
  aprobadoEn: string | null;
  creadoEn: string;
}

export interface SolicitudAcceso {
  id: string;
  usuarioId: string;
  nombre: string;
  correo: string;
  cargo: string;
  proveedor: string;
  estado: "pendiente" | "aprobada" | "rechazada";
  creadaEn: string;
  resueltaEn: string | null;
  motivo: string | null;
}

export interface Invitacion {
  correo: string;
  nombre: string;
  rol: Rol;
  movilId: string | null;
  creadaEn: string;
}

export interface RegistroAcceso {
  id: number;
  en: string;
  accion: string;
  porId: string | null;
  afectadoId: string | null;
  detalle: Record<string, unknown>;
}

export interface DatosPersonal {
  personas: PersonaConAcceso[];
  solicitudes: SolicitudAcceso[];
  invitaciones: Invitacion[];
  registro: RegistroAcceso[];
}

export async function cargarPersonal(): Promise<DatosPersonal> {
  const sb = exigirServidor();
  const [u, s, i, a] = await Promise.all([
    sb.from("usuarios").select("id, nombre, correo, rol, roles_extra, usuario, activo, movil_codigo, aprobado_en, creado_en").order("nombre"),
    sb.from("solicitudes_acceso").select("*").order("creada_en", { ascending: false }).limit(300),
    sb.from("invitaciones").select("*").order("creada_en", { ascending: false }),
    sb.from("auditoria").select("id, en, accion, usuario_id, registro_id, detalle").eq("tabla", "acceso").order("en", { ascending: false }).limit(200),
  ]);
  const err = u.error ?? s.error ?? i.error ?? a.error;
  if (err) throw new Error(mensajeDeError(err));
  return {
    personas: (u.data ?? []).map((x) => ({
      id: x.id, nombre: x.nombre, correo: x.correo ?? "", rol: x.rol, rolesExtra: (x.roles_extra ?? []) as Rol[], nombreUsuario: x.usuario ?? null, activo: x.activo, movilId: x.movil_codigo, aprobadoEn: x.aprobado_en, creadoEn: x.creado_en,
    })),
    solicitudes: (s.data ?? []).map((x) => ({
      id: x.id, usuarioId: x.usuario_id, nombre: x.nombre, correo: x.correo, cargo: x.cargo, proveedor: x.proveedor, estado: x.estado,
      creadaEn: x.creada_en, resueltaEn: x.resuelta_en, motivo: x.motivo,
    })),
    invitaciones: (i.data ?? []).map((x) => ({ correo: x.correo, nombre: x.nombre, rol: x.rol, movilId: x.movil_codigo, creadaEn: x.creada_en })),
    registro: (a.data ?? []).map((x) => ({ id: x.id, en: x.en, accion: x.accion, porId: x.usuario_id, afectadoId: x.registro_id, detalle: (x.detalle ?? {}) as Record<string, unknown> })),
  };
}

async function llamar(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await exigirServidor().rpc(fn, args);
  if (error) throw new Error(mensajeDeError(error));
  return data;
}

export const aprobarSolicitud = (id: string, rol: Rol, movilId: string | null, nombre?: string) =>
  llamar("aprobar_solicitud", { p_solicitud: id, p_rol: rol, p_movil: movilId, p_nombre: nombre ?? null });

export const rechazarSolicitud = (id: string, motivo: string) => llamar("rechazar_solicitud", { p_solicitud: id, p_motivo: motivo });

export const actualizarPersona = (id: string, cambios: { rol: Rol; movilId: string | null; activo: boolean }) =>
  llamar("actualizar_usuario", { p_usuario: id, p_rol: cambios.rol, p_movil: cambios.movilId, p_activo: cambios.activo });

/** Roles adicionales (doble rol). Solo administrador; queda en el registro con antes y después. */
export const fijarRolesAdicionales = (id: string, roles: Rol[]) => llamar("fijar_roles_adicionales", { p_usuario: id, p_roles: roles });

export const invitarCorreo = async (correo: string, rol: Rol, movilId: string | null, nombre: string) =>
  (await llamar("invitar_correo", { p_correo: correo, p_rol: rol, p_movil: movilId, p_nombre: nombre })) as "aprobada" | "invitada";

export const quitarInvitacion = (correo: string) => llamar("quitar_invitacion", { p_correo: correo });

/** Avisa cuando llega o cambia una solicitud (para el administrador). Devuelve la función para dejar de escuchar. */
export function escucharSolicitudes(fn: () => void): () => void {
  if (!supabase) return () => {};
  const canal = supabase
    .channel(`solicitudes-${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "solicitudes_acceso" }, () => fn())
    .subscribe();
  return () => {
    void supabase?.removeChannel(canal);
  };
}

/**
 * Restablece la contraseña de otra persona (solo administrador). La base genera una clave temporal,
 * cierra las sesiones abiertas de esa persona y lo deja en el registro. Devuelve la clave para entregarla.
 */
export async function restablecerContrasena(usuarioId: string): Promise<string> {
  const { data, error } = await exigirServidor().rpc("restablecer_contrasena", { p_usuario: usuarioId });
  if (error) throw new Error(mensajeDeError(error));
  return data as string;
}

/** Cambia la contraseña de quien inició sesión (mínimo 8 caracteres). */
export async function cambiarMiContrasena(nueva: string): Promise<void> {
  if (nueva.length < 8) throw new Error("La contraseña debe tener al menos 8 caracteres.");
  const { error } = await exigirServidor().auth.updateUser({ password: nueva });
  if (error) throw new Error(mensajeDeError(error));
}
