import { Fragment, useEffect, useMemo, useState } from "react";
import {
  bonito,
  cargarTablaServicios,
  contar,
  csvServicios,
  HORARIO_TURNO,
  mensajeDeError,
  MODO_SERVIDOR,
  numero,
  porcentaje,
  tablaPorIngreso,
  tablaPuntosFijos,
  TIPOS_PUNTO_FIJO,
  TURNOS_SERVICIO,
  useDatos,
  type Conteo,
  type FilaServicio,
} from "@plataforma/datos";
import { Boton, Cargando, Indicador, Segmentos, Tarjeta, Vacio, avisar } from "@plataforma/ui";
import { MarcoAnalisis } from "./MarcoAnalisis";

/** Periodos: cada mes del año en curso y del anterior, o el año completo. */
type Periodo = { clave: string; texto: string; desde: number; hasta: number };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function periodos(ahora = new Date()): Periodo[] {
  const lista: Periodo[] = [];
  for (let i = 0; i < 13; i++) {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - i, 1);
    const fin = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const texto = `${MESES[d.getMonth()].replace(/^./, (c) => c.toUpperCase())} ${d.getFullYear()}${i === 0 ? " (en curso)" : ""}`;
    lista.push({ clave: `${d.getFullYear()}-${d.getMonth() + 1}`, texto, desde: d.getTime(), hasta: fin.getTime() });
  }
  const a = ahora.getFullYear();
  lista.push({ clave: `${a}`, texto: `Año ${a} completo`, desde: new Date(a, 0, 1).getTime(), hasta: new Date(a + 1, 0, 1).getTime() });
  lista.push({ clave: `${a - 1}`, texto: `Año ${a - 1} completo`, desde: new Date(a - 1, 0, 1).getTime(), hasta: new Date(a, 0, 1).getTime() });
  return lista;
}

const nombreTurno = (t: string) => `${bonito(t)} (${HORARIO_TURNO[t as keyof typeof HORARIO_TURNO]})`;
const nombreIngreso = (t: string) => bonito(t.replace(/_/g, " ").replace(/ 1425$/, " 1425"));
const nombreBarrio = (b: string | null) => (b ? b.replace(/^Barrio /, "") : "—");

/** Celdas «servicios · reportes» por turno y total. */
function Celdas({ c, fuerte }: { c: Conteo; fuerte?: boolean }) {
  const n = (v: number) => (v ? numero(v) : <span className="servicios__cero">—</span>);
  return (
    <>
      {TURNOS_SERVICIO.map((t) => (
        <Fragment key={t}>
          <td className="num servicios__s">{n(c.porTurno[t].s)}</td>
          <td className="num">{n(c.porTurno[t].r)}</td>
        </Fragment>
      ))}
      <td className={`num servicios__s servicios__total${fuerte ? " servicios__fuerte" : ""}`}>{n(c.total.s)}</td>
      <td className={`num servicios__total${fuerte ? " servicios__fuerte" : ""}`}>{n(c.total.r)}</td>
    </>
  );
}

function Cabecera({ primeras }: { primeras: string[] }) {
  return (
    <thead>
      <tr>
        {primeras.map((p, i) => (
          <th key={i} rowSpan={2}>
            {p}
          </th>
        ))}
        {TURNOS_SERVICIO.map((t) => (
          <th key={t} colSpan={2} className="servicios__turno">
            {nombreTurno(t)}
          </th>
        ))}
        <th colSpan={2} className="servicios__turno servicios__total">
          Total
        </th>
      </tr>
      <tr>
        {[...TURNOS_SERVICIO, "total"].map((t) => (
          <Fragment key={t}>
            <th className="num servicios__s" title="1 servicio = mismo punto o patrulla, mismo día y turno">
              Servicios
            </th>
            <th className="num">Reportes</th>
          </Fragment>
        ))}
      </tr>
    </thead>
  );
}

async function exportarXlsx(filas: FilaServicio[], periodo: string) {
  const ExcelJS = (await import("exceljs")).default;
  const libro = new ExcelJS.Workbook();
  libro.creator = "Plataforma de Seguridad Pública · Conchalí";
  const turnos = TURNOS_SERVICIO.flatMap((t) => [`${t} · SERVICIOS`, `${t} · REPORTES`]);
  const fila = (c: Conteo) => [...TURNOS_SERVICIO.flatMap((t) => [c.porTurno[t].s, c.porTurno[t].r]), c.total.s, c.total.r];
  const estilo = (h: import("exceljs").Worksheet) => {
    h.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    h.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D3A6E" } };
    h.views = [{ state: "frozen", ySplit: 1 }];
    h.columns.forEach((c, i) => (c.width = i < 2 ? 42 : 16));
  };

  const h1 = libro.addWorksheet("Por tipo y turno");
  h1.addRow(["TIPO DE INGRESO", "TIPO REPORTE", ...turnos, "TOTAL SERVICIOS", "TOTAL REPORTES"]);
  for (const g of tablaPorIngreso(filas)) {
    for (const t of g.tipos) h1.addRow([g.ingreso, t.tipo, ...fila(t.conteo)]);
    const r = h1.addRow([`Total ${g.ingreso}`, "", ...fila(g.total)]);
    r.font = { bold: true };
  }
  const tot = h1.addRow(["SUMA TOTAL", "", ...fila(contar(filas))]);
  tot.font = { bold: true };
  estilo(h1);

  const h2 = libro.addWorksheet("Puntos fijos");
  h2.addRow(["TIPO DE PUNTO FIJO", "PUNTO FIJO", "BARRIO", "UNIDAD VECINAL", ...turnos, "TOTAL SERVICIOS", "TOTAL REPORTES"]);
  for (const p of tablaPuntosFijos(filas)) h2.addRow([p.tipoPunto, p.punto, nombreBarrio(p.barrio), p.uv ?? "", ...fila(p.conteo)]);
  estilo(h2);

  const h3 = libro.addWorksheet("Datos");
  for (const l of csvServicios(filas).split("\r\n")) h3.addRow(l.split(";").map((v, i) => (i >= 8 && v !== "" && !isNaN(Number(v)) ? Number(v) : v.replace(/^"|"$/g, ""))));
  estilo(h3);

  const buf = await libro.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `servicios-planilla-${periodo.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function Servicios() {
  const { reportes } = useDatos();
  // En producción la tabla viene de la base; los reportes locales solo cuentan en demostración.
  const locales = MODO_SERVIDOR ? null : reportes;
  const lista = useMemo(() => periodos(), []);
  const [clave, setClave] = useState(lista[1].clave);
  const periodo = lista.find((p) => p.clave === clave) ?? lista[1];
  const [filas, setFilas] = useState<FilaServicio[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ingreso, setIngreso] = useState("");
  const [barrio, setBarrio] = useState("");
  const [uv, setUv] = useState("");
  const [soloNovedad, setSoloNovedad] = useState(false);
  const [tipoPunto, setTipoPunto] = useState<string>("todos");
  const [busca, setBusca] = useState("");
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const [verTodos, setVerTodos] = useState(false);

  useEffect(() => {
    let vivo = true;
    setFilas(null);
    setError(null);
    cargarTablaServicios(periodo.desde, periodo.hasta, locales ?? [])
      .then((f) => vivo && setFilas(f))
      .catch((e) => vivo && setError(mensajeDeError(e)));
    return () => {
      vivo = false;
    };
    // En demostración se recalcula cuando cambian los reportes locales.
  }, [periodo.desde, periodo.hasta, locales]);

  const filtradas = useMemo(
    () =>
      (filas ?? []).filter(
        (f) =>
          (!ingreso || f.tipoIngreso === ingreso) &&
          (!barrio || f.barrio === barrio) &&
          (!uv || String(f.uv) === uv) &&
          (!soloNovedad || f.novedad),
      ),
    [filas, ingreso, barrio, uv, soloNovedad],
  );
  const total = useMemo(() => contar(filtradas), [filtradas]);
  const porIngreso = useMemo(() => tablaPorIngreso(filtradas), [filtradas]);
  const puntos = useMemo(() => tablaPuntosFijos(filtradas), [filtradas]);
  const puntosVisibles = useMemo(() => {
    const q = busca.trim().toUpperCase();
    return puntos.filter((p) => (tipoPunto === "todos" || p.tipoPunto === tipoPunto) && (!q || p.punto.includes(q) || nombreBarrio(p.barrio).toUpperCase().includes(q)));
  }, [puntos, tipoPunto, busca]);
  const porTipoPunto = useMemo(() => {
    const m = new Map<string, { puntos: number; c: Conteo }>();
    for (const p of puntos) {
      const e = m.get(p.tipoPunto) ?? { puntos: 0, c: contar([]) };
      e.puntos++;
      for (const t of TURNOS_SERVICIO) {
        e.c.porTurno[t].s += p.conteo.porTurno[t].s;
        e.c.porTurno[t].r += p.conteo.porTurno[t].r;
      }
      e.c.total.s += p.conteo.total.s;
      e.c.total.r += p.conteo.total.r;
      m.set(p.tipoPunto, e);
    }
    return m;
  }, [puntos]);

  const opciones = useMemo(() => {
    const f = filas ?? [];
    return {
      ingresos: [...new Set(f.map((x) => x.tipoIngreso))].sort(),
      barrios: [...new Set(f.map((x) => x.barrio).filter((b): b is string => !!b))].sort(),
      uvs: [...new Set(f.map((x) => x.uv).filter((u): u is number => u != null))].sort((a, b) => a - b),
    };
  }, [filas]);

  const conNovedad = filtradas.reduce((n, f) => n + (f.novedad ? f.reportes : 0), 0);
  const turnoMayor = [...TURNOS_SERVICIO].sort((a, b) => total.porTurno[b].r - total.porTurno[a].r)[0];
  const alternar = (k: string) =>
    setAbiertos((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const filtrosActivos = !!(ingreso || barrio || uv || soloNovedad);

  const sel = (etiqueta: string, valor: string, cambiar: (v: string) => void, ops: { v: string; t: string }[], todos = "Todos") => (
    <label className="filtros__grupo">
      <span className="ui-campo__etiqueta">{etiqueta}</span>
      <select className="ui-entrada" value={valor} onChange={(e) => cambiar(e.target.value)}>
        <option value="">{todos}</option>
        {ops.map((o) => (
          <option key={o.v} value={o.v}>
            {o.t}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <MarcoAnalisis titulo="Servicios y puntos fijos" subtitulo={`${periodo.texto} · tabla dinámica de la Planilla central, actualizada sola`}>
      <div className="analisis servicios">
        <div className="ui-tarjeta filtros servicios__filtros no-imprimir">
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Periodo</span>
            <select className="ui-entrada" value={clave} onChange={(e) => setClave(e.target.value)}>
              {lista.map((p) => (
                <option key={p.clave} value={p.clave}>
                  {p.texto}
                </option>
              ))}
            </select>
          </label>
          {sel("Tipo de ingreso", ingreso, setIngreso, opciones.ingresos.map((v) => ({ v, t: nombreIngreso(v) })))}
          {sel("Barrio", barrio, setBarrio, opciones.barrios.map((v) => ({ v, t: nombreBarrio(v) })))}
          {sel("Unidad vecinal", uv, setUv, opciones.uvs.map((v) => ({ v: String(v), t: `UV ${v}` })), "Todas")}
          <label className="servicios__check">
            <input type="checkbox" checked={soloNovedad} onChange={(e) => setSoloNovedad(e.target.checked)} /> Solo hechos con novedad
          </label>
          <div className="servicios__acciones">
            {filtrosActivos && (
              <Boton variante="fantasma" onClick={() => (setIngreso(""), setBarrio(""), setUv(""), setSoloNovedad(false))}>
                Quitar filtros
              </Boton>
            )}
            <Boton
              variante="secundario"
              icono="descargar"
              disabled={!filtradas.length}
              onClick={() => exportarXlsx(filtradas, periodo.texto).catch((e) => avisar(`No se pudo exportar: ${mensajeDeError(e)}`))}
            >
              Descargar Excel
            </Boton>
            <Boton variante="fantasma" icono="imprimir" onClick={() => window.print()}>
              Imprimir
            </Boton>
          </div>
        </div>

        {error ? (
          <div className="ui-tarjeta">
            <Vacio icono="alerta" titulo="No se pudo cargar la tabla">
              {error}
            </Vacio>
          </div>
        ) : !filas ? (
          <div className="ui-tarjeta">
            <Cargando texto="Calculando servicios y reportes…" />
          </div>
        ) : !filtradas.length ? (
          <div className="ui-tarjeta">
            <Vacio icono="lista" titulo={filas.length ? "Sin registros con estos filtros" : "La planilla no tiene registros en este periodo"}>
              {filas.length ? "Quita algún filtro o elige otro periodo." : "Elige otro mes en «Periodo»."}
            </Vacio>
          </div>
        ) : (
          <>
            <div className="ui-tarjeta kpis">
              <Indicador etiqueta="Reportes" valor={numero(total.total.r)} detalle="registros de la planilla" icono="lista" />
              <Indicador etiqueta="Servicios" valor={numero(total.total.s)} detalle={`${numero(total.total.r / Math.max(1, total.total.s))} reportes por servicio`} icono="escudoCheck" />
              <Indicador
                etiqueta="Puntos fijos"
                valor={numero(puntos.length)}
                detalle={`${numero(puntos.reduce((n, p) => n + p.conteo.total.s, 0))} servicios de punto estático`}
                icono="pin"
              />
              <Indicador etiqueta="Hechos con novedad" valor={numero(conNovedad)} detalle={porcentaje(conNovedad / Math.max(1, total.total.r))} icono="alerta" />
              <Indicador etiqueta="Turno con más reportes" valor={bonito(turnoMayor.split(" ")[0])} detalle={`${numero(total.porTurno[turnoMayor].r)} · ${HORARIO_TURNO[turnoMayor]}`} icono="reloj" />
              <Indicador
                etiqueta="Tipo más frecuente"
                valor={porIngreso[0]?.tipos[0] ? numero(porIngreso[0].tipos[0].conteo.total.r) : "—"}
                detalle={porIngreso[0]?.tipos[0] ? bonito(porIngreso[0].tipos[0].tipo) : ""}
                icono="grafico"
              />
            </div>

            <div className="servicios__turnos ui-tarjeta">
              {TURNOS_SERVICIO.map((t) => {
                const r = total.porTurno[t].r;
                return (
                  <div key={t} className="servicios__barra" title={`${numero(r)} reportes · ${numero(total.porTurno[t].s)} servicios`}>
                    <span>{nombreTurno(t)}</span>
                    <div className="servicios__pista">
                      <div className={`servicios__relleno servicios__relleno--${t.split(" ")[0].toLowerCase()}`} style={{ width: `${(r / Math.max(1, total.total.r)) * 100}%` }} />
                    </div>
                    <b>{numero(r)}</b>
                    <small>{porcentaje(r / Math.max(1, total.total.r))}</small>
                  </div>
                );
              })}
            </div>

            <Tarjeta
              titulo="Servicios y reportes por tipo y turno"
              subtitulo="Toca un tipo de ingreso para ver sus tipos de reporte. 1 servicio = mismo punto o patrulla, mismo día y turno; en patrullajes y requerimientos cada reporte es un servicio."
              sinRelleno
              acciones={
                <Boton variante="fantasma" onClick={() => setAbiertos(abiertos.size ? new Set() : new Set(porIngreso.map((g) => g.ingreso)))}>
                  {abiertos.size ? "Contraer todo" : "Expandir todo"}
                </Boton>
              }
            >
              <div className="tabla-scroll">
                <table className="ui-tabla servicios__tabla">
                  <Cabecera primeras={["Tipo de ingreso / tipo de reporte"]} />
                  <tbody>
                    {porIngreso.map((g) => {
                      const abierto = abiertos.has(g.ingreso);
                      return (
                        <Fragment key={g.ingreso}>
                          <tr className="servicios__grupo" onClick={() => alternar(g.ingreso)}>
                            <td>
                              <button type="button" className="servicios__abrir" aria-expanded={abierto}>
                                <span aria-hidden>{abierto ? "▾" : "▸"}</span> {nombreIngreso(g.ingreso)}
                                <small> · {g.tipos.length} {g.tipos.length === 1 ? "tipo" : "tipos"}</small>
                              </button>
                            </td>
                            <Celdas c={g.total} fuerte />
                          </tr>
                          {abierto &&
                            g.tipos.map((t) => (
                              <tr key={t.tipo} className="servicios__hijo">
                                <td>{bonito(t.tipo)}</td>
                                <Celdas c={t.conteo} />
                              </tr>
                            ))}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="servicios__suma">
                      <td>Suma total</td>
                      <Celdas c={total} fuerte />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Tarjeta>

            <Tarjeta
              titulo="Puntos fijos por turno"
              subtitulo="Puntos estáticos: dónde, cuántos servicios y cuántos reportes en cada turno. En Metro y domicilios en custodia, varios halcones en el mismo turno cuentan como un servicio."
              sinRelleno
            >
              <div className="servicios__tipos no-imprimir">
                <Segmentos
                  etiqueta="Tipo de punto fijo"
                  valor={tipoPunto}
                  onCambio={setTipoPunto}
                  opciones={[
                    { valor: "todos", texto: `Todos (${puntos.length})` },
                    ...TIPOS_PUNTO_FIJO.filter((t) => porTipoPunto.has(t)).map((t) => ({ valor: t, texto: `${bonito(t)} (${porTipoPunto.get(t)!.puntos})` })),
                  ]}
                />
                <input className="ui-entrada servicios__busca" placeholder="Buscar punto o barrio…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar punto fijo" />
              </div>
              {tipoPunto === "todos" && (
                <div className="tabla-scroll">
                  <table className="ui-tabla servicios__tabla">
                    <Cabecera primeras={["Tipo de punto fijo", "Puntos"]} />
                    <tbody>
                      {[...porTipoPunto.entries()].map(([t, e]) => (
                        <tr key={t} className="servicios__grupo" onClick={() => setTipoPunto(t)}>
                          <td>{bonito(t)}</td>
                          <td className="num">{numero(e.puntos)}</td>
                          <Celdas c={e.c} fuerte />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {puntosVisibles.length === 0 ? (
                <Vacio icono="buscar" titulo="Ningún punto fijo coincide" />
              ) : (
                <div className="tabla-scroll">
                  <table className="ui-tabla servicios__tabla servicios__tabla--puntos">
                    <Cabecera primeras={["Punto fijo", "Tipo", "Barrio", "UV"]} />
                    <tbody>
                      {(verTodos ? puntosVisibles : puntosVisibles.slice(0, 40)).map((p) => (
                        <tr key={p.punto}>
                          <td className="servicios__punto">{p.punto}</td>
                          <td>{bonito(p.tipoPunto)}</td>
                          <td>{nombreBarrio(p.barrio)}</td>
                          <td className="num">{p.uv ?? "—"}</td>
                          <Celdas c={p.conteo} />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {puntosVisibles.length > 40 && (
                <div className="servicios__mas no-imprimir">
                  <Boton variante="fantasma" onClick={() => setVerTodos(!verTodos)}>
                    {verTodos ? "Ver solo los 40 con más reportes" : `Ver los ${numero(puntosVisibles.length)} puntos`}
                  </Boton>
                </div>
              )}
            </Tarjeta>

            <p className="servicios__nota">
              Turnos por la hora del registro: primer turno 07–14, segundo 14–22 y tercero 22–07 (lo de la madrugada cuenta para el día anterior). El tipo de punto fijo se
              reconoce por el nombre (Metro, colegios, pasarelas, paso bajo nivel; Logroño 3980 como domicilio en custodia). Sin nombres de vecinos ni de funcionarios.
            </p>
          </>
        )}
      </div>
    </MarcoAnalisis>
  );
}
