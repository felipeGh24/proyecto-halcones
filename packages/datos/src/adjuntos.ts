import type { Adjunto, Punto } from "./tipos";
import { supabase } from "./servidor";

/**
 * Fotos y videos.
 * Demo: se guardan en el navegador (IndexedDB), así que solo se ven en el equipo donde se cargaron.
 * Producción: se suben al almacenamiento privado de Supabase con enlaces que caducan; la interfaz no cambia.
 */
const BASE = "plataforma-adjuntos";
const ALMACEN = "archivos";
export const MAX_BYTES = 80 * 1024 * 1024;
/** Con servidor el espacio es limitado (plan gratuito, 6 meses de fotos): videos cortos y livianos. */
export const MAX_BYTES_VIDEO_SERVIDOR = 30 * 1024 * 1024;
export const MAX_SEGUNDOS_VIDEO = 30;
const BUCKET = "evidencias";
const COLA = "plataforma.adjuntos.pendientes.v1";

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ALMACEN);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}

/** Lado mayor de las fotos guardadas: suficiente para leer patentes y ver daños, sin gastar datos móviles. */
export const LADO_MAXIMO_FOTO = 1600;
/** Con poca señal (3G o «ahorro de datos») las fotos salen más chicas para que se envíen rápido. */
export const LADO_FOTO_SENAL_DEBIL = 1280;
/** Peso objetivo por foto: si queda más pesada se baja la calidad (máximo 3 intentos). */
export const PESO_OBJETIVO_FOTO = 350 * 1024;

/** ¿La conexión es lenta o el teléfono pide ahorrar datos? (Solo algunos navegadores lo informan.) */
export function senalDebil(): boolean {
  const c = (globalThis.navigator as Navigator & { connection?: { effectiveType?: string; saveData?: boolean } } | undefined)?.connection;
  return !!c && (c.saveData === true || ["slow-2g", "2g", "3g"].includes(c.effectiveType ?? ""));
}

/**
 * Reduce una foto del celular (4–8 MB) a unos 200–350 KB en JPEG (1600 px; 1280 px con poca señal).
 * Si el navegador no puede (formato raro, sin canvas), se guarda la original.
 */
export async function comprimirFoto(f: File, lado = LADO_MAXIMO_FOTO, calidad = 0.82, sello?: string[]): Promise<Blob> {
  if (!f.type.startsWith("image/") || f.type === "image/gif" || (f.size < 400 * 1024 && !sello?.length)) return f;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k);
    const h = Math.round(bmp.height * k);
    const lienzo = document.createElement("canvas");
    lienzo.width = w;
    lienzo.height = h;
    const ctx = lienzo.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    if (sello?.length) estampar(ctx, w, h, sello);
    // Se baja la calidad de a poco hasta llegar al peso objetivo (sin bajar de 0,6: las patentes deben leerse).
    let blob: Blob | null = null;
    for (let q = calidad, intento = 0; intento < 3; intento++, q = Math.max(0.6, q - 0.1)) {
      blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", q));
      if (!blob || blob.size <= PESO_OBJETIVO_FOTO || q <= 0.6) break;
    }
    // Con sello se guarda siempre la versión estampada, aunque pese algo más.
    return blob && (sello?.length || blob.size < f.size) ? blob : f;
  } catch {
    return f;
  }
}

/** Franja inferior con el sello de evidencia: fecha y hora, halcón y dirección. */
function estampar(ctx: CanvasRenderingContext2D, w: number, h: number, lineas: string[]) {
  const t = Math.max(14, Math.round(Math.min(w, h) * 0.028));
  const alto = Math.round(t * 1.45 * lineas.length + t * 0.9);
  ctx.fillStyle = "rgba(22, 27, 34, 0.72)";
  ctx.fillRect(0, h - alto, w, alto);
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "top";
  lineas.forEach((l, i) => {
    ctx.font = `${i === 0 ? "700" : "500"} ${t}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.fillText(l, Math.round(t * 0.7), h - alto + Math.round(t * 0.45) + Math.round(i * t * 1.45), w - t * 1.4);
  });
}

export interface OpcionesArchivo {
  /** Líneas del sello que se imprime en las fotos (fecha, halcón, dirección). */
  sello?: string[];
  ubicacion?: Punto;
}

export async function guardarArchivo(original: File, opciones: OpcionesArchivo = {}): Promise<Adjunto> {
  const tipo = original.type.startsWith("video/") ? "video" : original.type.startsWith("image/") ? "imagen" : null;
  if (!tipo) throw new Error(`«${original.name}» no es una foto ni un video.`);
  if (original.size > MAX_BYTES) throw new Error(`«${original.name}» pesa más de ${MAX_BYTES / 1024 / 1024} MB. Graba un video más corto.`);
  if (supabase && tipo === "video") {
    const seg = await duracionVideo(original);
    if (seg != null && seg > MAX_SEGUNDOS_VIDEO + 1) throw new Error(`El video dura ${Math.round(seg)} s. El máximo es ${MAX_SEGUNDOS_VIDEO} segundos: graba uno más corto.`);
    if (original.size > MAX_BYTES_VIDEO_SERVIDOR) throw new Error(`«${original.name}» pesa más de ${MAX_BYTES_VIDEO_SERVIDOR / 1024 / 1024} MB. Graba un video más corto o en menor calidad.`);
  }
  const f = tipo === "imagen" ? await comprimirFoto(original, senalDebil() ? LADO_FOTO_SENAL_DEBIL : LADO_MAXIMO_FOTO, 0.8, opciones.sello) : original;
  const id = `adj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const ruta = supabase ? await rutaNueva(id, f.type || original.type) : null;
  const db = await abrir();
  await new Promise<void>((ok, mal) => {
    const tx = db.transaction(ALMACEN, "readwrite");
    tx.objectStore(ALMACEN).put(f, id);
    tx.oncomplete = () => ok();
    tx.onerror = () => mal(tx.error);
  });
  // Si el archivo tiene una fecha anterior a hace un minuto, vino de la galería: se respeta esa fecha.
  const tomadaEn = new Date(original.lastModified && Date.now() - original.lastModified > 60_000 ? original.lastModified : Date.now()).toISOString();
  if (ruta) {
    agregarACola({ id, ruta, tipo: f.type || original.type });
    void subirPendientes();
  }
  return {
    id,
    ...(ruta ? { ruta } : {}),
    nombre: original.name,
    tipo,
    bytes: f.size,
    tomadaEn,
    ...(opciones.ubicacion ? { ubicacion: opciones.ubicacion } : {}),
    ...(tipo === "imagen" && opciones.sello?.length ? { sello: opciones.sello.join(" · ") } : {}),
  };
}

const urls = new Map<string, string>();

/** URL para mostrar el adjunto: la copia de este equipo o, si no está, un enlace temporal del servidor. */
export async function urlDeAdjunto(id: string, ruta?: string): Promise<string | null> {
  if (urls.has(id)) return urls.get(id)!;
  const local = await urlLocal(id);
  if (local) return local;
  if (!supabase || !ruta) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(ruta, 60 * 60);
  if (error || !data?.signedUrl) return null;
  urls.set(id, data.signedUrl);
  // El enlace caduca en 1 hora: se olvida antes para pedir otro.
  setTimeout(() => urls.delete(id), 50 * 60 * 1000);
  return data.signedUrl;
}

async function urlLocal(id: string): Promise<string | null> {
  try {
    const db = await abrir();
    const blob = await new Promise<Blob | undefined>((ok, mal) => {
      const r = db.transaction(ALMACEN).objectStore(ALMACEN).get(id);
      r.onsuccess = () => ok(r.result as Blob | undefined);
      r.onerror = () => mal(r.error);
    });
    if (!blob) return null;
    const u = URL.createObjectURL(blob);
    urls.set(id, u);
    return u;
  } catch {
    return null;
  }
}

export const tamano = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);

/* ---------------- Subida al servidor (modo servidor) ---------------- */

let organizacion: string | null = null;

async function rutaNueva(id: string, mime: string): Promise<string | null> {
  if (!supabase) return null;
  const { data: s } = await supabase.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) return null;
  if (!organizacion) {
    const { data } = await supabase.from("usuarios").select("organizacion_id").eq("id", uid).maybeSingle();
    organizacion = (data?.organizacion_id as string | undefined) ?? null;
  }
  if (!organizacion) return null;
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : mime.includes("heic") ? "heic" : mime.startsWith("video/") ? (mime.includes("quicktime") ? "mov" : mime.includes("webm") ? "webm" : "mp4") : "jpg";
  const mes = new Date().toISOString().slice(0, 7);
  return `${organizacion}/${uid}/${mes}/${id}.${ext}`;
}

interface PendienteSubida {
  id: string;
  ruta: string;
  tipo: string;
}

function leerCola(): PendienteSubida[] {
  try {
    return JSON.parse(localStorage.getItem(COLA) ?? "[]") as PendienteSubida[];
  } catch {
    return [];
  }
}
function escribirCola(c: PendienteSubida[]) {
  try {
    localStorage.setItem(COLA, JSON.stringify(c));
  } catch {
    /* sin espacio */
  }
}
function agregarACola(p: PendienteSubida) {
  escribirCola([...leerCola().filter((x) => x.id !== p.id), p]);
  avisarCola();
}

const oyentesCola = new Set<() => void>();
function avisarCola() {
  oyentesCola.forEach((f) => f());
}
/** Cuántas fotos o videos faltan por subir (sin señal quedan en cola). */
export function fotosPorSubir(): number {
  return leerCola().length;
}
export function escucharFotosPorSubir(fn: () => void): () => void {
  oyentesCola.add(fn);
  return () => oyentesCola.delete(fn);
}

let subiendo = false;
/** Sube lo que esté en cola. Se reintenta al volver la señal. */
export async function subirPendientes(): Promise<void> {
  if (!supabase || subiendo) return;
  subiendo = true;
  try {
    for (const p of leerCola()) {
      const blob = await leerLocal(p.id);
      if (!blob) {
        escribirCola(leerCola().filter((x) => x.id !== p.id));
        continue;
      }
      const { error } = await supabase.storage.from(BUCKET).upload(p.ruta, blob, { contentType: p.tipo || blob.type, upsert: false });
      // «Ya existe» cuenta como subido.
      if (error && !/exists|Duplicate/i.test(error.message)) break;
      escribirCola(leerCola().filter((x) => x.id !== p.id));
      avisarCola();
    }
  } finally {
    subiendo = false;
  }
}

if (typeof window !== "undefined" && supabase) {
  window.addEventListener("online", () => void subirPendientes());
  setTimeout(() => void subirPendientes(), 4000);
  setInterval(() => void subirPendientes(), 60_000);
}

async function leerLocal(id: string): Promise<Blob | null> {
  try {
    const db = await abrir();
    return await new Promise<Blob | null>((ok, mal) => {
      const r = db.transaction(ALMACEN).objectStore(ALMACEN).get(id);
      r.onsuccess = () => ok((r.result as Blob | undefined) ?? null);
      r.onerror = () => mal(r.error);
    });
  } catch {
    return null;
  }
}

/** Duración de un video en segundos (null si el navegador no la puede leer). */
function duracionVideo(f: File): Promise<number | null> {
  return new Promise((ok) => {
    try {
      const v = document.createElement("video");
      const u = URL.createObjectURL(f);
      const fin = (x: number | null) => {
        URL.revokeObjectURL(u);
        ok(x);
      };
      v.preload = "metadata";
      v.onloadedmetadata = () => fin(Number.isFinite(v.duration) ? v.duration : null);
      v.onerror = () => fin(null);
      setTimeout(() => fin(null), 4000);
      v.src = u;
    } catch {
      ok(null);
    }
  });
}

/** Descarga el archivo (de este equipo o del servidor) como Blob, para armar el reporte descargable. */
export async function blobDeAdjunto(a: Pick<Adjunto, "id" | "ruta">): Promise<Blob | null> {
  const local = await leerLocal(a.id);
  if (local) return local;
  if (!supabase || !a.ruta) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(a.ruta);
  return error ? null : data;
}
