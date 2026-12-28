/**
 * Copia local del archivo de Análisis (IndexedDB del navegador).
 *
 * El archivo tiene decenas de miles de registros: bajarlo entero tarda ~25 s. Se guarda en el equipo para que
 * Análisis abra al instante y después pida solo lo nuevo. Se llena también en segundo plano desde la Central o
 * el Mapa en vivo (ver `precargarArchivo`), y se borra al cerrar sesión.
 * Solo trae reportes ya anonimizados (sin nombre, RUN ni teléfono del vecino).
 */
const BASE = "plataforma-archivo";
const ALMACEN = "partes";
const POR_PARTE = 5000;
/** Pasado este tiempo, la copia se vuelve a bajar entera (para que lo quitado en la planilla también se quite aquí). */
export const VIGENCIA_COPIA_MS = 6 * 60 * 60 * 1000;

export interface FilaArchivo {
  coleccion: string;
  id: string;
  datos: unknown;
  borrado: boolean;
  actualizado_en?: string;
}

export interface CopiaArchivo {
  /** Usuario y alcance (completo o estadístico) con que se bajó: si no coinciden, la copia no sirve. */
  dueno: string;
  marca: string;
  guardadoEn: number;
  filas: FilaArchivo[];
}

function disponible(): boolean {
  return typeof indexedDB !== "undefined";
}

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ALMACEN);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}

function fin(t: IDBTransaction): Promise<void> {
  return new Promise((ok, mal) => {
    t.oncomplete = () => ok();
    t.onerror = () => mal(t.error);
    t.onabort = () => mal(t.error);
  });
}

export async function leerArchivoLocal(dueno: string): Promise<CopiaArchivo | null> {
  if (!disponible()) return null;
  try {
    const db = await abrir();
    const t = db.transaction(ALMACEN, "readonly");
    const s = t.objectStore(ALMACEN);
    const meta = await new Promise<{ dueno: string; marca: string; guardadoEn: number; partes: number } | undefined>((ok, mal) => {
      const r = s.get("meta");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    });
    if (!meta || meta.dueno !== dueno) {
      db.close();
      return null;
    }
    const partes = await Promise.all(
      Array.from({ length: meta.partes }, (_, i) =>
        new Promise<FilaArchivo[]>((ok, mal) => {
          const r = s.get(`parte-${i}`);
          r.onsuccess = () => ok((r.result as FilaArchivo[] | undefined) ?? []);
          r.onerror = () => mal(r.error);
        }),
      ),
    );
    db.close();
    return { dueno, marca: meta.marca, guardadoEn: meta.guardadoEn, filas: partes.flat() };
  } catch {
    return null;
  }
}

export async function guardarArchivoLocal(copia: CopiaArchivo): Promise<void> {
  if (!disponible()) return;
  try {
    const db = await abrir();
    const t = db.transaction(ALMACEN, "readwrite");
    const s = t.objectStore(ALMACEN);
    s.clear();
    const partes = Math.ceil(copia.filas.length / POR_PARTE);
    for (let i = 0; i < partes; i++) s.put(copia.filas.slice(i * POR_PARTE, (i + 1) * POR_PARTE), `parte-${i}`);
    s.put({ dueno: copia.dueno, marca: copia.marca, guardadoEn: copia.guardadoEn, partes }, "meta");
    await fin(t);
    db.close();
  } catch {
    /* Sin espacio o navegador privado: Análisis igual funciona, solo que baja todo al abrir. */
  }
}

export async function borrarArchivoLocal(): Promise<void> {
  if (!disponible()) return;
  try {
    const db = await abrir();
    const t = db.transaction(ALMACEN, "readwrite");
    t.objectStore(ALMACEN).clear();
    await fin(t);
    db.close();
  } catch {
    /* nada */
  }
}

/** Junta la copia con los cambios nuevos (el mismo registro queda con su versión más reciente). */
export function juntarFilas(base: FilaArchivo[], nuevas: FilaArchivo[]): FilaArchivo[] {
  if (!nuevas.length) return base;
  const m = new Map<string, FilaArchivo>();
  for (const f of base) m.set(`${f.coleccion}/${f.id}`, f);
  for (const f of nuevas) m.set(`${f.coleccion}/${f.id}`, f);
  return [...m.values()];
}

/** La fecha de cambio más reciente (para pedir después solo lo posterior). */
export function marcaDe(filas: FilaArchivo[], previa = "1970-01-01T00:00:00Z"): string {
  let m = previa;
  for (const f of filas) if (f.actualizado_en && f.actualizado_en > m) m = f.actualizado_en;
  return m;
}
