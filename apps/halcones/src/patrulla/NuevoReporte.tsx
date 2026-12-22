import { useEffect, useMemo, useRef, useState } from "react";
import { CamposPlanilla, camposCompletos } from "../comun/CamposPlanilla";
import { enviarOGuardar } from "./colaEnvios";
import { BotonDictar } from "./Herramientas";
import {
  direccionDe,
  esActivo,
  hora,
  obtenerClave,
  obtenerCliente,
  OBSERVACIONES_FRECUENTES,
  textoReporte,
  type Reporte,
  TIPOS_REPORTE,
  unidadVecinalDe,
  useDatos,
  type Adjunto,
  type Procedimiento,
  type Punto,
  type TipoReporte,
  type Clasificacion,
} from "@plataforma/datos";
import { avisar, Boton, Campo, EntradaDireccion, Modal, Segmentos, SelectorAdjuntos, useUsuario } from "@plataforma/ui";
import { participo, posicionActual, type TurnoActual } from "./turnoActual";
import { TextoParaCompartir } from "./ChecklistMovil";

/**
 * Reporte a la Central: hora y número de halcón automáticos; barrio y unidad vecinal se calculan desde la ubicación;
 * dirección, tipo (patrullaje preventivo, procedimiento, punto estático), observaciones y fotos o videos.
 * Al enviarlo, entrega el texto con el formato oficial del equipo (PATRULLAJE PREVENTIVO, SERVICIO DE PUNTO ESTATICO,
 * PROCEDIMIENTO) para copiarlo o compartirlo.
 */
export function NuevoReporte({ turno, procedimientoInicial, onCerrar }: { turno: TurnoActual; procedimientoInicial?: Procedimiento; onCerrar: () => void }) {
  const usuario = useUsuario();
  const { procedimientos } = useDatos();
  const [tipo, setTipo] = useState<TipoReporte>(procedimientoInicial ? "procedimiento" : turno.puesto?.modalidad === "punto_fijo" ? "punto_estatico" : "patrullaje_preventivo");
  const [procId, setProcId] = useState(procedimientoInicial?.id ?? "");
  const [direccion, setDireccion] = useState(procedimientoInicial?.direccion ?? (turno.puesto ? turno.puesto.lugar : ""));
  const [ubicacion, setUbicacion] = useState<Punto | null>(procedimientoInicial?.ubicacion ?? turno.puesto?.ubicacion ?? null);
  const [gps, setGps] = useState<"buscando" | "ok" | "sin">("buscando");
  // Si viene de un procedimiento, el reporte parte con su resultado o su descripción.
  const [observaciones, setObservaciones] = useState(procedimientoInicial?.resultado ?? "");
  const [adjuntos, setAdjuntos] = useState<Adjunto[]>([]);
  const ahora = useMemo(() => new Date(), []);
  const [enviado, setEnviado] = useState<Reporte | null>(null);
  const [guardadoSinSenal, setGuardadoSinSenal] = useState(false);
  // Planilla de transcripción: se propone según el tipo de reporte, la actividad o el procedimiento, y se puede cambiar.
  const [planilla, setPlanilla] = useState<Clasificacion>({});
  const planillaTocada = useRef(false);

  // Procedimientos de este turno que se pueden adjuntar al reporte.
  const mios = procedimientos.filter((p) => participo(p, turno.unidadId) && new Date(p.creadoEn) >= new Date(turno.iniciadoEn)).reverse();
  const proc = procedimientos.find((p) => p.id === procId);

  useEffect(() => {
    let vivo = true;
    void posicionActual().then((p) => {
      if (!vivo) return;
      if (p && unidadVecinalDe(p)) {
        setGps("ok");
        if (!procedimientoInicial) {
          setUbicacion(p);
          // Con GPS, propone la dirección donde está el patrullero (si no la escribió él).
          void direccionDe(p).then((d) => {
            if (vivo && d) setDireccion((actual) => (actual.trim() && actual !== turno.puesto?.lugar ? actual : d));
          });
        }
      } else setGps("sin");
    });
    return () => {
      vivo = false;
    };
  }, [procedimientoInicial]);

  useEffect(() => {
    if (planillaTocada.current) return;
    const act = turno.movil?.actividad ?? turno.puesto?.actividad;
    if (tipo === "procedimiento") setPlanilla({ tipoIngreso: "DEMANDA_ESPONTANEA", ...(proc?.clasificacion ?? {}), reportante: undefined });
    else if (act?.tipo === "servicio_especial") setPlanilla({ tipoIngreso: "SERVICIOS_ESPECIALES", tipoReporte: act.detalle });
    else if (tipo === "punto_estatico") setPlanilla({ tipoIngreso: "SERVICIOS_ESPECIALES", tipoReporte: "PUNTO ESTÁTICO" });
    else setPlanilla({ tipoIngreso: "ACCIÓN_PREVENTIVA", tipoReporte: "PATRULLAJE PREVENTIVO", tipoProcedimiento: "SIN NOVEDAD", lugar: "VÍA PÚBLICA" });
  }, [tipo, proc, turno.movil?.actividad, turno.puesto?.actividad]);

  const uv = ubicacion ? unidadVecinalDe(ubicacion) : null;
  const valido = direccion.trim().length >= 3 && (tipo !== "procedimiento" || !!procId || observaciones.trim().length >= 5);

  function enviar() {
    const datos = { tipo, halcon: turno.halcon, unidad: turno.unidad, patrullero: turno.patrullero, direccion, ubicacion, procedimientoId: procId || null, observaciones, adjuntos, clasificacion: planilla };
    const r = enviarOGuardar<Reporte>({ tipo: "reporte", datos }, usuario, `Reporte ${TIPOS_REPORTE[tipo].toLowerCase()} · ${direccion}`);
    if (r.enviado) {
      avisar(`Reporte ${r.resultado.folio} enviado a la Central`);
      setEnviado(r.resultado);
    } else {
      avisar("Sin señal: el reporte quedó guardado y se enviará solo");
      setGuardadoSinSenal(true);
    }
  }

  if (guardadoSinSenal)
    return (
      <Modal
        titulo="Reporte guardado sin señal"
        subtitulo="Quedó en tu celular y se envía solo apenas vuelva la conexión. No cierres sesión hasta que se envíe."
        onCerrar={onCerrar}
        pie={
          <Boton variante="primario" onClick={onCerrar}>
            Listo
          </Boton>
        }
      >
        <TextoParaCompartir titulo="Reporte con el formato del equipo" texto={vistaPreviaTexto()} />
      </Modal>
    );

  if (enviado)
    return (
      <Modal
        titulo={`Reporte ${enviado.folio} enviado`}
        subtitulo="La Central ya lo tiene. Si el equipo también lo comparte por el grupo, copia el texto."
        onCerrar={onCerrar}
        pie={
          <Boton variante="primario" onClick={onCerrar}>
            Listo
          </Boton>
        }
      >
        <TextoParaCompartir titulo="Reporte con el formato del equipo" texto={textoReporte(enviado)} />
      </Modal>
    );

  function vistaPreviaTexto() {
    return textoReporte({ tipo, creadoEn: ahora.toISOString(), halcon: turno.halcon, patrullero: turno.patrullero, unidadVecinal: uv?.uv ?? null, barrio: uv?.barrio ?? null, direccion, observaciones });
  }
  const vistaPrevia = textoReporte({ tipo, creadoEn: ahora.toISOString(), halcon: turno.halcon, patrullero: turno.patrullero, unidadVecinal: uv?.uv ?? null, barrio: uv?.barrio ?? null, direccion, observaciones });

  return (
    <Modal
      titulo="Nuevo reporte"
      subtitulo={`${ahora.toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" })} · ${turno.halcon ? `Halcón ${turno.halcon} · ` : ""}${turno.unidad}`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" icono="enviar" disabled={!valido} onClick={enviar}>
            Enviar a la Central
          </Boton>
        </>
      }
    >
      <div className="form-patrulla">
        <div className="ui-campo">
          <span className="ui-campo__etiqueta">Tipo</span>
          <Segmentos<TipoReporte>
            etiqueta="Tipo de reporte"
            valor={tipo}
            onCambio={setTipo}
            opciones={(Object.keys(TIPOS_REPORTE) as TipoReporte[]).map((t) => ({ valor: t, texto: TIPOS_REPORTE[t] }))}
          />
        </div>
        {tipo === "procedimiento" && procedimientoInicial && procId === procedimientoInicial.id && (
          <section className="proc-reporte" aria-label="Procedimiento del reporte">
            <span className="pequeno texto-3">
              {procedimientoInicial.folio}
              {procedimientoInicial.origen === "terreno" ? " · iniciado en terreno" : " · despachado por la Central"}
            </span>
            <strong>
              {procedimientoInicial.claveNumero} · {obtenerClave(procedimientoInicial.claveNumero)?.nombre}
            </strong>
            <span>{procedimientoInicial.direccion}</span>
            <span className="pequeno texto-2">Los datos del procedimiento ya están completos: agrega tus observaciones, fotos o videos.</span>
          </section>
        )}
        {tipo === "procedimiento" && !(procedimientoInicial && procId === procedimientoInicial.id) && (
          <Campo etiqueta="Procedimiento que te despacharon" htmlFor="proc" ayuda={mios.length ? undefined : "No tienes procedimientos en este turno; describe lo ocurrido en observaciones."}>
            <select
              id="proc"
              className="ui-entrada"
              value={procId}
              onChange={(e) => {
                setProcId(e.target.value);
                const p = procedimientos.find((x) => x.id === e.target.value);
                if (p) {
                  setDireccion(p.direccion);
                  setUbicacion(p.ubicacion);
                }
              }}
            >
              <option value="">Sin procedimiento asociado</option>
              {mios.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.folio} · {p.claveNumero} {obtenerClave(p.claveNumero)?.nombre} {esActivo(p.estado) ? "(en curso)" : ""}
                </option>
              ))}
            </select>
          </Campo>
        )}
        <Campo etiqueta="Dirección" htmlFor="dir-rep">
          <EntradaDireccion id="dir-rep" valor={direccion} onCambio={setDireccion} onElegir={(s) => setUbicacion(s.punto)} placeholder="Calle y número, o esquina" />
        </Campo>
        <div className="dos-columnas">
          <div className="dato">
            <span>Barrio</span>
            <strong>{uv?.barrio ?? "—"}</strong>
          </div>
          <div className="dato">
            <span>Unidad vecinal</span>
            <strong>{uv ? uv.nombre : "—"}</strong>
          </div>
        </div>
        <p className="pequeno texto-3">
          {proc
            ? "Ubicación del procedimiento."
            : gps === "buscando"
              ? "Buscando tu ubicación…"
              : gps === "ok"
                ? "Ubicación tomada del GPS del celular."
                : turno.puesto
                  ? "Sin GPS: se usa la ubicación de tu puesto."
                  : "Sin GPS: activa la ubicación del celular para registrar barrio y unidad vecinal."}
        </p>
        <Campo etiqueta="Observaciones" htmlFor="obs-rep">
          <textarea id="obs-rep" className="ui-entrada" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Qué viste o hiciste" />
        </Campo>
        <BotonDictar onTexto={(t) => setObservaciones((x) => (x.trim() ? `${x.trim()} ${t}` : t))} />
        <div className="frases" aria-label="Frases frecuentes">
          {OBSERVACIONES_FRECUENTES[tipo].map((f) => (
            <button key={f} type="button" className="ui-boton ui-boton--secundario frases__boton" onClick={() => setObservaciones(f)}>
              {f.length > 42 ? `${f.slice(0, 40)}…` : f}
            </button>
          ))}
        </div>
        <details className="planilla-desplegable">
          <summary>
            Planilla <span className="pequeno texto-3">· tipo de ingreso, procedimiento, lugar y estado ({camposCompletos(planilla, tipo === "procedimiento").llenos} de {camposCompletos(planilla, tipo === "procedimiento").total})</span>
          </summary>
          <CamposPlanilla
            id="rep"
            compacto
            valor={planilla}
            conEstado={tipo === "procedimiento"}
            conVecino={tipo === "procedimiento"}
            onCambio={(c) => {
              planillaTocada.current = true;
              setPlanilla(c);
            }}
          />
        </details>
        <SelectorAdjuntos adjuntos={adjuntos} onCambio={setAdjuntos} sello={() => ({ lineas: lineasSello(turno, direccion), ubicacion: ubicacion ?? undefined })} />
        <details className="vista-previa">
          <summary>Ver cómo queda el reporte</summary>
          <pre className="texto-compartir__texto">{vistaPrevia}</pre>
        </details>
      </div>
    </Modal>
  );
}

/** Añadir texto, fotos o videos a un reporte ya enviado. */
export function ComplementarReporte({ reporteId, folio, onCerrar }: { reporteId: string; folio: string; onCerrar: () => void }) {
  const usuario = useUsuario();
  const reporte = useDatos().reportes.find((r) => r.id === reporteId);
  const [texto, setTexto] = useState("");
  const [adjuntos, setAdjuntos] = useState<Adjunto[]>([]);
  return (
    <Modal
      titulo={`Añadir al reporte ${folio}`}
      subtitulo="La Central lo verá marcado como nuevo."
      onCerrar={onCerrar}
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton
            variante="primario"
            disabled={!texto.trim() && !adjuntos.length}
            onClick={() => {
              obtenerCliente().complementarReporte(reporteId, texto, adjuntos, usuario);
              avisar(`Información añadida al reporte ${folio}`);
              onCerrar();
            }}
          >
            Añadir
          </Boton>
        </>
      }
    >
      <div className="form-patrulla">
        <Campo etiqueta="Qué agregas" htmlFor="comp">
          <textarea id="comp" className="ui-entrada" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </Campo>
        <SelectorAdjuntos adjuntos={adjuntos} onCambio={setAdjuntos} sello={() => ({ lineas: selloDeReporte(reporte), ubicacion: reporte?.ubicacion ?? undefined })} />
      </div>
    </Modal>
  );
}

/** Sello de evidencia en las fotos: «06-12-2026 19:40 · HALCÓN 07 · MÓVIL 07» y la dirección. */
function lineasSello(turno: TurnoActual, direccion: string): string[] {
  const f = new Date();
  const dd = (n: number) => String(n).padStart(2, "0");
  const cuando = `${dd(f.getDate())}-${dd(f.getMonth() + 1)}-${f.getFullYear()} ${dd(f.getHours())}:${dd(f.getMinutes())}`;
  const quien = [turno.halcon ? `HALCÓN ${turno.halcon}` : turno.patrullero.toUpperCase(), turno.unidad.toUpperCase()].join(" · ");
  return [`${cuando} · ${quien}`, ...(direccion.trim() ? [direccion.trim().toUpperCase()] : []), "HALCONES · CONCHALÍ"];
}

function selloDeReporte(r: Reporte | undefined): string[] {
  const f = new Date();
  const dd = (n: number) => String(n).padStart(2, "0");
  const cuando = `${dd(f.getDate())}-${dd(f.getMonth() + 1)}-${f.getFullYear()} ${dd(f.getHours())}:${dd(f.getMinutes())}`;
  return [`${cuando} · ${r ? `${r.folio} · ${r.unidad.toUpperCase()}` : "HALCONES"}`, ...(r?.direccion ? [r.direccion.toUpperCase()] : []), "HALCONES · CONCHALÍ"];
}

/** Corregir un reporte propio durante el turno: tipo, dirección y observaciones. Queda lo que decía antes. */
export function EditarReporte({ reporte, turno, onCerrar }: { reporte: Reporte; turno: TurnoActual; onCerrar: () => void }) {
  const usuario = useUsuario();
  const [tipo, setTipo] = useState<TipoReporte>(reporte.tipo);
  const [direccion, setDireccion] = useState(reporte.direccion);
  const [observaciones, setObservaciones] = useState(reporte.observaciones);
  const [error, setError] = useState("");
  return (
    <Modal
      titulo={`Modificar el reporte ${reporte.folio}`}
      subtitulo="La Central lo verá como modificado y conservará lo que decía antes."
      onCerrar={onCerrar}
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton
            variante="primario"
            icono="check"
            onClick={() => {
              try {
                obtenerCliente().editarReporte(reporte.id, { tipo, direccion, observaciones }, turno.iniciadoEn, usuario);
                avisar(`Reporte ${reporte.folio} modificado`);
                onCerrar();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Guardar cambios
          </Boton>
        </>
      }
    >
      <div className="form-patrulla">
        {error && <div className="ui-alerta ui-alerta--error" role="alert">{error}</div>}
        <Campo etiqueta="Tipo de reporte">
          <Segmentos
            etiqueta="Tipo de reporte"
            valor={tipo}
            onCambio={setTipo}
            opciones={(Object.keys(TIPOS_REPORTE) as TipoReporte[]).map((t) => ({ valor: t, texto: TIPOS_REPORTE[t] }))}
          />
        </Campo>
        <Campo etiqueta="Dirección" htmlFor="ed-dir">
          <input id="ed-dir" className="ui-entrada" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
        </Campo>
        <Campo etiqueta="Observaciones" htmlFor="ed-obs">
          <textarea id="ed-obs" className="ui-entrada" rows={5} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
        </Campo>
        <p className="pequeno texto-3">Para agregar fotos o más información usa «Añadir información».</p>
      </div>
    </Modal>
  );
}

/** Vincular este reporte con otro del mismo hecho (por ejemplo, el de otra unidad que llegó al mismo lugar). */
export function VincularReporte({ reporte, onCerrar }: { reporte: Reporte; onCerrar: () => void }) {
  const usuario = useUsuario();
  const { reportes } = useDatos();
  const [buscar, setBuscar] = useState("");
  const desde = new Date(new Date(reporte.creadoEn).getTime() - 24 * 3600_000).toISOString();
  const candidatos = reportes
    .filter((r) => r.id !== reporte.id && r.creadoEn >= desde)
    .filter((r) => {
      const q = buscar.trim().toLowerCase();
      return !q || `${r.folio} ${r.direccion} ${r.unidad} ${r.patrullero}`.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const d = (r: Reporte) => (r.ubicacion && reporte.ubicacion ? Math.hypot(r.ubicacion.lat - reporte.ubicacion.lat, r.ubicacion.lng - reporte.ubicacion.lng) : 9);
      return d(a) - d(b);
    })
    .slice(0, 30);
  const vinculados = new Set(reporte.vinculados ?? []);
  return (
    <Modal titulo={`Vincular el reporte ${reporte.folio}`} subtitulo="Elige el otro reporte del mismo hecho. Los más cercanos aparecen primero." onCerrar={onCerrar} pie={<Boton onClick={onCerrar}>Listo</Boton>}>
      <div className="form-patrulla">
        <input className="ui-entrada" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por folio, dirección o unidad" aria-label="Buscar reporte" />
        {candidatos.length === 0 ? (
          <p className="texto-3">No hay otros reportes de las últimas 24 horas.</p>
        ) : (
          <ul className="lista-vincular">
            {candidatos.map((r) => {
              const unido = vinculados.has(r.id);
              return (
                <li key={r.id}>
                  <span>
                    <strong>{r.folio}</strong> · {TIPOS_REPORTE[r.tipo]}
                    <span className="pequeno texto-3"> · {r.unidad} · {r.direccion} · {hora(r.creadoEn)}</span>
                  </span>
                  <Boton
                    variante={unido ? "secundario" : "primario"}
                    onClick={() => {
                      try {
                        obtenerCliente().vincularReportes(reporte.id, r.id, usuario, !unido);
                        avisar(unido ? `Se separó del ${r.folio}` : `Vinculado con ${r.folio}`);
                      } catch (e) {
                        avisar((e as Error).message);
                      }
                    }}
                  >
                    {unido ? "Separar" : "Vincular"}
                  </Boton>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
