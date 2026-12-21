import type { RealtimeChannel } from "@supabase/supabase-js";
import { ClienteDemo, type ClienteDatos } from "./cliente";
import { datosVacios, type DatosDemo } from "./demo/semilla";
import { exigirServidor } from "./servidor";
import type { SuscripcionPush } from "./tipos";

/**
 * Cliente en modo servidor (piloto en terreno).
 *
 * Reutiliza toda la lógica de la demostración (reglas de despacho, estados, turnos, auditoría), pero:
 * - cada registro que cambia se envía a la tabla «entidades» de Supabase;
 * - los cambios de los demás llegan por Realtime y se aplican al instante;
 * - se guarda una copia local para abrir rápido y seguir trabajando sin señal: lo pendiente se envía al volver.
 * Si dos personas cambian el mismo registro a la vez, queda el último cambio (suficiente para el piloto).
 */

type Coleccion =
  | "procedimientos" | "moviles" | "personal" | "historialTurnos" | "reportes"
  | "auditoria" | "turnosCentral" | "mensajes" | "notasDomicilio" | "recorridos";

const ARREGLOS = ["procedimientos", "moviles", "personal", "historialTurnos", "reportes", "auditoria", "turnosCentral", "mensajes", "notasDomicilio"] as const;
/** Colecciones que se recortan en el equipo (las más antiguas salen de la vista) pero no se borran en el servidor. */
const SOLO_AGREGAR = new Set<Coleccion>(["auditoria", "historialTurnos", "reportes", "procedimientos", "mensajes"]);
const BORRADO = "\u0000borrado";
/** Listas que la app guarda en orden de llegada (lo nuevo al final). */
const HISTORIAL_COMPLETO = typeof location !== "undefined" && location.pathname.startsWith("/analisis");
const AL_FINAL = new Set<Coleccion>(["procedimientos", "mensajes", "personal"]);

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

export type EstadoSincronizacion = { conectado: boolean; pendientes: number; listo: boolean };
const oyentesEstado = new Set<() => void>();
let estadoActual: EstadoSincronizacion = { conectado: true, pendientes: 0, listo: false };
export function estadoSincronizacion(): EstadoSincronizacion {
  return estadoActual;
}
export function suscribirEstadoSincronizacion(fn: () => void): () => void {
  oyentesEstado.add(fn);
  return () => oyentesEstado.delete(fn);
}
function fijarEstado(e: Partial<EstadoSincronizacion>) {
  const nuevo = { ...estadoActual, ...e };
  if (nuevo.conectado === estadoActual.conectado && nuevo.pendientes === estadoActual.pendientes && nuevo.listo === estadoActual.listo) return;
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
    private bloques: Record<"procedimientos" | "reportes", { sig: number; fin: number; pidiendo: boolean }> = {
      procedimientos: { sig: 0, fin: -1, pidiendo: false },
      reportes: { sig: 0, fin: -1, pidiendo: false },
    };

    protected override get claveAlmacen() {
      return "plataforma.servidor.datos.v1";
    }
    protected override get nombreCanal() {
      return "plataforma-servidor";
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
          if (id) void this.arrancar();
        }, 0);
      });
      if (typeof window !== "undefined") {
        window.addEventListener("online", () => {
          void this.ponerseAlDia();
          this.programarEnvio();
        });
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") void this.ponerseAlDia();
        });
        setInterval(() => {
          if (this.listo) void this.ponerseAlDia();
        }, 30_000);
      }
    }

    /* ---------- Arranque y cierre ---------- */

    private async arrancar() {
      try {
        void this.reservar("procedimientos");
        void this.reservar("reportes");
        await this.cargarTodo();
        this.escucharCambios();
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
      this.bloques.procedimientos = { sig: 0, fin: -1, pidiendo: false };
      this.bloques.reportes = { sig: 0, fin: -1, pidiendo: false };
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
        let q = sb.from("entidades").select("coleccion, id, datos, borrado, actualizado_en");
        // El celular y la Central cargan lo reciente (90 días); Análisis carga todo el historial.
        if (!HISTORIAL_COMPLETO) q = q.or(`coleccion.in.(moviles,personal,recorridos),actualizado_en.gte.${new Date(Date.now() - 90 * 86_400_000).toISOString()}`);
        const { data, error } = await q.order("actualizado_en", { ascending: true }).range(desde, desde + 999);
        if (error) throw error;
        filas.push(...((data ?? []) as Fila[]));
        if (!data || data.length < 1000) break;
      }
      // Primera vez en el servidor: se sube la flota base para que todos partan de lo mismo.
      const hayFlota = filas.some((f) => f.coleccion === "moviles" && !f.borrado);
      if (!hayFlota && this.datos.moviles.length === 0) this.datos.moviles = datosVacios().moviles;
      for (const f of filas) this.aplicarFila(f, true);
      this.listo = true;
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
      const clave = `${f.coleccion}/${f.id}`;
      if (f.actualizado_en && f.actualizado_en > this.marca) this.marca = f.actualizado_en;
      // Si aquí hay un cambio sin enviar sobre el mismo registro, gana el de este equipo (se enviará).
      if (!inicial && this.cambioLocalPendiente(f.coleccion, f.id, clave)) return;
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
      this.programarEnvio();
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
          if (error) throw error;
          for (const f of lote) this.ultimo.set(`${f.coleccion}/${f.id}`, f.borrado ? BORRADO : canonico(f.datos));
        }
        for (let i = 0; i < registro.length; i += 200) {
          const lote = registro.slice(i, i + 200);
          const { error } = await sb.from("entidades").upsert(lote.map(({ coleccion, id, datos }) => ({ coleccion, id, datos })), { onConflict: "organizacion_id,coleccion,id", ignoreDuplicates: true });
          if (error) throw error;
          for (const f of lote) this.ultimo.set(`${f.coleccion}/${f.id}`, canonico(f.datos));
        }
        fijarEstado({ conectado: true });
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

    /* ---------- Folios ---------- */

    private async reservar(tipo: "procedimientos" | "reportes") {
      const b = this.bloques[tipo];
      if (b.pidiendo) return;
      b.pidiendo = true;
      try {
        const { data, error } = await exigirServidor().rpc("reservar_folios", { p_nombre: tipo, p_cantidad: 10 });
        if (!error && typeof data === "number") {
          // Si el bloque anterior aún tiene números, se usan primero.
          if (b.sig > b.fin) {
            b.sig = data;
            b.fin = data + 9;
          } else {
            b.fin = data + 9;
          }
        }
      } finally {
        b.pidiendo = false;
      }
    }

    protected override siguienteNumero(tipo: "procedimientos" | "reportes"): number {
      const b = this.bloques[tipo];
      if (b.sig <= b.fin) {
        const n = b.sig++;
        if (b.fin - b.sig < 3) void this.reservar(tipo);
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
