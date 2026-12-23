import { useMemo, useRef, useState } from "react";
import {
  bonito,
  CATEGORIAS_PLANILLA,
  COLUMNAS_PLANILLA,
  COLUMNAS_RESERVADAS,
  ESTADOS_PLANILLA,
  filasPlanilla,
  leerFilasPlanilla,
  LUGARES_PLANILLA,
  nombreIngreso,
  numero,
  obtenerCliente,
  porcentaje,
  puede,
  TIPOS_INGRESO,
  TURNOS,
  useDatos,
  valoresFila,
  type FilaLeida,
  type FilaPlanilla,
  type ResultadoLectura,
} from "@plataforma/datos";
import { COLORES_BARRIO } from "@plataforma/mapa";
import { avisar, Boton, Indicador, Insignia, Modal, Tarjeta, useUsuario, Vacio } from "@plataforma/ui";
import { BarrasAgrupadas, BarrasHorizontales, Dona } from "./graficos";
import { BarraFiltros, textoRango, useFiltros } from "./filtros";
import { MapaPlanilla } from "./MapaPlanilla";
import { MarcoAnalisis } from "./MarcoAnalisis";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const BARRIOS = Object.keys(COLORES_BARRIO);
const codigoA = (b: string) => b.replace(/^Barrio /, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_");
const NOMBRE_BARRIO_COD = Object.fromEntries(BARRIOS.map((b) => [codigoA(b), b.replace(/^Barrio /, "")]));
const COLOR_INGRESO: Record<string, string> = { "CENTRAL_DE_SEGURIDAD_PÚBLICA_1425": "#1D4ED8", ACCIÓN_PREVENTIVA: "#0F766E", DEMANDA_ESPONTANEA: "#F79009", SERVICIOS_ESPECIALES: "#7C3AED" };
const COLOR_ESTADO: Record<string, string> = { SOLUCIONADO: "#12B76A", PENDIENTE: "#F79009", TRANSFERIDO: "#2E90FA" };
const COLOR_CATEGORIA = ["#7A271A", "#B42318", "#C4320A", "#7C3AED", "#2E90FA", "#0E9384", "#D444F1", "#475467"];
const ORIGENES: Record<FilaPlanilla["origen"], string> = { central: "Central", terreno: "Iniciado en terreno", reporte: "Reporte de terreno", importado: "Planilla anterior" };

type Filtros = {
  origen: string;
  turno: string;
  rango: string;
  barrio: string;
  uv: string;
  ingreso: string;
  reporte: string;
  categoria: string;
  procedimiento: string;
  lugar: string;
  estado: string;
  halcon: string;
  texto: string;
};
const VACIOS: Filtros = { origen: "", turno: "", rango: "", barrio: "", uv: "", ingreso: "", reporte: "", categoria: "", procedimiento: "", lugar: "", estado: "", halcon: "", texto: "" };

async function exportarXlsx(filas: FilaPlanilla[], conDatos: boolean) {
  const ExcelJS = (await import("exceljs")).default;
  const libro = new ExcelJS.Workbook();
  libro.creator = "Plataforma de Seguridad Pública · Conchalí";
  const porHoja = new Map<string, FilaPlanilla[]>();
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", month: "2-digit", year: "numeric" });
  for (const f of [...filas].sort((a, b) => a.t - b.t)) {
    const partes = fmt.formatToParts(new Date(f.t));
    const m = Number(partes.find((p) => p.type === "month")!.value);
    const y = Number(partes.find((p) => p.type === "year")!.value);
    const nombre = `${MESES[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ""}`;
    porHoja.set(nombre, [...(porHoja.get(nombre) ?? []), f]);
  }
  if (!porHoja.size) porHoja.set(MESES[new Date().getMonth()], []);
  for (const [nombre, lista] of porHoja) {
    const hoja = libro.addWorksheet(nombre, { views: [{ state: "frozen", ySplit: 1 }] });
    hoja.addRow([...COLUMNAS_PLANILLA]);
    hoja.getRow(1).eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A2560" } };
      c.alignment = { vertical: "middle", wrapText: true };
    });
    for (const f of lista) hoja.addRow(valoresFila(f, conDatos));
    const anchos = [11, 7, 12, 7, 22, 12, 12, 22, 22, 34, 22, 18, 9, 26, 30, 32, 13, 60, 9];
    anchos.forEach((w, i) => (hoja.getColumn(i + 1).width = w));
    hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNAS_PLANILLA.length } };
    if (!conDatos) COLUMNAS_PLANILLA.forEach((c, i) => COLUMNAS_RESERVADAS.has(c) && (hoja.getColumn(i + 1).hidden = true));
  }
  const buf = await libro.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `TRANSCRIPCION_${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function leerXlsx(archivo: File): Promise<{ hoja: string; filas: FilaLeida[] }[]> {
  const ExcelJS = (await import("exceljs")).default;
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(await archivo.arrayBuffer());
  const hojas: { hoja: string; filas: FilaLeida[] }[] = [];
  libro.eachSheet((hoja) => {
    const cab: string[] = [];
    hoja.getRow(1).eachCell({ includeEmpty: true }, (c, col) => (cab[col] = String(c.value ?? "").trim().toUpperCase()));
    if (!cab.includes("FECHA") || !cab.includes("TIPO PROCEDIMIENTO")) return; // no es una hoja de registros
    const filas: FilaLeida[] = [];
    hoja.eachRow((row, n) => {
      if (n === 1) return;
      const f: Record<string, unknown> = {};
      row.eachCell({ includeEmpty: false }, (c, col) => {
        const k = cab[col];
        if (!k) return;
        const v = c.value as unknown;
        f[k] = v && typeof v === "object" && "result" in (v as object) ? (v as { result: unknown }).result : v;
      });
      filas[n - 2] = f as FilaLeida;
    });
    hojas.push({ hoja: hoja.name, filas: Array.from(filas, (x) => x ?? {}) });
  });
  return hojas;
}

/**
 * La planilla de transcripción dentro del sistema: todas las atenciones (Central, terreno, reportes y planillas anteriores)
 * con los mismos campos y filtros, gráficos, y exportación/importación en el formato oficial.
 */
export function Planilla() {
  const { procedimientos, reportes } = useDatos();
  const { filtros: periodo, estado } = useFiltros();
  const usuario = useUsuario();
  const conDatos = puede(usuario.rol, "ver_datos_personales");
  const puedeExportar = puede(usuario.rol, "exportar");
  const [f, setF] = useState<Filtros>(VACIOS);
  const [pagina, setPagina] = useState(1);
  const [lectura, setLectura] = useState<(ResultadoLectura & { archivo: string }) | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const cambiar = (c: Partial<Filtros>) => {
    setF((x) => ({ ...x, ...c }));
    setPagina(1);
  };

  const todas = useMemo(() => filasPlanilla(procedimientos, reportes), [procedimientos, reportes]);
  const delPeriodo = useMemo(() => todas.filter((x) => x.t >= periodo.desde && x.t < periodo.hasta), [todas, periodo.desde, periodo.hasta]);
  const halcones = useMemo(() => [...new Set(delPeriodo.map((x) => x.halcon).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es", { numeric: true })), [delPeriodo]);
  const filas = useMemo(() => {
    const q = f.texto.trim().toLowerCase();
    return delPeriodo.filter(
      (x) =>
        (!f.origen || x.origen === f.origen) &&
        (!f.turno || x.turno === f.turno) &&
        (!f.rango || x.rango === f.rango) &&
        (!f.barrio || x.barrio === f.barrio) &&
        (!f.uv || String(x.uv) === f.uv) &&
        (!f.ingreso || x.c.tipoIngreso === f.ingreso) &&
        (!f.reporte || x.c.tipoReporte === f.reporte) &&
        (!f.categoria || x.categoria === f.categoria) &&
        (!f.procedimiento || x.c.tipoProcedimiento === f.procedimiento) &&
        (!f.lugar || x.c.lugar === f.lugar) &&
        (!f.estado || x.c.estado === f.estado) &&
        (!f.halcon || x.halcon === f.halcon) &&
        (!q || `${x.observacion} ${x.direccion} ${x.folio} ${x.clave}`.toLowerCase().includes(q)),
    );
  }, [delPeriodo, f]);

  const contar = (clave: (x: FilaPlanilla) => string | null | undefined) => {
    const m = new Map<string, number>();
    filas.forEach((x) => {
      const k = clave(x);
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const porIngreso = contar((x) => x.c.tipoIngreso);
  const porEstado = contar((x) => x.c.estado);
  const porProc = contar((x) => x.c.tipoProcedimiento).filter(([k]) => k !== "SIN NOVEDAD");
  const porLugar = contar((x) => x.c.lugar);
  const porReporte = contar((x) => x.c.tipoReporte);
  const completas = filas.filter((x) => x.c.tipoIngreso && x.c.tipoReporte && x.c.tipoProcedimiento && x.c.lugar).length;
  const soluc = filas.filter((x) => x.c.estado === "SOLUCIONADO").length;
  const pend = filas.filter((x) => x.c.estado === "PENDIENTE").length;
  const transf = filas.filter((x) => x.c.estado === "TRANSFERIDO").length;
  const categoriasConDatos = CATEGORIAS_PLANILLA.map((c, i) => ({ id: c.nombre, etiqueta: bonito(c.nombre), color: COLOR_CATEGORIA[i % COLOR_CATEGORIA.length] })).filter((c) => filas.some((x) => x.categoria === c.id));
  const codigosBarrio = BARRIOS.map(codigoA);
  const catPorBarrio = Object.fromEntries(categoriasConDatos.map((c) => [c.id, codigosBarrio.map((b) => filas.filter((x) => x.barrio === b && x.categoria === c.id).length)]));
  const turnos = Object.values(TURNOS).map((t) => t.etiqueta);
  const rangos = ["MADRUGADA", "MAÑANA", "TARDE", "NOCHE"];
  const ingresosSeries = TIPOS_INGRESO.map((t) => ({ id: t.codigo, etiqueta: t.nombre, color: COLOR_INGRESO[t.codigo] ?? "#98A2B3" }));
  const ingresoPorRango = Object.fromEntries(ingresosSeries.map((s) => [s.id, rangos.map((r) => filas.filter((x) => x.rango === r && x.c.tipoIngreso === s.id).length)]));
  const hayFiltros = Object.values(f).some(Boolean);
  const porPagina = 25;
  const paginas = Math.max(1, Math.ceil(filas.length / porPagina));
  const pag = Math.min(pagina, paginas);
  const tiposReporte = f.ingreso ? TIPOS_INGRESO.find((t) => t.codigo === f.ingreso)?.tipos ?? [] : [...new Set(TIPOS_INGRESO.flatMap((t) => t.tipos))];
  const subgrupos = f.categoria ? CATEGORIAS_PLANILLA.find((c) => c.nombre === f.categoria)?.subgrupos ?? [] : CATEGORIAS_PLANILLA.flatMap((c) => c.subgrupos);

  const [avance, setAvance] = useState<{ hechas: number; total: number } | null>(null);
  async function importar(archivo: File) {
    setLeyendo(true);
    try {
      const hojas = await leerXlsx(archivo);
      if (!hojas.length) {
        avisar("El archivo no tiene hojas con el formato de la planilla (columnas FECHA … TIPO PROCEDIMIENTO).");
        return;
      }
      const ya = new Set(reportes.map((r) => r.huellaPlanilla ?? "").filter(Boolean));
      setLectura({ ...leerFilasPlanilla(hojas, BARRIOS, ya), archivo: archivo.name });
    } catch (e) {
      avisar(`No se pudo leer el archivo: ${e instanceof Error ? e.message : "formato no válido"}`);
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  const sel = (etiqueta: string, valor: string, clave: keyof Filtros, opciones: { v: string; t: string }[]) => (
    <label className="filtros__grupo">
      <span className="ui-campo__etiqueta">{etiqueta}</span>
      <select className="ui-entrada" value={valor} onChange={(e) => cambiar({ [clave]: e.target.value } as Partial<Filtros>)}>
        <option value="">Todos</option>
        {opciones.map((o) => (
          <option key={o.v} value={o.v}>
            {o.t}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <MarcoAnalisis titulo="Planilla de transcripción" subtitulo={`${textoRango(estado)} · ${numero(filas.length)} registros con los campos de la planilla oficial`}>
      <div className="analisis">
        <BarraFiltros />
        <div className="ui-tarjeta planilla-acciones no-imprimir">
          <p className="pequeno texto-2">
            Cada atención es una fila: procedimientos de la Central, los iniciados en terreno, los reportes de los patrulleros y lo traído desde planillas anteriores. Exporta con el mismo formato (una hoja por mes) o importa una planilla llena: desde Google Sheets, usa Archivo → Descargar → Microsoft Excel (.xlsx).
          </p>
          <div className="planilla-acciones__botones">
            <input ref={entrada} type="file" accept=".xlsx" hidden onChange={(e) => e.target.files?.[0] && void importar(e.target.files[0])} />
            <Boton icono="actualizar" disabled={!puedeExportar || leyendo} onClick={() => entrada.current?.click()}>
              {leyendo ? "Leyendo…" : "Importar planilla (.xlsx)"}
            </Boton>
            <Boton
              variante="primario"
              icono="descargar"
              disabled={!puedeExportar || !filas.length}
              onClick={() =>
                void exportarXlsx(filas, conDatos).then(
                  () => avisar(`Se descargó la planilla con ${numero(filas.length)} registros${conDatos ? "" : " (sin datos del vecino)"}.`),
                  () => avisar("No se pudo generar el Excel"),
                )
              }
            >
              Exportar a Excel (formato oficial)
            </Boton>
          </div>
        </div>

        <div className="filtros ui-tarjeta no-imprimir" role="search" aria-label="Filtros de la planilla">
          {sel("Origen", f.origen, "origen", Object.entries(ORIGENES).map(([v, t]) => ({ v, t })))}
          {sel("Turno", f.turno, "turno", turnos.map((t) => ({ v: t, t })))}
          {sel("Rango horario", f.rango, "rango", rangos.map((r) => ({ v: r, t: bonito(r) })))}
          {sel("Barrio", f.barrio, "barrio", codigosBarrio.map((b) => ({ v: b, t: NOMBRE_BARRIO_COD[b] })))}
          {sel("Unidad vecinal", f.uv, "uv", Array.from({ length: 48 }, (_, i) => ({ v: String(i + 1), t: `UV ${String(i + 1).padStart(2, "0")}` })))}
          {sel("Tipo de ingreso", f.ingreso, "ingreso", TIPOS_INGRESO.map((t) => ({ v: t.codigo, t: t.nombre })))}
          {sel("Tipo de reporte", f.reporte, "reporte", tiposReporte.map((t) => ({ v: t, t: bonito(t) })))}
          {sel("Categoría", f.categoria, "categoria", CATEGORIAS_PLANILLA.map((c) => ({ v: c.nombre, t: bonito(c.nombre) })))}
          {sel("Tipo de procedimiento", f.procedimiento, "procedimiento", subgrupos.map((s) => ({ v: s, t: bonito(s) })))}
          {sel("Lugar", f.lugar, "lugar", LUGARES_PLANILLA.map((l) => ({ v: l, t: bonito(l) })))}
          {sel("Estado", f.estado, "estado", ESTADOS_PLANILLA.map((s) => ({ v: s, t: bonito(s) })))}
          {sel("Halcón", f.halcon, "halcon", halcones.map((h) => ({ v: h, t: h })))}
          <label className="filtros__grupo">
            <span className="ui-campo__etiqueta">Buscar</span>
            <input className="ui-entrada" type="search" placeholder="Observación, dirección, folio…" value={f.texto} onChange={(e) => cambiar({ texto: e.target.value })} />
          </label>
          {hayFiltros && (
            <div className="filtros__grupo filtros__limpiar">
              <Boton variante="fantasma" icono="cerrar" onClick={() => cambiar(VACIOS)}>
                Quitar filtros
              </Boton>
            </div>
          )}
        </div>

        {filas.length === 0 ? (
          <div className="ui-tarjeta">
            <Vacio icono="lista" titulo={delPeriodo.length ? "Sin registros con estos filtros" : "Aún no hay registros en este periodo"}>
              {delPeriodo.length ? "Amplía el periodo o quita algún filtro." : "Aparecen al crear procedimientos, al llegar reportes de terreno o al importar una planilla."}
            </Vacio>
          </div>
        ) : (
          <>
            <div className="ui-tarjeta kpis">
              <Indicador etiqueta="Registros" valor={numero(filas.length)} detalle={`${numero(filas.length / Math.max(1, estado.periodo))} por día`} icono="lista" />
              <Indicador etiqueta="Solucionados" valor={porcentaje(soluc / filas.length)} detalle={`${numero(soluc)} registros`} icono="check" />
              <Indicador etiqueta="Pendientes" valor={numero(pend)} detalle={porcentaje(pend / filas.length)} alerta={pend / filas.length > 0.2} icono="reloj" />
              <Indicador etiqueta="Transferidos" valor={numero(transf)} detalle="a Carabineros, Bomberos u otra unidad" icono="enviar" />
              <Indicador etiqueta="Procedimiento más frecuente" valor={porProc[0] ? numero(porProc[0][1]) : "—"} detalle={porProc[0] ? bonito(porProc[0][0]) : "sin datos"} icono="grafico" />
              <Indicador etiqueta="Planilla completa" valor={porcentaje(completas / filas.length)} detalle="con ingreso, reporte, procedimiento y lugar" alerta={completas / filas.length < 0.6} icono="filtro" />
            </div>

            <MapaPlanilla filas={filas} />

            <div className="analisis__grilla">
              <Tarjeta titulo="Por tipo de ingreso" subtitulo="Central 1425, acción preventiva, demanda espontánea y servicios especiales">
                <Dona unidad="Registros por tipo de ingreso" datos={porIngreso.map(([k, n]) => ({ id: k, etiqueta: nombreIngreso(k), n, color: COLOR_INGRESO[k] ?? "#98A2B3" }))} />
              </Tarjeta>
              <Tarjeta titulo="Por estado" subtitulo="Solucionado, pendiente o transferido">
                <Dona unidad="Registros por estado" datos={porEstado.map(([k, n]) => ({ id: k, etiqueta: bonito(k), n, color: COLOR_ESTADO[k] ?? "#98A2B3" }))} />
              </Tarjeta>
              <Tarjeta titulo="Tipos de procedimiento más frecuentes" subtitulo="Sin contar «sin novedad». Toca un filtro arriba para ver el detalle." className="ancho-2">
                <BarrasHorizontales unidad="Tipos de procedimiento" filas={porProc.slice(0, 12).map(([k, n]) => ({ etiqueta: bonito(k), n }))} />
              </Tarjeta>
              <Tarjeta titulo="Categorías por barrio" subtitulo="Las categorías de delito de la planilla en cada barrio. Toca la leyenda para mostrar u ocultar." className="ancho-2">
                {categoriasConDatos.length ? <BarrasAgrupadas categorias={codigosBarrio.map((b) => NOMBRE_BARRIO_COD[b])} series={categoriasConDatos} valores={catPorBarrio} unidad="Categorías por barrio" apiladas /> : <Vacio icono="check" titulo="Sin tipos de procedimiento en estos registros" />}
              </Tarjeta>
              <Tarjeta titulo="Tipo de ingreso por rango horario" subtitulo="Madrugada, mañana, tarde y noche" className="ancho-2">
                <BarrasAgrupadas categorias={rangos.map(bonito)} series={ingresosSeries} valores={ingresoPorRango} unidad="Tipo de ingreso por rango horario" />
              </Tarjeta>
              <Tarjeta titulo="Por lugar" subtitulo="Dónde ocurrió">
                <BarrasHorizontales unidad="Registros por lugar" filas={porLugar.slice(0, 10).map(([k, n]) => ({ etiqueta: bonito(k), n }))} />
              </Tarjeta>
              <Tarjeta titulo="Por tipo de reporte" subtitulo="Patrullajes, servicios y requerimientos">
                <BarrasHorizontales unidad="Registros por tipo de reporte" filas={porReporte.slice(0, 10).map(([k, n]) => ({ etiqueta: bonito(k), n }))} />
              </Tarjeta>

              <Tarjeta titulo="Registros" subtitulo={`${numero(filas.length)} filas · mismas columnas de la planilla`} className="ancho-2">
                <div className="tabla-scroll">
                  <table className="ui-tabla tabla--compacta tabla-planilla">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Turno</th>
                        <th>Halcón</th>
                        <th>Dirección</th>
                        <th>Ingreso / reporte</th>
                        <th>Tipo de procedimiento</th>
                        <th>Lugar</th>
                        <th>Estado</th>
                        <th>Observación</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filas.slice((pag - 1) * porPagina, pag * porPagina).map((x) => (
                        <tr key={x.id}>
                          <td className="sin-saltos">
                            {new Date(x.t).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
                            <div className="pequeno texto-3">{x.folio}</div>
                          </td>
                          <td>
                            {x.turno}
                            <div className="pequeno texto-3">{bonito(x.rango)}</div>
                          </td>
                          <td>{x.halcon || "—"}</td>
                          <td>
                            {x.direccion || "—"}
                            <div className="pequeno texto-3">
                              {x.uv != null ? `UV ${String(x.uv).padStart(2, "0")}` : ""}
                              {x.barrio ? ` · ${NOMBRE_BARRIO_COD[x.barrio] ?? bonito(x.barrio)}` : ""}
                            </div>
                          </td>
                          <td>
                            {x.c.tipoIngreso ? nombreIngreso(x.c.tipoIngreso) : <span className="texto-3">—</span>}
                            <div className="pequeno texto-3">{bonito(x.c.tipoReporte)}</div>
                          </td>
                          <td>
                            {x.c.tipoProcedimiento ? bonito(x.c.tipoProcedimiento) : <span className="texto-3">—</span>}
                            {x.clave && <div className="pequeno texto-3">Clave {x.clave}</div>}
                          </td>
                          <td>{bonito(x.c.lugar) || <span className="texto-3">—</span>}</td>
                          <td>{x.c.estado ? <Insignia tono={x.c.estado === "SOLUCIONADO" ? "ok" : x.c.estado === "PENDIENTE" ? "alerta" : "info"}>{bonito(x.c.estado)}</Insignia> : "—"}</td>
                          <td className="tabla-reportes__obs">
                            {x.observacion || "—"}
                            <div className="pequeno texto-3">{ORIGENES[x.origen]}</div>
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

      {lectura && (
        <Modal
          titulo="Importar planilla"
          subtitulo={lectura.archivo}
          onCerrar={() => setLectura(null)}
          pie={
            <>
              <Boton onClick={() => setLectura(null)} disabled={!!avance}>Cancelar</Boton>
              <Boton
                variante="primario"
                icono="check"
                disabled={!lectura.reportes.length || !!avance}
                onClick={async () => {
                  setAvance({ hechas: 0, total: lectura.reportes.length });
                  try {
                    const n = await obtenerCliente().importarPlanilla(lectura.reportes, usuario, (hechas, total) => setAvance({ hechas, total }));
                    avisar(
                      n
                        ? `Se importaron ${numero(n)} registros nuevos. Ajusta el periodo (por ejemplo, Anual) para verlos.`
                        : "No había registros nuevos: todo lo de esta planilla ya estaba en la plataforma.",
                    );
                    setLectura(null);
                  } catch (e) {
                    avisar(e instanceof Error ? e.message : "No se pudo importar la planilla.");
                  } finally {
                    setAvance(null);
                  }
                }}
              >
                {avance ? `Importando… ${numero(avance.hechas)} de ${numero(avance.total)}` : `Importar ${numero(lectura.reportes.length)} registros`}
              </Boton>
            </>
          }
        >
          <p>
            Se encontraron <strong>{numero(lectura.reportes.length)}</strong> registros para traer
            {lectura.reportes.length ? ` (del ${new Date(Math.min(...lectura.reportes.map((r) => Date.parse(r.creadoEn)))).toLocaleDateString("es-CL")} al ${new Date(Math.max(...lectura.reportes.map((r) => Date.parse(r.creadoEn)))).toLocaleDateString("es-CL")})` : ""}.
          </p>
          {lectura.omitidas.length > 0 && (
            <details>
              <summary>{numero(lectura.omitidas.length)} filas no se traen</summary>
              <ul className="pequeno">
                {lectura.omitidas.slice(0, 50).map((o, i) => (
                  <li key={i}>
                    {o.hoja}, fila {o.fila}: {o.motivo}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="pequeno texto-3">Quedan como «Planilla anterior», con sus mismos campos, y se pueden filtrar, graficar y volver a exportar. Las filas ya importadas no se repiten. NOMBRE, RUN y TELÉFONO del vecino no se traen. Sin coordenadas en la planilla, cada registro se ubica en el centro de su unidad vecinal.</p>
        </Modal>
      )}
    </MarcoAnalisis>
  );
}
