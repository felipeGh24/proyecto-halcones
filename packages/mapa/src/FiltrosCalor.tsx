import { useMemo } from "react";
import { COLOR_TONO_CALOR, RAMPA_CALOR } from "./Mapa";
import { bonito, tiposEnPuntos, type FiltroCalor, type PuntoPlanilla } from "@plataforma/datos";

/**
 * Filtros del mapa de calor de la Planilla central: periodo, tipo de hecho, horario, estado y «solo con novedad».
 * Se usa en el Mapa en vivo, en Histórico y calor y en el mapa de la Central.
 */
export function FiltrosCalor({ puntos, valor, onCambio, compacto, sinPeriodo }: { puntos: PuntoPlanilla[]; valor: FiltroCalor; onCambio: (v: FiltroCalor) => void; compacto?: boolean; sinPeriodo?: boolean }) {
  const tipos = useMemo(() => tiposEnPuntos(puntos), [puntos]);
  const otros = useMemo(() => {
    const barrios = new Map<string, number>();
    const uvs = new Map<number, number>();
    const reportes = new Map<string, number>();
    for (const p of puntos) {
      if (p.barrio) barrios.set(p.barrio, (barrios.get(p.barrio) ?? 0) + 1);
      if (p.uv != null) uvs.set(p.uv, (uvs.get(p.uv) ?? 0) + 1);
      if (p.tipoReporte) reportes.set(p.tipoReporte.toUpperCase(), (reportes.get(p.tipoReporte.toUpperCase()) ?? 0) + 1);
    }
    return {
      barrios: [...barrios.keys()].sort(),
      uvs: [...uvs.keys()].sort((a, b) => a - b),
      reportes: [...reportes.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [puntos]);
  const activos = [valor.tipo !== "todos", valor.rango !== "todos", valor.estado !== "todos", !!valor.barrio && valor.barrio !== "todos", valor.uv != null, !!valor.tipoReporte && valor.tipoReporte !== "todos"].filter(Boolean).length;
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
      {otros.reportes.length > 0 && (
        <label>
          <span className="ui-campo__etiqueta">Tipo de reporte</span>
          <select className="ui-entrada" value={valor.tipoReporte ?? "todos"} onChange={(e) => cambiar({ tipoReporte: e.target.value })}>
            <option value="todos">Todos</option>
            {otros.reportes.map(([t, n]) => (
              <option key={t} value={t}>
                {bonito(t)} ({n})
              </option>
            ))}
          </select>
        </label>
      )}
      {otros.barrios.length > 0 && (
        <label>
          <span className="ui-campo__etiqueta">Barrio</span>
          <select className="ui-entrada" value={valor.barrio ?? "todos"} onChange={(e) => cambiar({ barrio: e.target.value, uv: null })}>
            <option value="todos">Todos</option>
            {otros.barrios.map((b) => (
              <option key={b} value={b}>
                {b.replace(/^Barrio /, "").replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </label>
      )}
      {otros.uvs.length > 0 && (
        <label>
          <span className="ui-campo__etiqueta">Unidad vecinal</span>
          <select className="ui-entrada" value={valor.uv ?? ""} onChange={(e) => cambiar({ uv: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Todas</option>
            {otros.uvs.map((u) => (
              <option key={u} value={u}>
                UV {u}
              </option>
            ))}
          </select>
        </label>
      )}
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
      {activos > 0 && (
        <button type="button" className="filtros-calor__limpiar" onClick={() => cambiar({ tipo: "todos", rango: "todos", estado: "todos", barrio: "todos", uv: null, tipoReporte: "todos" })}>
          Quitar {activos} {activos === 1 ? "filtro" : "filtros"}
        </button>
      )}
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
