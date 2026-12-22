// Función «mantenimiento»: borra las fotos y videos con más de 6 meses (conservación, ver 0009).
// La llama la base una vez al día (pg_cron + pg_net) con el secreto compartido guardado en Vault.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  const { data: s } = await db.rpc("secretos_alertas");
  if (!s?.alerta_secreto || req.headers.get("x-alerta-secreto") !== s.alerta_secreto) return new Response("no autorizado", { status: 401 });
  let borrados = 0;
  for (let vuelta = 0; vuelta < 20; vuelta++) {
    const { data: nombres, error } = await db.rpc("evidencias_antiguas", { p_limite: 500 });
    if (error || !nombres?.length) break;
    const { error: e2 } = await db.storage.from("evidencias").remove(nombres as string[]);
    if (e2) break;
    borrados += (nombres as string[]).length;
  }
  return Response.json({ borrados });
});
