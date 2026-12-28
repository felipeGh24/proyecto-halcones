// Función «crear-persona»: el administrador crea la cuenta de alguien y le da su rol, sin que esa persona
// tenga que registrarse. La cuenta queda aprobada y confirmada, con una contraseña temporal que se muestra
// una sola vez al administrador. Puede tener correo, nombre de usuario o ambos (al menos uno).
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const db = createClient(URL_BASE, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// Direcciones de la plataforma: la principal (sistema-halcones), las anteriores y las versiones de prueba de Vercel.
const ORIGENES = [/^https:\/\/(sistema-halcones|halcones-cl|halcones-conchali|proyecto-halcones(-[a-z0-9-]+)?)\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/];
const ROLES = ["patrullero", "operador", "supervisor", "jefatura", "analista", "administrador"];
// Cuentas sin correo: dirección interna que nunca recibe mensajes (.invalid está reservado para eso).
const DOMINIO_SIN_CORREO = "sin-correo.halcones.invalid";

function cabeceras(origen: string | null): HeadersInit {
  const ok = origen && ORIGENES.some((r) => r.test(origen));
  return {
    "Access-Control-Allow-Origin": ok ? origen! : "https://sistema-halcones.vercel.app",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function claveTemporal(): string {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const b = crypto.getRandomValues(new Uint8Array(12));
  let c = "";
  b.forEach((x, k) => {
    c += letras[x % letras.length];
    if (k === 3 || k === 7) c += "-";
  });
  return c;
}

Deno.serve(async (req) => {
  const h = cabeceras(req.headers.get("origin"));
  const error = (msg: string, status = 400) => Response.json({ error: msg }, { status, headers: h });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return error("Método no permitido", 405);

  // Quién llama: debe ser un administrador activo.
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quien } = await db.auth.getUser(token);
  if (!quien?.user) return error("Tu sesión caducó. Vuelve a ingresar.", 401);
  const { data: admin } = await db.from("usuarios").select("id, organizacion_id, rol, activo").eq("id", quien.user.id).maybeSingle();
  if (!admin?.activo || admin.rol !== "administrador") return error("Solo un administrador puede agregar personas.", 403);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return error("Datos no válidos.");
  }
  const nombre = String(b.nombre ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  const correoIngresado = String(b.correo ?? "").normalize("NFC").replace(/\s/g, "").toLowerCase();
  const usuario = String(b.usuario ?? "").trim().toLowerCase() || null;
  const rol = String(b.rol ?? "");
  const movil = String(b.movil ?? "").trim() || null;

  if (nombre.length < 3) return error("Escribe el nombre completo.");
  if (!ROLES.includes(rol)) return error("Elige un rol.");
  if (!correoIngresado && !usuario) return error("Escribe un correo o un nombre de usuario para que pueda ingresar.");
  if (correoIngresado && !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(correoIngresado)) return error("El correo no es válido.");
  if (usuario && (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(usuario) || usuario.includes("@"))) {
    return error("El nombre de usuario debe tener de 3 a 30 letras sin tilde, números, punto, guion o guion bajo.");
  }
  const correo = correoIngresado || `${usuario}@${DOMINIO_SIN_CORREO}`;

  if (usuario) {
    const { data: ocupado } = await db.from("usuarios").select("id").eq("usuario", usuario).maybeSingle();
    if (ocupado) return error("Ese nombre de usuario ya está en uso.");
  }
  const { data: yaTiene } = await db.from("usuarios").select("id").eq("correo", correo).maybeSingle();
  if (yaTiene) return error("Ese correo ya tiene acceso. Búscalo en «Personal».");

  // La pre-autorización hace que, al crearse la cuenta, quede aprobada con este rol (función nueva_cuenta).
  const { error: errInv } = await db.from("invitaciones").upsert({
    correo,
    organizacion_id: admin.organizacion_id,
    nombre,
    rol,
    movil_codigo: rol === "patrullero" ? movil : null,
    creada_por: admin.id,
    creada_en: new Date().toISOString(),
  });
  if (errInv) return error(`No se pudo preparar la cuenta: ${errInv.message}`, 500);

  const clave = claveTemporal();
  const { data: creado, error: errCrear } = await db.auth.admin.createUser({
    email: correo,
    password: clave,
    email_confirm: true,
    user_metadata: { nombre, cargo: "Creada por administración" },
  });
  if (errCrear || !creado?.user) {
    await db.from("invitaciones").delete().eq("correo", correo);
    const ya = /already|registered|exists/i.test(errCrear?.message ?? "");
    return error(ya ? "Ese correo ya tiene una cuenta: si se registró, apruébalo en «Solicitudes»." : `No se pudo crear la cuenta: ${errCrear?.message ?? "error desconocido"}`, ya ? 409 : 500);
  }
  const id = creado.user.id;

  // Por si la pre-autorización no se aplicó (por ejemplo, otra invitación previa), se asegura el acceso.
  const { data: fila } = await db.from("usuarios").select("id").eq("id", id).maybeSingle();
  if (!fila) {
    await db.from("usuarios").insert({
      id, organizacion_id: admin.organizacion_id, nombre, rol, activo: true, correo,
      movil_codigo: rol === "patrullero" ? movil : null, aprobado_por: admin.id, aprobado_en: new Date().toISOString(),
    });
    await db.from("solicitudes_acceso").update({ estado: "aprobada", resuelta_en: new Date().toISOString(), resuelta_por: admin.id, motivo: "Creada por administración" }).eq("usuario_id", id);
    await db.from("invitaciones").delete().eq("correo", correo);
  }
  if (usuario) await db.from("usuarios").update({ usuario }).eq("id", id);

  await db.from("auditoria").insert({
    organizacion_id: admin.organizacion_id,
    usuario_id: admin.id,
    accion: "crear_persona",
    tabla: "acceso",
    registro_id: id,
    detalle: { rol, movil, usuario, correo: correoIngresado || null },
  });

  return Response.json({ id, correo: correoIngresado || null, usuario, clave }, { headers: h });
});
