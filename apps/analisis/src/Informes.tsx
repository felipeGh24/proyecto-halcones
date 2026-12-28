import { ESTADOS, fechaHora, infoDeClave, numero, obtenerClave, puede, textoHorario, tiemposDe, TURNOS, turnoDe, type Procedimiento } from "@plataforma/datos";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Boton, Tarjeta, useSesion, useUsuario } from "@plataforma/ui";
import { BarraFiltros, mesAnterior, nombreMes, PERIODOS, textoRango, useFiltros } from "./filtros";
import { DocumentoInforme, useInforme } from "./InformeGestion";
import { MarcoAnalisis } from "./MarcoAnalisis";

const min = (v: number | null) => (v == null ? "" : v.toFixed(1).replace(".", ","));

/** CSV con separador «;» y BOM: Excel en español lo abre directo con tildes y decimales con coma. */
function exportarCsv(procs: Procedimiento[], conDatosPersonales: boolean) {
  const cab = ["Folio", "Fecha recepción", "Clave", "Nombre clave", "Prioridad", "Semáforo", "Turno", "UV", "Barrio", "Estado", "Min. despacho", "Min. llegada", "Min. respuesta", "Dentro de meta"];
  if (conDatosPersonales) cab.push("Dirección");
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const filas = procs.map((p) => {
    const t = tiemposDe(p);
    const info = infoDeClave(p.claveNumero);
    const fila = [
      p.folio,
      fechaHora(p.creadoEn),
      String(p.claveNumero),
      obtenerClave(p.claveNumero)?.nombre ?? "",
      info.etiqueta,
      info.semaforo,
      TURNOS[turnoDe(p.creadoEn)].etiqueta,
      p.unidadVecinal ? String(p.unidadVecinal) : "",
      p.barrio ?? "",
      ESTADOS[p.estado].etiqueta,
      min(t.despacho),
      min(t.llegada),
      min(t.respuesta),
      t.dentroDeMeta == null ? "" : t.dentroDeMeta ? "Sí" : "No",
    ];
    if (conDatosPersonales) fila.push(p.direccion);
    return fila.map(esc).join(";");
  });
  const blob = new Blob(["﻿" + [cab.join(";"), ...filas].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `procedimientos-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Informes() {
  const usuario = useUsuario();
  const { sesion } = useSesion();
  const demo = sesion?.modo === "demo";
  const { actual, estado, cambiar } = useFiltros();
  const puedeExportar = puede(usuario.rol, "exportar");
  const conDatos = puede(usuario.rol, "ver_datos_personales");
  const d = useInforme();
  const [imprimiendo, setImprimiendo] = useState(false);

  useEffect(() => {
    if (!imprimiendo) return;
    const antes = document.title;
    const hoy = new Date().toISOString().slice(0, 10);
    document.title = estado.mes ? `Informe mensual ${nombreMes(estado.mes)}` : `Informe de gestión ${PERIODOS.find((p) => p.valor === estado.periodo)?.texto.toLowerCase() ?? ""} ${hoy}`;
    document.body.classList.add("imprimir-informe");
    const fin = () => {
      document.body.classList.remove("imprimir-informe");
      document.title = antes;
      setImprimiendo(false);
    };
    window.addEventListener("afterprint", fin, { once: true });
    const t = window.setTimeout(() => window.print(), 80);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", fin);
      document.body.classList.remove("imprimir-informe");
      document.title = antes;
    };
  }, [imprimiendo, estado.periodo, estado.mes]);
  const mesListo = mesAnterior();

  return (
    <MarcoAnalisis titulo="Informes" subtitulo="Informe de gestión listo para entregar, y datos para Excel">
      <div className="analisis">
        <BarraFiltros />
        {estado.mes !== mesListo && (
          <div className="informe-listo no-imprimir" role="status">
            <div>
              <strong>Informe mensual de {nombreMes(mesListo)}</strong>
              <span>El mes ya cerró: indicadores, zonas de calor y comparación con el mes anterior, listos para descargar en PDF.</span>
            </div>
            <Boton variante="primario" onClick={() => cambiar({ mes: mesListo })}>Ver informe de {nombreMes(mesListo).split(" ")[0]}</Boton>
          </div>
        )}
        <div className="informes">
          <Tarjeta
            titulo={estado.mes ? `Informe mensual · ${textoRango(estado)}` : `Informe de gestión · ${PERIODOS.find((p) => p.valor === estado.periodo)?.texto ?? ""}${estado.horas ? ` · de ${textoHorario(estado.horas)}` : ""}`}
            subtitulo={`${d.titulo} · ${numero(actual.length)} procedimientos. Elige arriba un mes completo o un periodo: diario, semanal, mensual, trimestral, semestral o anual.`}
            acciones={
              <div className="informes__acciones">
                <Boton variante="primario" icono="descargar" disabled={actual.length === 0} onClick={() => setImprimiendo(true)}>
                  Descargar PDF
                </Boton>
                {estado.periodo !== 30 && !estado.mes && (
                  <Boton icono="reloj" onClick={() => cambiar({ periodo: 30 })}>
                    Ver informe mensual
                  </Boton>
                )}
                <Boton icono="descargar" disabled={!puedeExportar || actual.length === 0} onClick={() => exportarCsv(actual, conDatos)}>
                  Planilla Excel
                </Boton>
              </div>
            }
          >
            <p className="pequeno texto-3">
              Al descargar se abre la ventana de impresión: elige «Guardar como PDF». La planilla trae cada procedimiento con sus tiempos{conDatos ? " y la dirección (información reservada)" : ", sin datos personales"}.
            </p>
          </Tarjeta>
          <div className="informe-vista" aria-label="Vista previa del informe">
            <DocumentoInforme d={d} autor={usuario.nombre} demo={demo} conDatos={conDatos} />
          </div>
        </div>
      </div>
      {imprimiendo &&
        createPortal(
          <div id="informe-impresion">
            <DocumentoInforme d={d} autor={usuario.nombre} demo={demo} conDatos={conDatos} />
          </div>,
          document.body,
        )}
    </MarcoAnalisis>
  );
}
