import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Conexión al servidor (Supabase).
 * Si VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY están definidas, la plataforma funciona en modo servidor:
 * cuentas reales, datos compartidos entre todos los equipos y fotos en el almacenamiento privado.
 * Sin ellas, sigue en modo demostración (todo en el navegador).
 * La clave es la pública (publishable/anon): los permisos los aplica la base con RLS.
 */
// Se escribe «import.meta.env.VITE_…» completo: Vite reemplaza ese texto exacto al compilar.
export const URL_SERVIDOR = ((import.meta.env?.VITE_SUPABASE_URL as string | undefined) ?? "").trim();
export const CLAVE_PUBLICA = ((import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "").trim();

export const supabase: SupabaseClient | null =
  URL_SERVIDOR && CLAVE_PUBLICA && typeof window !== "undefined"
    ? createClient(URL_SERVIDOR, CLAVE_PUBLICA, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce", storageKey: "plataforma.servidor.auth" },
        realtime: { params: { eventsPerSecond: 20 } },
      })
    : null;

/** ¿La plataforma está conectada al servidor? */
export const MODO_SERVIDOR = supabase !== null;

export function exigirServidor(): SupabaseClient {
  if (!supabase) throw new Error("La plataforma no está conectada al servidor.");
  return supabase;
}

/** Traduce los errores del servidor a mensajes que entiende el personal. */
export function mensajeDeError(e: unknown): string {
  const m = (e as { message?: string } | null)?.message ?? String(e ?? "");
  if (/validate email|invalid format/i.test(m)) return "El correo no es válido: revisa que no tenga tildes, ñ, espacios ni puntos de más.";
  if (/Signups not allowed|signup.*disabled/i.test(m)) return "El registro está desactivado en el servidor. Avisa al administrador.";
  if (/Invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos.";
  if (/Email not confirmed/i.test(m)) return "Tu solicitud está pendiente: podrás ingresar cuando un administrador la apruebe.";
  if (/User already registered|already been registered/i.test(m)) return "Ese correo ya tiene una cuenta. Usa «Ingresar».";
  if (/Password should be at least/i.test(m)) return "La contraseña debe tener al menos 8 caracteres.";
  if (/email rate limit|over_email_send/i.test(m)) return "Se enviaron demasiados correos en poco rato. Espera una hora o pide al administrador una contraseña temporal.";
  if (/rate limit|too many/i.test(m)) return "Demasiados intentos. Espera unos minutos.";
  if (/same.*password|different from the old/i.test(m)) return "La contraseña nueva debe ser distinta de la anterior.";
  if (/weak|at least/i.test(m) && /password/i.test(m)) return "La contraseña es muy débil: usa al menos 8 caracteres, con letras y números.";
  if (/Failed to fetch|NetworkError|network/i.test(m)) return "Sin conexión con el servidor. Revisa la señal e intenta de nuevo.";
  return m || "Ocurrió un error. Intenta de nuevo.";
}
