// Recibe la Planilla central desde el script de Google y la deja en el archivo de Análisis.
// - Autenticación: encabezado «x-clave-planilla» igual al secreto PLANILLA_CLAVE (lo define el administrador en Supabase).
// - El script de Google convierte cada hoja con la misma biblioteca de la plataforma (/lib/planilla-v1.iife.js),
//   porque ubicar miles de direcciones no cabe en el tope de CPU de esta función. Aquí solo se guarda:
//     { accion: "ubicaciones" }                       → direcciones ya ubicadas (para no volver a buscarlas)
//     { accion: "guardar", registros: [...] }         → agrega o actualiza hasta 2.000 registros
//     { accion: "limpiar", desde, hasta, ids: [...] } → quita del mes lo que ya no está en la hoja (freno del 30 %)
// - NOMBRE, RUN y TELÉFONO nunca llegan (el script no los envía) y la base los vuelve a quitar por si acaso.
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

function igual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Usa POST" }, 405);
  const clave = Deno.env.get("PLANILLA_CLAVE") ?? "";
  if (clave.length < 24 || !igual(req.headers.get("x-clave-planilla") ?? "", clave)) return json({ error: "Clave no válida" }, 401);

  let c: { accion?: string; registros?: unknown[]; desde?: string; hasta?: string; ids?: string[] };
  try {
    c = await req.json();
  } catch {
    return json({ error: "Cuerpo no válido" }, 400);
  }
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  if (c.accion === "ubicaciones") {
    const { data, error } = await sb.rpc("ubicaciones_planilla");
    return error ? json({ error: error.message }, 500) : json({ ubicaciones: data ?? [] });
  }
  if (c.accion === "guardar") {
    if (!Array.isArray(c.registros) || c.registros.length > 2000) return json({ error: "Se esperan hasta 2000 registros" }, 400);
    const { data, error } = await sb.rpc("guardar_planilla_lote", { p_filas: c.registros });
    return error ? json({ error: error.message }, 500) : json(data);
  }
  if (c.accion === "limpiar") {
    if (typeof c.desde !== "string" || typeof c.hasta !== "string" || !Array.isArray(c.ids)) return json({ error: "Se espera { desde, hasta, ids }" }, 400);
    const { data, error } = await sb.rpc("limpiar_planilla_mes", { p_desde: c.desde, p_hasta: c.hasta, p_ids: c.ids });
    return error ? json({ error: error.message }, 500) : json(data);
  }
  return json({ error: "Acción desconocida. Actualiza el script de Google (versión 2)." }, 400);
});
