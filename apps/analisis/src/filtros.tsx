import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { CLAVES, filtrar, TURNOS, UNIDADES_VECINALES, useDatos, type Filtros, type Movil, type Procedimiento, type Semaforo, type Turno } from "@plataforma/datos";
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

interface Estado {
  periodo: Periodo;
  semaforo: Semaforo | "todos";
  turno: Turno | "todos";
  uv: number | "todas";
  /** Tipo de hecho (número de clave). */
  clave: number | "todas";
  /** Nombre del móvil que atendió. */
  movil: string | "todos";
  /** Quién inició el procedimiento: la Central o un patrullero en terreno. */
  origen: "todos" | "central" | "terreno";
}

const INICIAL: Estado = { periodo: 30, semaforo: "todos", turno: "todos", uv: "todas", clave: "todas", movil: "todos", origen: "todos" };

/** Filtros extra que no están en `filtrar` de datos: clave, móvil y origen. */
function filtrarExtra(ps: Procedimiento[], e: Estado, moviles: Movil[]): Procedimiento[] {
  if (e.clave === "todas" && e.movil === "todos" && e.origen === "todos") return ps;
  const nombre = new Map(moviles.map((m) => [m.id, m.nombre]));
  return ps.filter((p) => {
    if (e.clave !== "todas" && p.claveNumero !== e.clave) return false;
    if (e.origen !== "todos" && (p.origen === "terreno" ? "terreno" : "central") !== e.origen) return false;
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
}

const Contexto = createContext<Ctx | null>(null);

/** Los filtros son comunes a todas las pantallas de Análisis y afectan a todos los gráficos a la vez. */
export function ProveedorFiltros({ children }: { children: ReactNode }) {
  const { procedimientos, moviles } = useDatos();
  const [estado, setEstado] = useState<Estado>(INICIAL);
  const valor = useMemo(() => {
    const hasta = Date.now() + 1;
    const largo = estado.periodo * 86400000;
    const base = { semaforo: estado.semaforo, turno: estado.turno, unidadVecinal: estado.uv };
    const filtros: Filtros = { desde: hasta - largo, hasta, ...base };
    return {
      estado,
      cambiar: (c: Partial<Estado>) => setEstado((e) => ({ ...e, ...c })),
      limpiar: () => setEstado((e) => ({ ...INICIAL, periodo: e.periodo })),
      filtros,
      actual: filtrarExtra(filtrar(procedimientos, filtros), estado, moviles),
      anterior: filtrarExtra(filtrar(procedimientos, { desde: hasta - 2 * largo, hasta: hasta - largo, ...base }), estado, moviles),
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
  const { moviles } = useDatos();
  const hayFiltros = estado.semaforo !== "todos" || estado.turno !== "todos" || estado.uv !== "todas" || estado.clave !== "todas" || estado.movil !== "todos" || estado.origen !== "todos";
  const secundarios = [estado.turno !== "todos", estado.uv !== "todas", estado.clave !== "todas", estado.movil !== "todos", estado.origen !== "todos"].filter(Boolean).length;
  const [mas, setMas] = useState(secundarios > 0);
  const nombresMoviles = [...new Set(moviles.map((m) => m.nombre))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  return (
    <div className="filtros ui-tarjeta no-imprimir" role="search" aria-label="Filtros del análisis">
      <div className="filtros__grupo">
        <span className="ui-campo__etiqueta">Periodo</span>
        <Segmentos<string>
          etiqueta="Periodo"
          valor={String(estado.periodo)}
          onCambio={(v) => cambiar({ periodo: Number(v) as Periodo })}
          opciones={PERIODOS.map((p) => ({ valor: String(p.valor), texto: p.texto }))}
        />
      </div>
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
              <option value="todas">Todas las claves</option>
              {[...CLAVES].sort((a, b) => a.numero - b.numero).map((c) => (
                <option key={c.numero} value={c.numero}>
                  {c.numero} · {c.nombre}
                </option>
              ))}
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
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}
