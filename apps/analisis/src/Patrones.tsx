import workerMapa from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useMemo, useState } from "react";
import {
  analizarPatrones,
  bonito,
  evaluarPuntosFijos,
  HORARIO_TURNO_PRONOSTICO,
  pronosticoSemana,
  calorDe,
  cargarFicha,
  filtrarCalor,
  FILTRO_CALOR_INICIAL,
  focosCalor,
  puntosDeProcedimientos,
  puntosPlanillaDe,
  type FiltroCalor,
  NIVELES,
  numero,
  obtenerClave,
  porcentaje,
  textoDias,
  textoFranja,
  TIPOS_RECOMENDACION,
  TURNOS,
  useDatos,
  type Punto,
  type Recomendacion,
} from "@plataforma/datos";
import { configurarWorkerMapa, enlaceRutaGoogle, EscalaCoropleta, FiltrosCalor, Mapa, ordenarRuta, useFichaPunto, useReproduccion, type MarcaMapa } from "@plataforma/mapa";
import { Icono, Insignia, Segmentos, Tarjeta } from "@plataforma/ui";
import { BarrasIndice, Sparkline } from "./graficos";
import { MarcoAnalisis } from "./MarcoAnalisis";

// El mapa solo se carga al abrir Patrones: el panel de jefatura abre más rápido.
configurarWorkerMapa(workerMapa);

const TONO: Record<Recomendacion["tipo"], "ok" | "info" | "alerta" | "neutro"> = {
  punto_fijo: "ok",
  patrullaje: "info",
  alza: "alerta",
  respuesta: "neutro",
};

type Vista = "indice" | "alza" | "ninguna";

/** Patrones e inteligencia heurística: dónde hace falta patrullaje, punto fijo o refuerzo, y por qué. */
export function Patrones() {
  const { procedimientos, reportes } = useDatos();
  const a = useMemo(() => analizarPatrones(procedimientos, Date.now(), 84, reportes), [procedimientos, reportes]);
  const [enfoque, setEnfoque] = useState<Punto | null>(null);
  const [abierta, setAbierta] = useState<string | null>(a.recomendaciones[0]?.id ?? null);
  const [vista, setVista] = useState<Vista>("indice");
  // Capas de calor: hechos de la Planilla central y de la operación, con sus filtros y focos.
  const [verCalor, setVerCalor] = useState(true);
  const [verFocos, setVerFocos] = useState(true);
  const [verRecs, setVerRecs] = useState(true);
  const [filtroCalor, setFiltroCalor] = useState<FiltroCalor>({ ...FILTRO_CALOR_INICIAL, dias: 90 });
  const todosCalor = useMemo(() => [...puntosPlanillaDe(reportes), ...puntosDeProcedimientos(procedimientos)], [reportes, procedimientos]);
  const filtrados = useMemo(() => (verCalor ? filtrarCalor(todosCalor, filtroCalor) : []), [verCalor, todosCalor, filtroCalor]);
  // Avance en el tiempo: el mapa y los focos siguen al día elegido.
  const repro = useReproduccion(filtrados);
  const enCalor = repro.visibles;
  // Ficha al tocar un punto; ruta sugerida por los focos.
  const ficha = useFichaPunto((id) => cargarFicha(id, reportes, procedimientos));
  const [verRuta, setVerRuta] = useState(false);
  // Pronóstico de 7 días (medido contra la semana pasada) y evaluación de los puntos fijos.
  const pronostico = useMemo(() => pronosticoSemana(procedimientos), [procedimientos]);
  const evaluacion = useMemo(() => evaluarPuntosFijos(reportes, procedimientos), [reportes, procedimientos]);
  const [verTodosPF, setVerTodosPF] = useState(false);
  const verEnMapa = (p: Punto) => {
    setEnfoque({ ...p });
    document.querySelector(".patrones__lienzo")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const calor = useMemo(() => calorDe(enCalor, filtroCalor.gravedad), [enCalor, filtroCalor.gravedad]);
  const focos: ReturnType<typeof focosCalor> = useMemo(() => (verCalor ? focosCalor(enCalor, { gravedad: filtroCalor.gravedad, metros: filtroCalor.radio === "amplio" ? 350 : filtroCalor.radio === "detalle" ? 120 : 200 }) : []), [verCalor, enCalor, filtroCalor.gravedad, filtroCalor.radio]);
  const ruta = useMemo(() => ordenarRuta(focos), [focos]);

  const coropleta = useMemo(() => {
    const out: Record<number, number> = {};
    if (vista === "ninguna") return out;
    if (vista === "indice") {
      const max = Math.max(...a.uvs.map((u) => u.indice), 1);
      a.uvs.forEach((u) => (out[Number(u.clave)] = u.indice / max));
    } else {
      a.uvs.forEach((u) => (out[Number(u.clave)] = Math.max(0, Math.min(1, u.z / 4))));
    }
    return out;
  }, [a, vista]);

  const marcas: MarcaMapa[] = [
    ...(verRecs
      ? a.recomendaciones.filter((r) => r.punto).map((r) => ({ id: r.id, punto: r.punto!, tipo: r.tipo, texto: r.tipo === "punto_fijo" ? "Punto fijo" : "Patrullaje", titulo: r.titulo }))
      : []),
    ...(verFocos
      ? focos.map((f, i) => ({
          id: `foco-${i}`,
          punto: f.punto,
          tipo: "foco" as const,
          texto: `Foco ${i + 1} · ${numero(f.n)}`,
          titulo: `${numero(f.n)} hechos${f.tipo ? ` · más frecuente: ${bonito(f.tipo)}` : ""}${f.uv ? ` · UV ${f.uv}` : ""}`,
        }))
      : []),
  ];

  return (
    <MarcoAnalisis titulo="Patrones e inteligencia" subtitulo={`Motor heurístico · ${numero(a.analizados)} procedimientos de las últimas ${a.ventanaDias / 7} semanas`}>
      <div className="analisis">
        <div className="ui-tarjeta motor">
          <span className="motor__icono">
            <Icono nombre="grafico" tamano={22} />
          </span>
          <div>
            <h2 style={{ fontSize: 16 }}>Qué está aprendiendo el sistema</h2>
            <p className="texto-2 pequeno">
              Se recalcula con cada procedimiento nuevo. Usa reglas estadísticas explicables: concentración y gravedad por zona, repetición semana a semana, franja horaria y alzas frente a lo habitual. Cada recomendación trae su evidencia y su
              confianza según la cantidad de casos. Orienta la decisión; no la reemplaza.
            </p>
          </div>
          <div className="motor__cifras">
            <div>
              <strong className="num">{a.recomendaciones.length}</strong>
              <span>recomendaciones</span>
            </div>
            <div>
              <strong className="num">{a.focos.length}</strong>
              <span>focos detectados</span>
            </div>
            <div>
              <strong className="num">{a.uvs.filter((u) => u.nivel === "muy_alto" || u.nivel === "alto").length}</strong>
              <span>UV con conflicto alto</span>
            </div>
          </div>
        </div>

        <div className="patrones">
          <section className="patrones__lista" aria-label="Recomendaciones">
            {a.recomendaciones.map((r) => {
              const abiertaR = abierta === r.id;
              return (
                <article key={r.id} className={`ui-tarjeta rec ${abiertaR ? "rec--abierta" : ""}`}>
                  <button type="button" className="rec__cabeza" aria-expanded={abiertaR} onClick={() => setAbierta(abiertaR ? null : r.id)}>
                    <span className="rec__chips">
                      <Insignia tono={TONO[r.tipo]} punto>
                        {TIPOS_RECOMENDACION[r.tipo].etiqueta}
                      </Insignia>
                      {r.prioridad === 1 && <Insignia tono="peligro">Prioridad alta</Insignia>}
                      <span className="pequeno texto-3">Confianza {r.confianza}</span>
                    </span>
                    <strong>{r.titulo}</strong>
                    <span className="pequeno texto-2">{r.resumen}</span>
                  </button>
                  {abiertaR && (
                    <div className="rec__cuerpo">
                      <ul>
                        {r.evidencia.map((e) => (
                          <li key={e}>{e}</li>
                        ))}
                      </ul>
                      {r.punto && (
                        <button type="button" className="ui-boton ui-boton--secundario" onClick={() => setEnfoque({ ...r.punto! })}>
                          <Icono nombre="pin" /> Ver en el mapa
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </section>

          <section className="ui-tarjeta patrones__mapa">
            <div className="patrones__barra">
              <Segmentos<Vista>
                etiqueta="Qué pintar"
                valor={vista}
                onCambio={setVista}
                opciones={[
                  { valor: "indice", texto: "Índice por UV" },
                  { valor: "alza", texto: "Alza en 14 días" },
                  { valor: "ninguna", texto: "Sin zonas" },
                ]}
              />
              <div className="patrones__capas" role="group" aria-label="Capas del mapa">
                <label className="filtros-calor__check">
                  <input type="checkbox" checked={verCalor} onChange={(e) => setVerCalor(e.target.checked)} />
                  <span>Calor de hechos</span>
                </label>
                <label className="filtros-calor__check">
                  <input type="checkbox" checked={verFocos} disabled={!verCalor} onChange={(e) => setVerFocos(e.target.checked)} />
                  <span>Focos</span>
                </label>
                <label className="filtros-calor__check">
                  <input type="checkbox" checked={verRecs} onChange={(e) => setVerRecs(e.target.checked)} />
                  <span>Recomendaciones</span>
                </label>
              </div>
            </div>
            <div className="patrones__lienzo">
              <div className="mapa-con-ficha">
              <Mapa
                coropleta={vista === "ninguna" ? null : coropleta}
                etiquetas={{ barrios: true }}
                marcas={marcas}
                onMarca={(id) => (id.startsWith("foco-") ? setEnfoque({ ...focos[Number(id.slice(5))].punto }) : setAbierta(id))}
                enfocar={enfoque}
                calor={calor}
                puntosCalor={filtroCalor.puntos}
                radioCalor={filtroCalor.radio}
                capas={{ calor: verCalor, procedimientos: false, moviles: false, recorridos: false }}
                onPuntoCalor={ficha.abrir}
                puntoCalorSeleccionado={ficha.id}
                ruta={verRuta ? ruta.map((f) => f.punto) : undefined}
              />
              {ficha.panel}
              </div>
            </div>
            {vista !== "ninguna" && (
              <div className="patrones__escala">
                <EscalaCoropleta titulo={vista === "indice" ? "Índice de conflicto por UV" : "Fuerza del alza reciente por UV"} min={vista === "indice" ? "menor" : "sin alza"} max={vista === "indice" ? "mayor" : "alza fuerte"} />
              </div>
            )}
            {verCalor && (
              <div className="patrones__calor">
                <div className="patrones__tiempo">{repro.control}</div>
                <div>
                  <span className="ui-campo__etiqueta">Calor de hechos · {numero(enCalor.length)} en el mapa · toca un punto para ver su ficha</span>
                  <FiltrosCalor puntos={todosCalor} valor={filtroCalor} onCambio={setFiltroCalor} compacto />
                </div>
                <div>
                  <div className="patrones__focos-cabeza">
                    <span className="ui-campo__etiqueta">Focos de calor</span>
                    {focos.length >= 2 && (
                      <span className="patrones__ruta">
                        <button type="button" className={`patrones__ruta-boton${verRuta ? " patrones__ruta-boton--activo" : ""}`} onClick={() => setVerRuta(!verRuta)} aria-pressed={verRuta}>
                          {verRuta ? "Ocultar ruta" : "Ruta por los focos"}
                        </button>
                        {verRuta && (
                          <a href={enlaceRutaGoogle(ruta.map((f) => f.punto))} target="_blank" rel="noreferrer">
                            Abrir en Google Maps
                          </a>
                        )}
                      </span>
                    )}
                  </div>
                  {focos.length === 0 ? (
                    <p className="pequeno texto-3">Sin focos con estos filtros (se necesita al menos 3 hechos en la misma zona).</p>
                  ) : (
                    <ol className="patrones__focos">
                      {focos.map((f, i) => (
                        <li key={i}>
                          <button type="button" onClick={() => setEnfoque({ ...f.punto })} title="Ver en el mapa">
                            <b>
                              Foco {i + 1}
                              {verRuta ? ` · parada ${ruta.findIndex((x) => x === f) + 1}` : ""}
                            </b>
                            <span>
                              {numero(f.n)} hechos{f.tipo ? ` · ${bonito(f.tipo)}` : ""}
                            </span>
                            <span className="texto-3">
                              {f.barrio ? f.barrio.replace(/^Barrio /, "") : ""}
                              {f.uv ? ` · UV ${f.uv}` : ""}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="analisis__grilla patrones__ia">
          <Tarjeta
            titulo="Pronóstico de los próximos 7 días"
            subtitulo="Dónde y en qué turno es más probable un hecho. Pesa más lo de las últimas semanas y se corrige con el promedio de la comuna cuando hay pocos datos."
          >
            {pronostico.precision && (
              <p className="patrones__precision">
                <strong>Prueba de la semana pasada:</strong> de las {pronostico.precision.previstas} zonas y turnos previstos hace 7 días, {pronostico.precision.conHechos} tuvieron hechos y
                concentraron el {porcentaje(pronostico.precision.capturados / Math.max(1, pronostico.precision.totalSemana))} de los hechos de la semana, siendo el{" "}
                {porcentaje(pronostico.precision.partTerritorio)} de todas las zonas y turnos.
              </p>
            )}
            {pronostico.celdas.length === 0 ? (
              <p className="texto-3">Faltan datos de las últimas 12 semanas para pronosticar.</p>
            ) : (
              <div className="tabla-scroll">
                <table className="ui-tabla">
                  <thead>
                    <tr>
                      <th>Unidad vecinal</th>
                      <th>Turno</th>
                      <th>Probabilidad</th>
                      <th className="derecha">Esperados</th>
                      <th>Lo más probable</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {pronostico.celdas.map((c) => (
                      <tr key={`${c.uv}-${c.turno}`}>
                        <td>
                          UV {String(c.uv).padStart(2, "0")}
                          <span className="texto-3 pequeno"> · {(c.barrio ?? "").replace(/^Barrio /, "")}</span>
                        </td>
                        <td>
                          {bonito(c.turno.split(" ")[0])} <span className="texto-3 pequeno">{HORARIO_TURNO_PRONOSTICO[c.turno]}</span>
                        </td>
                        <td>
                          <span className="patrones__prob">
                            <i style={{ width: `${Math.round(c.probabilidad * 100)}%` }} />
                          </span>
                          <span className="num"> {Math.round(c.probabilidad * 100)} %</span>
                        </td>
                        <td className="derecha num">{c.esperado.toFixed(1).replace(".", ",")}</td>
                        <td className="pequeno">{c.tipos.map((t) => bonito(t)).join(", ") || "—"}</td>
                        <td>
                          {c.centro && (
                            <button type="button" className="enlace" onClick={() => verEnMapa(c.centro!)}>
                              Ver
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Tarjeta>
          <Tarjeta
            titulo="¿Funcionan los puntos fijos?"
            subtitulo="Hechos con novedad a menos de 250 m por día, los días con punto fijo frente a los días sin (últimos 6 meses, planilla). Es una comparación, no una prueba: los puntos se ponen donde ya hay problemas."
          >
            {evaluacion.length === 0 ? (
              <p className="texto-3">Aún no hay puntos fijos con suficientes días con y sin servicio (al menos 10 de cada uno) para comparar.</p>
            ) : (
              <>
                <div className="tabla-scroll">
                  <table className="ui-tabla">
                    <thead>
                      <tr>
                        <th>Punto fijo</th>
                        <th className="derecha">Días con</th>
                        <th className="derecha">Hechos/día con</th>
                        <th className="derecha">Hechos/día sin</th>
                        <th className="derecha">Diferencia</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {(verTodosPF ? evaluacion : evaluacion.slice(0, 10)).map((e) => (
                        <tr key={e.punto}>
                          <td>
                            {e.punto}
                            {e.uv != null && <span className="texto-3 pequeno"> · UV {e.uv}</span>}
                          </td>
                          <td className="derecha num">{e.diasCon}</td>
                          <td className="derecha num">{e.tasaCon.toFixed(2).replace(".", ",")}</td>
                          <td className="derecha num">{e.tasaSin.toFixed(2).replace(".", ",")}</td>
                          <td className={`derecha num ${e.cambio == null ? "" : e.cambio <= -0.15 ? "patrones__mejor" : e.cambio >= 0.15 ? "patrones__peor" : ""}`}>
                            {e.cambio == null ? "—" : `${e.cambio > 0 ? "+" : ""}${Math.round(e.cambio * 100)} %`}
                          </td>
                          <td>
                            <button type="button" className="enlace" onClick={() => verEnMapa(e.ubicacion)}>
                              Ver
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {evaluacion.length > 10 && (
                  <button type="button" className="enlace patrones__mas" onClick={() => setVerTodosPF(!verTodosPF)}>
                    {verTodosPF ? "Ver solo 10" : `Ver los ${evaluacion.length} puntos`}
                  </button>
                )}
                <p className="pequeno texto-3">
                  Verde: menos hechos los días con punto fijo (−15 % o más). Rojo: más. Sirve para decidir dónde mantener o mover un punto, junto con lo que sabe el equipo en terreno.
                </p>
              </>
            )}
          </Tarjeta>
        </div>

        <div className="analisis__grilla">
          <Tarjeta titulo="Conflicto por barrio" subtitulo="Índice ponderado por gravedad y dividido por la cantidad de unidades vecinales de cada barrio">
            <BarrasIndice filas={a.barrios.map((b) => ({ etiqueta: b.nombre.replace(/^Barrio /, ""), indice: b.indice, detalle: `· ${NIVELES[b.nivel].etiqueta.toLowerCase()}` }))} />
          </Tarjeta>
          <Tarjeta titulo="Franja y turno más críticos por barrio" subtitulo="Dónde y cuándo concentrar la presencia">
            <table className="ui-tabla">
              <thead>
                <tr>
                  <th>Barrio</th>
                  <th>Franja</th>
                  <th>Turno</th>
                  <th>Días</th>
                  <th className="derecha">Tendencia</th>
                </tr>
              </thead>
              <tbody>
                {a.barrios.map((b) => (
                  <tr key={b.clave}>
                    <td>{b.nombre.replace(/^Barrio /, "")}</td>
                    <td className="num">{textoFranja(b.franja)}</td>
                    <td>{TURNOS[b.turno].etiqueta}</td>
                    <td className="pequeno">{textoDias(b.diasTop)}</td>
                    <td className="derecha">
                      <Sparkline valores={b.semanal} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Tarjeta>

          <Tarjeta titulo="Unidades vecinales con más conflicto" subtitulo="Las 15 primeras de 48, de mayor a menor índice" className="ancho-2" sinRelleno>
            <div className="tabla-uv">
              <table className="ui-tabla">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Unidad vecinal</th>
                    <th>Nivel</th>
                    <th className="derecha">Índice</th>
                    <th className="derecha">Proced.</th>
                    <th className="derecha">En rojo</th>
                    <th>Últimas 12 semanas</th>
                    <th className="derecha">14 días</th>
                    <th>Franja crítica</th>
                    <th>Lo más frecuente</th>
                    <th className="derecha">Meta</th>
                  </tr>
                </thead>
                <tbody>
                  {a.uvs.slice(0, 15).map((u, i) => (
                    <tr key={u.clave}>
                      <td className="num texto-3">{i + 1}</td>
                      <td>
                        <strong>{u.nombre}</strong>
                        <div className="pequeno texto-3">{u.barrio}</div>
                      </td>
                      <td>
                        <Insignia tono={u.nivel === "muy_alto" ? "peligro" : u.nivel === "alto" ? "alerta" : "neutro"}>{NIVELES[u.nivel].etiqueta}</Insignia>
                      </td>
                      <td className="derecha num">
                        <strong>{u.indice.toFixed(2).replace(".", ",")}</strong>
                      </td>
                      <td className="derecha num">{u.n}</td>
                      <td className="derecha num">{u.rojos}</td>
                      <td>
                        <Sparkline valores={u.semanal} />
                      </td>
                      <td className={`derecha num ${u.z >= 2 ? "alza" : ""}`}>
                        {u.esperado > 0 ? `${u.variacion >= 0 ? "+" : "−"}${Math.abs(Math.round(u.variacion * 100))} %` : "—"}
                      </td>
                      <td className="num">{textoFranja(u.franja)}</td>
                      <td className="pequeno">{u.claves.map((c) => obtenerClave(c.numero)?.nombre).join(", ")}</td>
                      <td className="derecha num">{u.cumplimiento == null ? "—" : porcentaje(u.cumplimiento)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Tarjeta>
        </div>
      </div>
    </MarcoAnalisis>
  );
}
