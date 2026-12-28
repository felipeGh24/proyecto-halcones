// Función «enviar-alerta» (Deno, Supabase Edge Functions).
// La llama la base (pg_net) cuando cambia un procedimiento o llega un mensaje o un reporte (ver 0009).
// Decide a quién avisar y manda la notificación push al celular o computador, aunque la app esté cerrada.
// Los secretos (clave VAPID privada y secreto compartido) se leen de Vault con la clave de servicio:
// no hay secretos en el repositorio.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

let secretos: { alerta_secreto: string; vapid_privada: string; vapid_publica: string } | null = null;
async function cargarSecretos() {
  if (secretos) return secretos;
  const { data, error } = await db.rpc("secretos_alertas");
  if (error || !data) throw new Error("sin secretos");
  secretos = data;
  webpush.setVapidDetails("mailto:seguridad@conchali.cl", secretos!.vapid_publica, secretos!.vapid_privada);
  return secretos!;
}

type Json = Record<string, any>;
interface Aviso {
  tipo: "despacho" | "apoyo" | "apoyo_en_camino" | "mensaje" | "reporte" | "prueba";
  /** Pantalla que abre la notificación. */
  destino: "patrulla" | "central";
  procedimientoId?: string;
  reporteId?: string;
  unidadId?: string;
  titulo: string;
  cuerpo: string;
  lat?: number;
  lng?: number;
  /** Prueba de terreno: cuándo se pidió el aviso (para medir cuánto tardó). */
  enviadoEn?: string;
}

const activa = (u: Json) => u && u.estado !== "liberado";
const CENTRAL = ["administrador", "supervisor", "operador"];

async function entidades(org: string, coleccion: string, ids?: string[]): Promise<Json[]> {
  let q = db.from("entidades").select("id, datos").eq("organizacion_id", org).eq("coleccion", coleccion).eq("borrado", false);
  if (ids) q = q.in("id", ids);
  const { data } = await q;
  return (data ?? []).map((f) => f.datos as Json);
}

/** Quién va hoy en cada unidad: el patrullero del turno abierto del móvil o del punto fijo / a pie. */
async function usuariosDeUnidades(org: string, unidadIds: string[]): Promise<string[]> {
  if (!unidadIds.length) return [];
  const [moviles, personal] = await Promise.all([entidades(org, "moviles", unidadIds), entidades(org, "personal", unidadIds)]);
  return [...moviles.map((m) => m.turno?.usuarioId), ...personal.filter((p) => !p.cerradoEn).map((p) => p.usuarioId)].filter(Boolean);
}

async function patrullerosEnTurno(org: string): Promise<{ usuarioId: string; unidadId: string }[]> {
  const [moviles, personal] = await Promise.all([entidades(org, "moviles"), entidades(org, "personal")]);
  return [
    ...moviles.filter((m) => m.turno?.usuarioId).map((m) => ({ usuarioId: m.turno.usuarioId, unidadId: m.id })),
    ...personal.filter((p) => p.usuarioId && !p.cerradoEn).map((p) => ({ usuarioId: p.usuarioId, unidadId: p.id })),
  ];
}

async function usuariosCentral(org: string): Promise<string[]> {
  const { data } = await db.from("usuarios").select("id").eq("organizacion_id", org).eq("activo", true).in("rol", CENTRAL);
  return (data ?? []).map((u) => u.id);
}

async function nombreClave(n: number): Promise<string> {
  const { data } = await db.from("claves").select("nombre").eq("numero", n).maybeSingle();
  return data?.nombre ?? "";
}

async function enviar(usuarios: string[], aviso: Aviso): Promise<number> {
  const unicos = [...new Set(usuarios)];
  if (!unicos.length) return 0;
  const { data: subs } = await db.from("suscripciones_push").select("id, endpoint, p256dh, auth").in("usuario_id", unicos);
  const carga = JSON.stringify(aviso);
  let enviados = 0;
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        // Urgencia alta y vida corta: un despacho que llega tarde no sirve.
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, {
          urgency: aviso.tipo === "reporte" ? "normal" : "high",
          TTL: aviso.tipo === "reporte" ? 3600 : 600,
        });
        enviados++;
        await db.from("suscripciones_push").update({ ultimo_envio: new Date().toISOString() }).eq("id", s.id);
      } catch (e) {
        // 404/410: desinstalaron la app o quitaron el permiso.
        const codigo = (e as { statusCode?: number }).statusCode;
        if (codigo === 404 || codigo === 410) await db.from("suscripciones_push").delete().eq("id", s.id);
      }
    }),
  );
  return enviados;
}

const recortar = (t: string, n = 120) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

Deno.serve(async (req) => {
  let s;
  try {
    s = await cargarSecretos();
  } catch {
    return new Response("sin configurar", { status: 500 });
  }
  if (req.headers.get("x-alerta-secreto") !== s.alerta_secreto) return new Response("no autorizado", { status: 401 });

  const { coleccion, organizacion_id: org, por, nuevo, anterior } = (await req.json()) as {
    coleccion: string; organizacion_id: string; por: string | null; nuevo: Json; anterior: Json | null;
  };
  const sinAutor = (us: string[]) => us.filter((u) => u !== por);
  let enviados = 0;

  if (coleccion === "prueba") {
    // Prueba de terreno: aviso solo para quien lo pidió, tras unos segundos para alcanzar a cerrar la app.
    const espera = Math.min(60, Math.max(0, Number(nuevo.retraso ?? 20)));
    await new Promise((r) => setTimeout(r, espera * 1000));
    enviados += await enviar([String(nuevo.usuarioId)], {
      tipo: "prueba", destino: "patrulla", enviadoEn: String(nuevo.enviadoEn ?? ""),
      titulo: "Prueba de terreno: aviso recibido ✅",
      cuerpo: "Las notificaciones llegan con la app cerrada. Ábrela para registrar el resultado.",
    });
    return Response.json({ enviados });
  }

  if (coleccion === "procedimientos") {
    const p = nuevo;
    const clave = `${p.claveNumero} · ${await nombreClave(p.claveNumero)}`;
    const base = { procedimientoId: p.id, lat: p.ubicacion?.lat, lng: p.ubicacion?.lng };
    if (p.apoyoDe && !anterior) {
      // Solicitud de apoyo: suena en todos los patrulleros en turno, menos quien la pidió.
      const todos = (await patrullerosEnTurno(org)).filter((x) => x.unidadId !== p.apoyoDe.unidadId).map((x) => x.usuarioId);
      enviados += await enviar(sinAutor(todos), {
        ...base, tipo: "apoyo", destino: "patrulla",
        titulo: `🚨 Solicitan apoyo: ${p.apoyoDe.unidad}`,
        cuerpo: `${p.direccion}${p.barrio ? ` · ${p.barrio}` : ""} — ${p.apoyoDe.patrullero}`,
      });
    } else {
      const antes = new Set(((anterior?.unidades ?? []) as Json[]).filter(activa).map((u) => u.id));
      const nuevas = ((p.unidades ?? []) as Json[]).filter((u) => activa(u) && !antes.has(u.id) && u.estado === "asignado");
      for (const u of nuevas) {
        const usuarios = await usuariosDeUnidades(org, [u.id]);
        enviados += await enviar(sinAutor(usuarios), {
          ...base, tipo: "despacho", destino: "patrulla", unidadId: u.id,
          titulo: `${u.aCargo ? "Te despacharon" : "Te enviaron de apoyo"}: ${clave}`,
          cuerpo: `${p.direccion}${p.descripcion ? ` — ${recortar(p.descripcion, 90)}` : ""}`,
        });
      }
      // Quien pidió apoyo se entera de qué unidades van (despachadas por la Central o que respondieron «Voy en apoyo»).
      if (p.apoyoDe && anterior) {
        const antesApoyo = new Set(((anterior.unidades ?? []) as Json[]).filter(activa).map((u) => u.id));
        const van = ((p.unidades ?? []) as Json[]).filter((u) => activa(u) && u.id !== p.apoyoDe.unidadId);
        if (van.some((u) => !antesApoyo.has(u.id))) {
          const pidio = await usuariosDeUnidades(org, [p.apoyoDe.unidadId]);
          enviados += await enviar(pidio, {
            ...base, tipo: "apoyo_en_camino", destino: "patrulla", unidadId: p.apoyoDe.unidadId,
            titulo: `🚓 Apoyo en camino: ${van.length === 1 ? "va 1 unidad" : `van ${van.length} unidades`} a tu 76`,
            cuerpo: van.map((u) => `${u.nombre} (${u.patrullero})`).join(" · "),
          });
        }
      }
    }
  } else if (coleccion === "mensajes" && !anterior) {
    const m = nuevo;
    let destino: string[] = [];
    if (m.deCentral) {
      if (m.unidadId) destino = await usuariosDeUnidades(org, [m.unidadId]);
      else if (m.procedimientoId) {
        const [proc] = await entidades(org, "procedimientos", [m.procedimientoId]);
        destino = await usuariosDeUnidades(org, ((proc?.unidades ?? []) as Json[]).filter(activa).map((u) => u.id));
      } else destino = (await patrullerosEnTurno(org)).map((x) => x.usuarioId);
    } else {
      destino = await usuariosCentral(org);
    }
    enviados += await enviar(sinAutor(destino), {
      tipo: "mensaje", destino: m.deCentral ? "patrulla" : "central", procedimientoId: m.procedimientoId ?? undefined, unidadId: m.unidadId,
      titulo: m.urgente ? `⚠️ Aviso urgente de ${m.deCentral ? "la Central" : m.deNombre}` : `Mensaje de ${m.deCentral ? "la Central" : m.deNombre}`,
      cuerpo: recortar(m.texto ?? ""),
    });
  } else if (coleccion === "reportes" && !anterior && nuevo.origen !== "planilla") {
    const r = nuevo;
    const tipo = r.tipo === "patrullaje_preventivo" ? "Patrullaje preventivo" : r.tipo === "punto_estatico" ? "Punto estático" : "Procedimiento";
    const fotos = (r.adjuntos ?? []).length;
    enviados += await enviar(sinAutor(await usuariosCentral(org)), {
      tipo: "reporte", destino: "central", reporteId: r.id,
      titulo: `Nuevo reporte ${r.folio} · ${r.unidad}`,
      cuerpo: `${tipo} · ${r.direccion}${fotos ? ` · ${fotos} foto${fotos === 1 ? "" : "s"}` : ""}`,
      lat: r.ubicacion?.lat, lng: r.ubicacion?.lng,
    });
  }
  return Response.json({ enviados });
});
