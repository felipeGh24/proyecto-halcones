import type { RealtimeChannel } from "@supabase/supabase-js";
import { ClienteDemo, type ClienteDatos } from "./cliente";
import { datosVacios, type DatosDemo } from "./demo/semilla";
import { exigirServidor } from "./servidor";
import { ACCESO, rolesDe, sesionActual } from "./auth";
import { guardarArchivoLocal, juntarFilas, leerArchivoLocal, marcaDe, VIGENCIA_COPIA_MS } from "./archivo-local";
import { senalDebil } from "./adjuntos";
import type { Procedimiento, SuscripcionPush, Usuario } from "./tipos";
import { reporteDesdePlanilla, type ReporteImportado } from "./planilla-filas";

/**
 * Cliente en modo servidor (piloto en terreno).
 *
 * Reutiliza toda la lógica de la demostración (reglas de despacho, estados, turnos, auditoría), pero:
 * - cada registro que cambia se envía a la tabla «entidades» de Supabase;
 * - los cambios de los demás llegan por Realtime y se aplican al instante;
 * - se guarda una copia local para abrir rápido y seguir trabajando sin señal: lo pendiente se envía al volver.
 * Si dos personas cambian el mismo registro a la vez, queda el último cambio (suficiente para el piloto).
 */

type TipoFolio = "procedimientos" | "reportes";
interface BloqueFolios {
  sig: number;
  fin: number;
  pidiendo: boolean;
  /** Bloques ya reservados que se usan cuando se acabe el actual. */
  cola: [number, number][];
}
const TAMANO_BLOQUE = 20;
const MINIMO_FOLIOS = 8;
const CLAVE_FOLIOS = "plataforma.servidor.folios.v1";
const bloqueVacio = (): BloqueFolios => ({ sig: 0, fin: -1, pidiendo: false, cola: [] });

function guardarFolios(v: { uid: string | null; bloques: Record<TipoFolio, BloqueFolios> } | null) {
  try {
    if (!v?.uid) localStorage.removeItem(CLAVE_FOLIOS);
    else localStorage.setItem(CLAVE_FOLIOS, JSON.stringify(v));
  } catch {
    /* sin almacenamiento: los folios igual se reservan en memoria */
  }
}

function leerFolios(uid: string): Record<TipoFolio, BloqueFolios> | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_FOLIOS) ?? "null") as { uid: string; bloques: Record<TipoFolio, BloqueFolios> } | null;
    if (!v || v.uid !== uid) return null;
    const limpio = (b?: BloqueFolios): BloqueFolios => ({ sig: b?.sig ?? 0, fin: b?.fin ?? -1, pidiendo: false, cola: Array.isArray(b?.cola) ? b!.cola : [] });
    return { procedimientos: limpio(v.bloques.procedimientos), reportes: limpio(v.bloques.reportes) };
  } catch {
    return null;
  }
}

/**
 * Une dos versiones del mismo procedimiento cambiadas en equipos distintos antes de sincronizar:
 * la historia (eventos) se suma, cada unidad queda con su cambio más reciente y el estado
 * sigue al último evento. El resto de los campos queda como en este equipo.
 */
export function mezclarProcedimiento(local: Procedimiento, remoto: Procedimiento): Procedimiento {
  const clave = (e: Procedimiento["eventos"][number]) => `${e.en}|${e.porUsuarioId}|${e.estado}|${e.nota ?? ""}`;
  const vistos = new Set(local.eventos.map(clave));
  const nuevos = (remoto.eventos ?? []).filter((e) => !vistos.has(clave(e)));
  if (!nuevos.length && canonico(local.unidades ?? []) === canonico(remoto.unidades ?? [])) return local;
  const eventos = [...local.eventos, ...nuevos].sort((a, b) => a.en.localeCompare(b.en));
  const porId = new Map((local.unidades ?? []).map((u) => [u.id, u]));
  for (const u of remoto.unidades ?? []) {
    const l = porId.get(u.id);
    if (!l || (u.actualizadoEn ?? "") > (l.actualizadoEn ?? "")) porId.set(u.id, u);
  }
  const unidades = [...porId.values()];
  const ultimo = eventos[eventos.length - 1];
  const estado = ultimo && nuevos.includes(ultimo) ? remoto.estado : local.estado;
  const aCargo = unidades.find((u) => u.aCargo && u.estado !== "liberado");
  return {
    ...local,
    estado,
    eventos,
    unidades,
    movilId: aCargo ? (aCargo.tipo === "movil" ? aCargo.id : null) : local.movilId,
    resultado: local.resultado ?? remoto.resultado,
  };
}

/** Error de permisos de la base (regla por rol): no se arregla reintentando. */
function esRechazo(e: { code?: string; message?: string }) {
  return e.code === "42501" || /row-level security/i.test(e.message ?? "");
}

type Coleccion =
  | "procedimientos" | "moviles" | "personal" | "historialTurnos" | "reportes"
  | "auditoria" | "turnosCentral" | "mensajes" | "notasDomicilio" | "recorridos";

const ARREGLOS = ["procedimientos", "moviles", "personal", "historialTurnos", "reportes", "auditoria", "turnosCentral", "mensajes", "notasDomicilio"] as const;
/** Colecciones que se recortan en el equipo (las más antiguas salen de la vista) pero no se borran en el servidor. */
const SOLO_AGREGAR = new Set<Coleccion>(["auditoria", "historialTurnos", "reportes", "procedimientos", "mensajes"]);
const BORRADO = "\u0000borrado";
/** Listas que la app guarda en orden de llegada (lo nuevo al final). */
/**
 * Análisis de eventos no lee la operación: lee su propio ARCHIVO (todo el historial, también lo que la Central
 * ya quitó por antigüedad). El analista lo recibe sin datos personales. Es de solo lectura.
 */
const MODO_ANALISIS = typeof location !== "undefined" && location.pathname.startsWith("/analisis");

const EPOCA = "1970-01-01T00:00:00Z";
/** Unos segundos antes de la última marca, por si dos cambios llegaron en el mismo instante. */
const desdeMarca = (marca: string) => new Date(new Date(marca).getTime() - 10_000).toISOString();

/** Administración y jefatura ven el archivo completo; analistas, la versión estadística. */
function alcanceCompleto(): boolean {
  const u = sesionActual()?.usuario;
  return !!u && rolesDe(u).some((r) => r === "administrador" || r === "jefatura");
}

/** Una sola descarga del archivo a la vez en el equipo (entre pestañas): la otra espera y usa la copia. */
async function conCerrojo<T>(fn: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!locks) return fn();
  return locks.request("plataforma-archivo", fn) as Promise<T>;
}

async function leerMarcaLocal(dueno: string): Promise<number | null> {
  const c = await leerArchivoLocal(dueno);
  return c ? c.guardadoEn : null;
}

/**
 * Baja el archivo de Análisis desde `desde`. La primera carga (decenas de miles de registros) va por tramos de
 * 1.000 que la base sirve por índice, 6 a la vez; los cambios posteriores (pocos), de a una página.
 */
async function descargarArchivo(desde: string, completo: boolean, porTramos: boolean, alAvanzar?: (hechos: number, total: number) => void): Promise<Fila[]> {
  const sb = exigirServidor();
  type Corte = { actualizado_en: string; coleccion: string; id: string };
  const cortes = porTramos ? await sb.rpc("archivo_cortes", { p_desde: desde, p_tam: 1000 }) : null;
  const paginas: Fila[][] = [];
  if (cortes && !cortes.error) {
    const lista = (cortes.data ?? []) as Corte[];
    const tramos = Array.from({ length: lista.length + 1 }, (_, k) => ({ tras: lista[k - 1] ?? null, hasta: lista[k] ?? null }));
    const total = lista.length * 1000 + 1000;
    let recibidos = 0;
    if (tramos.length > 1) alAvanzar?.(0, total);
    let siguiente = 0;
    const trabajador = async () => {
      while (siguiente < tramos.length) {
        const k = siguiente++;
        const t = tramos[k];
        let r = null as Awaited<ReturnType<typeof sb.rpc>> | null;
        for (let intento = 0; intento < 3; intento++) {
          r = await sb.rpc("archivo_tramo", {
            p_desde: desde,
            p_tras_t: t.tras?.actualizado_en ?? null,
            p_tras_c: t.tras?.coleccion ?? null,
            p_tras_id: t.tras?.id ?? null,
            p_hasta_t: t.hasta?.actualizado_en ?? null,
            p_hasta_c: t.hasta?.coleccion ?? null,
            p_hasta_id: t.hasta?.id ?? null,
          });
          if (!r.error) break;
          await new Promise((res) => setTimeout(res, 800 * (intento + 1)));
        }
        if (!r || r.error) throw r?.error ?? new Error("archivo_tramo");
        paginas[k] = ((r.data ?? []) as Fila[]).map((f) => ({ ...f, borrado: false }));
        recibidos += paginas[k].length;
        if (tramos.length > 1) alAvanzar?.(Math.min(recibidos, total), Math.max(total, recibidos));
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, tramos.length) }, trabajador));
  } else {
    const pagina = (i: number) =>
      completo
        ? sb.from("archivo").select("coleccion, id, datos, actualizado_en").gt("actualizado_en", desde).order("actualizado_en").order("coleccion").order("id").range(i, i + 999)
        : sb.rpc("archivo_estadistico", { p_desde: desde }).range(i, i + 999);
    for (let i = 0; ; i += 1000) {
      const r = await pagina(i);
      if (r.error) throw r.error;
      const lote = ((r.data ?? []) as Fila[]).map((f) => ({ ...f, borrado: false }));
      paginas.push(lote);
      if (lote.length < 1000) break;
    }
  }
  return paginas.flat();
}

let precargando = false;

/**
 * Baja el archivo de Análisis en segundo plano mientras se trabaja en la Central o el Mapa en vivo, para que al
 * abrir Análisis aparezca todo al instante. Solo para quienes tienen Análisis, en computador y con buena señal
 * (nunca en el celular del patrullero). Parte al iniciar sesión y después, cada 15 minutos, trae solo lo nuevo.
 */
export function precargarArchivo(): void {
  if (precargando || MODO_ANALISIS || typeof window === "undefined" || typeof indexedDB === "undefined") return;
  const u = sesionActual()?.usuario;
  if (!u || !rolesDe(u).some((r) => ACCESO.analisis.includes(r))) return;
  if (location.pathname.includes("/patrulla") || senalDebil()) return;
  if (window.matchMedia?.("(pointer: coarse)").matches && window.innerWidth < 900) return;
  precargando = true;
  const pasada = async () => {
    const { data } = await exigirServidor().auth.getSession();
    const uid = data.session?.user?.id;
    if (!uid) return;
    const completo = alcanceCompleto();
    const dueno = `${uid}:${completo ? "completo" : "estadistico"}`;
    // Si Análisis está abierto en otra pestaña bajándolo, no se repite.
    const locks = (globalThis.navigator as Navigator | undefined)?.locks;
    const hacer = async () => {
      const copia = await leerArchivoLocal(dueno);
      if (copia && Date.now() - copia.guardadoEn < VIGENCIA_COPIA_MS) {
        const nuevas = await descargarArchivo(desdeMarca(copia.marca), completo, false);
        if (nuevas.length) await guardarArchivoLocal({ dueno, marca: marcaDe(nuevas, copia.marca), guardadoEn: copia.guardadoEn, filas: juntarFilas(copia.filas, nuevas) });
        return;
      }
      const todas = await descargarArchivo(EPOCA, completo, true);
      await guardarArchivoLocal({ dueno, marca: marcaDe(todas), guardadoEn: Date.now(), filas: todas });
    };
    if (locks) await locks.request("plataforma-archivo", { ifAvailable: true }, async (l) => (l ? hacer() : undefined));
    else await hacer();
  };
  const correr = () => void pasada().catch(() => undefined);
  // Se llama cuando la operación ya cargó (es liviana): parte de inmediato.
  setTimeout(correr, 0);
  setInterval(correr, 15 * 60_000);
}
const CLAVE_ULTIMA_SYNC = "plataforma.servidor.ultimaSync";
const AL_FINAL = new Set<Coleccion>(["procedimientos", "mensajes", "personal"]);

/**
 * Los reportes de la Planilla central viven en el archivo de Análisis, no en la operación. Si llegan a la
 * operación (por ejemplo, desde una copia vieja de un equipo), la carga inicial de todos los equipos se hace
 * enorme y no termina: la Central deja de ver a los patrulleros. Por eso la operación nunca los carga ni los sube.
 */
function esDePlanilla(coleccion: string, datos: unknown): boolean {
  return coleccion === "reportes" && (datos as { origen?: string } | null)?.origen === "planilla";
}
/** Filtro del servidor para lo mismo: todo menos los reportes que vienen de la planilla. */
const SIN_PLANILLA = "coleccion.neq.reportes,datos->>origen.is.null,datos->>origen.neq.planilla";

interface Fila {
  coleccion: Coleccion;
  id: string;
  datos: unknown;
  borrado: boolean;
  actualizado_en?: string;
}

/** JSON con las claves ordenadas: la base reordena las claves y sin esto todo parecería cambiado. */
export function canonico(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : canonico(x))).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`)
    .join(",")}}`;
}

export type EstadoSincronizacion = {
  conectado: boolean;
  pendientes: number;
  listo: boolean;
  /** Descarga del archivo de Análisis en curso: registros recibidos y total. */
  carga: { hechos: number; total: number } | null;
};
const oyentesEstado = new Set<() => void>();
let estadoActual: EstadoSincronizacion = { conectado: true, pendientes: 0, listo: false, carga: null };
export function estadoSincronizacion(): EstadoSincronizacion {
  return estadoActual;
}
export function suscribirEstadoSincronizacion(fn: () => void): () => void {
  oyentesEstado.add(fn);
  return () => oyentesEstado.delete(fn);
}
function fijarEstado(e: Partial<EstadoSincronizacion>) {
  const nuevo = { ...estadoActual, ...e };
  if (
    nuevo.conectado === estadoActual.conectado &&
    nuevo.pendientes === estadoActual.pendientes &&
    nuevo.listo === estadoActual.listo &&
    nuevo.carga?.hechos === estadoActual.carga?.hechos &&
    nuevo.carga?.total === estadoActual.carga?.total
  )
    return;
  estadoActual = nuevo;
  oyentesEstado.forEach((f) => f());
}

export function crearClienteServidor(): ClienteDatos {
  // La clase se define aquí (y no arriba) para evitar el ciclo de importación con cliente.ts.
  class ClienteServidor extends ClienteDemo {
    override readonly modo = "supabase" as const;
    private ultimo = new Map<string, string>();
    private uid: string | null = null;
    private listo = false;
    private enviando = false;
    private repetir = false;
    private reintento: ReturnType<typeof setTimeout> | null = null;
    private canalRT: RealtimeChannel | null = null;
    private marca = "";
    private bloques: Record<TipoFolio, BloqueFolios> = { procedimientos: bloqueVacio(), reportes: bloqueVacio() };

    protected override get claveAlmacen() {
      return MODO_ANALISIS ? "plataforma.servidor.analisis.v1" : "plataforma.servidor.datos.v1";
    }
    /** Análisis lee el archivo del servidor cada vez: no se copia al navegador (decenas de MB que no caben). */
    protected override guardarEn(d: Parameters<ClienteDemo["guardarEn"]>[0]) {
      if (!MODO_ANALISIS) return super.guardarEn(d);
      try {
        localStorage.removeItem(this.claveAlmacen);
      } catch {
        /* nada */
      }
    }
    protected override get nombreCanal() {
      return MODO_ANALISIS ? "plataforma-servidor-analisis" : "plataforma-servidor";
    }

    constructor() {
      super();
      const sb = exigirServidor();
      sb.auth.onAuthStateChange((_evento, sesion) => {
        const id = sesion?.user?.id ?? null;
        if (id === this.uid) return;
        // No se llama al servidor dentro del aviso de sesión (recomendación de Supabase): se difiere.
        setTimeout(() => {
          if (this.uid && this.uid !== id) this.olvidar();
          this.uid = id;
          if (id) this.bloques = leerFolios(id) ?? this.bloques;
          if (id) void this.arrancar();
        }, 0);
      });
      if (typeof window !== "undefined") {
        window.addEventListener("online", () => {
          void this.ponerseAlDia();
          this.programarEnvio();
        });
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && !MODO_ANALISIS) void this.ponerseAlDia();
        });
        setInterval(() => {
          if (this.listo && !MODO_ANALISIS) void this.ponerseAlDia();
        }, 30_000);
      }
    }

    /* ---------- Arranque y cierre ---------- */

    private async arrancar() {
      try {
        if (MODO_ANALISIS) {
          await this.cargarArchivo(true);
          return;
        }
        for (const t of ["procedimientos", "reportes"] as const) {
          const b = this.bloques[t];
          if (b.fin - b.sig + 1 + b.cola.reduce((n, [i, f]) => n + f - i + 1, 0) < MINIMO_FOLIOS) void this.reservar(t);
        }
        await this.cargarTodo();
        this.escucharCambios();
        // Apenas se inicia sesión, el archivo de Análisis empieza a bajarse en segundo plano.
        precargarArchivo();
      } catch {
        fijarEstado({ conectado: false });
        this.reintento = setTimeout(() => {
          if (this.uid && !this.listo) void this.arrancar();
        }, 8000);
      }
    }

    /** Al cerrar sesión no queda ningún dato en el equipo. */
    private olvidar() {
      if (this.canalRT) void exigirServidor().removeChannel(this.canalRT);
      this.canalRT = null;
      this.listo = false;
      this.ultimo.clear();
      this.marca = "";
      this.bloques = { procedimientos: bloqueVacio(), reportes: bloqueVacio() };
      guardarFolios(null);
      this.datos = { ...datosVacios(), actualizadoEn: Date.now() };
      try {
        localStorage.removeItem(this.claveAlmacen);
      } catch {
        /* nada */
      }
      this.snap = this.armarSnap();
      this.oyentes.forEach((fn) => fn());
      fijarEstado({ listo: false, pendientes: 0 });
    }

    private async cargarTodo() {
      const sb = exigirServidor();
      const filas: Fila[] = [];
      for (let desde = 0; ; desde += 1000) {
        // La operación solo guarda el último mes (lo anterior está en el archivo de Análisis).
        // Solo lo vigente (lo borrado no hace falta al empezar) y sin los reportes de la planilla.
        const { data, error } = await sb
          .from("entidades")
          .select("coleccion, id, datos, borrado, actualizado_en")
          .eq("borrado", false)
          .or(SIN_PLANILLA)
          .order("actualizado_en", { ascending: true })
          .order("coleccion", { ascending: true })
          .order("id", { ascending: true })
          .range(desde, desde + 999);
        if (error) throw error;
        filas.push(...((data ?? []) as Fila[]));
        if (!data || data.length < 1000) break;
      }
      // La copia de este equipo tampoco guarda reportes de la planilla (se quitan sin borrarlos del servidor).
      this.datos.reportes = (this.datos.reportes ?? []).filter((x) => !esDePlanilla("reportes", x));
      // Primera vez en el servidor: se sube la flota base para que todos partan de lo mismo.
      const hayFlota = filas.some((f) => f.coleccion === "moviles" && !f.borrado);
      if (!hayFlota && this.datos.moviles.length === 0) this.datos.moviles = datosVacios().moviles;
      for (const f of filas) this.aplicarFila(f, true);
      this.descartarAntiguos(new Set(filas.map((f) => `${f.coleccion}/${f.id}`)));
      this.listo = true;
      this.marcarSincronizado();
      fijarEstado({ listo: true, conectado: true });
      this.publicar();
      this.programarEnvio();
    }

    private escucharCambios() {
      const sb = exigirServidor();
      if (this.canalRT) void sb.removeChannel(this.canalRT);
      this.canalRT = sb
        .channel(`entidades-${Math.random().toString(36).slice(2, 8)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "entidades" }, (p) => {
          const f = p.new as Fila | undefined;
          if (f?.coleccion) this.aplicarRemotas([f]);
        })
        .subscribe((estado) => {
          if (estado === "SUBSCRIBED") {
            fijarEstado({ conectado: true });
            void this.ponerseAlDia();
          } else if (estado === "CHANNEL_ERROR" || estado === "TIMED_OUT" || estado === "CLOSED") {
            fijarEstado({ conectado: false });
          }
        });
    }

    /** Trae lo que cambió desde la última vez (por si se perdió algún aviso en tiempo real). */
    private async ponerseAlDia() {
      if (!this.listo || !this.uid) return;
      const desde = this.marca ? new Date(new Date(this.marca).getTime() - 10_000).toISOString() : "1970-01-01T00:00:00Z";
      const { data, error } = await exigirServidor()
        .from("entidades")
        .select("coleccion, id, datos, borrado, actualizado_en")
        .gt("actualizado_en", desde)
        .or(SIN_PLANILLA)
        .order("actualizado_en", { ascending: true })
        .limit(2000);
      if (error) {
        fijarEstado({ conectado: false });
        return;
      }
      fijarEstado({ conectado: true });
      if (data?.length) this.aplicarRemotas(data as Fila[]);
    }

    /* ---------- Aplicar cambios que vienen del servidor ---------- */

    private coleccion(c: Coleccion): { id: string }[] {
      return ((this.datos as unknown as Record<string, unknown>)[c] as { id: string }[] | undefined) ?? [];
    }

    private aplicarFila(f: Fila, inicial = false) {
      if (!MODO_ANALISIS && !f.borrado && esDePlanilla(f.coleccion, f.datos)) return;
      const clave = `${f.coleccion}/${f.id}`;
      if (f.actualizado_en && f.actualizado_en > this.marca) this.marca = f.actualizado_en;
      // Si aquí hay un cambio sin enviar sobre el mismo registro, gana el de este equipo (se enviará).
      // En los procedimientos, además, se suman la historia y las unidades que llegaron del otro equipo,
      // para que dos cambios casi simultáneos (p. ej. la Central corrige y el patrullero avanza) no se pierdan.
      if (!inicial && this.cambioLocalPendiente(f.coleccion, f.id, clave)) {
        if (f.coleccion === "procedimientos" && !f.borrado) {
          const local = this.datos.procedimientos.find((x) => x.id === f.id);
          if (local) {
            const unido = mezclarProcedimiento(local, f.datos as Procedimiento);
            this.datos.procedimientos = this.datos.procedimientos.map((x) => (x.id === f.id ? unido : x));
            this.ultimo.set(clave, canonico(f.datos));
          }
        }
        return;
      }
      const d = this.datos as unknown as Record<string, unknown>;
      if (f.coleccion === "recorridos") {
        const rec = { ...(this.datos.recorridos ?? {}) };
        if (f.borrado) delete rec[f.id];
        else rec[f.id] = f.datos as NonNullable<DatosDemo["recorridos"]>[string];
        this.datos.recorridos = rec;
      } else {
        const arr = this.coleccion(f.coleccion);
        const i = arr.findIndex((x) => x.id === f.id);
        if (f.borrado) {
          if (i >= 0) d[f.coleccion] = arr.filter((x) => x.id !== f.id);
        } else if (i >= 0) {
          const copia = arr.slice();
          copia[i] = f.datos as { id: string };
          d[f.coleccion] = copia;
        } else if (AL_FINAL.has(f.coleccion)) {
          d[f.coleccion] = [...arr, f.datos as { id: string }];
        } else {
          // En el resto de las listas lo nuevo va primero (de lo más reciente a lo más antiguo).
          d[f.coleccion] = [f.datos as { id: string }, ...arr];
        }
      }
      this.ultimo.set(clave, f.borrado ? BORRADO : canonico(f.datos));
    }

    /**
     * Aplica muchas filas de una vez (el archivo de Análisis: decenas de miles). Uno por uno buscaba y copiaba la
     * lista completa en cada fila, y con la Planilla central el navegador se quedaba pegado o cerraba la pestaña.
     * Análisis solo lee, así que no guarda la copia de comparación (`ultimo`).
     */
    private aplicarLote(filas: Fila[]) {
      const porColeccion = new Map<Coleccion, Fila[]>();
      for (const f of filas) {
        if (f.actualizado_en && f.actualizado_en > this.marca) this.marca = f.actualizado_en;
        const l = porColeccion.get(f.coleccion) ?? [];
        l.push(f);
        porColeccion.set(f.coleccion, l);
      }
      const d = this.datos as unknown as Record<string, unknown>;
      for (const [col, lista] of porColeccion) {
        if (col === "recorridos") {
          for (const f of lista) this.aplicarFila(f, true);
          continue;
        }
        const arr = this.coleccion(col);
        const indice = new Map(arr.map((x, i) => [x.id, i]));
        const copia: ({ id: string } | null)[] = arr.slice();
        const nuevos: ({ id: string } | null)[] = [];
        const indiceNuevos = new Map<string, number>();
        for (const f of lista) {
          const i = indice.get(f.id);
          const j = indiceNuevos.get(f.id);
          const valor = f.borrado ? null : (f.datos as { id: string });
          if (i !== undefined) copia[i] = valor;
          else if (j !== undefined) nuevos[j] = valor;
          else if (valor) {
            indiceNuevos.set(f.id, nuevos.length);
            nuevos.push(valor);
          }
          if (!MODO_ANALISIS) this.ultimo.set(`${col}/${f.id}`, f.borrado ? BORRADO : canonico(f.datos));
        }
        const fin = AL_FINAL.has(col) ? [...copia, ...nuevos] : [...nuevos.reverse(), ...copia];
        d[col] = fin.filter((x): x is { id: string } => x !== null);
      }
    }

    private cambioLocalPendiente(c: Coleccion, id: string, clave: string): boolean {
      const conocido = this.ultimo.get(clave);
      const local = c === "recorridos" ? this.datos.recorridos?.[id] : this.coleccion(c).find((x) => x.id === id);
      if (local === undefined) return conocido !== undefined && conocido !== BORRADO && !SOLO_AGREGAR.has(c);
      return canonico(local) !== conocido;
    }

    private aplicarRemotas(filas: Fila[]) {
      for (const f of filas) this.aplicarFila(f);
      this.publicar();
    }

    /* ---------- Enviar lo cambiado ---------- */

    protected override alConfirmar() {
      // Análisis es de solo lectura: nada de lo que se haga ahí se envía.
      if (!MODO_ANALISIS) this.programarEnvio();
    }

    private marcarSincronizado() {
      try {
        localStorage.setItem(CLAVE_ULTIMA_SYNC, new Date().toISOString());
      } catch {
        /* nada */
      }
    }

    /**
     * La copia del equipo puede tener registros que el servidor ya quitó (por antigüedad o porque otro los
     * borró). Se conservan solo los creados aquí después de la última sincronización (hechos sin señal);
     * el resto se descarta para no volver a subirlos.
     */
    private descartarAntiguos(enServidor: Set<string>) {
      let desde = 0;
      try {
        desde = new Date(localStorage.getItem(CLAVE_ULTIMA_SYNC) ?? 0).getTime() - 10 * 60_000;
      } catch {
        /* nada */
      }
      const fecha = (x: Record<string, unknown>) => {
        const f = (x.creadoEn ?? x.en ?? x.iniciadoEn ?? x.cerradoEn) as string | undefined;
        return f ? new Date(f).getTime() : 0;
      };
      const d = this.datos as unknown as Record<string, unknown>;
      for (const c of ARREGLOS) {
        if (c === "moviles") continue;
        const arr = this.coleccion(c) as unknown as Record<string, unknown>[];
        const quedan = arr.filter((x) => enServidor.has(`${c}/${x.id as string}`) || (desde > 0 && fecha(x) > desde));
        if (quedan.length !== arr.length) d[c] = quedan;
      }
      const rec = this.datos.recorridos ?? {};
      // El recorrido se vuelve a armar con la próxima posición: lo que no está en el servidor se descarta.
      for (const id of Object.keys(rec)) if (!enServidor.has(`recorridos/${id}`)) delete rec[id];
    }

    /* ---------- Análisis: archivo completo, de solo lectura ---------- */

    /** En Análisis la planilla va directo al archivo (no a la operación de la Central), por partes de 400 filas. */
    override async importarPlanilla(rs: ReporteImportado[], por: Usuario, alAvanzar?: (hechas: number, total: number) => void): Promise<number> {
      if (!MODO_ANALISIS) return super.importarPlanilla(rs, por, alAvanzar);
      const sb = exigirServidor();
      let nuevas = 0;
      for (let i = 0; i < rs.length; i += 400) {
        // Ubicar las direcciones toma ~1 ms por fila: se hace por partes para no congelar la pantalla.
        await new Promise((ok) => setTimeout(ok, 0));
        const lote = rs.slice(i, i + 400).map((r) => reporteDesdePlanilla(r, por.id));
        const { data, error } = await sb.rpc("importar_planilla", { p_filas: lote });
        if (error) throw new Error(error.code === "42501" ? "Solo administración o jefatura pueden importar la planilla." : `No se pudo importar: ${error.message}`);
        nuevas += Number(data ?? 0);
        alAvanzar?.(Math.min(i + 400, rs.length), rs.length);
      }
      await this.cargarArchivo(false);
      return nuevas;
    }

    /** Todo el archivo en memoria (para guardar la copia local junto con los cambios nuevos). */
    private filasArchivo: Fila[] = [];

    private async cargarArchivo(inicial: boolean) {
      const completo = alcanceCompleto();
      const dueno = `${this.uid}:${completo ? "completo" : "estadistico"}`;
      // Si la Central o el Mapa en vivo lo están bajando en segundo plano, se espera y se usa esa copia.
      await conCerrojo(async () => {
        if (inicial) {
          const copia = await leerArchivoLocal(dueno);
          if (copia && copia.filas.length) {
            // Se muestra al instante lo guardado en el equipo; después se pide solo lo nuevo.
            await this.mostrarArchivo(copia.filas as Fila[], true);
            const vencida = Date.now() - copia.guardadoEn > VIGENCIA_COPIA_MS;
            if (vencida) {
              // Copia de hace horas: se vuelve a bajar entera sin barra (lo quitado en la planilla también se quita).
              const todas = await descargarArchivo(EPOCA, completo, true);
              await this.mostrarArchivo(todas, true);
              await guardarArchivoLocal({ dueno, marca: marcaDe(todas), guardadoEn: Date.now(), filas: todas });
            } else {
              const nuevas = await descargarArchivo(desdeMarca(copia.marca), completo, false);
              await this.mostrarArchivo(nuevas, false);
              if (nuevas.length) await guardarArchivoLocal({ dueno, marca: marcaDe(nuevas, copia.marca), guardadoEn: copia.guardadoEn, filas: this.filasArchivo });
            }
            return;
          }
        }
        const desde = inicial || !this.marca ? EPOCA : desdeMarca(this.marca);
        const filas = await descargarArchivo(desde, completo, inicial, inicial ? (hechos, total) => fijarEstado({ carga: { hechos, total } }) : undefined);
        if (inicial) fijarEstado({ carga: null });
        await this.mostrarArchivo(filas, inicial);
        if (inicial || filas.length) {
          const previa = await leerMarcaLocal(dueno);
          await guardarArchivoLocal({ dueno, marca: marcaDe(this.filasArchivo), guardadoEn: inicial ? Date.now() : (previa ?? Date.now()), filas: this.filasArchivo });
        }
      });
      if (inicial) {
        setInterval(() => {
          if (this.uid) void this.cargarArchivo(false).catch(() => fijarEstado({ conectado: false }));
        }, 60_000);
      }
    }

    /** Pone en pantalla el archivo (entero si `reemplazar`, o solo los cambios) junto con la flota de la operación. */
    private async mostrarArchivo(filas: Fila[], reemplazar: boolean) {
      const sb = exigirServidor();
      // La flota (nombres de los móviles) viene de la operación.
      const { data: flota } = await sb.from("entidades").select("coleccion, id, datos, borrado, actualizado_en").eq("coleccion", "moviles");
      if (reemplazar) {
        const vacio = datosVacios();
        this.datos = { ...vacio, moviles: [], actualizadoEn: Date.now() };
        this.ultimo.clear();
        this.filasArchivo = filas;
      } else {
        this.filasArchivo = juntarFilas(this.filasArchivo, filas) as Fila[];
      }
      this.aplicarLote([...((flota ?? []) as Fila[]), ...filas]);
      this.listo = true;
      fijarEstado({ listo: true, conectado: true });
      this.publicar();
    }

    private programarEnvio() {
      if (this.reintento) return;
      setTimeout(() => void this.enviar(), 120);
    }

    private calcularCambios(): Fila[] {
      const filas: Fila[] = [];
      const vistos = new Set<string>();
      for (const c of ARREGLOS) {
        for (const x of this.coleccion(c)) {
          if (esDePlanilla(c, x)) continue;
          const clave = `${c}/${x.id}`;
          vistos.add(clave);
          const j = canonico(x);
          if (this.ultimo.get(clave) !== j) filas.push({ coleccion: c, id: x.id, datos: x, borrado: false });
        }
      }
      for (const [id, puntos] of Object.entries(this.datos.recorridos ?? {})) {
        const clave = `recorridos/${id}`;
        vistos.add(clave);
        if (this.ultimo.get(clave) !== canonico(puntos)) filas.push({ coleccion: "recorridos", id, datos: puntos, borrado: false });
      }
      // Lo que desapareció de este equipo: se borra en el servidor (p. ej. el recorrido al cerrar el turno).
      for (const [clave, valor] of this.ultimo) {
        if (valor === BORRADO || vistos.has(clave)) continue;
        const corte = clave.indexOf("/");
        const c = clave.slice(0, corte) as Coleccion;
        if (SOLO_AGREGAR.has(c)) continue;
        filas.push({ coleccion: c, id: clave.slice(corte + 1), datos: {}, borrado: true });
      }
      return filas;
    }

    private async enviar() {
      if (!this.listo || !this.uid) return;
      if (this.enviando) {
        this.repetir = true;
        return;
      }
      const filas = this.calcularCambios();
      fijarEstado({ pendientes: filas.length });
      if (!filas.length) return;
      this.enviando = true;
      const sb = exigirServidor();
      let fallo = false;
      try {
        const registro = filas.filter((f) => f.coleccion === "auditoria");
        const resto = filas.filter((f) => f.coleccion !== "auditoria");
        for (let i = 0; i < resto.length; i += 100) {
          const lote = resto.slice(i, i + 100);
          const { error } = await sb.from("entidades").upsert(lote.map(({ coleccion, id, datos, borrado }) => ({ coleccion, id, datos, borrado })), { onConflict: "organizacion_id,coleccion,id" });
          const rechazadas = error && esRechazo(error) ? await this.enviarUnoAUno(lote, false) : new Set<Fila>();
          if (error && !esRechazo(error)) throw error;
          for (const f of lote) if (!rechazadas.has(f)) this.ultimo.set(`${f.coleccion}/${f.id}`, f.borrado ? BORRADO : canonico(f.datos));
        }
        for (let i = 0; i < registro.length; i += 200) {
          const lote = registro.slice(i, i + 200);
          const { error } = await sb.from("entidades").upsert(lote.map(({ coleccion, id, datos }) => ({ coleccion, id, datos })), { onConflict: "organizacion_id,coleccion,id", ignoreDuplicates: true });
          const rechazadas = error && esRechazo(error) ? await this.enviarUnoAUno(lote, true) : new Set<Fila>();
          if (error && !esRechazo(error)) throw error;
          for (const f of lote) if (!rechazadas.has(f)) this.ultimo.set(`${f.coleccion}/${f.id}`, canonico(f.datos));
        }
        fijarEstado({ conectado: true });
        this.marcarSincronizado();
      } catch {
        fallo = true;
        fijarEstado({ conectado: false });
      } finally {
        this.enviando = false;
        fijarEstado({ pendientes: this.calcularCambios().length });
      }
      if (fallo) {
        this.reintento = setTimeout(() => {
          this.reintento = null;
          void this.enviar();
        }, 8000);
      } else if (this.repetir) {
        this.repetir = false;
        void this.enviar();
      }
    }

    /**
     * El servidor rechazó un lote por permisos (p. ej. un patrullero tocó un registro que no es suyo):
     * se reintenta fila por fila, lo rechazado se descarta y se recupera la versión del servidor,
     * para que el resto se envíe y el equipo no quede reintentando para siempre.
     */
    private async enviarUnoAUno(lote: Fila[], soloAgregar: boolean): Promise<Set<Fila>> {
      const sb = exigirServidor();
      const rechazadas: Fila[] = [];
      for (const f of lote) {
        const fila: { coleccion: Coleccion; id: string; datos: unknown; borrado?: boolean } = { coleccion: f.coleccion, id: f.id, datos: f.datos };
        if (!soloAgregar) fila.borrado = f.borrado;
        const { error } = await sb.from("entidades").upsert(fila, { onConflict: "organizacion_id,coleccion,id", ignoreDuplicates: soloAgregar });
        if (error && esRechazo(error)) rechazadas.push(f);
        else if (error) throw error;
      }
      if (!rechazadas.length) return new Set();
      console.warn(`[sincronización] ${rechazadas.length} cambio(s) rechazados por permisos`, rechazadas.map((f) => `${f.coleccion}/${f.id}`));
      for (const c of new Set(rechazadas.map((f) => f.coleccion))) {
        const ids = rechazadas.filter((f) => f.coleccion === c).map((f) => f.id);
        const { data } = await sb.from("entidades").select("coleccion, id, datos, borrado, actualizado_en").eq("coleccion", c).in("id", ids);
        const vistas = new Set(((data ?? []) as Fila[]).map((f) => f.id));
        for (const f of (data ?? []) as Fila[]) this.aplicarFila(f, true);
        // Lo que este equipo ya no puede ver (no es suyo) se quita de su vista.
        for (const id of ids) if (!vistas.has(id)) this.aplicarFila({ coleccion: c, id, datos: {}, borrado: true }, true);
      }
      // Lo rechazado queda marcado como ya visto, para no volver a enviarlo.
      for (const f of rechazadas) if (!this.ultimo.has(`${f.coleccion}/${f.id}`)) this.ultimo.set(`${f.coleccion}/${f.id}`, canonico(f.datos));
      this.publicar();
      return new Set(rechazadas);
    }

    /* ---------- Folios ---------- */

    /**
     * Cada equipo reserva bloques de folios correlativos. Se guardan en el equipo (sirven sin señal
     * aunque se recargue la app) y se pide el siguiente bloque antes de que se acabe el actual.
     */
    private async reservar(tipo: TipoFolio) {
      const b = this.bloques[tipo];
      if (b.pidiendo || !this.uid) return;
      b.pidiendo = true;
      try {
        const { data, error } = await exigirServidor().rpc("reservar_folios", { p_nombre: tipo, p_cantidad: TAMANO_BLOQUE });
        if (!error && typeof data === "number") {
          // Un bloque nuevo nunca se junta con el anterior: entre ambos pueden estar los de otros equipos.
          if (b.sig > b.fin) {
            b.sig = data;
            b.fin = data + TAMANO_BLOQUE - 1;
          } else b.cola.push([data, data + TAMANO_BLOQUE - 1]);
          guardarFolios({ uid: this.uid, bloques: this.bloques });
        }
      } finally {
        b.pidiendo = false;
      }
    }

    protected override siguienteNumero(tipo: TipoFolio): number {
      const b = this.bloques[tipo];
      if (b.sig > b.fin && b.cola.length) [b.sig, b.fin] = b.cola.shift()!;
      if (b.sig <= b.fin) {
        const n = b.sig++;
        guardarFolios({ uid: this.uid, bloques: this.bloques });
        if (b.fin - b.sig + b.cola.reduce((t, [i, f]) => t + f - i + 1, 0) < MINIMO_FOLIOS) void this.reservar(tipo);
        return n;
      }
      void this.reservar(tipo);
      // Sin señal ni bloque reservado: número provisorio alto y único (no choca con los correlativos).
      return 900_000_000 + (Date.now() % 100_000_000);
    }

    /* ---------- Alertas push ---------- */

    override guardarSuscripcionPush(s: SuscripcionPush) {
      void exigirServidor().rpc("registrar_push", { p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth, p_dispositivo: s.dispositivo ?? "" });
    }

    /* ---------- Funciones solo de la demostración ---------- */

    override simularPaso() {
      /* con datos reales no se simula nada */
    }

    override reiniciar() {
      throw new Error("Con datos reales no se puede reiniciar la plataforma.");
    }
  }
  return new ClienteServidor();
}
