// Función «ingresar-usuario»: ingreso con nombre de usuario en vez de correo.
// Busca el correo de ese usuario en el servidor y valida la contraseña con Supabase Auth.
// El teléfono nunca recibe el correo de nadie: solo la sesión, si la contraseña es correcta.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const CLAVE_ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const db = createClient(URL_BASE, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// Solo la plataforma (producción, versiones de prueba en Vercel y desarrollo local) puede llamarla desde el navegador.
// Direcciones de la plataforma: la principal (sistema-halcones), las anteriores y las versiones de prueba de Vercel.
const ORIGENES = [/^https:\/\/(sistema-halcones|halcones-cl|halcones-conchali|proyecto-halcones(-[a-z0-9-]+)?)\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/];

function cabeceras(origen: string | null): HeadersInit {
  const ok = origen && ORIGENES.some((r) => r.test(origen));
  return {
    "Access-Control-Allow-Origin": ok ? origen! : "https://sistema-halcones.vercel.app",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

const INCORRECTO = "Usuario o contraseña incorrectos.";

Deno.serve(async (req) => {
  const h = cabeceras(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return Response.json({ error: "Método no permitido" }, { status: 405, headers: h });

  let usuario = "";
  let contrasena = "";
  try {
    const b = await req.json();
    usuario = String(b.usuario ?? "").trim().toLowerCase();
    contrasena = String(b.contrasena ?? "");
  } catch {
    return Response.json({ error: INCORRECTO }, { status: 400, headers: h });
  }
  if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(usuario) || !contrasena || contrasena.length > 200) {
    return Response.json({ error: INCORRECTO }, { status: 400, headers: h });
  }

  const { data } = await db.from("usuarios").select("correo").eq("usuario", usuario).eq("activo", true).maybeSingle();
  // Si el usuario no existe se intenta igual con un correo imposible: la respuesta y el tiempo son los mismos.
  const correo = data?.correo ?? `no-existe-${crypto.randomUUID()}@invalido.local`;

  const r = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: CLAVE_ANON,
      "Content-Type": "application/json",
      // Los límites de intentos de Supabase se aplican por la dirección de quien ingresa, no por la de esta función.
      "X-Forwarded-For": req.headers.get("x-forwarded-for") ?? "",
    },
    body: JSON.stringify({ email: correo, password: contrasena }),
  });
  if (r.status === 429) return Response.json({ error: "Demasiados intentos. Espera unos minutos." }, { status: 429, headers: h });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    const pendiente = /not confirmed/i.test(String(e.msg ?? e.error_description ?? ""));
    return Response.json({ error: pendiente ? "Tu solicitud está pendiente: podrás ingresar cuando un administrador la apruebe." : INCORRECTO }, { status: 400, headers: h });
  }
  const t = await r.json();
  return Response.json({ access_token: t.access_token, refresh_token: t.refresh_token }, { headers: h });
});
