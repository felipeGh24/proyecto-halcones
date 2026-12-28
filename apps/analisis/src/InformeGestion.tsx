import { useMemo } from "react";
import {
  analizarPatrones,
  analizarTerreno,
  clavesConCambio,
  cumplimientoPorSemaforo,
  duracion,
  fechaHora,
  frasesResumen,
  horaPorDia,
  numero,
  porcentaje,
  porTurno,
  RADIO_ZONA_M,
  ranking,
  resumen,
  textoCambio,
  textoDias,
  textoFranja,
  TURNOS,
  UNIDADES_VECINALES,
  useDatos,
  obtenerClave,
  etiquetaClave,
  zonasDeCalor,
  type ZonaCalor,
  cambioPuntos,
  cargaDeTrabajo,
  tiemposPorGrupo,
  conteoPorHora,
  franjaPico,
  horaEnRango,
  horasConDatos,
  textoHorario,
  type RangoHoras,
} from "@plataforma/datos";
import { LogoHalcones } from "@plataforma/ui";
import { nombreMes, nombrePeriodo, useFiltros, type Periodo } from "./filtros";
import { MapaCalorHoras } from "./graficos";

const DIA = 86400000;

/** Nombre del periodo para la portada: «Mensual · 07-nov al 07-dic 2026». */
function tituloPeriodo(periodo: Periodo, desde: number, hasta: number, mes: string | null = null) {
  if (mes) return `Mensual · ${nombreMes(mes)}`;
  const f = new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "short", timeZone: "America/Santiago" });
  const a = new Intl.DateTimeFormat("es-CL", { year: "numeric", timeZone: "America/Santiago" });
  const tipo = { 1: "Diario", 7: "Semanal", 30: "Mensual", 90: "Trimestral", 182: "Semestral", 365: "Anual" }[periodo];
  return `${tipo} · ${f.format(desde)} al ${f.format(hasta - 1)} ${a.format(hasta - 1)}`;
}

/** Junta todo lo que lleva el informe para el periodo y filtros elegidos en Análisis. */
export function useInforme() {
  const { procedimientos, reportes, historialTurnos, moviles } = useDatos();
  const { actual, anterior, estado, filtros, enHorario } = useFiltros();
  return useMemo(() => {
    const desde = filtros.desde ?? Date.now() - estado.periodo * DIA;
    const hasta = filtros.hasta ?? Date.now();
    const repPeriodo = reportes.filter((r) => {
      const t = Date.parse(r.creadoEn);
      return t >= desde && t < hasta && enHorario(r.creadoEn);
    });
    // Horario de los hechos: procedimientos y reportes de terreno del periodo (y del rango horario, si hay).
    const porHora = conteoPorHora([...actual.filter((p) => p.estado !== "cancelado").map((p) => p.creadoEn), ...repPeriodo.map((r) => r.creadoEn)]);
    const horario = { porHora, pico: franjaPico(porHora, 4), extremos: horasConDatos(porHora), rango: estado.horas };
    const zonas = zonasDeCalor(actual, anterior, repPeriodo);
    const claves = clavesConCambio(actual, anterior, 10);
    const validos = actual.filter((p) => p.estado !== "cancelado");
    return {
      periodo: estado.periodo,
      mes: estado.mes,
      titulo: tituloPeriodo(estado.periodo, desde, hasta, estado.mes),
      filtrosActivos: [
        estado.semaforo !== "todos" ? `semáforo ${estado.semaforo}` : null,
        estado.horas ? `de ${textoHorario(estado.horas)}` : null,
        estado.turno !== "todos" ? `turno ${TURNOS[estado.turno].etiqueta}` : null,
        estado.uv !== "todas" ? `UV ${String(estado.uv).padStart(2, "0")}` : null,
        estado.clave !== "todas" ? etiquetaClave(estado.clave) : null,
        estado.movil !== "todos" ? estado.movil : null,
        estado.origen !== "todos" ? (estado.origen === "terreno" ? "iniciados en terreno" : estado.origen === "planilla" ? "de la Planilla central" : "creados por la Central") : null,
      ].filter(Boolean) as string[],
      horario,
      actual,
      r: resumen(actual),
      ra: resumen(anterior),
      zonas,
      claves,
      frases: frasesResumen(actual, anterior, zonas, claves),
      uvs: ranking(validos, (p) => p.unidadVecinal, 10),
      matriz: horaPorDia(validos),
      turnos: porTurno(actual),
      semaforo: cumplimientoPorSemaforo(actual),
      terreno: analizarTerreno(reportes, procedimientos, historialTurnos, desde, hasta),
      porBarrio: tiemposPorGrupo(actual, anterior, (p) => [p.barrio ? p.barrio.replace(/^Barrio /, "") : ""]),
      carga: cargaDeTrabajo(historialTurnos, actual, reportes, moviles, desde, hasta),
      recomendaciones: analizarPatrones(procedimientos, hasta, Math.max(28, Math.min(estado.periodo, 84)), reportes).recomendaciones.slice(0, 5),
    };
  }, [procedimientos, reportes, historialTurnos, moviles, actual, anterior, estado, filtros.desde, filtros.hasta, enHorario]);
}

export type DatosInforme = ReturnType<typeof useInforme>;

/* ---------- Hechos por hora del día (SVG propio, se imprime sin internet) ---------- */

function BarrasPorHora({ porHora, rango, pico }: { porHora: number[]; rango: RangoHoras | null; pico: RangoHoras | null }) {
  const max = Math.max(1, ...porHora);
  const W = 720, H = 150, base = 120, ancho = W / 24;
  return (
    <figure className="informe-doc__horas">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Procedimientos y reportes por hora del día">
        {porHora.map((n, h) => {
          const alto = (n / max) * (base - 14);
          const enPico = pico ? horaEnRango(h, pico) : false;
          const fuera = rango ? !horaEnRango(h, rango) : false;
          return (
            <g key={h}>
              <rect x={h * ancho + 3} y={base - alto} width={ancho - 6} height={Math.max(alto, n ? 1 : 0)} rx="2" fill={fuera ? "#D0D5DD" : enPico ? "#B42318" : "#2E5AAC"}>
                <title>{`${String(h).padStart(2, "0")}:00 – ${String(h).padStart(2, "0")}:59: ${n}`}</title>
              </rect>
              {n > 0 && <text x={h * ancho + ancho / 2} y={base - alto - 3} textAnchor="middle" fontSize="9" fill="#475467">{n}</text>}
              <text x={h * ancho + ancho / 2} y={base + 14} textAnchor="middle" fontSize="10" fill="#475467">{String(h).padStart(2, "0")}</text>
            </g>
          );
        })}
        <line x1="0" x2={W} y1={base} y2={base} stroke="#D0D5DD" />
      </svg>
      <figcaption className="informe-doc__nota">Hechos por hora del día (hora de Chile). En rojo, la franja de 4 horas con más hechos.{rango ? " En gris, las horas fuera del rango elegido." : ""}</figcaption>
    </figure>
  );
}

/* ---------- Mapa de zonas de calor (SVG propio, se imprime sin depender de internet) ---------- */

const ESCALA = ["#F2F4F7", "#FEE8C8", "#FDBB84", "#FC8D59", "#E34A33", "#B30000"];

export function MapaZonas({ zonas, porUV }: { zonas: ZonaCalor[]; porUV: Map<number, number> }) {
  const geo = useMemo(() => {
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const f of UNIDADES_VECINALES.features)
      for (const [lng, lat] of f.geometry.coordinates[0]) {
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
        minLng = Math.min(minLng, lng);
        maxLng = Math.max(maxLng, lng);
      }
    const cos = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
    const W = 560;
    const k = W / ((maxLng - minLng) * cos);
    const H = (maxLat - minLat) * k;
    const xy = (lat: number, lng: number) => [(lng - minLng) * cos * k + 10, (maxLat - lat) * k + 10] as const;
    return { W: W + 20, H: H + 20, xy, k };
  }, []);
  const max = Math.max(1, ...porUV.values());
  const color = (n: number) => (n === 0 ? ESCALA[0] : ESCALA[Math.min(5, 1 + Math.floor((n / max) * 4.999))]);
  const radio = (RADIO_ZONA_M / 111320) * geo.k;
  return (
    <figure className="mapa-zonas">
      <svg viewBox={`0 0 ${geo.W} ${geo.H}`} role="img" aria-label="Mapa de Conchalí con las zonas de calor del periodo">
        {UNIDADES_VECINALES.features.map((f) => {
          const n = porUV.get(f.properties.uv) ?? 0;
          const d = f.geometry.coordinates[0].map(([lng, lat], i) => `${i ? "L" : "M"}${geo.xy(lat, lng).join(",")}`).join("") + "Z";
          return (
            <path key={f.properties.uv} d={d} fill={color(n)} stroke="#fff" strokeWidth="1.2">
              <title>{`UV ${f.properties.uv} · ${f.properties.barrio}: ${n} procedimientos`}</title>
            </path>
          );
        })}
        {zonas.map((z) => {
          const [x, y] = geo.xy(z.centro.lat, z.centro.lng);
          return (
            <g key={z.rango}>
              <circle cx={x} cy={y} r={radio} fill="rgba(17,24,39,.10)" stroke="#111827" strokeWidth="2" strokeDasharray="5 3" />
              <circle cx={x} cy={y} r="12" fill="#111827" />
              <text x={x} y={y + 4.5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">
                {z.rango}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mapa-zonas__leyenda">
        <span>Procedimientos por unidad vecinal:</span>
        {ESCALA.map((c, i) => (
          <i key={c} style={{ background: c }} title={i === 0 ? "Sin casos" : undefined} />
        ))}
        <span>menos → más</span>
        <span className="mapa-zonas__circulo">
          <b>1</b> zona de calor (radio ~{RADIO_ZONA_M} m)
        </span>
      </figcaption>
    </figure>
  );
}

/* ---------- Documento ---------- */

const signo = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${porcentaje(Math.abs(v))}`);
const varRel = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : a / b - 1);

export function DocumentoInforme({ d, autor, demo, conDatos }: { d: DatosInforme; autor: string; demo: boolean; conDatos: boolean }) {
  const porUV = useMemo(() => {
    const m = new Map<number, number>();
    d.actual.filter((p) => p.estado !== "cancelado").forEach((p) => p.unidadVecinal != null && m.set(p.unidadVecinal, (m.get(p.unidadVecinal) ?? 0) + 1));
    return m;
  }, [d.actual]);
  const nombreUV = (uv: number) => {
    const f = UNIDADES_VECINALES.features.find((x) => x.properties.uv === uv);
    return `UV ${String(uv).padStart(2, "0")}${f ? ` · ${f.properties.barrio}` : ""}`;
  };
  const kpis = [
    { e: "Procedimientos", v: numero(d.r.total - d.r.cancelados), c: varRel(d.r.total - d.r.cancelados, d.ra.total - d.ra.cancelados), malo: "sube" },
    { e: "Dentro de meta", v: d.r.cumplimiento == null ? "—" : porcentaje(d.r.cumplimiento), c: d.r.cumplimiento != null && d.ra.cumplimiento != null ? d.r.cumplimiento - d.ra.cumplimiento : null, malo: "baja", puntos: true },
    { e: "Llegada (mediana)", v: duracion(d.r.llegadaMediana), c: varRel(d.r.llegadaMediana, d.ra.llegadaMediana), malo: "sube" },
    { e: "Respuesta total (mediana)", v: duracion(d.r.respuestaMediana), c: varRel(d.r.respuestaMediana, d.ra.respuestaMediana), malo: "sube" },
    { e: "Zonas de calor", v: numero(d.zonas.length), c: null, malo: "" },
  ];
  const t = d.terreno;
  return (
    <article className="informe-doc">
      {/* Página 1: portada y resumen ejecutivo */}
      <section className="informe-doc__pagina">
        <header className="informe-doc__portada">
          <LogoHalcones alto={56} conTexto />
          <div>
            <p className="informe-doc__antetitulo">Municipalidad de Conchalí · Dirección de Seguridad Pública</p>
            <h1>{d.mes ? "Informe mensual de gestión" : "Informe de gestión"}</h1>
            <p className="informe-doc__periodo">{d.titulo}</p>
            <p className="informe-doc__periodo">Rango horario: {d.horario.rango ? `de ${textoHorario(d.horario.rango)}` : "las 24 horas"}</p>
            <p className="informe-doc__meta">
              Generado el {fechaHora(new Date().toISOString())} por {autor}
              {d.filtrosActivos.length > 0 ? ` · Filtros: ${d.filtrosActivos.join(", ")}` : ""}
            </p>
          </div>
        </header>
        {demo && <p className="informe-doc__demo">DOCUMENTO DE DEMOSTRACIÓN · DATOS FICTICIOS</p>}

        <h2>Resumen</h2>
        <div className="informe-doc__kpis">
          {kpis.map((k) => (
            <div key={k.e}>
              <span>{k.e}</span>
              <b className="num">{k.v}</b>
              {k.c != null && (
                <small className={(k.malo === "sube" ? k.c > 0.02 : k.c < -0.02) ? "peor" : (k.malo === "sube" ? k.c < -0.02 : k.c > 0.02) ? "mejor" : ""}>
                  {k.puntos ? `${k.c > 0 ? "+" : k.c < 0 ? "−" : ""}${numero(Math.abs(k.c) * 100, 0)} pts` : signo(k.c)} vs periodo anterior
                </small>
              )}
            </div>
          ))}
        </div>
        <ul className="informe-doc__frases">
          {d.frases.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </section>

      {/* Zonas de calor */}
      <section className="informe-doc__pagina">
        <h2>Zonas de calor</h2>
        <p className="informe-doc__nota">
          Calculadas por el sistema: áreas de unos 750 × 750 m donde se concentraron los procedimientos del periodo ({(d.mes ? nombreMes(d.mes) : nombrePeriodo(d.periodo)).toLowerCase()}). La presencia
          cuenta los reportes de patrullaje preventivo y punto estático hechos dentro de cada zona.
        </p>
        {d.zonas.length === 0 ? (
          <p>No hay suficientes procedimientos en el periodo para identificar zonas de calor.</p>
        ) : (
          <>
            <MapaZonas zonas={d.zonas} porUV={porUV} />
            <table className="informe-doc__tabla">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Zona</th>
                  <th className="num">Casos</th>
                  <th className="num">% total</th>
                  <th>Cambio</th>
                  <th>Cuándo</th>
                  <th>Qué</th>
                  <th className="num">Llegada</th>
                  <th className="num">Presencia</th>
                </tr>
              </thead>
              <tbody>
                {d.zonas.map((z) => (
                  <tr key={z.rango}>
                    <td>
                      <b>{z.rango}</b>
                    </td>
                    <td>{z.nombre}</td>
                    <td className="num">{z.n}</td>
                    <td className="num">{porcentaje(z.participacion)}</td>
                    <td>{z.variacion == null ? "nueva" : signo(z.variacion)}</td>
                    <td>
                      {textoFranja(z.franja)} h · {textoDias(z.diasTop)}
                    </td>
                    <td>{z.claves.map((c) => obtenerClave(c.numero)?.nombre ?? c.numero).join(", ")}</td>
                    <td className="num">{duracion(z.respuestaMediana)}</td>
                    <td className={`num${z.presencia === 0 ? " peor" : ""}`}>{z.presencia}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      {/* Qué pasó: claves y sectores */}
      <section className="informe-doc__pagina">
        <h2>Tipos de hecho más frecuentes</h2>
        <table className="informe-doc__tabla">
          <thead>
            <tr>
              <th>Clave</th>
              <th className="num">Casos</th>
              <th className="num">Periodo anterior</th>
              <th>Cambio</th>
            </tr>
          </thead>
          <tbody>
            {d.claves.map((c) => (
              <tr key={c.numero}>
                <td>
                  {c.numero} · {c.nombre}
                </td>
                <td className="num">{c.n}</td>
                <td className="num">{c.anterior}</td>
                <td>{textoCambio(c.variacion).replace(" frente al periodo anterior", "")}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>Unidades vecinales con más procedimientos</h2>
        <table className="informe-doc__tabla">
          <thead>
            <tr>
              <th>Unidad vecinal</th>
              <th className="num">Casos</th>
              <th className="num">% total</th>
            </tr>
          </thead>
          <tbody>
            {d.uvs.map((u) => (
              <tr key={u.clave}>
                <td>{nombreUV(u.clave)}</td>
                <td className="num">{u.n}</td>
                <td className="num">{porcentaje(u.n / Math.max(1, d.r.total - d.r.cancelados))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Cuándo y con qué rapidez */}
      <section className="informe-doc__pagina">
        <h2>Rango horario de los hechos</h2>
        <p>
          {d.horario.rango ? <>Este informe considera solo lo ocurrido <b>de {textoHorario(d.horario.rango)}</b>. </> : <>Este informe considera las 24 horas. </>}
          {d.horario.extremos ? (
            <>
              Los procedimientos y reportes del periodo van de las <b>{String(d.horario.extremos.primera).padStart(2, "0")}:00</b> a las <b>{String(d.horario.extremos.ultima).padStart(2, "0")}:59</b>
              {d.horario.pico ? (
                <>
                  ; la franja de 4 horas con más hechos es <b>de {textoHorario(d.horario.pico.rango)}</b>, con {numero(d.horario.pico.n)} ({porcentaje(d.horario.pico.parte)} del total).
                </>
              ) : "."}
            </>
          ) : (
            "No hay hechos en el periodo."
          )}
        </p>
        <BarrasPorHora porHora={d.horario.porHora} rango={d.horario.rango} pico={d.horario.pico?.rango ?? null} />
        <h2>Día y hora</h2>
        <p className="informe-doc__nota">Más oscuro = más procedimientos.</p>
        <MapaCalorHoras matriz={d.matriz} />
        <h2>Por turno de Central</h2>
        <table className="informe-doc__tabla">
          <thead>
            <tr>
              <th>Turno</th>
              <th className="num">Casos</th>
              <th className="num">Dentro de meta</th>
              <th className="num">Respuesta (mediana)</th>
            </tr>
          </thead>
          <tbody>
            {d.turnos.map((x) => (
              <tr key={x.turno}>
                <td>
                  {TURNOS[x.turno].etiqueta} · {TURNOS[x.turno].horario}
                </td>
                <td className="num">{x.n}</td>
                <td className="num">{x.cumplimiento == null ? "—" : porcentaje(x.cumplimiento)}</td>
                <td className="num">{duracion(x.respuestaMediana)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>Por barrio</h2>
        <table className="informe-doc__tabla">
          <thead>
            <tr>
              <th>Barrio</th>
              <th className="num">Casos</th>
              <th className="num">Despacho</th>
              <th className="num">Llegada</th>
              <th className="num">Dentro de meta</th>
              <th>Frente al periodo anterior</th>
            </tr>
          </thead>
          <tbody>
            {d.porBarrio.map((x) => (
              <tr key={x.grupo}>
                <td>{x.grupo}</td>
                <td className="num">{x.n}</td>
                <td className="num">{duracion(x.despacho)}</td>
                <td className="num">{duracion(x.llegada)}</td>
                <td className="num">{x.cumplimiento == null ? "—" : porcentaje(x.cumplimiento)}</td>
                <td>{cambioPuntos(x.cumplimiento, x.anterior.cumplimiento).texto.replace(" vs periodo anterior", "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>Tiempos de respuesta por prioridad</h2>
        <table className="informe-doc__tabla">
          <thead>
            <tr>
              <th>Semáforo</th>
              <th className="num">Con meta</th>
              <th className="num">Llegaron a tiempo</th>
              <th className="num">Cumplimiento</th>
            </tr>
          </thead>
          <tbody>
            {(["rojo", "amarillo"] as const).map((s) => (
              <tr key={s}>
                <td>{s === "rojo" ? "Rojo (crítica y alta)" : "Amarillo (media)"}</td>
                <td className="num">{d.semaforo[s].total}</td>
                <td className="num">{d.semaforo[s].dentro}</td>
                <td className="num">{d.semaforo[s].total ? porcentaje(d.semaforo[s].dentro / d.semaforo[s].total) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Terreno y recomendaciones */}
      <section className="informe-doc__pagina">
        <h2>Carga de trabajo por móvil</h2>
        {d.carga.porMovil.length === 0 ? (
          <p className="informe-doc__nota">Sin turnos cerrados en el periodo.</p>
        ) : (
          <>
            <p className="informe-doc__nota">
              {d.carga.preventivoFlota == null ? "" : `La flota dedicó ${porcentaje(d.carga.preventivoFlota)} del tiempo de turno a patrullaje preventivo (tiempo libre de procedimientos).`}
            </p>
            <table className="informe-doc__tabla">
              <thead>
                <tr>
                  <th>Móvil</th>
                  <th className="num">Turnos</th>
                  <th className="num">Procedimientos</th>
                  <th className="num">Por turno</th>
                  <th className="num">Patrullaje preventivo</th>
                  <th className="num">Reportes preventivos</th>
                </tr>
              </thead>
              <tbody>
                {d.carga.porMovil.slice(0, 12).map((x) => (
                  <tr key={x.nombre}>
                    <td>{x.nombre}</td>
                    <td className="num">{x.turnos}</td>
                    <td className="num">{x.procedimientos}</td>
                    <td className="num">{x.porTurno == null ? "—" : x.porTurno.toFixed(1).replace(".", ",")}</td>
                    <td className="num">{x.preventivo == null ? "—" : porcentaje(x.preventivo)}</td>
                    <td className="num">{x.reportesPreventivos}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <h2>Trabajo en terreno</h2>
        <div className="informe-doc__kpis informe-doc__kpis--4">
          <div>
            <span>Turnos de patrulla</span>
            <b className="num">{numero(t.turnos)}</b>
          </div>
          <div>
            <span>Horas en terreno</span>
            <b className="num">{numero(t.horasEnTurno, 0)}</b>
          </div>
          <div>
            <span>Km recorridos</span>
            <b className="num">{numero(t.kmRecorridos, 0)}</b>
          </div>
          <div>
            <span>Reportes de terreno</span>
            <b className="num">{numero(t.total)}</b>
            <small>
              {t.porTipo.patrullaje_preventivo} patrullajes · {t.porTipo.punto_estatico} puntos estáticos
            </small>
          </div>
        </div>
        {t.brechas.length > 0 && (
          <>
            <h3>Sectores con más conflicto que presencia preventiva</h3>
            <ul className="informe-doc__frases">
              {t.brechas.slice(0, 3).map((b) => (
                <li key={b.uv}>
                  {nombreUV(b.uv)}: {b.procedimientos} procedimientos y {b.presencia} {b.presencia === 1 ? "reporte" : "reportes"} de presencia preventiva.
                </li>
              ))}
            </ul>
          </>
        )}
        <h2>Recomendaciones del sistema</h2>
        {d.recomendaciones.length === 0 ? (
          <p>Sin recomendaciones: no hay patrones con suficiente evidencia.</p>
        ) : (
          <ol className="informe-doc__recs">
            {d.recomendaciones.map((r) => (
              <li key={r.id}>
                <b>{r.titulo}</b>
                <span>{r.resumen}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="informe-doc__nota">
          Las recomendaciones salen del análisis automático de patrones (últimas semanas) y son una ayuda para decidir; no reemplazan el criterio de la jefatura.
        </p>
        <footer className="informe-doc__pie">
          {conDatos ? "Documento de uso interno." : "Versión sin datos personales."} Plataforma de Seguridad Pública · Conchalí · Generado por {autor}.
        </footer>
      </section>
    </article>
  );
}
