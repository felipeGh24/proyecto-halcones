import { useMemo } from "react";
import { COLOR_TONO_CALOR, RAMPA_CALOR } from "./Mapa";
import { bonito, tiposEnPuntos, type FiltroCalor, type PuntoPlanilla } from "@plataforma/datos";

/**
 * Filtros del mapa de calor de la Planilla central: periodo, tipo de hecho, horario, estado y «solo con novedad».
 * Se usa en el Mapa en vivo, en Histórico y calor y en el mapa de la Central.
 */
export function FiltrosCalor({ puntos, valor, onCambio, compacto, sinPeriodo }: { puntos: PuntoPlanilla[]; valor: FiltroCalor; onCambio: (v: FiltroCalor) => void; compacto?: boolean; sinPeriodo?: boolean }) {
  const tipos = useMemo(() => tiposEnPuntos(puntos), [puntos]);
  const cambiar = (c: Partial<FiltroCalor>) => onCambio({ ...valor, ...c });
  return (
    <div className={`filtros-calor${compacto ? " filtros-calor--compacto" : ""}`} role="group" aria-label="Filtros del mapa de calor">
      {!sinPeriodo && (
      <label>
        <span className="ui-campo__etiqueta">Periodo</span>
        <select className="ui-entrada" value={valor.dias} onChange={(e) => cambiar({ dias: Number(e.target.value) })}>
          <option value={7}>Últimos 7 días</option>
          <option value={30}>Últimos 30 días</option>
          <option value={90}>Últimos 3 meses</option>
          <option value={182}>Últimos 6 meses</option>
          <option value={365}>Último año</option>
        </select>
      </label>
      )}
      <label>
        <span className="ui-campo__etiqueta">Tipo de hecho</span>
        <select className="ui-entrada" value={valor.tipo} onChange={(e) => cambiar({ tipo: e.target.value, ...(e.target.value !== "todos" ? { soloNovedad: true } : {}) })}>
          <option value="todos">Todos</option>
          {tipos.map((t) => (
            <option key={t.tipo} value={t.tipo}>
              {bonito(t.tipo)} ({t.n})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="ui-campo__etiqueta">Horario</span>
        <select className="ui-entrada" value={valor.rango} onChange={(e) => cambiar({ rango: e.target.value as FiltroCalor["rango"] })}>
          <option value="todos">Todo el día</option>
          <option value="MADRUGADA">Madrugada (0–6 h)</option>
          <option value="MAÑANA">Mañana (6–12 h)</option>
          <option value="TARDE">Tarde (12–20 h)</option>
          <option value="NOCHE">Noche (20–24 h)</option>
        </select>
      </label>
      <label>
        <span className="ui-campo__etiqueta">Estado</span>
        <select className="ui-entrada" value={valor.estado} onChange={(e) => cambiar({ estado: e.target.value })}>
          <option value="todos">Todos</option>
          <option value="SOLUCIONADO">Solucionado</option>
          <option value="PENDIENTE">Pendiente</option>
          <option value="TRANSFERIDO">Transferido</option>
        </select>
      </label>
      <label>
        <span className="ui-campo__etiqueta">Tamaño de las zonas</span>
        <select className="ui-entrada" value={valor.radio ?? "normal"} onChange={(e) => cambiar({ radio: e.target.value as FiltroCalor["radio"] })}>
          <option value="amplio">Amplias (sectores)</option>
          <option value="normal">Normal</option>
          <option value="detalle">Detalle (cuadra a cuadra)</option>
        </select>
      </label>
      <label className="filtros-calor__check">
        <input type="checkbox" checked={valor.gravedad ?? true} onChange={(e) => cambiar({ gravedad: e.target.checked })} />
        <span>Los hechos graves pesan más</span>
      </label>
      <label className="filtros-calor__check">
        <input type="checkbox" checked={valor.soloNovedad} onChange={(e) => cambiar({ soloNovedad: e.target.checked })} />
        <span>Solo hechos con novedad</span>
      </label>
      <label className="filtros-calor__check">
        <input type="checkbox" checked={valor.puntos} onChange={(e) => cambiar({ puntos: e.target.checked })} />
        <span>Ver cada registro como punto (al acercar)</span>
      </label>
      <LeyendaCalor gravedad={valor.gravedad ?? true} />
    </div>
  );
}

/** Escala de las zonas de calor: de menos (azul) a más (rojo) registros. */
export function LeyendaCalor({ gravedad = false }: { gravedad?: boolean }) {
  return (
    <div className="leyenda-calor" aria-label="Zonas de calor: de azul (menos registros) a rojo (más registros)">
      <span className="leyenda-calor__barra" style={{ background: `linear-gradient(90deg, ${RAMPA_CALOR.join(", ")})` }} aria-hidden />
      <span className="leyenda-calor__textos pequeno texto-3">
        <span>Menos</span>
        <span>{gravedad ? "Más registros y más graves" : "Más registros"}</span>
      </span>
      <span className="leyenda-calor__tonos pequeno texto-3" aria-label="Color de cada punto según gravedad">
        {(["critica", "alta", "media", "baja", "sin"] as const).map((t) => (
          <span key={t}>
            <i style={{ background: COLOR_TONO_CALOR[t] }} aria-hidden />
            {{ critica: "Crítico", alta: "Alto", media: "Medio", baja: "Bajo", sin: "Sin novedad" }[t]}
          </span>
        ))}
      </span>
    </div>
  );
}
