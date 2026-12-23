import { useEffect, useMemo, useState } from "react";
import { cargarPuntosPlanilla, etiquetaPunto, filtrarCalor, FILTRO_CALOR_INICIAL, MODO_SERVIDOR, numero, puntosPlanillaDe, useDatos, type FiltroCalor, type PuntoPlanilla } from "@plataforma/datos";
import { FiltrosCalor } from "@plataforma/mapa";

/**
 * Mapa de calor de la Planilla central sobre el mapa de la Central: dónde han pasado los hechos (por tipo, horario y periodo).
 * Se carga solo al encenderlo. Devuelve los puntos para el mapa y el control.
 */
export function useCalorPlanilla() {
  const { reportes } = useDatos();
  const [activo, setActivo] = useState(false);
  const [filtro, setFiltro] = useState<FiltroCalor>({ ...FILTRO_CALOR_INICIAL, dias: 90 });
  const [delServidor, setDelServidor] = useState<PuntoPlanilla[] | null>(null);
  useEffect(() => {
    if (!activo || !MODO_SERVIDOR || delServidor) return;
    cargarPuntosPlanilla().then(setDelServidor).catch(() => setDelServidor([]));
  }, [activo, delServidor]);
  const todos = useMemo(() => (activo ? (MODO_SERVIDOR ? (delServidor ?? []) : puntosPlanillaDe(reportes)) : []), [activo, delServidor, reportes]);
  const puntos = useMemo(() => filtrarCalor(todos, filtro).map((p) => ({ ubicacion: p.ubicacion, etiqueta: etiquetaPunto(p) })), [todos, filtro]);
  const [abierto, setAbierto] = useState(false);

  const control = (
    <div className="calor-central">
      <button
        type="button"
        className={`calor-central__boton${activo ? " calor-central__boton--activo" : ""}`}
        aria-pressed={activo}
        onClick={() => {
          setActivo(!activo);
          setAbierto(!activo);
        }}
      >
        Calor de hechos
      </button>
      {activo && (
        <button type="button" className="calor-central__boton" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
          Filtros
        </button>
      )}
      {activo && abierto && (
        <div className="calor-central__panel" role="dialog" aria-label="Filtros del mapa de calor">
          <span className="pequeno texto-2">{MODO_SERVIDOR && delServidor === null ? "Cargando la planilla…" : `${numero(puntos.length)} hechos en el mapa (planilla central)`}</span>
          <FiltrosCalor puntos={todos} valor={filtro} onCambio={setFiltro} compacto />
        </div>
      )}
    </div>
  );
  return { activo, puntos, verPuntos: filtro.puntos, control };
}
