// Función de Supabase (Deno) «enviar-alerta»: manda la alerta de despacho al celular de la unidad.
// La llama el webhook de la base al insertar en procedimiento_unidades. No se despliega sola:
// ver docs/alertas-push.md. Secretos (supabase secrets set …): VAPID_PUBLICA, VAPID_PRIVADA, VAPID_CONTACTO, ALERTA_SECRETO.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";

const SECRETO = Deno.env.get("ALERTA_SECRETO") ?? "";
webpush.setVapidDetails(Deno.env.get("VAPID_CONTACTO") ?? "mailto:seguridad@conchali.cl", Deno.env.get("VAPID_PUBLICA")!, Deno.env.get("VAPID_PRIVADA")!);
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

interface Registro {
  procedimiento_id: string;
  movil_id: string | null;
  turno_id: string | null;
  a_cargo: boolean;
}

Deno.serve(async (req) => {
  if (!SECRETO || req.headers.get("x-alerta-secreto") !== SECRETO) return new Response("no autorizado", { status: 401 });
  const { type, record } = (await req.json()) as { type: string; record: Registro };
  if (type !== "INSERT" || !record) return new Response("ignorado");

  const { data: p } = await db.from("procedimientos").select("id, clave_numero, direccion, ubicacion, claves(nombre)").eq("id", record.procedimiento_id).single();
  if (!p) return new Response("sin procedimiento", { status: 404 });

  // Quién va en esa unidad ahora: el turno abierto del móvil (o el turno de a pie / punto fijo).
  const turnos = db.from("turnos").select("usuario_id").is("cerrado_en", null);
  const { data: enTurno } = record.movil_id ? await turnos.eq("movil_id", record.movil_id) : await turnos.eq("id", record.turno_id);
  const usuarios = (enTurno ?? []).map((t) => t.usuario_id);
  if (!usuarios.length) return new Response("sin turno abierto");

  const { data: subs } = await db.from("suscripciones_push").select("id, endpoint, p256dh, auth").in("usuario_id", usuarios);
  const punto = p.ubicacion as { coordinates?: [number, number] } | null;
  const carga = JSON.stringify({
    procedimientoId: p.id,
    titulo: `${record.a_cargo ? "Te despacharon" : "Apoyo"}: ${p.clave_numero} · ${(p.claves as { nombre?: string } | null)?.nombre ?? ""}`,
    cuerpo: p.direccion,
    lat: punto?.coordinates?.[1],
    lng: punto?.coordinates?.[0],
  });

  let enviados = 0;
  for (const s of subs ?? []) {
    try {
      // urgency high + TTL corto: el aviso no sirve si llega tarde.
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { urgency: "high", TTL: 300 });
      enviados++;
      await db.from("suscripciones_push").update({ ultimo_envio: new Date().toISOString() }).eq("id", s.id);
    } catch (e) {
      // 404/410: el celular desinstaló la app o revocó el permiso → se borra la suscripción.
      const codigo = (e as { statusCode?: number }).statusCode;
      if (codigo === 404 || codigo === 410) await db.from("suscripciones_push").delete().eq("id", s.id);
    }
  }
  return Response.json({ enviados });
});
