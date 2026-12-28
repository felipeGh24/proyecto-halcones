import { useEffect, useMemo, useState } from "react";
import { analizarPatrones, cargarFicha, MODO_SERVIDOR, duracion, esActivo, infoDeClave, obtenerCliente, puede, respuestaEnVivo, resumen, TIPOS_RECOMENDACION, useDatos } from "@plataforma/datos";
import { FiltrosMapa, Mapa, puntosVisibles, useFichaPunto, useFiltros, useLugares, type Seleccion } from "@plataforma/mapa";
import { useLocation, useNavigate } from "react-router-dom";
import type { Punto } from "@plataforma/datos";
import { Boton, useAhora, useUsuario, Modal } from "@plataforma/ui";
import { Cola, ordenarCola } from "./Cola";
import { Detalle } from "./Detalle";
import { DetalleMovil } from "./DetalleMovil";
import { Flota } from "./Flota";
import { AvisoAFlota } from "./AlertasCentral";
import { MarcoCentral } from "./MarcoCentral";
import { NuevoProcedimiento } from "./NuevoProcedimiento";
import { useCalorPlanilla } from "./CalorPlanilla";

const DOCE_HORAS = 12 * 3600 * 1000;

export function Tablero() {
  const { procedimientos, moviles, personal, reportes, recorridos } = useDatos();
  const [pestana, setPestana] = useState<"cola" | "flota">("cola");
  const usuario = useUsuario();
  // «?proc=ID» abre ese procedimiento (por ejemplo, desde la alerta de pánico).
  const [seleccion, setSeleccion] = useState<Seleccion>(null);
  const ubicacionRuta = useLocation();
  const [avisoFlota, setAvisoFlota] = useState(false);
  const [creando, setCreando] = useState(false);
  // «?tel=NÚMERO» abre un procedimiento nuevo con el número del que llama: así una central telefónica IP
  // puede abrir esta dirección al entrar una llamada («screen pop»).
  const [telLlamada, setTelLlamada] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(ubicacionRuta.search);
    const id = q.get("proc");
    if (id) setSeleccion({ tipo: "procedimiento", id });
    const tel = q.get("tel");
    if (tel && puede(usuario.rol, "crear_procedimiento")) {
      setTelLlamada(tel.replace(/[^\d+]/g, "").slice(0, 16));
      setCreando(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ubicacionRuta.search]);
  const [simular, setSimular] = useState(false);
  const calor = useCalorPlanilla();
  const fichaCalor = useFichaPunto((id) => cargarFicha(id, reportes, procedimientos));
  const { puntos, fijos } = useLugares();
  const [filtros, setFiltros] = useFiltros();
  const [resaltado, setResaltado] = useState<string | null>(null);
  const [enfoqueLugar, setEnfoqueLugar] = useState<Punto | null>(null);
  const navegar = useNavigate();
  const puedeCrear = puede(usuario.rol, "crear_procedimiento");

  const activos = useMemo(() => ordenarCola(procedimientos.filter((p) => esActivo(p.estado))), [procedimientos, reportes]);
  const urgentesSinDespacho = activos.filter((p) => p.estado === "recibido" && infoDeClave(p.claveNumero).semaforo === "rojo").length;
  const disponibles = moviles.filter((m) => m.estado === "disponible").length;
  const enTurno = moviles.filter((m) => m.turno).length;
  const conGps = moviles.filter((m) => m.turno?.ubicacionEnVivo === "activa").length + personal.filter((p) => p.ubicacionEnVivo === "activa").length;
  const turno = useMemo(() => {
    const desde = Date.now() - DOCE_HORAS;
    return resumen(procedimientos.filter((p) => new Date(p.creadoEn).getTime() >= desde));
  }, [procedimientos, reportes]);

  // Atajos de teclado: N nuevo procedimiento, A aviso a la flota, ? ayuda. No actúan mientras se escribe o con una ventana abierta.
  const [verAtajos, setVerAtajos] = useState(false);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const escribiendo = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]");
      if (escribiendo || e.ctrlKey || e.metaKey || e.altKey || creando || avisoFlota || verAtajos) return;
      const k = e.key.toLowerCase();
      if (k === "n" && puedeCrear) {
        e.preventDefault();
        setCreando(true);
      } else if (k === "a" && puedeCrear) {
        e.preventDefault();
        setAvisoFlota(true);
      } else if (e.key === "?") {
        e.preventDefault();
        setVerAtajos(true);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [puedeCrear, creando, avisoFlota, verAtajos]);

  useEffect(() => {
    if (!simular) return;
    const t = setInterval(() => obtenerCliente().simularPaso(), 4000);
    return () => clearInterval(t);
  }, [simular]);

  const sugerencias = useMemo(() => analizarPatrones(procedimientos, Date.now(), 84, reportes).recomendaciones.filter((r) => r.tipo !== "respuesta").slice(0, 4), [procedimientos, reportes]);

  const ahora = useAhora();
  const atrasados = activos.filter((p) => respuestaEnVivo(p, ahora).nivel === "atrasado").length;

  const procSel = seleccion?.tipo === "procedimiento" ? procedimientos.find((p) => p.id === seleccion.id) : undefined;
  const movilSel = seleccion?.tipo === "movil" ? moviles.find((m) => m.id === seleccion.id) : undefined;

  return (
    <MarcoCentral
      titulo="Tablero"
      subtitulo="Central de Operaciones"
      acciones={
        <>
          {/* «Simular» mueve móviles ficticios: solo existe en la demostración, nunca con datos reales. */}
          {!MODO_SERVIDOR && (
            <button type="button" className={`chip-simular${simular ? " chip-simular--activo" : ""}`} aria-pressed={simular} onClick={() => setSimular((s) => !s)} title="Mueve los móviles y avanza procedimientos de prueba">
              {simular ? "Simulando…" : "Simular"}
            </button>
          )}
          <Boton variante="fantasma" soloIcono icono="teclado" className="solo-escritorio" onClick={() => setVerAtajos(true)} title="Atajos de teclado (?)">
            Atajos de teclado
          </Boton>
          {puedeCrear && (
            <Boton variante="secundario" icono="megafono" onClick={() => setAvisoFlota(true)} title="Aviso a la flota · atajo: tecla A">
              Aviso
            </Boton>
          )}
          {puedeCrear && (
            <Boton variante="primario" icono="mas" onClick={() => setCreando(true)} title="Atajo: tecla N">
              Nuevo procedimiento
            </Boton>
          )}
        </>
      }
    >
      <div className="consola">
        <dl className="consola__estado" aria-label="Estado del turno">
          <div>
            <dt>Activos</dt>
            <dd>{activos.length}</dd>
          </div>
          <div className={urgentesSinDespacho ? "consola__dato--alerta" : activos.some((p) => p.estado === "recibido") ? "consola__dato--aviso" : ""}>
            <dt>Sin despachar</dt>
            <dd>
              {activos.filter((p) => p.estado === "recibido").length}
              {urgentesSinDespacho > 0 && <small className="consola__rojos"> · {urgentesSinDespacho} {urgentesSinDespacho === 1 ? "rojo" : "rojos"}</small>}
            </dd>
          </div>
          <div className={enTurno > 0 && disponibles === 0 ? "consola__dato--aviso" : ""}>
            <dt>Móviles libres</dt>
            <dd>
              {disponibles}
              <small>/{enTurno}</small>
            </dd>
          </div>
          <div title={`${conGps} de ${enTurno + personal.length} unidades con GPS en vivo`}>
            <dt>A pie / punto fijo</dt>
            <dd>
              {personal.length}
              <small className="consola__gps"> · GPS {conGps}/{enTurno + personal.length}</small>
            </dd>
          </div>
          <div className={atrasados > 0 ? "consola__dato--alerta" : ""} title="Procedimientos que pasaron su meta de llegada o con un despacho sin aceptar hace más de 3 minutos">
            <dt>Atrasados</dt>
            <dd>{atrasados}</dd>
          </div>
          <div>
            <dt>Despacho · 12 h</dt>
            <dd>{duracion(turno.despachoMediana)}</dd>
          </div>
          <div>
            <dt>Llegada · 12 h</dt>
            <dd>{duracion(turno.respuestaMediana)}</dd>
          </div>
        </dl>

        <section className="consola__mapa" aria-label="Mapa operativo">
          {calor.control}
          <Mapa
            procedimientos={procedimientos}
            moviles={moviles}
            rastros={recorridos}
            calor={calor.puntos}
            puntosCalor={calor.verPuntos}
            radioCalor={calor.radio}
            onPuntoCalor={fichaCalor.abrir}
            puntoCalorSeleccionado={fichaCalor.id}
            capas={{ calor: calor.activo }}
            seleccion={seleccion}
            onSeleccionar={(s) => {
              setSeleccion(s);
            }}
            enfocar={enfoqueLugar ?? procSel?.ubicacion ?? movilSel?.posicion ?? null}
            etiquetas={{ barrios: true }}
            puntosInteres={puntosVisibles(puntos, filtros)}
            puntosFijos={filtros.fijos ? fijos : []}
            resaltado={resaltado}
            marcas={personal.map((p) => ({ id: p.id, punto: p.ubicacion, tipo: "personal" as const, texto: p.modalidad === "punto_fijo" ? "PE" : "OS", titulo: `${p.patrullero} · ${p.lugar}` }))}
          />
          {fichaCalor.panel}
          <FiltrosMapa
            puntos={puntos}
            fijos={fijos}
            filtros={filtros}
            onFiltros={setFiltros}
            resaltado={resaltado}
            onElegir={(id, p) => {
              setResaltado(id);
              setEnfoqueLugar(p ? { ...p } : null);
            }}
            onUbicar={(id) => navegar(`/central/lugares?ubicar=${encodeURIComponent(id)}`)}
          />
        </section>

        <aside className="consola__lado" aria-label={procSel || movilSel ? "Detalle" : "Cola y flota"}>
          {procSel || movilSel ? (
            <>
              <button type="button" className="consola__volver" onClick={() => setSeleccion(null)}>
                ‹ Volver a {pestana === "cola" ? "la cola" : "la flota"}
              </button>
              <div className="consola__detalle" key={procSel?.id ?? movilSel?.id}>
                {procSel ? (
                  <Detalle procedimiento={procSel} moviles={moviles} procedimientos={procedimientos} />
                ) : (
                  <DetalleMovil movil={movilSel!} procedimientos={procedimientos} onVerProcedimiento={(id) => setSeleccion({ tipo: "procedimiento", id })} />
                )}
              </div>
            </>
          ) : (
            <>
              <div className="consola__pestanas" role="tablist" aria-label="Panel lateral">
                <button type="button" role="tab" aria-selected={pestana === "cola"} onClick={() => setPestana("cola")}>
                  Cola <span>{activos.length}</span>
                </button>
                <button type="button" role="tab" aria-selected={pestana === "flota"} onClick={() => setPestana("flota")}>
                  Flota en turno <span>{enTurno + personal.length}</span>
                </button>
              </div>
              <div className="consola__contenido" role="tabpanel">
                {pestana === "cola" ? (
                  <Cola procedimientos={activos} moviles={moviles} seleccionId={null} onSeleccionar={(id) => setSeleccion({ tipo: "procedimiento", id })} />
                ) : (
                  <Flota moviles={moviles} personal={personal} seleccionId={null} onMovil={(id) => setSeleccion({ tipo: "movil", id })} onPersonal={(p) => setEnfoqueLugar({ ...p })} />
                )}
              </div>
              {sugerencias.length > 0 && pestana === "cola" && (
                <details className="consola__sugerencias">
                  <summary>Sugerencias para el turno ({sugerencias.length})</summary>
                  <ul>
                    {sugerencias.map((s) => (
                      <li key={s.id}>
                        <span className="pequeno texto-3">{TIPOS_RECOMENDACION[s.tipo].etiqueta}</span>
                        <strong>{s.titulo}</strong>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </aside>
      </div>
      {avisoFlota && <AvisoAFlota onCerrar={() => setAvisoFlota(false)} />}
      {creando && (
        <NuevoProcedimiento
          telefonoInicial={telLlamada}
          onCerrar={() => {
            setCreando(false);
            setTelLlamada("");
          }}
          onCreado={(id) => {
            setCreando(false);
            setTelLlamada("");
            setSeleccion({ tipo: "procedimiento", id });
          }}
        />
      )}
      {verAtajos && (
        <Modal titulo="Atajos de teclado" subtitulo="Funcionan en el tablero cuando no estás escribiendo" onCerrar={() => setVerAtajos(false)}>
          <dl className="atajos">
            {[
              ["N", "Nuevo procedimiento"],
              ["A", "Aviso a la flota"],
              ["↑ ↓ Enter", "Elegir clave en la lista"],
              ["Esc", "Cerrar ventana"],
              ["?", "Ver esta ayuda"],
            ].map(([k, t]) => (
              <div key={k}>
                <dt>
                  {k.split(" ").map((x) => (
                    <kbd key={x}>{x}</kbd>
                  ))}
                </dt>
                <dd>{t}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
    </MarcoCentral>
  );
}
