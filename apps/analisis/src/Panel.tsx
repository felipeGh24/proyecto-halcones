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
  obtenerClave,
  porcentaje,
  porDia,
  PRIORIDADES,
  ranking,
  resumen,
  SEMAFOROS,
  type Semaforo as TipoSemaforo,
} from "@plataforma/datos";
import { Indicador, Tarjeta, Vacio } from "@plataforma/ui";
import { BarrasAgrupadas, BarrasHorizontales, BarrasSemaforo, BarrasVerticales, Dona, GraficoEvolucion, HistogramaRespuesta, MapaCalorHoras } from "./graficos";
import { COLORES_BARRIO } from "@plataforma/mapa";
import { BarraFiltros, useFiltros, nombrePeriodo } from "./filtros";
import { MarcoAnalisis } from "./MarcoAnalisis";

function variacion(actual: number, anterior: number) {
  if (!anterior) return "sin periodo anterior";
  const d = (actual - anterior) / anterior;
  return `${d >= 0 ? "+" : "−"}${numero(Math.abs(d) * 100)} % vs periodo anterior`;
}

export function Panel() {
  const { actual, anterior, filtros, estado } = useFiltros();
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
  const respuestas = useMemo(() => actual.map((p) => tiemposDe(p).respuesta).filter((x): x is number => x != null), [actual]);

  return (
    <MarcoAnalisis titulo="Panel de jefatura" subtitulo={`${nombrePeriodo(estado.periodo)} · ${numero(r.total)} procedimientos`}>
      <div className="analisis">
        <BarraFiltros />
        {r.total === 0 ? (
          <div className="ui-tarjeta">
            <Vacio icono="filtro" titulo="Sin procedimientos con estos filtros">
              Amplía el periodo o quita algún filtro.
            </Vacio>
          </div>
        ) : (
          <>
            <div className="ui-tarjeta kpis">
              <Indicador etiqueta="Procedimientos" valor={numero(r.total)} detalle={variacion(r.total, ra.total)} icono="lista" />
              <Indicador
                etiqueta="Cumplimiento de meta"
                valor={r.cumplimiento == null ? "—" : porcentaje(r.cumplimiento)}
                detalle={`llegó dentro del tiempo esperado (${numero(r.conMeta)} con meta)`}
                alerta={cumpleAlerta}
                icono="check"
              />
              <Indicador etiqueta="Respuesta (mediana)" valor={duracion(r.respuestaMediana)} detalle={`90 % llega antes de ${duracion(r.respuesta90)}`} icono="navegar" />
              <Indicador etiqueta="Despacho (mediana)" valor={duracion(r.despachoMediana)} detalle={`antes: ${duracion(ra.despachoMediana)}`} icono="reloj" />
              <Indicador etiqueta="Llegada (mediana)" valor={duracion(r.llegadaMediana)} detalle={`antes: ${duracion(ra.llegadaMediana)}`} icono="auto" />
              <Indicador etiqueta="Cancelados" valor={numero(r.cancelados)} detalle={r.total ? `${porcentaje(r.cancelados / r.total)} del total` : ""} icono="cerrar" />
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
                  <p className="pequeno texto-3">Las claves en verde (baja) no tienen tiempo de respuesta comprometido y no entran en este cálculo.</p>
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

              <Tarjeta titulo="¿Cuánto tardamos en llegar?" subtitulo="Cantidad de procedimientos según minutos de respuesta, con las metas marcadas" className="ancho-2">
                <HistogramaRespuesta minutos={respuestas} />
              </Tarjeta>

              <Tarjeta titulo="Qué pasa" subtitulo="Claves más frecuentes, en procedimientos">
                <BarrasHorizontales unidad="Claves más frecuentes" filas={topClaves.map((c) => ({ etiqueta: `${c.clave} · ${obtenerClave(c.clave)?.nombre ?? ""}`, n: c.n }))} />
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
