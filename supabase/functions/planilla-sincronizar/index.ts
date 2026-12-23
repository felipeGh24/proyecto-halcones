// Recibe una hoja mensual de la Planilla central (desde el script de Google) y la deja en el archivo de Análisis.
// - Autenticación: encabezado «x-clave-planilla» igual al secreto PLANILLA_CLAVE (lo define el administrador en Supabase).
// - La conversión (fechas, tipos, ubicación por dirección) es la misma de la plataforma: dist/lib/planilla-v1.js.
// - NOMBRE, RUN y TELÉFONO se descartan al convertir y otra vez en la base (sincronizar_planilla_mes).
import { createClient } from "npm:@supabase/supabase-js@2";

// La conversión se descarga de la plataforma publicada (misma versión que ve el personal) y se carga una vez por instancia.
const URL_BIBLIOTECA = "https://proyecto-halcones.vercel.app/lib/planilla-v1.iife.js";
type Biblioteca = {
  convertirHojaPlanilla: (hoja: string, valores: unknown[][]) => { registros: unknown[]; omitidas: number; pendientes: number; desde: string | null; hasta: string | null };
  sembrarUbicaciones: (conocidas: unknown[]) => void;
  limitarTiempoUbicacion: (ms: number | null) => void;
  prepararCallejero?: () => void;
};
let biblioteca: Promise<Biblioteca> | null = null;
function cargarBiblioteca(): Promise<Biblioteca> {
  biblioteca ??= fetch(URL_BIBLIOTECA)
    .then((r) => {
      if (!r.ok) throw new Error(`No se pudo descargar la conversión (${r.status})`);
      return r.text();
    })
    .then((codigo) => new Function(`${codigo}\nreturn PlanillaV1;`)() as Biblioteca)
    .catch((e) => {
      biblioteca = null;
      throw e;
    });
  return biblioteca;
}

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

  let cuerpo: { hoja?: string; valores?: unknown[][] };
  try {
    cuerpo = await req.json();
  } catch {
    return json({ error: "Cuerpo no válido" }, 400);
  }
  const { hoja, valores } = cuerpo;
  if (typeof hoja !== "string" || !Array.isArray(valores) || valores.length > 30000) return json({ error: "Se espera { hoja, valores }" }, 400);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let r;
  try {
    const t0 = performance.now();
    const lib = await cargarBiblioteca();
    console.log(`biblioteca ${Math.round(performance.now() - t0)} ms`);
    // Ubicar direcciones es lo más costoso: las que ya están en el archivo no se vuelven a buscar (límite de CPU de la función).
    const { data: conocidas, error: e1 } = await sb.rpc("ubicaciones_planilla");
    if (e1) throw new Error(e1.message);
    console.log(`conocidas ${(conocidas as unknown[])?.length} · ${Math.round(performance.now() - t0)} ms`);
    lib.sembrarUbicaciones((conocidas as unknown[]) ?? []);
    // Tope para buscar direcciones nuevas: lo que no alcance queda en el centro de su UV y se completa en la próxima pasada.
    lib.prepararCallejero?.();
    lib.limitarTiempoUbicacion(1100);
    r = lib.convertirHojaPlanilla(hoja, valores);
    lib.limitarTiempoUbicacion(null);
    console.log(`${hoja}: ${valores.length} filas → ${r.registros.length} registros (${r.pendientes} por ubicar) · ${Math.round(performance.now() - t0)} ms`);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "No se pudo convertir la hoja" }, 500);
  }
  if (!r.desde || !r.hasta) return json({ hoja, recibidas: r.registros.length, omitidas: r.omitidas, nota: "Hoja sin mes reconocible o sin filas con fecha: no se cambió nada." });

  // Se guarda en lotes de 1.000 (una sola consulta con 9.000 filas pasa el tiempo máximo de la base) y al final se quita
  // lo que ya no está en la hoja.
  let nuevas = 0;
  let actualizadas = 0;
  const regs = r.registros as { id: string }[];
  for (let i = 0; i < regs.length; i += 1000) {
    const { data, error } = await sb.rpc("guardar_planilla_lote", { p_filas: regs.slice(i, i + 1000) });
    if (error) return json({ error: `Lote ${i / 1000 + 1}: ${error.message}`, nuevas, actualizadas }, 500);
    nuevas += (data as { nuevas: number }).nuevas;
    actualizadas += (data as { actualizadas: number }).actualizadas;
  }
  const { data: limpieza, error: e2 } = await sb.rpc("limpiar_planilla_mes", { p_desde: r.desde, p_hasta: r.hasta, p_ids: regs.map((x) => x.id) });
  if (e2) return json({ error: e2.message, nuevas, actualizadas }, 500);
  // 202 = guardado, pero quedan direcciones por ubicar: el script no da la hoja por enviada y la reintenta en la próxima pasada.
  return json({ hoja, recibidas: regs.length, omitidas: r.omitidas, pendientes: r.pendientes, nuevas, actualizadas, ...(limpieza as Record<string, unknown>) }, r.pendientes ? 202 : 200);
});
