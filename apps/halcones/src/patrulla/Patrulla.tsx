import { useCallback, useEffect, useState } from "react";
import { distanciaMetros, ESTADOS, SIGUIENTE, hace, hora, infoDeClave, obtenerClave, obtenerCliente, procedimientoDeUnidad, textoActividad, unidadesActivas, useDatos, type EstadoProcedimiento, type EstadoUnidad } from "@plataforma/datos";
import { AvisoDespacho } from "./AvisoDespacho";
import { avisar, Boton, Icono, Insignia, Modal, Semaforo, useUsuario, type NombreIcono, LogoHalcones, BotonTema, fijarModoNoche } from "@plataforma/ui";
import { ElegirActividad } from "../comun/Actividad";
import { AlarmaApoyo } from "./AlarmaApoyo";
import { ApoyoEnCamino } from "./ApoyoEnCamino";
import { ChatProcedimiento } from "../comun/ChatProcedimiento";
import { PestanaLugares } from "./PestanaLugares";
import { AvisoFlotaNuevo, BannerConexion, kmRecorridos, ReporteRapido, ResumenTurno, useAvisosFlota, useBateria, useModoNoche } from "./Herramientas";
import { CierreTurno } from "./CierreTurno";
import { InicioTurno } from "./InicioTurno";
import { NuevoReporte } from "./NuevoReporte";
import { IniciarProcedimiento } from "./IniciarProcedimiento";
import { PestanaBitacora, PestanaReportes, PestanaTurno } from "./Pestanas";
import { posicionActual, useTurnoActual } from "./turnoActual";
import { useClickEnAlerta } from "../appInstalable";
import { enviarOGuardar, useColaEnvios } from "./colaEnvios";
import { usePantallaEncendida, useUbicacionEnVivo, type UbicacionEnVivo } from "./ubicacionEnVivo";

const TEXTO_BOTON: Partial<Record<EstadoProcedimiento, string>> = {
  en_desplazamiento: "Voy en camino",
  en_el_lugar: "Llegué al lugar",
  en_procedimiento: "Iniciar procedimiento",
  finalizado: "Finalizar procedimiento",
};

type Pestana = "inicio" | "lugares" | "reportes" | "bitacora" | "turno";
const PESTANAS: { id: Pestana; texto: string; icono: NombreIcono }[] = [
  { id: "inicio", texto: "Inicio", icono: "inicio" },
  { id: "lugares", texto: "Lugares", icono: "pin" },
  { id: "reportes", texto: "Reportes", icono: "documento" },
  { id: "bitacora", texto: "Bitácora", icono: "reloj" },
  { id: "turno", texto: "Mi turno", icono: "auto" },
];

/** App del patrullero (celular): inicio, reportes, bitácora y turno. */
export function Patrulla() {
  const usuario = useUsuario();
  const { procedimientos, recorridos } = useDatos();
  const turno = useTurnoActual(usuario);
  // Ubicación en tiempo real y pantalla encendida: solo con el turno abierto.
  const gps = useUbicacionEnVivo(turno?.unidadId ?? null, usuario);
  const pantalla = usePantallaEncendida(!!turno);
  // Botones de la notificación del sistema: Aceptar o Rechazar el despacho, o «Voy en apoyo».
  const [rechazoPedido, setRechazoPedido] = useState<string | null>(null);
  const confirmarDesdeNotificacion = useCallback(
    (procedimientoId: string, accion: string) => {
      if (!turno || !procedimientoId) return;
      const c = obtenerCliente();
      if (accion === "voy") {
        try {
          c.sumarseApoyo(procedimientoId, turno.unidadId, usuario);
          avisar("Vas en apoyo: la Central y la unidad que pidió apoyo ya lo ven.");
        } catch (err) {
          avisar((err as Error).message);
        }
        return;
      }
      const e = procedimientoDeUnidad(c.instantanea().procedimientos, turno.unidadId);
      if (!e || e.procedimiento.id !== procedimientoId || e.unidad.recibidoEn) return;
      if (accion === "aceptar" || accion === "entendido") c.confirmarAviso(procedimientoId, turno.unidadId, usuario);
      else if (accion === "rechazar") setRechazoPedido(procedimientoId);
    },
    [turno, usuario],
  );
  useClickEnAlerta(confirmarDesdeNotificacion);
  // Sin señal: lo enviado se guarda y sale solo al volver la conexión.
  const cola = useColaEnvios((n) => avisar(`Volvió la señal: ${n} envío${n === 1 ? "" : "s"} pendiente${n === 1 ? "" : "s"} enviado${n === 1 ? "" : "s"}`));
  const noche = useModoNoche();
  useEffect(() => {
    // De noche manda el modo noche del patrullero; si no, el modo claro u oscuro elegido.
    fijarModoNoche(noche.activo);
    return () => fijarModoNoche(false);
  }, [noche.activo]);
  const bateria = useBateria(turno?.unidadId ?? null, usuario);
  const avisosFlota = useAvisosFlota(turno?.iniciadoEn ?? new Date().toISOString());
  const [rapido, setRapido] = useState(false);
  useEffect(() => {
    // Abierta desde la notificación con la app cerrada: /patrulla?aviso=ID&accion=aceptar|rechazar|voy
    const q = new URLSearchParams(window.location.search);
    const accion = q.get("accion") ?? (q.get("entendido") === "1" ? "aceptar" : null);
    if (accion && q.get("aviso")) confirmarDesdeNotificacion(q.get("aviso")!, accion);
  }, [confirmarDesdeNotificacion]);
  const [pestana, setPestana] = useState<Pestana>("inicio");
  const [finalizando, setFinalizando] = useState(false);
  const [apoyo, setApoyo] = useState(false);
  const [cerrando, setCerrando] = useState<null | "salir" | "cambiar" | "central">(null);
  const [enviando, setEnviando] = useState(false);
  const [reportar, setReportar] = useState(false);
  const [iniciando, setIniciando] = useState(false);
  // Procedimiento cuyo reporte se está completando (el asignado o uno ya finalizado).
  const [reporteDe, setReporteDe] = useState<string | null>(null);
  const [cambiandoEstado, setCambiandoEstado] = useState(false);
  const actividad = turno?.movil?.actividad ?? turno?.puesto?.actividad ?? null;
  const asignadaPorCentral = actividad?.porCentral ? actividad.desde : null;
  useEffect(() => {
    // La Central le asignó una actividad (servicio especial…): vibra y avisa.
    if (!asignadaPorCentral) return;
    navigator.vibrate?.([200, 100, 200]);
    avisar("La Central te asignó una actividad. Revísala en Inicio.");
  }, [asignadaPorCentral]);

  if (!turno) return <InicioTurno />;



  // A cargo o de apoyo: la Central puede enviar a varias unidades (móviles, puntos fijos o a pie) al mismo procedimiento.
  const envio = procedimientoDeUnidad(procedimientos, turno.unidadId);
  const asignado = envio?.procedimiento;
  const deApoyo = !!envio && !envio.unidad.aCargo;
  const sig = asignado && !deApoyo ? SIGUIENTE[asignado.estado] : undefined;
  const sigApoyo: { estado: EstadoUnidad; texto: string } | null = !deApoyo
    ? null
    : envio!.unidad.estado === "asignado"
      ? { estado: "en_camino", texto: "Voy en camino" }
      : envio!.unidad.estado === "en_camino"
        ? { estado: "en_el_lugar", texto: "Llegué al lugar" }
        : { estado: "liberado", texto: "Terminé mi apoyo" };
  const otras = asignado ? unidadesActivas(asignado).filter((u) => u.id !== turno.unidadId) : [];

  function avanzarApoyo(estado: EstadoUnidad) {
    if (!asignado) return;
    const r = enviarOGuardar({ tipo: "estado_unidad", procedimientoId: asignado.id, unidadId: turno!.unidadId, estado }, usuario, `Apoyo: ${estado === "liberado" ? "terminado" : estado === "en_camino" ? "en camino" : "en el lugar"}`);
    if (!r.enviado) return avisar("Sin señal: el cambio quedó guardado y se enviará solo");
    avisar(estado === "liberado" ? "Apoyo terminado: quedas disponible" : estado === "en_camino" ? "En camino" : "En el lugar");
  }

  async function avanzar(estado: EstadoProcedimiento, resultado?: string) {
    if (!asignado) return;
    setEnviando(true);
    const ubicacion = await posicionActual();
    const r = enviarOGuardar(
      { tipo: "estado", procedimientoId: asignado.id, estado, extra: { ubicacion: ubicacion ?? undefined, resultado, nota: ubicacion ? "Ubicación del celular registrada" : undefined } },
      usuario,
      `Estado: ${ESTADOS[estado].etiqueta.toLowerCase()}`,
    );
    setEnviando(false);
    if (!r.enviado) return avisar("Sin señal: el estado quedó guardado y se enviará solo");
    avisar(`Estado: ${ESTADOS[estado].etiqueta}`);
    // Al finalizar, se abre el reporte del procedimiento ya completado con sus datos.
    if (estado === "finalizado" && !obtenerCliente().instantanea().reportes.some((r) => r.procedimientoId === asignado.id)) {
      setReporteDe(asignado.id);
      setReportar(true);
    }
  }

  return (
    <div className="patrulla patrulla--con-pestanas">
      <header className="patrulla__cabeza">
        <LogoHalcones alto={34} variante="azul" />
        <div className="patrulla__cabeza-texto">
          <strong className="patrulla__titulo">
            {turno.halcon ? `Halcón ${turno.halcon} · ` : ""}
            {turno.movil ? turno.movil.nombre : turno.puesto?.modalidad === "punto_fijo" ? "Punto estático" : "Otro servicio"}
          </strong>
          <div className="pequeno texto-3 patrulla__meta">
            {turno.patrullero}
            {turno.acompanante ? ` y ${turno.acompanante}` : ""} · desde {new Date(turno.iniciadoEn).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
          </div>
          <div className="patrulla__chips">
            <IndicadorGps gps={gps} />
            <Insignia tono="demo">Demo</Insignia>
          </div>
        </div>
        <BotonTema className="boton-tema--patrulla" />
      </header>
      <BannerConexion conexion={cola.conexion} pendientes={cola.pendientes} />

      <main className="patrulla__cuerpo">
        <ApoyoEnCamino unidadId={turno.unidadId} />
        {avisosFlota.nuevo && <AvisoFlotaNuevo aviso={avisosFlota.nuevo} onVisto={() => avisosFlota.marcarVisto(avisosFlota.nuevo!.id)} />}
        {bateria && bateria.nivel <= 15 && !bateria.cargando && (
          <p className="bateria-baja" role="status">
            <Icono nombre="bateria" tamano={18} /> Batería al {bateria.nivel}%: conecta el cargador. La Central ya fue avisada.
          </p>
        )}
        {pestana === "inicio" && (
          <div className="patrulla__inicio">
            {asignado ? (
              <section className={`patrulla__proc patrulla__proc--${infoDeClave(asignado.claveNumero).semaforo}`} aria-live="polite">
                <div className="detalle__fila">
                  <Semaforo claveNumero={asignado.claveNumero} />
                  <Insignia tono="info" punto>
                    {ESTADOS[asignado.estado].etiqueta}
                  </Insignia>
                  <Insignia tono={deApoyo ? "alerta" : "ok"}>{deApoyo ? "De apoyo" : "A cargo"}</Insignia>
                  {asignado.origen === "terreno" && <Insignia tono="info">Iniciado en terreno</Insignia>}
                </div>
                <h1>
                  {asignado.claveNumero} · {obtenerClave(asignado.claveNumero)?.nombre}
                </h1>
                <p className="patrulla__dir">
                  <Icono nombre="pin" /> {asignado.direccion}
                </p>
                {asignado.descripcion && <p className="texto-2">{asignado.descripcion}</p>}
                <p className="pequeno texto-3">
                  {asignado.folio} · recibido {hace(asignado.creadoEn)}
                </p>
                {otras.length > 0 && (
                  <p className="pequeno patrulla__otras">
                    <Icono nombre="personas" tamano={16} /> También van: {otras.map((o) => `${o.nombre} (${o.patrullero})${o.aCargo ? " · a cargo" : ""}`).join(", ")}
                  </p>
                )}
                <a className="ui-boton ui-boton--secundario ui-boton--grande ui-boton--bloque" href={`https://www.google.com/maps/dir/?api=1&destination=${asignado.ubicacion.lat},${asignado.ubicacion.lng}`} target="_blank" rel="noreferrer noopener">
                  <Icono nombre="navegar" tamano={22} /> Cómo llegar
                </a>
                {sig && (
                  <Boton variante="primario" grande bloque disabled={enviando} onClick={() => (sig === "finalizado" ? setFinalizando(true) : avanzar(sig))}>
                    {enviando ? "Enviando…" : TEXTO_BOTON[sig]}
                  </Boton>
                )}
                {sigApoyo && (
                  <Boton variante="primario" grande bloque onClick={() => avanzarApoyo(sigApoyo.estado)}>
                    {sigApoyo.texto}
                  </Boton>
                )}
                <Boton
                  variante="secundario"
                  grande
                  bloque
                  icono="documento"
                  onClick={() => {
                    setReporteDe(asignado.id);
                    setReportar(true);
                  }}
                >
                  Completar reporte
                </Boton>
                <ChatProcedimiento
                  procedimientoId={asignado.id}
                  deCentral={false}
                  onEnviar={(texto) => {
                    const r = enviarOGuardar({ tipo: "mensaje", procedimientoId: asignado.id, texto, unidadId: turno.unidadId }, usuario, `Mensaje: ${texto}`);
                    if (!r.enviado) avisar("Sin señal: el mensaje se enviará solo");
                  }}
                />
              </section>
            ) : (
              actividad ? (
                <section className="estado-unidad estado-unidad--actividad" aria-live="polite">
                  <span className="estado-unidad__punto" aria-hidden="true" />
                  <div>
                    <h1>{textoActividad(actividad)}</h1>
                    <p>
                      {actividad.porCentral ? `Asignado por la Central (${actividad.porNombre}) a las ${hora(actividad.desde)}.` : `Desde las ${hora(actividad.desde)}.`} La Central lo ve y no te propone para despachos.
                    </p>
                    <div className="estado-unidad__acciones">
                      <Boton
                        variante="primario"
                        icono="check"
                        onClick={() => {
                          try {
                            obtenerCliente().fijarActividad(turno.unidadId, null, usuario);
                            avisar("Volviste a estar disponible. La Central ya lo ve.");
                          } catch (e) {
                            avisar(e instanceof Error ? e.message : "No se pudo cambiar el estado");
                          }
                        }}
                      >
                        Volver a disponible
                      </Boton>
                      <Boton onClick={() => setCambiandoEstado(true)}>Cambiar</Boton>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="estado-unidad" aria-live="polite">
                  <span className="estado-unidad__punto" aria-hidden="true" />
                  <div>
                    <h1>{turno.movil ? "Disponible" : "En servicio"}</h1>
                    <p>{turno.movil ? `La Central te ve libre en ${turno.movil.nombre}. Si te despacha, suena la alerta.` : `La Central te ve en ${turno.puesto!.lugar}.`}</p>
                    <div className="estado-unidad__acciones">
                      <Boton icono="reloj" onClick={() => setCambiandoEstado(true)}>
                        Cambiar mi estado
                      </Boton>
                    </div>
                  </div>
                </section>
              )
            )}

            <div className="acciones" role="group" aria-label="Acciones">
              {!asignado && (
                <button type="button" className="accion accion--principal" onClick={() => setIniciando(true)}>
                  <Icono nombre="mas" tamano={26} />
                  <strong>Iniciar procedimiento</strong>
                  <span>Te salió algo en la calle</span>
                </button>
              )}
              <button type="button" className="accion" onClick={() => setRapido(true)}>
                <Icono nombre="check" tamano={26} />
                <strong>Reporte rápido</strong>
                <span>Sin novedad, con tu ubicación</span>
              </button>
              <button
                type="button"
                className="accion"
                onClick={() => {
                  setReporteDe(null);
                  setReportar(true);
                }}
              >
                <Icono nombre="documento" tamano={26} />
                <strong>Reporte con detalle</strong>
                <span>Observaciones, fotos y video</span>
              </button>
              <button type="button" className="accion accion--apoyo" onClick={() => setApoyo(true)}>
                <Icono nombre="personas" tamano={26} />
                <strong>Pedir apoyo</strong>
                <span>Más unidades a tu ubicación</span>
              </button>
            </div>

            <ResumenTurno unidadId={turno.unidadId} usuarioId={usuario.id} desde={turno.iniciadoEn} km={kmRecorridos(recorridos[turno.unidadId], distanciaMetros)} />

            {avisosFlota.avisos.length > 0 && (
              <section className="avisos-recientes" aria-labelledby="avisos-t">
                <h2 id="avisos-t">Avisos de la Central</h2>
                <ul>
                  {avisosFlota.avisos.slice(0, 3).map((a) => (
                    <li key={a.id} className={a.urgente ? "avisos-recientes--urgente" : ""}>
                      <span className="pequeno texto-3">{hora(a.en)}</span> {a.texto}
                    </li>
                  ))}
                </ul>
              </section>
            )}

          </div>
        )}
        {pestana === "reportes" && (
          <PestanaReportes
            turno={turno}
            onNuevo={() => {
              setReporteDe(null);
              setReportar(true);
            }}
            onCompletar={(id) => {
              setReporteDe(id);
              setReportar(true);
            }}
          />
        )}
        {pestana === "lugares" && <PestanaLugares desde={turno.movil?.posicion ?? turno.puesto?.ubicacion ?? null} />}
        {pestana === "bitacora" && <PestanaBitacora turno={turno} />}
        {pestana === "turno" && <PestanaTurno turno={turno} gps={gps} pantalla={pantalla} noche={noche} onCambiar={() => setCerrando("cambiar")} onCentral={() => setCerrando("central")} onCerrar={() => setCerrando("salir")} />}
      </main>

      <nav className="patrulla__pestanas" aria-label="Secciones">
        {PESTANAS.map((p) => (
          <button key={p.id} type="button" aria-current={pestana === p.id ? "page" : undefined} onClick={() => setPestana(p.id)}>
            <Icono nombre={p.icono} tamano={22} />
            {p.texto}
          </button>
        ))}
      </nav>

      {!(envio && !envio.unidad.recibidoEn) && <AlarmaApoyo unidadId={turno.unidadId} desde={turno.movil?.posicion ?? turno.puesto?.ubicacion ?? null} />}
      {envio && !envio.unidad.recibidoEn && (
        <AvisoDespacho
          procedimiento={envio.procedimiento}
          unidad={envio.unidad}
          desde={turno.movil?.posicion ?? turno.puesto?.ubicacion ?? null}
          onVoyEnCamino={() => (deApoyo ? avanzarApoyo("en_camino") : void avanzar("en_desplazamiento"))}
          iniciarRechazo={rechazoPedido === envio.procedimiento.id}
        />
      )}
      {reportar && (
        <NuevoReporte
          turno={turno}
          procedimientoInicial={reporteDe ? procedimientos.find((p) => p.id === reporteDe) : undefined}
          onCerrar={() => {
            setReportar(false);
            setReporteDe(null);
          }}
        />
      )}
      {iniciando && (
        <IniciarProcedimiento
          turno={turno}
          onCerrar={() => setIniciando(false)}
          onCreado={() => {
            setIniciando(false);
            setPestana("inicio");
          }}
        />
      )}
      {cambiandoEstado && <ElegirActividad unidadId={turno.unidadId} nombreUnidad={turno.movil?.nombre ?? turno.puesto?.lugar ?? ""} actual={actividad} onCerrar={() => setCambiandoEstado(false)} />}
      {finalizando && asignado && (
        <Finalizar
          onCerrar={() => setFinalizando(false)}
          onConfirmar={(r) => {
            setFinalizando(false);
            void avanzar("finalizado", r);
          }}
        />
      )}
      {apoyo && (
        <Modal
          titulo="¿Pedir apoyo?"
          subtitulo="Suena la sirena en la Central y en el celular de todos los patrulleros en turno, con tu ubicación."
          onCerrar={() => setApoyo(false)}
          pie={
            <>
              <Boton onClick={() => setApoyo(false)}>Volver</Boton>
              <Boton
                variante="peligro"
                onClick={async () => {
                  const pos = (await posicionActual()) ?? asignado?.ubicacion ?? turno.movil?.posicion ?? turno.puesto!.ubicacion;
                  obtenerCliente().pedirApoyo(turno.unidadId, usuario, pos);
                  setApoyo(false);
                  avisar("Apoyo solicitado: suena la sirena en la Central y en los celulares de todos los patrulleros en turno.");
                }}
              >
                Pedir apoyo
              </Boton>
            </>
          }
        >
          <p className="texto-2">Úsalo cuando necesites más unidades en tu ubicación. Cada patrullero puede responder «Voy en apoyo» desde su alerta, y la Central también puede enviar las 2 o 3 más cercanas o todas las disponibles.</p>
        </Modal>
      )}
      {rapido && <ReporteRapido turno={turno} por={usuario} onCerrar={() => setRapido(false)} />}
      {cerrando && (
        <CierreTurno
          movil={turno.movil}
          personal={turno.puesto}
          bloqueado={!!asignado}
          modo={cerrando}
          onCerrar={() => setCerrando(null)}
          onIrAProcedimiento={() => {
            setCerrando(null);
            setPestana("inicio");
          }}
        />
      )}
    </div>
  );
}

function Finalizar({ onCerrar, onConfirmar }: { onCerrar: () => void; onConfirmar: (resultado: string) => void }) {
  const [resultado, setResultado] = useState("");
  const opciones = ["Situación normalizada en el lugar", "Se coordina con Carabineros", "Se orienta a los involucrados", "Sin novedad al llegar"];
  return (
    <Modal
      titulo="Finalizar procedimiento"
      subtitulo="¿Cómo terminó? Después puedes enviar el reporte con fotos."
      onCerrar={onCerrar}
      pie={
        <>
          <Boton onClick={onCerrar}>Volver</Boton>
          <Boton variante="primario" disabled={resultado.trim().length < 3} onClick={() => onConfirmar(resultado.trim())}>
            Finalizar
          </Boton>
        </>
      }
    >
      <div style={{ display: "grid", gap: 8 }}>
        {opciones.map((o) => (
          <Boton key={o} variante={resultado === o ? "primario" : "secundario"} grande bloque onClick={() => setResultado(o)}>
            {o}
          </Boton>
        ))}
        <textarea className="ui-entrada" placeholder="Otro resultado o detalle" value={opciones.includes(resultado) ? "" : resultado} onChange={(e) => setResultado(e.target.value)} />
      </div>
    </Modal>
  );
}

/** Estado de la ubicación en la cabecera: verde si la Central recibe la posición. */
function IndicadorGps({ gps }: { gps: UbicacionEnVivo }) {
  const reciente = gps.ultimoEnvio != null && Date.now() - gps.ultimoEnvio < 120_000;
  if (gps.estado === "activa" && reciente)
    return (
      <span className="gps-chip gps-chip--ok" title={gps.precision ? `Precisión ± ${gps.precision} m` : undefined}>
        <span className="gps-chip__punto" aria-hidden="true" /> GPS en vivo
      </span>
    );
  if (gps.estado === "buscando" || gps.estado === "activa")
    return (
      <span className="gps-chip" aria-live="polite">
        <span className="gps-chip__punto" aria-hidden="true" /> Buscando GPS…
      </span>
    );
  return (
    <button type="button" className="gps-chip gps-chip--mal" onClick={gps.reintentar}>
      <span className="gps-chip__punto" aria-hidden="true" /> {gps.estado === "denegada" ? "Ubicación desactivada" : "Sin GPS"} · reintentar
    </button>
  );
}
