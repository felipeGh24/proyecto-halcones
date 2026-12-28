import { useEffect, useMemo, useState } from "react";
import {
  cargarPuntosPlanilla,
  calorDe,
  calorDeProcedimientos,
  cargarFicha,
  puntosDeProcedimientos,
  filtrar,
  filtrarCalor,
  FILTRO_CALOR_INICIAL,
  type FiltroCalor,
  MODO_SERVIDOR,
  numero,
  puntosPlanillaDe,
  ranking,
  rolesDe,
  useDatos,
  type PuntoPlanilla,
  type Semaforo as TipoSemaforo,
} from "@plataforma/datos";
import { FiltrosCalor, Mapa, useFichaPunto, useReproduccion } from "@plataforma/mapa";
import { Segmentos, useUsuario } from "@plataforma/ui";
import { MarcoGeo } from "./MarcoGeo";

type Periodo = "7" | "30" | "90" | "365";

/**
 * Dónde se concentran los registros: mapa de calor y ranking por unidad vecinal.
 * Además de los procedimientos de la plataforma, el personal (no patrulleros) ve lo traído de la Planilla central,
 * que no tiene semáforo: se muestra solo con «Todos». Se puede elegir solo los hechos con novedad.
 */
export function Historico() {
  const { procedimientos, reportes } = useDatos();
  const usuario = useUsuario();
  const puedeArchivo = rolesDe(usuario).some((r) => r !== "patrullero");
  const [periodo, setPeriodo] = useState<Periodo>("30");
  const [semaforo, setSemaforo] = useState<TipoSemaforo | "todos">("todos");
  const [conPlanilla, setConPlanilla] = useState(true);
  const [filtroCalor, setFiltroCalor] = useState<FiltroCalor>(FILTRO_CALOR_INICIAL);
  const [delServidor, setDelServidor] = useState<PuntoPlanilla[] | null>(null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (!MODO_SERVIDOR || !puedeArchivo) return;
    let vigente = true;
    setCargando(true);
    cargarPuntosPlanilla()
      .then((p) => vigente && setDelServidor(p))
      .catch(() => vigente && setDelServidor([]))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [puedeArchivo, usuario.id]);

  const planilla = useMemo(() => (MODO_SERVIDOR ? (delServidor ?? []) : puntosPlanillaDe(reportes)), [delServidor, reportes]);
  const hasta = Date.now();
  const desde = hasta - Number(periodo) * 86400000;
  const lista = useMemo(() => filtrar(procedimientos, { desde, hasta: hasta + 1, semaforo }), [procedimientos, periodo, semaforo]); // eslint-disable-line react-hooks/exhaustive-deps
  const dePlanilla = useMemo(
    () => (conPlanilla && semaforo === "todos" ? filtrarCalor(planilla, { ...filtroCalor, dias: Number(periodo) }, hasta) : []),
    [planilla, conPlanilla, filtroCalor, semaforo, periodo], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Avance en el tiempo sobre todo lo del periodo (procedimientos + planilla).
  const todos = useMemo(() => [...puntosDeProcedimientos(lista), ...dePlanilla], [lista, dePlanilla]);
  const repro = useReproduccion(todos);
  const ficha = useFichaPunto((id) => cargarFicha(id, reportes, procedimientos));
  const calor = useMemo(
    () => (repro.activo ? calorDe(repro.visibles, filtroCalor.gravedad) : [...calorDeProcedimientos(lista, filtroCalor.gravedad), ...calorDe(dePlanilla, filtroCalor.gravedad)]),
    [repro.activo, repro.visibles, lista, dePlanilla, filtroCalor.gravedad],
  );
  const porUV = useMemo(() => [...lista.map((p) => ({ uv: p.unidadVecinal, barrio: p.barrio })), ...dePlanilla.map((p) => ({ uv: p.uv, barrio: p.barrio }))], [lista, dePlanilla]);
  const top = useMemo(() => ranking(porUV.filter((x) => x.uv != null), (x) => x.uv as number, 10), [porUV]);
  const max = top[0]?.n ?? 1;
  const barrioDe = (uv: number) => (porUV.find((p) => p.uv === uv)?.barrio ?? "").replace(/^Barrio /, "");
  const hayPlanilla = planilla.length > 0;

  return (
    <MarcoGeo
      titulo="Histórico y calor"
      subtitulo={`${numero(lista.length)} procedimientos${dePlanilla.length ? ` + ${numero(dePlanilla.length)} de la planilla central` : ""} en el periodo`}
    >
      <div className="geo geo--historico">
        <aside className="geo__panel ui-tarjeta">
          <div className="grupo">
            <span className="ui-campo__etiqueta">Periodo</span>
            <Segmentos<Periodo>
              etiqueta="Periodo"
              valor={periodo}
              onCambio={setPeriodo}
              opciones={[
                { valor: "7", texto: "7 días" },
                { valor: "30", texto: "30 días" },
                { valor: "90", texto: "90 días" },
                { valor: "365", texto: "1 año" },
              ]}
            />
          </div>
          <div className="grupo">
            <span className="ui-campo__etiqueta">Semáforo</span>
            <Segmentos<TipoSemaforo | "todos">
              etiqueta="Semáforo"
              valor={semaforo}
              onCambio={setSemaforo}
              opciones={[{ valor: "todos", texto: "Todos" }, { valor: "rojo", texto: "Rojo" }, { valor: "amarillo", texto: "Amarillo" }, { valor: "verde", texto: "Verde" }]}
            />
          </div>
          {(hayPlanilla || cargando) && (
            <div className="grupo">
              <label className="historico__planilla">
                <input type="checkbox" checked={conPlanilla} onChange={(e) => setConPlanilla(e.target.checked)} />
                <span>
                  Incluir la planilla central
                  <span className="texto-3 pequeno">
                    {" "}
                    · {cargando ? "cargando…" : `${numero(planilla.length)} registros`}
                    {semaforo !== "todos" ? " (no tienen semáforo)" : ""}
                  </span>
                </span>
              </label>
              {conPlanilla && <FiltrosCalor puntos={planilla} valor={filtroCalor} onCambio={setFiltroCalor} sinPeriodo />}
            </div>
          )}
          <div className="grupo">
            <span className="ui-campo__etiqueta">Unidades vecinales con más registros</span>
            <ol className="ranking">
              {top.map((r) => (
                <li key={r.clave}>
                  <span className="ranking__nombre">
                    UV {String(r.clave).padStart(2, "0")} <span className="texto-3 pequeno">{barrioDe(r.clave)}</span>
                  </span>
                  <span className="ranking__barra" aria-hidden>
                    <i style={{ width: `${(r.n / max) * 100}%` }} />
                  </span>
                  <span className="num">{numero(r.n)}</span>
                </li>
              ))}
            </ol>
          </div>
        </aside>
        <section className="geo__mapa ui-tarjeta">
          <Mapa
            calor={calor}
            radioCalor={filtroCalor.radio}
            puntosCalor={filtroCalor.puntos}
            onPuntoCalor={ficha.abrir}
            puntoCalorSeleccionado={ficha.id}
            etiquetas={{ barrios: true }}
            capas={{ calor: true, procedimientos: false, moviles: false, recorridos: false }}
          />
          {ficha.panel}
          <div className="historico__tiempo">{repro.control}</div>
        </section>
      </div>
    </MarcoGeo>
  );
}
