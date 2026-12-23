import { useMemo, useState } from "react";
import { duracion, fecha, lugaresReincidentes, MINIMO_CONFIABLE, numero, porcentaje, puede, respuestaPorSector, TURNOS, type FilaRespuesta, type LugarReincidente } from "@plataforma/datos";
import { Boton, Indicador, Insignia, Tarjeta, useUsuario, Vacio } from "@plataforma/ui";
import { BarraFiltros, textoRango, useFiltros } from "./filtros";
import { MarcoAnalisis } from "./MarcoAnalisis";

function exportar(lugares: LugarReincidente[]) {
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const cab = ["Lugar", "Tipo", "Procedimientos", "Últimos 30 días", "Días distintos", "Prioridad roja", "Claves principales", "Turno con más casos", "UV", "Barrio", "Primero", "Último"];
  const filas = lugares.map((l) =>
    [l.etiqueta, l.exacta ? "Dirección" : "Cuadra", l.n, l.recientes, l.diasDistintos, l.rojos, l.claves.map((c) => `${c.numero} ${c.nombre} (${c.n})`).join(", "), TURNOS[l.turno].horario, l.unidadVecinal ?? "", l.barrio ?? "", fecha(l.primera), fecha(l.ultima)]
      .map((x) => esc(String(x)))
      .join(";"),
  );
  const blob = new Blob(["\ufeff" + [cab.join(";"), ...filas].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `lugares-reincidentes-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Celda de minutos coloreada contra la meta de prioridad alta (5 min) y media (15 min). */
function Minutos({ v, aviso, malo }: { v: number | null; aviso: number; malo: number }) {
  if (v == null) return <span className="texto-3">—</span>;
  const tono = v >= malo ? "tiempo-malo" : v >= aviso ? "tiempo-aviso" : "";
  return <span className={tono}>{duracion(v)}</span>;
}

function TablaRespuesta({ filas, comuna }: { filas: FilaRespuesta[]; comuna: FilaRespuesta }) {
  return (
    <div className="tabla-uv">
      <table className="ui-tabla">
        <thead>
          <tr>
            <th />
            <th className="num">Proced.</th>
            <th className="num" title="De la llamada al despacho (mediana)">Despacho</th>
            <th className="num" title="Del despacho a que el patrullero acepta (mediana)">Aceptación</th>
            <th className="num" title="De la llamada a «en el lugar» (mediana)">Llegada</th>
            <th className="num" title="Llegadas dentro de la meta de su clave">En meta</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave}>
              <td>
                <b>{f.nombre}</b>
                {f.n < MINIMO_CONFIABLE && f.clave !== "comuna" && <span className="pequeno texto-3"> · pocos casos</span>}
              </td>
              <td className="num">{numero(f.n)}</td>
              <td className="num"><Minutos v={f.despacho} aviso={2} malo={4} /></td>
              <td className="num"><Minutos v={f.aceptacion} aviso={2} malo={3} /></td>
              <td className="num"><Minutos v={f.llegada} aviso={(comuna.llegada ?? 10) * 1.2} malo={(comuna.llegada ?? 10) * 1.5} /></td>
              <td className="num">
                {f.cumplimiento == null ? (
                  <span className="texto-3">—</span>
                ) : (
                  <Insignia tono={f.cumplimiento >= 0.8 ? "ok" : f.cumplimiento >= 0.6 ? "alerta" : "peligro"}>{porcentaje(f.cumplimiento)}</Insignia>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Reincidencia y respuesta: los lugares que se repiten (para prevención y trabajo con el vecino)
 * y qué tan rápido llega la respuesta en cada sector y turno (para cobertura).
 */
export function Reincidencia() {
  const usuario = useUsuario();
  const { actual, filtros, estado } = useFiltros();
  const [minimo, setMinimo] = useState(3);
  const [verTodos, setVerTodos] = useState(false);
  const lugares = useMemo(() => lugaresReincidentes(actual, { minimo, hasta: filtros.hasta }), [actual, minimo, filtros.hasta]);
  const respuesta = useMemo(() => respuestaPorSector(actual), [actual]);
  const notaSinTiempos = actual.some((p) => p.origen === "planilla")
    ? "Los registros de la planilla central no traen hora de despacho ni de llegada; los tiempos aparecen con los procedimientos que la Central gestiona en la plataforma."
    : "Aparecen cuando los procedimientos se despachan y la unidad marca su llegada.";
  const exactas = lugares.some((l) => l.exacta);
  const enLugares = lugares.reduce((s, l) => s + l.n, 0);
  const lento = respuesta.porSector.find((f) => f.n >= MINIMO_CONFIABLE && f.llegada != null);
  const visibles = verTodos ? lugares : lugares.slice(0, 15);

  return (
    <MarcoAnalisis titulo="Reincidencia y respuesta" subtitulo={`${textoRango(estado)} · lugares que se repiten y tiempos de llegada por sector`}>
      <div className="analisis">
        <BarraFiltros />

        <div className="ui-tarjeta kpis">
          <Indicador etiqueta="Lugares reincidentes" valor={numero(lugares.length)} detalle={`con ${minimo} o más procedimientos`} icono="pin" alerta={lugares.length > 0} />
          <Indicador etiqueta="Procedimientos en esos lugares" valor={numero(enLugares)} detalle={actual.length ? `${porcentaje(enLugares / actual.length)} del periodo` : undefined} icono="lista" />
          <Indicador etiqueta="Llegada · comuna" valor={duracion(respuesta.comuna.llegada)} detalle="mediana, de la llamada a «en el lugar»" icono="reloj" />
          <Indicador
            etiqueta="Llegadas en meta"
            valor={respuesta.comuna.cumplimiento == null ? "—" : porcentaje(respuesta.comuna.cumplimiento)}
            detalle="según la prioridad de cada clave"
            icono="check"
            alerta={(respuesta.comuna.cumplimiento ?? 1) < 0.7}
          />
        </div>

        {lugares.length > 0 && (
          <div className="destacadas">
            {lugares.slice(0, 3).map((l) => (
              <div key={l.clave} className={`ui-tarjeta destacada${l.rojos > 0 ? " destacada--alerta" : ""}`}>
                <span className="pequeno texto-3">{l.exacta ? "Dirección" : "Cuadra"} con {l.n} procedimientos · {l.diasDistintos} días distintos</span>
                <strong>{l.etiqueta}</strong>
                <span className="pequeno texto-2">
                  {l.claves.map((c) => `${c.nombre} (${c.n})`).join(", ")} · más casos en turno {TURNOS[l.turno].horario}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="analisis__grilla">
          <Tarjeta
            titulo="Lugares reincidentes"
            subtitulo={
              exactas || !lugares.length
                ? "Domicilios y esquinas que se repiten. Útil para visitas preventivas, derivaciones y trabajo con la junta de vecinos."
                : "Con datos anonimizados se agrupa por cuadra (unos 100 m), sin la dirección exacta."
            }
            className="ancho-2"
            sinRelleno
            acciones={
              <div className="informes__acciones">
                <label className="pequeno reincidencia__minimo">
                  Desde
                  <select className="ui-entrada" value={minimo} onChange={(e) => setMinimo(Number(e.target.value))}>
                    {[2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} procedimientos
                      </option>
                    ))}
                  </select>
                </label>
                <Boton icono="descargar" disabled={!puede(usuario.rol, "exportar") || !lugares.length} onClick={() => exportar(lugares)}>
                  Planilla Excel
                </Boton>
              </div>
            }
          >
            {lugares.length === 0 ? (
              <Vacio icono="pin" titulo="Ningún lugar se repite en este periodo">
                Prueba con un periodo más largo o baja el mínimo a 2 procedimientos.
              </Vacio>
            ) : (
              <div className="tabla-uv">
                <table className="ui-tabla">
                  <thead>
                    <tr>
                      <th>Lugar</th>
                      <th className="num">Proced.</th>
                      <th className="num" title="En los últimos 30 días del periodo">Últ. 30 días</th>
                      <th className="num" title="Prioridad crítica o alta">Rojos</th>
                      <th>Claves principales</th>
                      <th>Turno</th>
                      <th>Último</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((l) => (
                      <tr key={l.clave}>
                        <td>
                          <b>{l.etiqueta}</b>
                          <div className="pequeno texto-3">
                            {[l.barrio && `Barrio ${l.barrio.replace(/^Barrio\s+/i, "")}`, l.unidadVecinal != null && `UV ${String(l.unidadVecinal).padStart(2, "0")}`].filter(Boolean).join(" · ")}
                            {l.ubicacion && (
                              <>
                                {" · "}
                                <a href={`https://www.google.com/maps?q=${l.ubicacion.lat.toFixed(5)},${l.ubicacion.lng.toFixed(5)}`} target="_blank" rel="noreferrer">
                                  Ver en el mapa
                                </a>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="num">
                          <b>{l.n}</b>
                        </td>
                        <td className="num">{l.recientes || "—"}</td>
                        <td className="num">{l.rojos ? <Insignia tono="peligro">{l.rojos}</Insignia> : "—"}</td>
                        <td className="pequeno">{l.claves.map((c) => `${c.nombre} (${c.n})`).join(", ")}</td>
                        <td className="pequeno">{TURNOS[l.turno].horario}</td>
                        <td className="pequeno">{fecha(l.ultima)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {lugares.length > 15 && (
                  <div className="reincidencia__mas">
                    <Boton variante="fantasma" onClick={() => setVerTodos((v) => !v)}>
                      {verTodos ? "Ver solo los 15 primeros" : `Ver los ${lugares.length} lugares`}
                    </Boton>
                  </div>
                )}
              </div>
            )}
          </Tarjeta>

          <Tarjeta
            titulo="Tiempos de respuesta por sector"
            subtitulo={`Del más lento al más rápido; los sectores con menos de ${MINIMO_CONFIABLE} casos van al final.${lento ? ` Más lento: ${lento.nombre}, llegada en ${duracion(lento.llegada)}.` : ""}`}
            className="ancho-2"
            sinRelleno
          >
            {respuesta.comuna.n === 0 ? <Vacio icono="reloj" titulo="Sin procedimientos despachados en el periodo">
                {notaSinTiempos}
              </Vacio> : <TablaRespuesta filas={respuesta.porSector} comuna={respuesta.comuna} />}
          </Tarjeta>

          <Tarjeta titulo="Tiempos de respuesta por turno" subtitulo="Para ver si algún turno necesita más unidades o mejor cobertura." className="ancho-2" sinRelleno>
            {respuesta.comuna.n === 0 ? <Vacio icono="reloj" titulo="Sin tiempos de llegada en el periodo">
                {notaSinTiempos}
              </Vacio> : <TablaRespuesta filas={[...respuesta.porTurno, respuesta.comuna]} comuna={respuesta.comuna} />}
          </Tarjeta>
        </div>
      </div>
    </MarcoAnalisis>
  );
}
