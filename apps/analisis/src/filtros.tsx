import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { CLAVES, enRangoHorario, esClavePlanilla, filtrar, obtenerClave, RANGOS_HORARIOS, textoHorario, TURNOS, UNIDADES_VECINALES, useDatos, type Filtros, type Movil, type Procedimiento, type RangoHoras, type Semaforo, type Turno } from "@plataforma/datos";
import { Boton, Segmentos } from "@plataforma/ui";

/** Periodos de informe: días hacia atrás desde ahora. */
export type Periodo = 1 | 7 | 30 | 90 | 182 | 365;
export const PERIODOS: { valor: Periodo; texto: string; nombre: string }[] = [
  { valor: 1, texto: "Diario", nombre: "Últimas 24 horas" },
  { valor: 7, texto: "Semanal", nombre: "Últimos 7 días" },
  { valor: 30, texto: "Mensual", nombre: "Últimos 30 días" },
  { valor: 90, texto: "Trimestral", nombre: "Últimos 3 meses" },
  { valor: 182, texto: "Semestral", nombre: "Últimos 6 meses" },
  { valor: 365, texto: "Anual", nombre: "Último año" },
];
/** «Últimos 30 días», «Último año»… para subtítulos e informes. */
export const nombrePeriodo = (p: Periodo) => PERIODOS.find((x) => x.valor === p)?.nombre ?? `Últimos ${p} días`;

/**
 * Nombre del rango elegido: «Noviembre de 2026», «Últimos 30 días» y, si hay rango horario, «· de 22:00 a 07:00».
 * Con `sinHorario`, solo el periodo (para pantallas a las que el rango horario no se aplica).
 */
export const textoRango = (e: { periodo: Periodo; mes: string | null; horas?: RangoHoras | null }, sinHorario = false) =>
  (e.mes ? nombreMes(e.mes).replace(/^./, (c) => c.toUpperCase()) : nombrePeriodo(e.periodo)) + (e.horas && !sinHorario ? ` · de ${textoHorario(e.horas)}` : "");

/** Mes calendario «AAAA-MM» (hora de Chile del navegador). */
export type Mes = string;

/** Inicio y fin de un mes calendario. */
export function limitesMes(mes: Mes): { desde: number; hasta: number } {
  const [a, m] = mes.split("-").map(Number);
  return { desde: new Date(a, m - 1, 1).getTime(), hasta: new Date(a, m, 1).getTime() };
}

/** «noviembre de 2026». */
export function nombreMes(mes: Mes): string {
  const [a, m] = mes.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" }).format(new Date(a, m - 1, 15));
}

/** Mes calendario anterior al actual (el que ya está completo). */
export function mesAnterior(ahora = new Date()): Mes {
  const d = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Los últimos 12 meses completos, del más reciente al más antiguo. */
export function mesesCompletos(ahora = new Date()): Mes[] {
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - 1 - i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
}

interface Estado {
  periodo: Periodo;
  /** Si hay mes calendario, manda sobre el periodo: ese mes completo comparado con el anterior. */
  mes: Mes | null;
  semaforo: Semaforo | "todos";
  turno: Turno | "todos";
  uv: number | "todas";
  /** Tipo de hecho (número de clave). */
  clave: number | "todas";
  /** Nombre del móvil que atendió. */
  movil: string | "todos";
  /** Quién inició el procedimiento: la Central o un patrullero en terreno. */
  origen: "todos" | "central" | "terreno" | "planilla";
  /** Rango horario del día (hora de Chile); null = las 24 horas. */
  horas: RangoHoras | null;
}

const INICIAL: Estado = { periodo: 30, mes: null, semaforo: "todos", turno: "todos", uv: "todas", clave: "todas", movil: "todos", origen: "todos", horas: null };

/** Filtros extra que no están en `filtrar` de datos: clave, móvil y origen. */
function filtrarExtra(ps: Procedimiento[], e: Estado, moviles: Movil[]): Procedimiento[] {
  if (e.clave === "todas" && e.movil === "todos" && e.origen === "todos" && !e.horas) return ps;
  const nombre = new Map(moviles.map((m) => [m.id, m.nombre]));
  return ps.filter((p) => {
    if (!enRangoHorario(p.creadoEn, e.horas)) return false;
    if (e.clave !== "todas" && p.claveNumero !== e.clave) return false;
    if (e.origen !== "todos" && (p.origen === "terreno" || p.origen === "planilla" ? p.origen : "central") !== e.origen) return false;
    if (e.movil !== "todos") {
      const unidades = (p.unidades ?? []).map((u) => u.nombre);
      if (p.movilId) unidades.push(nombre.get(p.movilId) ?? p.movilId);
      if (!unidades.includes(e.movil)) return false;
    }
    return true;
  });
}

interface Ctx {
  estado: Estado;
  cambiar: (c: Partial<Estado>) => void;
  limpiar: () => void;
  filtros: Filtros;
  actual: Procedimiento[];
  anterior: Procedimiento[];
  /** Si un instante cae en el rango horario elegido (siempre true si no hay rango). Para reportes y filas de la planilla. */
  enHorario: (t: string | number) => boolean;
}

const Contexto = createContext<Ctx | null>(null);

/** Los filtros son comunes a todas las pantallas de Análisis y afectan a todos los gráficos a la vez. */
export function ProveedorFiltros({ children }: { children: ReactNode }) {
  const { procedimientos, moviles } = useDatos();
  const [estado, setEstado] = useState<Estado>(INICIAL);
  const valor = useMemo(() => {
    const base = { semaforo: estado.semaforo, turno: estado.turno, unidadVecinal: estado.uv };
    let desde: number, hasta: number, desdeAnt: number, hastaAnt: number;
    if (estado.mes) {
      ({ desde, hasta } = limitesMes(estado.mes));
      const [a, m] = estado.mes.split("-").map(Number);
      desdeAnt = new Date(a, m - 2, 1).getTime();
      hastaAnt = desde;
    } else {
      hasta = Date.now() + 1;
      const largo = estado.periodo * 86400000;
      desde = hasta - largo;
      desdeAnt = hasta - 2 * largo;
      hastaAnt = desde;
    }
    const filtros: Filtros = { desde, hasta, ...base };
    return {
      estado,
      // Elegir un periodo («Últimos 30 días»…) quita el mes calendario.
      cambiar: (c: Partial<Estado>) => setEstado((e) => ({ ...e, ...("periodo" in c && !("mes" in c) ? { mes: null } : {}), ...c })),
      limpiar: () => setEstado((e) => ({ ...INICIAL, periodo: e.periodo, mes: e.mes })),
      filtros,
      actual: filtrarExtra(filtrar(procedimientos, filtros), estado, moviles),
      anterior: filtrarExtra(filtrar(procedimientos, { desde: desdeAnt, hasta: hastaAnt, ...base }), estado, moviles),
      enHorario: (t: string | number) => enRangoHorario(t, estado.horas),
    };
  }, [procedimientos, moviles, estado]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useFiltros() {
  const c = useContext(Contexto);
  if (!c) throw new Error("useFiltros fuera de ProveedorFiltros");
  return c;
}

export function BarraFiltros() {
  const { estado, cambiar, limpiar } = useFiltros();
  const { moviles, procedimientos } = useDatos();
  // Los tipos de hecho de la planilla central que hay en los datos, por nombre.
  const tiposPlanilla = useMemo(() => {
    const ns = new Set(procedimientos.filter((p) => esClavePlanilla(p.claveNumero)).map((p) => p.claveNumero));
    return [...ns].map((n) => ({ numero: n, nombre: obtenerClave(n)?.nombre ?? String(n) })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [procedimientos]);
  const hayFiltros = estado.semaforo !== "todos" || estado.turno !== "todos" || estado.uv !== "todas" || estado.clave !== "todas" || estado.movil !== "todos" || estado.origen !== "todos" || !!estado.horas;
  const secundarios = [estado.turno !== "todos", estado.uv !== "todas", estado.clave !== "todas", estado.movil !== "todos", estado.origen !== "todos"].filter(Boolean).length;
  const [mas, setMas] = useState(secundarios > 0);
  const nombresMoviles = [...new Set(moviles.map((m) => m.nombre))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  return (
    <div className="filtros ui-tarjeta no-imprimir" role="search" aria-label="Filtros del análisis">
      <div className="filtros__grupo">
        <span className="ui-campo__etiqueta">Periodo</span>
        <Segmentos<string>
          etiqueta="Periodo"
          valor={estado.mes ? "" : String(estado.periodo)}
          onCambio={(v) => cambiar({ periodo: Number(v) as Periodo })}
          opciones={PERIODOS.map((p) => ({ valor: String(p.valor), texto: p.texto }))}
        />
      </div>
      <div className="filtros__grupo">
        <label className="ui-campo__etiqueta" htmlFor="filtro-mes">Mes completo</label>
        <select id="filtro-mes" className="ui-entrada filtros__mes" value={estado.mes ?? ""} onChange={(e) => cambiar({ mes: e.target.value || null })}>
          <option value="">— Elegir mes —</option>
          {mesesCompletos().map((m) => (
            <option key={m} value={m}>{nombreMes(m).replace(/^./, (c) => c.toUpperCase())}</option>
          ))}
        </select>
      </div>
      <SelectorHorario valor={estado.horas} onCambio={(horas) => cambiar({ horas })} />
      <div className="filtros__grupo">
        <span className="ui-campo__etiqueta">Semáforo</span>
        <Segmentos<Semaforo | "todos">
          etiqueta="Semáforo"
          valor={estado.semaforo}
          onCambio={(v) => cambiar({ semaforo: v })}
          opciones={[
            { valor: "todos", texto: "Todos" },
            { valor: "rojo", texto: "Rojo" },
            { valor: "amarillo", texto: "Amarillo" },
            { valor: "verde", texto: "Verde" },
          ]}
        />
      </div>
      <div className="filtros__grupo filtros__mas-boton">
        <Boton variante={mas ? "secundario" : "fantasma"} icono="filtro" aria-expanded={mas} onClick={() => setMas((m) => !m)}>
          Más filtros{secundarios ? ` (${secundarios})` : ""}
        </Boton>
      </div>
      {hayFiltros && (
        <div className="filtros__grupo filtros__limpiar">
          <Boton variante="fantasma" icono="cerrar" onClick={limpiar}>
            Quitar filtros
          </Boton>
        </div>
      )}
      {mas && (
        <div className="filtros__mas">
          <div className="filtros__grupo">
            <span className="ui-campo__etiqueta">Turno</span>
            <Segmentos<Turno | "todos">
              etiqueta="Turno"
              valor={estado.turno}
              onCambio={(v) => cambiar({ turno: v })}
              opciones={[{ valor: "todos", texto: "Todos" }, ...(Object.keys(TURNOS) as Turno[]).map((t) => ({ valor: t, texto: TURNOS[t].etiqueta }))]}
            />
          </div>
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Unidad vecinal</span>
            <select className="ui-entrada" value={String(estado.uv)} onChange={(e) => cambiar({ uv: e.target.value === "todas" ? "todas" : Number(e.target.value) })}>
              <option value="todas">Todas</option>
              {UNIDADES_VECINALES.features.map((f) => (
                <option key={f.properties.uv} value={f.properties.uv}>
                  {f.properties.nombre} · {f.properties.barrio}
                </option>
              ))}
            </select>
          </label>
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Tipo de hecho</span>
            <select className="ui-entrada" aria-label="Tipo de hecho" value={String(estado.clave)} onChange={(e) => cambiar({ clave: e.target.value === "todas" ? "todas" : Number(e.target.value) })}>
              <option value="todas">Todos</option>
              {tiposPlanilla.length > 0 && (
                <optgroup label="Tipos de la planilla central">
                  {tiposPlanilla.map((c) => (
                    <option key={c.numero} value={c.numero}>
                      {c.nombre}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Claves radiales">
                {[...CLAVES].sort((a, b) => a.numero - b.numero).map((c) => (
                  <option key={c.numero} value={c.numero}>
                    {c.numero} · {c.nombre}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Móvil</span>
            <select className="ui-entrada" aria-label="Móvil" value={estado.movil} onChange={(e) => cambiar({ movil: e.target.value })}>
              <option value="todos">Todos los móviles</option>
              {nombresMoviles.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div className="filtros__grupo">
            <span className="ui-campo__etiqueta">Origen</span>
            <Segmentos<Estado["origen"]>
              etiqueta="Origen"
              valor={estado.origen}
              onCambio={(v) => cambiar({ origen: v })}
              opciones={[
                { valor: "todos", texto: "Todos" },
                { valor: "central", texto: "Central" },
                { valor: "terreno", texto: "Terreno" },
                { valor: "planilla", texto: "Planilla central" },
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}

const HORAS = Array.from({ length: 24 }, (_, h) => h);
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** Rango horario: las 24 horas, un turno o franja, o desde–hasta a elección (puede cruzar la medianoche). */
function SelectorHorario({ valor, onCambio }: { valor: RangoHoras | null; onCambio: (r: RangoHoras | null) => void }) {
  const predef = valor ? RANGOS_HORARIOS.find((x) => x.rango.desde === valor.desde && x.rango.hasta === valor.hasta) : null;
  const [propio, setPropio] = useState(!!valor && !predef);
  const enPropio = !!valor && (propio || !predef);
  const opcion = !valor ? "todo" : enPropio ? "propio" : predef!.id;
  return (
    <div className="filtros__grupo filtros__horario">
      <label className="ui-campo__etiqueta" htmlFor="filtro-horario">Rango horario</label>
      <div className="filtros__horario-fila">
        <select
          id="filtro-horario"
          className="ui-entrada"
          value={opcion}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "todo") {
              setPropio(false);
              onCambio(null);
            } else if (v === "propio") {
              setPropio(true);
              onCambio(valor ?? { desde: 20, hasta: 2 });
            } else {
              setPropio(false);
              onCambio(RANGOS_HORARIOS.find((x) => x.id === v)?.rango ?? null);
            }
          }}
        >
          <option value="todo">Las 24 horas</option>
          {RANGOS_HORARIOS.map((x) => (
            <option key={x.id} value={x.id}>{x.texto}</option>
          ))}
          <option value="propio">Elegir horas…</option>
        </select>
        {enPropio && valor && (
          <>
            <select className="ui-entrada" aria-label="Desde la hora" value={valor.desde} onChange={(e) => onCambio({ ...valor, desde: Number(e.target.value) })}>
              {HORAS.map((h) => (
                <option key={h} value={h}>{hh(h)}</option>
              ))}
            </select>
            <span className="texto-2">a</span>
            <select className="ui-entrada" aria-label="Hasta la hora" value={valor.hasta} onChange={(e) => onCambio({ ...valor, hasta: Number(e.target.value) })}>
              {[...HORAS.slice(1), 24].map((h) => (
                <option key={h} value={h}>{hh(h)}</option>
              ))}
            </select>
          </>
        )}
      </div>
      {valor && valor.hasta <= valor.desde && valor.hasta !== 24 && <span className="pequeno texto-3">Cruza la medianoche</span>}
    </div>
  );
}

/**
 * Cuando el periodo elegido no tiene datos: dice cuál es el último registro y ofrece ver ese mes.
 * (Por ejemplo, la planilla central llega hasta el día en que se importó.)
 */
export function SinDatosPeriodo({ texto = "registros" }: { texto?: string }) {
  const { procedimientos, reportes } = useDatos();
  const { cambiar } = useFiltros();
  const ultimo = useMemo(() => {
    let max = 0;
    for (const p of procedimientos) max = Math.max(max, Date.parse(p.creadoEn) || 0);
    for (const r of reportes) max = Math.max(max, Date.parse(r.creadoEn) || 0);
    return max || null;
  }, [procedimientos, reportes]);
  if (!ultimo) return <>Amplía el periodo o quita algún filtro.</>;
  const d = new Date(ultimo);
  const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  return (
    <>
      El último de los {texto} es del {d.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" })}.{" "}
      <Boton variante="secundario" onClick={() => cambiar({ mes })}>
        Ver {nombreMes(mes)}
      </Boton>{" "}
      <Boton variante="fantasma" onClick={() => cambiar({ periodo: 365 })}>
        Ver el último año
      </Boton>
    </>
  );
}
