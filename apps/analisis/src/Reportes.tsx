import { useMemo, useState } from "react";
import {
  CATEGORIAS_BASE,
  categoria,
  guardarPalabrasExtra,
  leerPalabrasExtra,
  numero,
  obtenerClave,
  porcentaje,
  tipificar,
  todasLasCategorias,
  TIPOS_REPORTE,
  UNIDADES_VECINALES,
  useDatos,
  uvConNombre,
  type Reporte,
  type TipoReporte,
} from "@plataforma/datos";
import { COLORES_BARRIO } from "@plataforma/mapa";
import { avisar, Boton, Indicador, Insignia, Modal, Segmentos, Tarjeta, useUsuario, Vacio } from "@plataforma/ui";
import { BarrasAgrupadas, BarrasHorizontales, Dona, LineasSeries } from "./graficos";
import { SinDatosPeriodo, BarraFiltros, textoRango, useFiltros } from "./filtros";
import { MarcoAnalisis } from "./MarcoAnalisis";

const COLOR_TIPO: Record<TipoReporte, string> = { patrullaje_preventivo: "#1D4ED8", punto_estatico: "#0F766E", procedimiento: "#98A2B3" };
const BARRIOS = Object.keys(COLORES_BARRIO);
const corto = (b: string) => b.replace(/^Barrio /, "");

interface ReporteTipificado extends Reporte {
  tip: { principal: string; categorias: string[] };
  texto: string;
  /** Nombre de la clave del procedimiento asociado, si lo hay. */
  clave: string;
}

/** Todo el texto que escribió el equipo: observación inicial y lo que se agregó después. */
function textoCompleto(r: Reporte) {
  return [r.observaciones, ...r.complementos.map((c) => c.texto)].join(" ");
}

function exportarCsv(filas: ReporteTipificado[]) {
  const celda = (v: string | number | null | undefined) => {
    const s = String(v ?? "");
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const cab = ["Folio", "Fecha", "Hora", "Halcón", "Patrullero", "Unidad", "Tipo de reporte", "Unidad vecinal", "Barrio", "Dirección", "Tipificación principal", "Otras tipificaciones", "Observaciones", "Tipo de hecho (clave)", "Adjuntos"];
  const lineas = filas.map((r) => {
    const d = new Date(r.creadoEn);
    return [
      r.folio,
      d.toLocaleDateString("es-CL", { timeZone: "America/Santiago" }),
      d.toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
      r.halcon,
      r.patrullero,
      r.unidad,
      TIPOS_REPORTE[r.tipo],
      r.unidadVecinal ?? "",
      r.barrio ? corto(r.barrio) : "",
      r.direccion,
      categoria(r.tip.principal).nombre,
      r.tip.categorias.slice(1).map((c) => categoria(c).nombre).join(", "),
      r.texto.trim(),
      r.clave,
      r.adjuntos.length,
    ]
      .map(celda)
      .join(";");
  });
  // «;» y BOM: Excel en español lo abre directo, con tildes.
  const blob = new Blob(["\ufeff" + [cab.join(";"), ...lineas].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `reportes-terreno-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Reportes de terreno con tipificación automática: qué observan los equipos, dónde y cuándo.
 * Filtros propios (tipo, barrio, UV, halcón, tipificación, texto) además del periodo común.
 */
export function Reportes() {
  const { reportes, procedimientos } = useDatos();
  const { filtros, estado, enHorario } = useFiltros();
  const usuario = useUsuario();
  const puedeEditar = usuario.rol === "administrador" || usuario.rol === "jefatura" || usuario.rol === "analista";
  const [version, setVersion] = useState(0); // cambia al editar palabras clave
  const [tipo, setTipo] = useState<TipoReporte | "todos">("todos");
  const [barrio, setBarrio] = useState("todos");
  const [uv, setUv] = useState<number | "todas">("todas");
  const [halcon, setHalcon] = useState("todos");
  const [cat, setCat] = useState("todas");
  const [buscar, setBuscar] = useState("");
  const [incluirSinNovedad, setIncluirSinNovedad] = useState(false);
  const [apiladas, setApiladas] = useState<"lado" | "apiladas">("lado");
  const [pagina, setPagina] = useState(1);
  const [editando, setEditando] = useState(false);

  const delPeriodo = useMemo(() => {
    void version;
    const claveDe = new Map(procedimientos.map((p) => [p.id, obtenerClave(p.claveNumero)?.nombre ?? ""]));
    return reportes
      .filter((r) => {
        const t = new Date(r.creadoEn).getTime();
        return t >= filtros.desde && t < filtros.hasta && enHorario(r.creadoEn);
      })
      .map((r) => {
        const texto = textoCompleto(r);
        // En los reportes de procedimiento, el tipo de hecho (clave) también ayuda a tipificar.
        const clave = r.procedimientoId ? claveDe.get(r.procedimientoId) ?? "" : "";
        // Lo traído de la planilla central ya trae su TIPO PROCEDIMIENTO: manda sobre las palabras clave.
        const tp = r.origen === "planilla" ? r.clasificacion?.tipoProcedimiento?.trim() : undefined;
        let tip = tipificar(`${clave} ${texto}`);
        if (tp) {
          const porTipo = tipificar(tp);
          tip = /^SIN NOVEDAD$/i.test(tp) ? { principal: "sin_novedad", categorias: ["sin_novedad"] } : porTipo.principal !== "sin_clasificar" ? porTipo : tipificar(`${tp} ${texto}`);
        }
        return { ...r, texto, clave, tip } as ReporteTipificado;
      })
      .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  }, [reportes, procedimientos, filtros.desde, filtros.hasta, enHorario, version]);

  const halcones = useMemo(() => [...new Set(delPeriodo.map((r) => r.halcon ? `${r.halcon} · ${r.patrullero}` : r.patrullero))].sort((a, b) => a.localeCompare(b, "es", { numeric: true })), [delPeriodo]);

  const filtrados = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return delPeriodo.filter((r) => {
      if (tipo !== "todos" && r.tipo !== tipo) return false;
      if (barrio !== "todos" && r.barrio !== barrio) return false;
      if (uv !== "todas" && r.unidadVecinal !== uv) return false;
      if (halcon !== "todos" && (r.halcon ? `${r.halcon} · ${r.patrullero}` : r.patrullero) !== halcon) return false;
      if (cat !== "todas" && !r.tip.categorias.includes(cat)) return false;
      if (q && !`${r.texto} ${r.direccion} ${r.folio}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [delPeriodo, tipo, barrio, uv, halcon, cat, buscar]);

  // «Con novedad»: el reporte describe algo (todo lo que no es «sin novedad»).
  const conNovedad = filtrados.filter((r) => r.tip.principal !== "sin_novedad");
  const conteoCat = useMemo(() => {
    const m = new Map<string, number>();
    filtrados.forEach((r) => m.set(r.tip.principal, (m.get(r.tip.principal) ?? 0) + 1));
    return m;
  }, [filtrados]);
  const categoriasOrdenadas = todasLasCategorias()
    .map((c) => ({ ...c, n: conteoCat.get(c.id) ?? 0 }))
    .filter((c) => c.n > 0)
    .sort((a, b) => b.n - a.n);
  const top = categoriasOrdenadas.filter((c) => c.id !== "sin_novedad" && c.id !== "sin_clasificar");
  const principalNovedad = top[0];
  const sinClasificar = conteoCat.get("sin_clasificar") ?? 0;

  // Barrio con más novedades
  const porBarrioNov = BARRIOS.map((b) => ({ b, n: conNovedad.filter((r) => r.barrio === b).length })).sort((a, b) => b.n - a.n);

  // Multibarras: tipificación (las 6 más frecuentes) × barrio
  const seriesTip = top.slice(0, 6).map((c) => ({ id: c.id, etiqueta: c.nombre, color: c.color }));
  const valoresTipBarrio = Object.fromEntries(seriesTip.map((s) => [s.id, BARRIOS.map((b) => filtrados.filter((r) => r.barrio === b && r.tip.principal === s.id).length)]));

  // Multibarras: tipo de reporte × barrio
  const seriesTipo = (Object.keys(TIPOS_REPORTE) as TipoReporte[]).map((t) => ({ id: t, etiqueta: TIPOS_REPORTE[t], color: COLOR_TIPO[t] }));
  const valoresTipoBarrio = Object.fromEntries(seriesTipo.map((s) => [s.id, BARRIOS.map((b) => filtrados.filter((r) => r.barrio === b && r.tipo === s.id).length)]));

  // Tendencia diaria por tipificación (5 más frecuentes, sin «sin novedad»)
  const fechas = useMemo(() => {
    const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" });
    const lista: string[] = [];
    for (let t = filtros.desde; t < filtros.hasta; t += 86400000) {
      const f = fmt.format(new Date(t));
      if (lista[lista.length - 1] !== f) lista.push(f);
    }
    return lista;
  }, [filtros.desde, filtros.hasta]);
  const fmtDia = useMemo(() => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }), []);
  const seriesTendencia = top.slice(0, 5).map((c) => ({ id: c.id, etiqueta: c.nombre, color: c.color }));
  // Con más de 3 semanas, por semana (por día la línea queda muy saltada y no se ve la tendencia).
  const semanal = fechas.length > 21;
  const tramos = semanal ? fechas.filter((_, i) => i % 7 === 0) : fechas;
  const tramoDe = (f: string) => (semanal ? tramos[Math.min(tramos.length - 1, Math.floor(fechas.indexOf(f) / 7))] : f);
  const valoresTendencia = Object.fromEntries(
    seriesTendencia.map((s) => {
      const n = new Map<string, number>();
      filtrados.forEach((r) => {
        if (r.tip.principal !== s.id) return;
        const k = tramoDe(fmtDia.format(new Date(r.creadoEn)));
        n.set(k, (n.get(k) ?? 0) + 1);
      });
      return [s.id, tramos.map((f) => n.get(f) ?? 0)];
    }),
  );

  const porHalcon = useMemo(() => {
    const m = new Map<string, { n: number; nov: number }>();
    filtrados.forEach((r) => {
      const k = r.halcon ? `${r.halcon} · ${r.patrullero}` : r.patrullero;
      const x = m.get(k) ?? { n: 0, nov: 0 };
      x.n++;
      if (r.tip.principal !== "sin_novedad") x.nov++;
      m.set(k, x);
    });
    return [...m.entries()].map(([etiqueta, x]) => ({ etiqueta, n: x.n, detalle: `· ${numero(x.nov)} con novedad` })).sort((a, b) => b.n - a.n).slice(0, 10);
  }, [filtrados]);

  const hayFiltros = tipo !== "todos" || barrio !== "todos" || uv !== "todas" || halcon !== "todos" || cat !== "todas" || buscar.trim() !== "";
  const tabla = filtrados.filter((r) => incluirSinNovedad || r.tip.principal !== "sin_novedad");
  const porPagina = 25;
  const paginas = Math.max(1, Math.ceil(tabla.length / porPagina));
  const pag = Math.min(pagina, paginas);

  return (
    <MarcoAnalisis titulo="Reportes y tipificación" subtitulo={`${textoRango(estado)} · ${numero(filtrados.length)} reportes de terreno`}>
      <div className="analisis">
        <BarraFiltros />
        <div className="filtros ui-tarjeta no-imprimir" role="search" aria-label="Filtros de reportes">
          <div className="filtros__grupo">
            <span className="ui-campo__etiqueta">Tipo de reporte</span>
            <Segmentos<TipoReporte | "todos">
              etiqueta="Tipo de reporte"
              valor={tipo}
              onCambio={(v) => { setTipo(v); setPagina(1); }}
              opciones={[{ valor: "todos", texto: "Todos" }, ...(Object.keys(TIPOS_REPORTE) as TipoReporte[]).map((t) => ({ valor: t, texto: TIPOS_REPORTE[t] }))]}
            />
          </div>
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Tipificación</span>
            <select className="ui-entrada" value={cat} onChange={(e) => { setCat(e.target.value); setPagina(1); }}>
              <option value="todas">Todas</option>
              {todasLasCategorias().map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} ({numero(delPeriodo.filter((r) => r.tip.categorias.includes(c.id)).length)})
                </option>
              ))}
            </select>
          </label>
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Barrio</span>
            <select className="ui-entrada" value={barrio} onChange={(e) => { setBarrio(e.target.value); setUv("todas"); setPagina(1); }}>
              <option value="todos">Todos</option>
              {BARRIOS.map((b) => (
                <option key={b} value={b}>{corto(b)}</option>
              ))}
            </select>
          </label>
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Unidad vecinal</span>
            <select className="ui-entrada" value={String(uv)} onChange={(e) => { setUv(e.target.value === "todas" ? "todas" : Number(e.target.value)); setPagina(1); }}>
              <option value="todas">Todas</option>
              {UNIDADES_VECINALES.features
                .filter((f) => barrio === "todos" || f.properties.barrio === barrio)
                .map((f) => (
                  <option key={f.properties.uv} value={f.properties.uv}>{uvConNombre(f.properties.uv)}</option>
                ))}
            </select>
          </label>
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Halcón</span>
            <select className="ui-entrada" value={halcon} onChange={(e) => { setHalcon(e.target.value); setPagina(1); }}>
              <option value="todos">Todos</option>
              {halcones.map((h) => (
                <option key={h} value={h}>{h}</option>
              ))}
            </select>
          </label>
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Buscar en observaciones</span>
            <input className="ui-entrada" type="search" placeholder="Ej.: luminaria, perros, pasaje…" value={buscar} onChange={(e) => { setBuscar(e.target.value); setPagina(1); }} />
          </label>
          {hayFiltros && (
            <div className="filtros__grupo filtros__limpiar">
              <Boton variante="fantasma" icono="cerrar" onClick={() => { setTipo("todos"); setBarrio("todos"); setUv("todas"); setHalcon("todos"); setCat("todas"); setBuscar(""); setPagina(1); }}>
                Quitar filtros
              </Boton>
            </div>
          )}
        </div>

        {filtrados.length === 0 ? (
          <div className="ui-tarjeta">
            <Vacio icono="documento" titulo={delPeriodo.length ? "Sin reportes con estos filtros" : "Aún no hay reportes de terreno en este periodo"}>
              {delPeriodo.length ? "Amplía el periodo o quita algún filtro." : <SinDatosPeriodo texto="reportes" />}
            </Vacio>
          </div>
        ) : (
          <>
            <div className="ui-tarjeta kpis">
              <Indicador etiqueta="Reportes" valor={numero(filtrados.length)} detalle={`${numero(filtrados.length / Math.max(1, estado.periodo))} por día`} icono="documento" />
              <Indicador etiqueta="Con novedad" valor={porcentaje(conNovedad.length / filtrados.length)} detalle={`${numero(conNovedad.length)} reportes`} icono="alerta" />
              <Indicador etiqueta="Novedad más frecuente" valor={principalNovedad ? numero(principalNovedad.n) : "—"} detalle={principalNovedad ? principalNovedad.nombre : "sin novedades"} icono="grafico" />
              <Indicador etiqueta="Barrio con más novedades" valor={porBarrioNov[0]?.n ? corto(porBarrioNov[0].b) : "—"} detalle={porBarrioNov[0]?.n ? `${numero(porBarrioNov[0].n)} reportes` : ""} icono="pin" />
              <Indicador etiqueta="Con fotos o videos" valor={porcentaje(filtrados.filter((r) => r.adjuntos.length).length / filtrados.length)} detalle={`${numero(filtrados.reduce((s, r) => s + r.adjuntos.length, 0))} archivos`} icono="ojo" />
              <Indicador etiqueta="Sin clasificar" valor={porcentaje(sinClasificar / filtrados.length)} detalle={puedeEditar ? "agrega palabras clave para clasificarlos" : `${numero(sinClasificar)} reportes`} alerta={sinClasificar / filtrados.length > 0.2} icono="filtro" />
            </div>

            <div className="analisis__grilla">
              <Tarjeta titulo="¿Qué observan los equipos?" subtitulo="Tipificación automática de las observaciones (categoría principal de cada reporte)">
                <Dona unidad="Reportes por tipificación" datos={categoriasOrdenadas.map((c) => ({ id: c.id, etiqueta: c.nombre, n: c.n, color: c.color }))} />
              </Tarjeta>

              <Tarjeta titulo="Por tipo de reporte" subtitulo="Patrullaje preventivo, punto estático y procedimiento">
                <Dona unidad="Reportes por tipo" datos={seriesTipo.map((s) => ({ id: s.id, etiqueta: s.etiqueta, color: s.color, n: filtrados.filter((r) => r.tipo === s.id).length }))} />
              </Tarjeta>

              <Tarjeta
                titulo="Novedades por barrio"
                subtitulo="Las tipificaciones más frecuentes en cada barrio. Toca la leyenda para mostrar u ocultar."
                className="ancho-2"
                acciones={<Segmentos<"lado" | "apiladas"> etiqueta="Forma del gráfico" valor={apiladas} onCambio={setApiladas} opciones={[{ valor: "lado", texto: "Lado a lado" }, { valor: "apiladas", texto: "Apiladas" }]} />}
              >
                {seriesTip.length ? (
                  <BarrasAgrupadas categorias={BARRIOS.map(corto)} series={seriesTip} valores={valoresTipBarrio} unidad="Novedades por barrio y tipificación" apiladas={apiladas === "apiladas"} />
                ) : (
                  <Vacio icono="check" titulo="Sin novedades en el periodo" />
                )}
              </Tarjeta>

              <Tarjeta titulo="Tipo de reporte por barrio" subtitulo="Cuánto patrullaje preventivo, punto estático y procedimiento hay en cada barrio" className="ancho-2">
                <BarrasAgrupadas categorias={BARRIOS.map(corto)} series={seriesTipo} valores={valoresTipoBarrio} unidad="Tipo de reporte por barrio" apiladas={apiladas === "apiladas"} />
              </Tarjeta>

              {fechas.length > 1 && seriesTendencia.length > 0 && (
                <Tarjeta titulo="Tendencia de las novedades" subtitulo={`Reportes por ${semanal ? "semana" : "día"} de las 5 tipificaciones más frecuentes. Toca la leyenda para mostrar u ocultar.`} className="ancho-2">
                  <LineasSeries fechas={tramos} series={seriesTendencia} valores={valoresTendencia} unidad="Tendencia diaria por tipificación" />
                </Tarjeta>
              )}

              <Tarjeta titulo="Reportes por halcón" subtitulo="Los 10 con más reportes; al lado, cuántos traen novedad" className="ancho-2">
                <BarrasHorizontales unidad="Reportes por halcón" filas={porHalcon} />
              </Tarjeta>

              <Tarjeta
                titulo="Detalle de reportes"
                subtitulo={`${numero(tabla.length)} reportes${incluirSinNovedad ? "" : " con novedad"} · tipificación automática a la derecha`}
                className="ancho-2"
                acciones={
                  <div className="acciones-tabla">
                    <label className="interruptor">
                      <input type="checkbox" checked={incluirSinNovedad} onChange={(e) => { setIncluirSinNovedad(e.target.checked); setPagina(1); }} />
                      <span>Incluir «sin novedad»</span>
                    </label>
                    {puedeEditar && (
                      <Boton icono="ajustes" onClick={() => setEditando(true)}>
                        Palabras clave
                      </Boton>
                    )}
                    <Boton variante="primario" icono="descargar" onClick={() => { exportarCsv(filtrados); avisar(`Se descargaron ${numero(filtrados.length)} reportes (Excel / CSV).`); }}>
                      Exportar a Excel
                    </Boton>
                  </div>
                }
              >
                <div className="tabla-scroll">
                  <table className="ui-tabla tabla--compacta tabla-reportes">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Halcón</th>
                        <th>Lugar</th>
                        <th>Observación</th>
                        <th>Tipificación</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tabla.slice((pag - 1) * porPagina, pag * porPagina).map((r) => (
                        <tr key={r.id}>
                          <td className="sin-saltos">
                            {new Date(r.creadoEn).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
                            <div className="pequeno texto-3">{TIPOS_REPORTE[r.tipo]}</div>
                          </td>
                          <td>
                            {r.halcon ? `${r.halcon} · ` : ""}
                            {r.patrullero}
                            <div className="pequeno texto-3">{r.unidad}</div>
                          </td>
                          <td>
                            {r.direccion || "—"}
                            <div className="pequeno texto-3">
                              {r.unidadVecinal != null ? `UV ${String(r.unidadVecinal).padStart(2, "0")}` : ""}
                              {r.barrio ? ` · ${corto(r.barrio)}` : ""}
                            </div>
                          </td>
                          <td className="tabla-reportes__obs">
                            {r.clave && <div className="pequeno texto-3">{r.clave}</div>}
                            {r.texto.trim() || "—"}
                          </td>
                          <td>
                            <div className="chips-tip">
                              {r.tip.categorias.map((c) => {
                                const k = categoria(c);
                                return (
                                  <button key={c} type="button" className="chip-tip" style={{ ["--chip" as string]: k.color }} onClick={() => { setCat(c); setPagina(1); }} title={`Filtrar por ${k.nombre}`}>
                                    {k.nombre}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {paginas > 1 && (
                  <div className="paginacion">
                    <Boton variante="fantasma" disabled={pag <= 1} onClick={() => setPagina(pag - 1)}>
                      ← Anteriores
                    </Boton>
                    <span className="pequeno texto-2">
                      Página {pag} de {paginas}
                    </span>
                    <Boton variante="fantasma" disabled={pag >= paginas} onClick={() => setPagina(pag + 1)}>
                      Siguientes →
                    </Boton>
                  </div>
                )}
              </Tarjeta>
            </div>
          </>
        )}
      </div>
      {editando && <EditorPalabras onCerrar={() => setEditando(false)} onGuardar={() => setVersion((v) => v + 1)} />}
    </MarcoAnalisis>
  );
}

/** El equipo agrega palabras propias a cada categoría (por ejemplo, modismos o nombres de lugares). */
function EditorPalabras({ onCerrar, onGuardar }: { onCerrar: () => void; onGuardar: () => void }) {
  const [extra, setExtra] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(leerPalabrasExtra()).map(([k, v]) => [k, v.join(", ")])));
  function guardar() {
    const limpio = Object.fromEntries(
      Object.entries(extra)
        .map(([k, v]) => [k, v.split(",").map((x) => x.trim()).filter((x) => x.length >= 2)] as const)
        .filter(([, v]) => v.length),
    );
    guardarPalabrasExtra(limpio);
    onGuardar();
    avisar("Palabras clave guardadas. Los reportes se volvieron a tipificar.");
    onCerrar();
  }
  return (
    <Modal
      titulo="Palabras clave de la tipificación"
      subtitulo="Cada reporte se clasifica según las palabras de su observación. Agrega palabras separadas por coma; termina una raíz con * para aceptar variantes (rob* = robo, robaron)."
      onCerrar={onCerrar}
      ancho
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" icono="check" onClick={guardar}>
            Guardar y volver a tipificar
          </Boton>
        </>
      }
    >
      <div className="editor-palabras">
        {CATEGORIAS_BASE.map((c) => (
          <label key={c.id} className="editor-palabras__fila">
            <span className="editor-palabras__nombre">
              <i style={{ background: c.color }} aria-hidden /> {c.nombre}
            </span>
            <span className="pequeno texto-3">{c.palabras.join(", ")}</span>
            <input className="ui-entrada" placeholder="Palabras propias del equipo…" value={extra[c.id] ?? ""} onChange={(e) => setExtra((x) => ({ ...x, [c.id]: e.target.value }))} />
          </label>
        ))}
        <p className="pequeno texto-3">
          <Insignia tono="info">Este navegador</Insignia> Las palabras se guardan en este equipo. Con la base de datos quedarán para todo el municipio.
        </p>
      </div>
    </Modal>
  );
}
