import { ATENDIDO_POR, bonito, CATEGORIAS_PLANILLA, ESTADOS_PLANILLA, LUGARES_PLANILLA, RESOLUCIONES, TIPOS_INGRESO, tiposDeIngreso, type Clasificacion, type EstadoPlanilla } from "@plataforma/datos";

/**
 * Campos de la «Planilla de transcripción»: tipo de ingreso → tipo de reporte, tipo de procedimiento (por categoría),
 * lugar, estado y datos del vecino. Los mismos campos se usan en la Central, en la app del patrullero y se exportan tal cual.
 */
export function CamposPlanilla({
  valor,
  onCambio,
  id = "pl",
  conEstado = false,
  conVecino = false,
  compacto = false,
}: {
  valor: Clasificacion;
  onCambio: (c: Clasificacion) => void;
  id?: string;
  /** Estado del caso (solucionado, pendiente, transferido), a quién y resolución. */
  conEstado?: boolean;
  /** Nombre, RUN y teléfono del vecino (dato reservado). */
  conVecino?: boolean;
  /** Una columna (app del patrullero). */
  compacto?: boolean;
}) {
  const cambiar = (c: Partial<Clasificacion>) => onCambio({ ...valor, ...c });
  const tipos = tiposDeIngreso(valor.tipoIngreso);
  return (
    <div className={`campos-planilla${compacto ? " campos-planilla--compacto" : ""}`}>
      <label className="ui-campo" htmlFor={`${id}-ingreso`}>
        <span className="ui-campo__etiqueta">Tipo de ingreso</span>
        <select
          id={`${id}-ingreso`}
          className="ui-entrada"
          value={valor.tipoIngreso ?? ""}
          onChange={(e) => {
            const nuevo = e.target.value || undefined;
            const siguen = tiposDeIngreso(nuevo);
            cambiar({ tipoIngreso: nuevo, tipoReporte: valor.tipoReporte && siguen.includes(valor.tipoReporte) ? valor.tipoReporte : siguen.length === 1 ? siguen[0] : undefined });
          }}
        >
          <option value="">Sin indicar</option>
          {TIPOS_INGRESO.map((t) => (
            <option key={t.codigo} value={t.codigo}>
              {t.nombre}
            </option>
          ))}
        </select>
      </label>
      <label className="ui-campo" htmlFor={`${id}-reporte`}>
        <span className="ui-campo__etiqueta">Tipo de reporte</span>
        <select id={`${id}-reporte`} className="ui-entrada" value={valor.tipoReporte ?? ""} disabled={!tipos.length} onChange={(e) => cambiar({ tipoReporte: e.target.value || undefined })}>
          <option value="">{tipos.length ? "Sin indicar" : "Elige primero el tipo de ingreso"}</option>
          {tipos.map((t) => (
            <option key={t} value={t}>
              {bonito(t)}
            </option>
          ))}
        </select>
      </label>
      <label className="ui-campo campos-planilla__ancho" htmlFor={`${id}-proc`}>
        <span className="ui-campo__etiqueta">Tipo de procedimiento</span>
        <select id={`${id}-proc`} className="ui-entrada" value={valor.tipoProcedimiento ?? ""} onChange={(e) => cambiar({ tipoProcedimiento: e.target.value || undefined })}>
          <option value="">Sin indicar</option>
          {CATEGORIAS_PLANILLA.map((c) => (
            <optgroup key={c.nombre} label={bonito(c.nombre)}>
              {c.subgrupos.map((s) => (
                <option key={s} value={s}>
                  {bonito(s)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="ui-campo" htmlFor={`${id}-lugar`}>
        <span className="ui-campo__etiqueta">Lugar</span>
        <select id={`${id}-lugar`} className="ui-entrada" value={valor.lugar ?? ""} onChange={(e) => cambiar({ lugar: e.target.value || undefined })}>
          <option value="">Sin indicar</option>
          {LUGARES_PLANILLA.map((l) => (
            <option key={l} value={l}>
              {bonito(l)}
            </option>
          ))}
        </select>
      </label>
      {conEstado && (
        <>
          <label className="ui-campo" htmlFor={`${id}-estado`}>
            <span className="ui-campo__etiqueta">Estado</span>
            <select id={`${id}-estado`} className="ui-entrada" value={valor.estado ?? ""} onChange={(e) => cambiar({ estado: (e.target.value || undefined) as EstadoPlanilla | undefined, transferidoA: e.target.value === "TRANSFERIDO" ? valor.transferidoA : undefined })}>
              <option value="">Sin indicar</option>
              {ESTADOS_PLANILLA.map((s) => (
                <option key={s} value={s}>
                  {bonito(s)}
                </option>
              ))}
            </select>
          </label>
          {valor.estado === "TRANSFERIDO" && (
            <label className="ui-campo" htmlFor={`${id}-transf`}>
              <span className="ui-campo__etiqueta">Transferido a</span>
              <select id={`${id}-transf`} className="ui-entrada" value={valor.transferidoA ?? ""} onChange={(e) => cambiar({ transferidoA: e.target.value || undefined })}>
                <option value="">Elige…</option>
                {ATENDIDO_POR.filter((a) => a !== "SEGURIDAD PÚBLICA").map((a) => (
                  <option key={a} value={a}>
                    {bonito(a)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="ui-campo" htmlFor={`${id}-res`}>
            <span className="ui-campo__etiqueta">Resolución</span>
            <select id={`${id}-res`} className="ui-entrada" value={valor.resolucion ?? ""} onChange={(e) => cambiar({ resolucion: e.target.value || undefined })}>
              <option value="">Sin indicar</option>
              {RESOLUCIONES.map((r) => (
                <option key={r} value={r}>
                  {bonito(r)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {conVecino && (
        <fieldset className="campos-planilla__vecino campos-planilla__ancho">
          <legend>
            Vecino que reporta <span className="pequeno texto-3">· dato reservado, opcional</span>
          </legend>
          <input className="ui-entrada" aria-label="Nombre del vecino" placeholder="Nombre" maxLength={80} value={valor.reportante?.nombre ?? ""} onChange={(e) => cambiar({ reportante: { ...valor.reportante, nombre: e.target.value } })} />
          <input className="ui-entrada" aria-label="RUN del vecino" placeholder="RUN (12.345.678-9)" maxLength={12} value={valor.reportante?.run ?? ""} onChange={(e) => cambiar({ reportante: { ...valor.reportante, run: e.target.value.replace(/[^\dkK.-]/g, "") } })} />
          <input className="ui-entrada" aria-label="Teléfono del vecino" type="tel" inputMode="tel" placeholder="Teléfono" maxLength={16} value={valor.reportante?.telefono ?? ""} onChange={(e) => cambiar({ reportante: { ...valor.reportante, telefono: e.target.value.replace(/[^\d +]/g, "") } })} />
        </fieldset>
      )}
    </div>
  );
}

/** Cuántos campos de la planilla tiene completos (para el resumen «3 de 5»). */
export function camposCompletos(c: Clasificacion | undefined, conEstado = false): { llenos: number; total: number } {
  const claves: (keyof Clasificacion)[] = ["tipoIngreso", "tipoReporte", "tipoProcedimiento", "lugar", ...(conEstado ? (["estado"] as const) : [])];
  return { llenos: claves.filter((k) => !!c?.[k]).length, total: claves.length };
}
