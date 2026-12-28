import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  analizarPatrones,
  infoDeClave,
  partesLocales,
  tiemposDe,
  TIPOS_RECOMENDACION,
  TURNOS,
  turnoDe,
  useDatos,
  type Turno,
  cumplimientoPorSemaforo,
  duracion,
  nombreDerivacion,
  horaPorDia,
  numero,
  etiquetaClave,
  mediana,
  porcentaje,
  porDia,
  PRIORIDADES,
  ranking,
  resumen,
  SEMAFOROS,
  type Semaforo as TipoSemaforo,
  cambioMinutos,
  cambioPuntos,
  cargaDeTrabajo,
  tiemposPorGrupo,
  unidadesDe,
} from "@plataforma/datos";
import { useState } from "react";
import { Indicador, Segmentos, Tarjeta, Vacio } from "@plataforma/ui";
import { BarrasAgrupadas, BarrasHorizontales, BarrasSemaforo, BarrasVerticales, Dona, GraficoEvolucion, HistogramaRespuesta, MapaCalorHoras } from "./graficos";
import { COLORES_BARRIO } from "@plataforma/mapa";
import { BarraFiltros, SinDatosPeriodo, useFiltros, textoRango } from "./filtros";
import { MarcoAnalisis } from "./MarcoAnalisis";

function variacion(actual: number, anterior: number) {
  if (!anterior) return "sin periodo anterior";
  const d = (actual - anterior) / anterior;
  return `${d >= 0 ? "+" : "−"}${numero(Math.abs(d) * 100)} % vs periodo anterior`;
}

/** Texto de comparación con el periodo anterior, en verde si mejora y en rojo si empeora. */
function Cambio({ c }: { c: { texto: string; mejor: boolean | null } }) {
  return <span className={c.mejor == null ? "texto-3" : c.mejor ? "cambio-mejor" : "cambio-peor"}>{c.texto}</span>;
}

/** Barra de porcentaje con el número al lado. */
function Barrita({ valor, color = "#1D4ED8" }: { valor: number | null; color?: string }) {
  if (valor == null) return <span className="texto-3">—</span>;
  return (
    <span className="barrita" title={porcentaje(valor)}>
      <span className="barrita__fondo">
        <span style={{ width: `${Math.round(valor * 100)}%`, background: color }} />
      </span>
      <strong className="num">{porcentaje(valor)}</strong>
    </span>
  );
}

export function Panel() {
  const { actual, anterior, filtros, estado, enHorario } = useFiltros();
  const r = useMemo(() => resumen(actual), [actual]);
  const ra = useMemo(() => resumen(anterior), [anterior]);
  const cumplimiento = useMemo(() => cumplimientoPorSemaforo(actual), [actual]);
  const dias = useMemo(() => {
    const conteo = porDia(actual);
    const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" });
    const lista: { fecha: string; n: number }[] = [];
    for (let t = filtros.desde; t < filtros.hasta; t += 86400000) {
      const f = fmt.format(new Date(t));
      if (!lista.length || lista[lista.length - 1].fecha !== f) lista.push({ fecha: f, n: conteo.get(f) ?? 0 });
    }
    return lista;
  }, [actual, filtros.desde, filtros.hasta]);
  const matriz = useMemo(() => horaPorDia(actual), [actual]);
  const topClaves = useMemo(() => ranking(actual, (p) => p.claveNumero, 8), [actual]);
  const topUV = useMemo(() => ranking(actual, (p) => p.unidadVecinal, 8), [actual]);
  const barrioDe = (uv: number) => actual.find((p) => p.unidadVecinal === uv)?.barrio ?? "";
  const cumpleAlerta = r.cumplimiento != null && r.cumplimiento < 0.6;
  const { procedimientos, reportes } = useDatos();
  const destacadas = useMemo(() => analizarPatrones(procedimientos, Date.now(), 84, reportes).recomendaciones.slice(0, 3), [procedimientos, reportes]);
  const porTurno = useMemo(() => {
    const g = (Object.keys(TURNOS) as Turno[]).map((t) => ({ etiqueta: TURNOS[t].etiqueta, rojo: 0, amarillo: 0, verde: 0, t }));
    actual.forEach((p) => g.find((x) => x.t === turnoDe(p.creadoEn))![infoDeClave(p.claveNumero).semaforo]++);
    return g;
  }, [actual]);
  const porDiaSemana = useMemo(() => {
    const n = Array(7).fill(0) as number[];
    actual.forEach((p) => n[partesLocales(p.creadoEn).dia]++);
    const max = Math.max(...n);
    return ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d, i) => ({ etiqueta: d, n: n[i], resaltar: n[i] === max }));
  }, [actual]);
  const derivadas = useMemo(() => {
    const cuenta = new Map<string, number>();
    const minutos: number[] = [];
    let total = 0;
    for (const p of actual) {
      if (!p.derivaciones?.length) continue;
      total++;
      const vistos = new Set<string>();
      for (const d of p.derivaciones) {
        const n = nombreDerivacion(d);
        if (!vistos.has(n)) cuenta.set(n, (cuenta.get(n) ?? 0) + 1);
        vistos.add(n);
      }
      minutos.push((new Date(p.derivaciones[0].en).getTime() - new Date(p.creadoEn).getTime()) / 60000);
    }
    const filas = [...cuenta.entries()].map(([nombre, n]) => ({ nombre, n })).sort((a, b) => b.n - a.n);
    minutos.sort((a, b) => a - b);
    return { total, filas, max: Math.max(1, ...filas.map((f) => f.n)), mediana: minutos.length ? minutos[Math.floor(minutos.length / 2)] : null };
  }, [actual]);
  const barrios = Object.keys(COLORES_BARRIO);
  const porBarrio = useMemo(() => barrios.map((b) => ({ id: b, etiqueta: b.replace(/^Barrio /, ""), color: COLORES_BARRIO[b], n: actual.filter((p) => p.barrio === b).length })), [actual]);
  const semaforoPorBarrio = useMemo(() => {
    const v: Record<string, number[]> = { rojo: [], amarillo: [], verde: [] };
    for (const b of barrios) {
      const ps = actual.filter((p) => p.barrio === b);
      (["rojo", "amarillo", "verde"] as const).forEach((s) => v[s].push(ps.filter((p) => infoDeClave(p.claveNumero).semaforo === s).length));
    }
    return v;
  }, [actual]);
  const { historialTurnos, moviles } = useDatos();
  const nombreMovil = useMemo(() => new Map(moviles.map((m) => [m.id, m.nombre])), [moviles]);
  const carga = useMemo(() => cargaDeTrabajo(historialTurnos, actual, reportes, moviles, filtros.desde, filtros.hasta), [historialTurnos, actual, reportes, moviles, filtros.desde, filtros.hasta]);
  // Sin turnos cerrados (por ejemplo, lo traído de la planilla central): se cuenta la presencia por sus reportes.
  const presencia = useMemo(
    () => reportes.filter((x) => (x.tipo === "patrullaje_preventivo" || x.tipo === "punto_estatico") && Date.parse(x.creadoEn) >= filtros.desde && Date.parse(x.creadoEn) < filtros.hasta && enHorario(x.creadoEn)).length,
    [reportes, filtros.desde, filtros.hasta, enHorario],
  );
  const [agrupar, setAgrupar] = useState<"turno" | "barrio" | "movil">("turno");
  const [verCarga, setVerCarga] = useState<"movil" | "patrullero">("movil");
  const filasTiempos = useMemo(() => {
    if (agrupar === "turno") return tiemposPorGrupo(actual, anterior, (p) => [TURNOS[turnoDe(p.creadoEn)].etiqueta], (Object.keys(TURNOS) as Turno[]).map((t) => TURNOS[t].etiqueta));
    if (agrupar === "barrio") return tiemposPorGrupo(actual, anterior, (p) => [p.barrio ? p.barrio.replace(/^Barrio /, "") : ""], barrios.map((b) => b.replace(/^Barrio /, "")));
    return tiemposPorGrupo(actual, anterior, (p) => unidadesDe(p, nombreMovil)).slice(0, 15);
  }, [agrupar, actual, anterior, nombreMovil]);
  const respuestas = useMemo(() => actual.map((p) => tiemposDe(p).respuesta).filter((x): x is number => x != null), [actual]);
  // La planilla central no trae despacho ni llegada: se explica en vez de mostrar guiones sueltos.
  const dePlanilla = useMemo(() => actual.filter((p) => p.origen === "planilla").length, [actual]);
  const sinTiempos = respuestas.length === 0;
  const notaTiempos = dePlanilla ? "la planilla no registra despacho ni llegada" : "sin llegadas registradas";
  // Duración de la atención según la planilla (de la hora del registro a la HORA TERMINO).
  const atencion = useMemo(
    () =>
      mediana(
        actual
          .filter((p) => p.origen === "planilla")
          .map((p) => (Date.parse(p.eventos[p.eventos.length - 1].en) - Date.parse(p.creadoEn)) / 60000)
          .filter((m) => m > 0 && m < 24 * 60),
      ),
    [actual],
  );
  // Sin turnos cerrados: actividad por halcón según sus reportes (planilla central y app).
  const porHalcon = useMemo(() => {
    const m = new Map<string, { nombre: string; reportes: number; novedad: number; patrullaje: number; punto: number }>();
    for (const x of reportes) {
      const t = Date.parse(x.creadoEn);
      if (t < filtros.desde || t >= filtros.hasta || !enHorario(x.creadoEn)) continue;
      const nombre = (x.patrullero || x.halcon || "").trim() || "(sin halcón)";
      const f = m.get(nombre) ?? { nombre, reportes: 0, novedad: 0, patrullaje: 0, punto: 0 };
      f.reportes++;
      const tp = x.clasificacion?.tipoProcedimiento?.toUpperCase();
      if (x.tipo === "procedimiento" || (tp && tp !== "SIN NOVEDAD")) f.novedad++;
      if (x.tipo === "patrullaje_preventivo") f.patrullaje++;
      if (x.tipo === "punto_estatico") f.punto++;
      m.set(nombre, f);
    }
    return [...m.values()].sort((a, b) => b.reportes - a.reportes);
  }, [reportes, filtros.desde, filtros.hasta, enHorario]);

  return (
    <MarcoAnalisis titulo="Panel de jefatura" subtitulo={`${textoRango(estado)} · ${numero(r.total)} procedimientos`}>
      <div className="analisis">
        <BarraFiltros />
        {r.total === 0 ? (
          <div className="ui-tarjeta">
            <Vacio icono="filtro" titulo="Sin procedimientos con estos filtros">
              <SinDatosPeriodo />
            </Vacio>
          </div>
        ) : (
          <>
            <div className="ui-tarjeta kpis">
              <Indicador etiqueta="Procedimientos" valor={numero(r.total)} detalle={variacion(r.total, ra.total)} icono="lista" />
              <Indicador
                etiqueta="Cumplimiento de meta"
                valor={r.cumplimiento == null ? "—" : porcentaje(r.cumplimiento)}
                detalle={r.cumplimiento == null ? notaTiempos : <Cambio c={cambioPuntos(r.cumplimiento, ra.cumplimiento)} />}
                alerta={cumpleAlerta}
                icono="check"
              />
              <Indicador etiqueta="Respuesta (mediana)" valor={duracion(r.respuestaMediana)} detalle={r.respuestaMediana == null ? notaTiempos : <Cambio c={cambioMinutos(r.respuestaMediana, ra.respuestaMediana)} />} icono="navegar" />
              <Indicador etiqueta="Despacho (mediana)" valor={duracion(r.despachoMediana)} detalle={r.despachoMediana == null ? notaTiempos : <Cambio c={cambioMinutos(r.despachoMediana, ra.despachoMediana)} />} icono="reloj" />
              <Indicador etiqueta="Llegada (mediana)" valor={duracion(r.llegadaMediana)} detalle={r.llegadaMediana == null ? notaTiempos : <Cambio c={cambioMinutos(r.llegadaMediana, ra.llegadaMediana)} />} icono="auto" />
              {atencion != null && <Indicador etiqueta="Atención (mediana)" valor={duracion(atencion)} detalle="del registro a la hora de término, según la planilla" icono="reloj" />}
              <Indicador etiqueta="Cancelados" valor={numero(r.cancelados)} detalle={r.total ? `${porcentaje(r.cancelados / r.total)} del total` : ""} icono="cerrar" />
              <Indicador
                etiqueta="Patrullaje preventivo"
                valor={carga.preventivoFlota != null ? porcentaje(carga.preventivoFlota) : presencia ? numero(presencia) : "—"}
                detalle={
                  carga.horasTurno
                    ? `del tiempo de turno libre de procedimientos (${numero(Math.round(carga.horasTurno))} h de turno)`
                    : presencia
                      ? "reportes de patrullaje y punto estático en el periodo"
                      : "sin turnos cerrados en el periodo"
                }
                icono="escudo"
              />
            </div>

            {destacadas.length > 0 && (
              <div className="destacadas">
                {destacadas.map((d) => (
                  <Link key={d.id} to="/patrones" className="ui-tarjeta destacada">
                    <span className="pequeno texto-3">{TIPOS_RECOMENDACION[d.tipo].etiqueta} · sugerido por el motor de patrones</span>
                    <strong>{d.titulo}</strong>
                  </Link>
                ))}
              </div>
            )}

            <div className="analisis__grilla">
              <Tarjeta titulo="Cumplimiento de meta por semáforo" subtitulo="% de procedimientos que llegaron al lugar dentro del tiempo esperado" className="ancho-2">
                <div className="cumplimiento">
                  {(["rojo", "amarillo"] as TipoSemaforo[]).map((s) => {
                    const g = cumplimiento[s];
                    const f = g.total ? g.dentro / g.total : 0;
                    const metas = Object.values(PRIORIDADES).filter((p) => p.semaforo === s).map((p) => p.respuesta.toLowerCase());
                    return (
                      <div key={s} className="cumplimiento__fila">
                        <span className="cumplimiento__nombre">
                          <i style={{ background: SEMAFOROS[s].color }} aria-hidden /> {SEMAFOROS[s].etiqueta}
                          <span className="pequeno texto-3"> · meta {metas.join(" / ")}</span>
                        </span>
                        <span className="cumplimiento__pista" role="img" aria-label={`${porcentaje(f)} dentro de meta`}>
                          <i style={{ width: `${f * 100}%` }} />
                        </span>
                        <span className="num">
                          <strong>{g.total ? porcentaje(f) : "—"}</strong> <span className="pequeno texto-3">de {numero(g.total)}</span>
                        </span>
                      </div>
                    );
                  })}
                  <p className="pequeno texto-3">
                    Las claves en verde (baja) no tienen tiempo de respuesta comprometido y no entran en este cálculo.
                    {dePlanilla ? ` Los ${numero(dePlanilla)} registros de la planilla central no tienen hora de llegada, así que tampoco entran.` : ""}
                  </p>
                </div>
              </Tarjeta>

              <Tarjeta titulo="Derivaciones a otras instituciones" subtitulo="Procedimientos del periodo que la Central avisó a Carabineros, PDI, SAMU, Bomberos u otra" className="ancho-2">
                {derivadas.total === 0 ? (
                  <p className="pequeno texto-3">Sin derivaciones registradas en el periodo.</p>
                ) : (
                  <div className="cumplimiento">
                    {derivadas.filas.map((f) => (
                      <div key={f.nombre} className="cumplimiento__fila">
                        <span className="cumplimiento__nombre">{f.nombre}</span>
                        <span className="cumplimiento__pista" role="img" aria-label={`${numero(f.n)} derivaciones`}>
                          <i style={{ width: `${(f.n / derivadas.max) * 100}%` }} />
                        </span>
                        <span className="num">
                          <strong>{numero(f.n)}</strong> <span className="pequeno texto-3">{f.n / Math.max(1, actual.length) < 0.01 ? "<1 %" : porcentaje(f.n / Math.max(1, actual.length))} del total</span>
                        </span>
                      </div>
                    ))}
                    <p className="pequeno texto-3">{numero(derivadas.total)} procedimientos derivados de {numero(actual.length)}. Mediana desde la llamada hasta el aviso: {duracion(derivadas.mediana)}.</p>
                  </div>
                )}
              </Tarjeta>

              <Tarjeta titulo="Evolución diaria" subtitulo="Procedimientos por día (gris) y promedio de 7 días (azul)" className="ancho-2">
                <GraficoEvolucion dias={dias} />
              </Tarjeta>

              <Tarjeta titulo="Cuándo pasa" subtitulo="Procedimientos por hora del día y día de la semana (más oscuro = más procedimientos)" className="ancho-2">
                <MapaCalorHoras matriz={matriz} />
              </Tarjeta>

              <Tarjeta titulo="Por turno y semáforo" subtitulo="Procedimientos por turno. Rojo: crítica o alta · amarillo: media · verde: baja">
                <BarrasSemaforo grupos={porTurno} />
              </Tarjeta>

              <Tarjeta titulo="Por día de la semana" subtitulo="Procedimientos; en azul oscuro el día con más casos">
                <BarrasVerticales datos={porDiaSemana} unidad="Procedimientos por día de la semana" />
              </Tarjeta>

              <Tarjeta titulo="Por barrio" subtitulo="Procedimientos en cada uno de los 7 barrios (mismos colores del mapa)">
                <Dona unidad="Procedimientos por barrio" datos={porBarrio} />
              </Tarjeta>

              <Tarjeta titulo="Gravedad por barrio" subtitulo="Procedimientos rojos, amarillos y verdes en cada barrio. Toca la leyenda para ocultar un color.">
                <BarrasAgrupadas
                  categorias={barrios.map((b) => b.replace(/^Barrio /, ""))}
                  series={(["rojo", "amarillo", "verde"] as const).map((s) => ({ id: s, etiqueta: SEMAFOROS[s].etiqueta, color: SEMAFOROS[s].color }))}
                  valores={semaforoPorBarrio}
                  unidad="Procedimientos por barrio y semáforo"
                  ancho={520}
                />
              </Tarjeta>

              <Tarjeta
                titulo="Tiempos por turno, barrio y móvil"
                subtitulo="Medianas de despacho (recepción → asignación), llegada (asignación → en el lugar) y respuesta total, con el cumplimiento de meta frente al periodo anterior"
                className="ancho-2"
                acciones={<Segmentos<"turno" | "barrio" | "movil"> etiqueta="Agrupar por" valor={agrupar} onCambio={setAgrupar} opciones={[{ valor: "turno", texto: "Turno" }, { valor: "barrio", texto: "Barrio" }, { valor: "movil", texto: "Móvil" }]} />}
              >
                {sinTiempos ? (
                  <Vacio icono="reloj" titulo="Sin tiempos de despacho ni llegada en el periodo">
                    {dePlanilla
                      ? "Los registros de la planilla central no traen la hora de despacho ni la de llegada. Estos tiempos aparecen con los procedimientos que la Central gestiona en la plataforma."
                      : "Aparecen cuando los procedimientos se despachan y la unidad marca su llegada."}
                  </Vacio>
                ) : (
                <div className="tabla-scroll">
                  <table className="ui-tabla tabla-kpi">
                    <thead>
                      <tr>
                        <th>{agrupar === "turno" ? "Turno" : agrupar === "barrio" ? "Barrio" : "Móvil"}</th>
                        <th className="num">Proced.</th>
                        <th className="num">Despacho</th>
                        <th className="num">Llegada</th>
                        <th className="num">Respuesta</th>
                        <th>Cumplimiento de meta</th>
                        <th>vs periodo anterior</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filasTiempos.map((f) => {
                        const c = cambioPuntos(f.cumplimiento, f.anterior.cumplimiento);
                        const peor = filasTiempos.length > 1 && f.respuesta != null && f.respuesta === Math.max(...filasTiempos.map((x) => x.respuesta ?? 0));
                        return (
                          <tr key={f.grupo}>
                            <td>
                              <strong>{f.grupo}</strong>
                            </td>
                            <td className="num">{numero(f.n)}</td>
                            <td className="num">{duracion(f.despacho)}</td>
                            <td className="num">{duracion(f.llegada)}</td>
                            <td className={`num${peor ? " kpi-peor" : ""}`} title={peor ? "La respuesta más lenta del grupo" : undefined}>
                              {duracion(f.respuesta)}
                            </td>
                            <td>
                              <Barrita valor={f.cumplimiento} />
                            </td>
                            <td>
                              <Cambio c={c} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                )}
              </Tarjeta>

              <Tarjeta
                titulo="Carga de trabajo y patrullaje preventivo"
                subtitulo="Por cada turno cerrado: procedimientos atendidos, horas ocupadas en ellos (de la asignación al cierre) y la parte del turno que quedó para patrullaje preventivo"
                className="ancho-2"
                acciones={<Segmentos<"movil" | "patrullero"> etiqueta="Ver por" valor={verCarga} onCambio={setVerCarga} opciones={[{ valor: "movil", texto: "Móvil" }, { valor: "patrullero", texto: "Patrullero" }]} />}
              >
                {(verCarga === "movil" ? carga.porMovil : carga.porPatrullero).length === 0 && porHalcon.length > 0 ? (
                  <>
                    <p className="pequeno texto-3">Sin turnos cerrados en el periodo: se muestra la actividad de cada halcón según sus reportes (planilla central y app).</p>
                    <div className="tabla-scroll">
                      <table className="ui-tabla tabla-kpi">
                        <thead>
                          <tr>
                            <th>Halcón</th>
                            <th className="num">Reportes</th>
                            <th className="num">Con novedad</th>
                            <th className="num">Patrullaje preventivo</th>
                            <th className="num">Punto estático</th>
                            <th>Parte con novedad</th>
                          </tr>
                        </thead>
                        <tbody>
                          {porHalcon.slice(0, 15).map((f) => (
                            <tr key={f.nombre}>
                              <td>
                                <strong>{f.nombre}</strong>
                              </td>
                              <td className="num">{numero(f.reportes)}</td>
                              <td className="num">{numero(f.novedad)}</td>
                              <td className="num">{numero(f.patrullaje)}</td>
                              <td className="num">{numero(f.punto)}</td>
                              <td>
                                <Barrita valor={f.reportes ? f.novedad / f.reportes : null} color="#0F766E" />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (verCarga === "movil" ? carga.porMovil : carga.porPatrullero).length === 0 ? (
                  <Vacio icono="auto" titulo="Sin turnos cerrados en el periodo">
                    La carga se calcula con los turnos que los patrulleros abren y cierran en su app.
                  </Vacio>
                ) : (
                  <div className="tabla-scroll">
                    <table className="ui-tabla tabla-kpi">
                      <thead>
                        <tr>
                          <th>{verCarga === "movil" ? "Móvil" : "Patrullero"}</th>
                          <th className="num">Turnos</th>
                          <th className="num">Horas</th>
                          <th className="num">Proced.</th>
                          <th className="num">Por turno</th>
                          <th className="num">Horas en proced.</th>
                          <th>Patrullaje preventivo</th>
                          <th className="num">Reportes preventivos</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(verCarga === "movil" ? carga.porMovil : carga.porPatrullero).slice(0, 15).map((f) => (
                          <tr key={f.nombre}>
                            <td>
                              <strong>{f.nombre}</strong>
                              <div className="pequeno texto-3">{f.detalle}</div>
                            </td>
                            <td className="num">{numero(f.turnos)}</td>
                            <td className="num">{numero(Math.round(f.horas))}</td>
                            <td className="num">{numero(f.procedimientos)}</td>
                            <td className="num">{f.porTurno == null ? "—" : f.porTurno.toFixed(1).replace(".", ",")}</td>
                            <td className="num">{f.horasEnProcedimientos.toFixed(1).replace(".", ",")}</td>
                            <td>
                              <Barrita valor={f.preventivo} color="#0F766E" />
                            </td>
                            <td className="num">{numero(f.reportesPreventivos)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Tarjeta>

              <Tarjeta titulo="¿Cuánto tardamos en llegar?" subtitulo="Cantidad de procedimientos según minutos de respuesta, con las metas marcadas" className="ancho-2">
                {sinTiempos ? (
                  <Vacio icono="reloj" titulo="Sin tiempos de llegada en el periodo">
                    {dePlanilla ? "La planilla central no registra la hora de llegada al lugar." : "Aparecen cuando las unidades marcan su llegada al lugar."}
                  </Vacio>
                ) : (
                  <HistogramaRespuesta minutos={respuestas} />
                )}
              </Tarjeta>

              <Tarjeta titulo="Qué pasa" subtitulo="Tipos de hecho más frecuentes (clave radial o tipo de la planilla)">
                <BarrasHorizontales unidad="Tipos de hecho más frecuentes" filas={topClaves.map((c) => ({ etiqueta: etiquetaClave(c.clave), n: c.n }))} />
              </Tarjeta>

              <Tarjeta titulo="Dónde pasa" subtitulo="Unidades vecinales con más procedimientos">
                <BarrasHorizontales unidad="Unidades vecinales" filas={topUV.map((u) => ({ etiqueta: `UV ${String(u.clave).padStart(2, "0")}`, detalle: barrioDe(u.clave), n: u.n }))} />
              </Tarjeta>
            </div>
          </>
        )}
      </div>
    </MarcoAnalisis>
  );
}
