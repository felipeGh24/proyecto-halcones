import { useMemo, useState } from "react";
import { analizarFlota, duracion, fechaHora, numero, porcentaje, puede, useDatos, type FilaChecklist } from "@plataforma/datos";
import { Boton, Indicador, Insignia, Tarjeta, useUsuario, Vacio } from "@plataforma/ui";
import { BarrasHorizontales } from "./graficos";
import { BarraFiltros, textoRango, useFiltros } from "./filtros";
import { MarcoAnalisis } from "./MarcoAnalisis";

function exportarChecklists(filas: FilaChecklist[]) {
  const cab = ["Móvil", "PPU", "Patrullero", "Inicio", "Término", "Km inicial", "Km final", "Km recorridos", "Combustible inicio", "Combustible término", "Novedades al recibir", "Novedades al entregar", "Observaciones"];
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lineas = filas.map((f) =>
    [
      f.unidad,
      f.ppu ?? "",
      f.patrullero,
      fechaHora(f.iniciadoEn),
      fechaHora(f.cerradoEn),
      f.kmInicial ?? "",
      f.kmFinal ?? "",
      f.kmInicial != null && f.kmFinal != null ? f.kmFinal - f.kmInicial : "",
      f.combustibleInicial ?? "",
      f.combustibleFinal ?? "",
      f.novedadesInicio.join(" | "),
      f.novedadesTermino.join(" | "),
      f.observaciones,
    ]
      .map((x) => esc(String(x)))
      .join(";"),
  );
  const blob = new Blob(["﻿" + [cab.join(";"), ...lineas].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `checklist-moviles-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Flota: lo que declaran los patrulleros en el checklist de inicio y término de cada turno
 * (viene desde la app del patrullero en Halcones), más lo que hizo cada móvil.
 */
export function Flota() {
  const usuario = useUsuario();
  const { historialTurnos, procedimientos, moviles } = useDatos();
  const { filtros, estado } = useFiltros();
  const f = useMemo(() => analizarFlota(historialTurnos, procedimientos, moviles, filtros.desde, filtros.hasta), [historialTurnos, procedimientos, moviles, filtros.desde, filtros.hasta]);
  const [movil, setMovil] = useState<string>("todos");
  const filas = movil === "todos" ? f.filas : f.filas.filter((x) => x.unidad === movil);
  const conDatos = puede(usuario.rol, "ver_datos_personales");

  return (
    <MarcoAnalisis titulo="Flota" subtitulo={`${textoRango(estado, true)} · checklist y uso de cada móvil, desde la app del patrullero${estado.horas ? " (el rango horario no se aplica: se miran turnos completos)" : ""}`}>
      <div className="analisis">
        <BarraFiltros />
        {f.turnos === 0 ? (
          <div className="ui-tarjeta">
            <Vacio icono="auto" titulo="Sin turnos de móvil cerrados en este periodo">
              Cada vez que un patrullero cierra su turno, el checklist de inicio y de término llega aquí.
            </Vacio>
          </div>
        ) : (
          <>
            <div className="ui-tarjeta kpis">
              <Indicador etiqueta="Turnos en móvil" valor={numero(f.turnos)} detalle={`${numero(f.moviles.length)} móviles usados`} icono="auto" />
              <Indicador etiqueta="Km recorridos" valor={numero(f.km)} detalle={`${numero(Math.round(f.km / Math.max(1, f.turnos)))} km por turno`} icono="navegar" />
              <Indicador etiqueta="Horas en servicio" valor={numero(Math.round(f.horas))} icono="reloj" />
              <Indicador etiqueta="Turnos con novedad" valor={porcentaje(f.turnosConNovedad / f.turnos)} detalle={`${numero(f.turnosConNovedad)} de ${numero(f.turnos)} checklists`} icono="alerta" alerta={f.turnosConNovedad / f.turnos > 0.3} />
              <Indicador etiqueta="Fallas que se repiten" valor={numero(f.repetidas.length)} detalle="mismo ítem y móvil en 15 %+ de sus turnos" icono="check" alerta={f.repetidas.length > 0} />
            </div>

            {f.repetidas.length > 0 && (
              <div className="destacadas">
                {f.repetidas.slice(0, 3).map((r) => (
                  <div key={`${r.unidad}-${r.item}`} className="ui-tarjeta destacada destacada--alerta">
                    <span className="pequeno texto-3">Falla que se repite · revisar con mantención</span>
                    <strong>
                      {r.unidad} · {r.item}
                    </strong>
                    <span className="pequeno texto-2">Observado en {r.n} turnos del periodo.</span>
                  </div>
                ))}
              </div>
            )}

            <div className="analisis__grilla">
              <Tarjeta titulo="Estado por móvil" subtitulo="Ordenado por turnos con novedad. Toca un móvil para ver su historial." className="ancho-2" sinRelleno>
                <div className="tabla-uv">
                  <table className="ui-tabla flota-tabla">
                    <thead>
                      <tr>
                        <th>Móvil</th>
                        <th className="num">Turnos</th>
                        <th className="num">Km</th>
                        <th className="num">Proced.</th>
                        <th className="num">Llegada</th>
                        <th className="num">Con novedad</th>
                        <th>Fallas más frecuentes</th>
                        <th className="num">Cierres con poco combustible</th>
                      </tr>
                    </thead>
                    <tbody>
                      {f.moviles.map((m) => (
                        <tr key={m.unidad} className={movil === m.unidad ? "flota-tabla__activa" : ""} onClick={() => setMovil(movil === m.unidad ? "todos" : m.unidad)}>
                          <td>
                            <b>{m.unidad}</b>
                            {m.ppu && <span className="texto-3 pequeno"> · {m.ppu}</span>}
                          </td>
                          <td className="num">{m.turnos}</td>
                          <td className="num">{numero(m.km)}</td>
                          <td className="num">{m.procedimientos}</td>
                          <td className="num">{duracion(m.llegadaMediana)}</td>
                          <td className="num">
                            {m.turnosConNovedad > 0 ? <Insignia tono={m.turnosConNovedad / m.turnos > 0.4 ? "peligro" : "alerta"}>{m.turnosConNovedad}</Insignia> : <Insignia tono="ok">0</Insignia>}
                          </td>
                          <td className="pequeno">{m.fallas.slice(0, 3).map((x) => `${x.item} (${x.n})`).join(", ") || "—"}</td>
                          <td className="num">{m.cierresCombustibleBajo || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Tarjeta>
              <Tarjeta titulo="Ítems del checklist con más observaciones" subtitulo="Al recibir o al entregar el móvil">
                {f.porItem.length ? (
                  <BarrasHorizontales unidad="Turnos con observación" filas={f.porItem.slice(0, 10).map((i) => ({ etiqueta: i.item, detalle: i.moviles.length <= 3 ? `· ${i.moviles.join(", ")}` : `· ${i.moviles.length} móviles`, n: i.n }))} />
                ) : (
                  <Vacio icono="check" titulo="Sin observaciones en el periodo" />
                )}
              </Tarjeta>
              <Tarjeta
                titulo={movil === "todos" ? "Historial de checklists" : `Historial · ${movil}`}
                subtitulo="Lo que declaró el patrullero al recibir y al entregar el móvil"
                acciones={
                  <div className="informes__acciones">
                    {movil !== "todos" && (
                      <Boton variante="fantasma" onClick={() => setMovil("todos")}>
                        Ver todos
                      </Boton>
                    )}
                    <Boton icono="descargar" disabled={!puede(usuario.rol, "exportar")} onClick={() => exportarChecklists(filas)}>
                      Planilla Excel
                    </Boton>
                  </div>
                }
              >
                <ul className="flota-historial">
                  {filas.slice(0, 40).map((x) => (
                    <li key={x.id}>
                      <div className="flota-historial__cabeza">
                        <b>{x.unidad}</b>
                        <span className="texto-3 pequeno">
                          {fechaHora(x.iniciadoEn)} → {fechaHora(x.cerradoEn)}
                          {conDatos ? ` · ${x.patrullero}` : ""}
                        </span>
                      </div>
                      <div className="pequeno texto-2">
                        Km {x.kmInicial ?? "—"} → {x.kmFinal ?? "—"} · Combustible {x.combustibleInicial ?? "—"} → {x.combustibleFinal ?? "—"}
                      </div>
                      {x.novedadesInicio.length + x.novedadesTermino.length === 0 ? (
                        <span className="pequeno flota-ok">Sin novedades</span>
                      ) : (
                        <div className="pequeno">
                          {x.novedadesInicio.length > 0 && <div>Al recibir: {x.novedadesInicio.join(", ")}</div>}
                          {x.novedadesTermino.length > 0 && <div>Al entregar: {x.novedadesTermino.join(", ")}</div>}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {filas.length > 40 && <p className="pequeno texto-3">Se muestran los 40 más recientes; la planilla trae los {filas.length}.</p>}
              </Tarjeta>
            </div>
          </>
        )}
      </div>
    </MarcoAnalisis>
  );
}
