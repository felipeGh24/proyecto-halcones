import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { esActivo, hace, MINUTOS_PARA_ACEPTAR, obtenerCliente, textoActividad, respuestaEnVivo, unidadesEnTurno, useDatos } from "@plataforma/datos";
import { Boton, Campo, Icono, Modal, avisar, useAhora, useUsuario } from "@plataforma/ui";
import { sonarTutGrave } from "../comun/sirena";

/**
 * Solicitudes de apoyo de los patrulleros: banda arriba de cualquier pantalla de la Central, con tono cada 5 segundos
 * hasta despachar. Con un toque se envían las 2 o 3 unidades libres más cercanas, o todas las libres.
 * La unidad que pidió el apoyo no se cuenta.
 */
export function ApoyoEnCentral() {
  const { procedimientos, moviles, personal } = useDatos();
  const usuario = useUsuario();
  const navegar = useNavigate();
  const pendientes = procedimientos.filter((p) => p.apoyoDe && p.estado === "recibido");
  const [, refrescar] = useState(0);

  useEffect(() => {
    if (!pendientes.length) return;
    sonarTutGrave(3);
    const t = window.setInterval(() => {
      sonarTutGrave(3);
      refrescar((n) => n + 1);
    }, 5000);
    return () => window.clearInterval(t);
  }, [pendientes.length]);

  if (!pendientes.length) return null;

  function enviar(procId: string, ids: string[]) {
    try {
      obtenerCliente().agregarUnidades(procId, ids, usuario);
      avisar(`${ids.length === 1 ? "1 unidad enviada" : `${ids.length} unidades enviadas`} de apoyo. Les llega la alerta en su app.`);
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No se pudo despachar");
    }
  }

  return (
    <div className="apoyo-central" role="alert" aria-live="assertive">
      {pendientes.map((p) => {
        const libres = unidadesEnTurno(moviles, personal, p.ubicacion).filter((u) => u.libre && u.id !== p.apoyoDe!.unidadId);
        return (
          <div key={p.id} className="apoyo-central__fila">
            <span className="apoyo-central__icono" aria-hidden="true">
              <Icono nombre="personas" tamano={22} />
            </span>
            <div className="apoyo-central__texto">
              <strong>{p.apoyoDe!.unidad} pide apoyo</strong>
              <span>
                {p.direccion} · {p.apoyoDe!.patrullero} · {hace(p.creadoEn)} · {libres.length ? `más cercana: ${libres[0].nombre} a ${textoDistancia(libres[0].metros)}` : "no hay unidades libres"}
              </span>
            </div>
            <div className="apoyo-central__acciones">
              <Boton disabled={libres.length < 2} onClick={() => enviar(p.id, libres.slice(0, 2).map((u) => u.id))}>
                2 más cercanas
              </Boton>
              <Boton disabled={libres.length < 3} onClick={() => enviar(p.id, libres.slice(0, 3).map((u) => u.id))}>
                3 más cercanas
              </Boton>
              <Boton disabled={!libres.length} onClick={() => enviar(p.id, libres.map((u) => u.id))}>
                Todas las libres ({libres.length})
              </Boton>
              <Boton variante="fantasma" onClick={() => navegar(`/central?proc=${encodeURIComponent(p.id)}`)}>
                Elegir
              </Boton>
              <Boton
                variante="fantasma"
                icono="cerrar"
                onClick={() => {
                  obtenerCliente().cambiarEstado(p.id, "cancelado", usuario, { nota: "Alerta de apoyo cerrada por la Central" });
                  avisar("Alerta de apoyo cerrada.");
                }}
              >
                Cerrar alerta
              </Boton>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function textoDistancia(m?: number) {
  if (m == null) return "—";
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
}

/** La Central manda un aviso a toda la flota (por ejemplo, vehículo robado): les llega a todos los celulares en turno. */
export function AvisoAFlota({ onCerrar }: { onCerrar: () => void }) {
  const usuario = useUsuario();
  const [texto, setTexto] = useState("");
  const [urgente, setUrgente] = useState(false);
  const ejemplos = ["Vehículo robado: patente XX-XX-11, color rojo, visto hacia el norte por Independencia.", "Corte de luz en el sector de Juanita Aguirre: reforzar presencia.", "Personas desaparecidas: revisar el grupo para la foto."];
  return (
    <Modal
      titulo="Aviso a toda la flota"
      subtitulo="Llega al instante a todos los celulares con turno abierto. Si es urgente, suena como alerta."
      onCerrar={onCerrar}
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton
            variante={urgente ? "peligro" : "primario"}
            icono="megafono"
            disabled={texto.trim().length < 5}
            onClick={() => {
              obtenerCliente().enviarMensaje({ procedimientoId: null, texto, urgente }, usuario, true);
              avisar("Aviso enviado a toda la flota");
              onCerrar();
            }}
          >
            Enviar a la flota
          </Boton>
        </>
      }
    >
      <div className="form-patrulla">
        <Campo etiqueta="Mensaje" htmlFor="aviso-flota">
          <textarea id="aviso-flota" className="ui-entrada" rows={3} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Qué deben saber todos los patrulleros" />
        </Campo>
        <div className="frases">
          {ejemplos.map((e) => (
            <button key={e} type="button" className="ui-boton ui-boton--secundario frases__boton" onClick={() => setTexto(e)}>
              {e.length > 44 ? `${e.slice(0, 42)}…` : e}
            </button>
          ))}
        </div>
        <label className="aviso-urgente">
          <input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} /> Urgente: que suene como alerta en los celulares
        </label>
      </div>
    </Modal>
  );
}

/**
 * Cuando un patrullero cambia su estado (colación, servicio especial, combustible/taller, trámite o vuelve a disponible),
 * la Central recibe un aviso en pantalla. Los cambios que hace la propia Central no se avisan.
 */
export function CambiosDeActividad() {
  const { moviles, personal } = useDatos();
  const previo = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    const ahora = new Map<string, string>();
    const nombres = new Map<string, string>();
    const quien = new Map<string, boolean>();
    for (const m of moviles) {
      if (!m.turno) continue;
      ahora.set(m.id, m.actividad ? `${m.actividad.tipo}|${m.actividad.detalle ?? ""}|${m.actividad.desde}` : "");
      nombres.set(m.id, m.nombre);
      quien.set(m.id, !!m.actividad?.porCentral);
    }
    for (const t of personal) {
      ahora.set(t.id, t.actividad ? `${t.actividad.tipo}|${t.actividad.detalle ?? ""}|${t.actividad.desde}` : "");
      nombres.set(t.id, t.modalidad === "punto_fijo" ? `Punto fijo · ${t.lugar}` : `A pie · ${t.lugar}`);
      quien.set(t.id, !!t.actividad?.porCentral);
    }
    const antes = previo.current;
    previo.current = ahora;
    if (!antes) return;
    for (const [id, v] of ahora) {
      const a = antes.get(id);
      if (a === undefined || a === v || quien.get(id)) continue;
      const act = [...moviles, ...personal].find((x) => x.id === id)?.actividad;
      avisar(act ? `${nombres.get(id)} informa: ${textoActividad(act)}` : a ? `${nombres.get(id)} vuelve a estar disponible` : "");
    }
  }, [moviles, personal]);
  return null;
}

/**
 * Despachos que el patrullero no acepta a tiempo (MINUTOS_PARA_ACEPTAR): la Central recibe un aviso
 * una sola vez por despacho, para llamar por radio o mandar otra unidad.
 */
export function DespachosSinAceptar() {
  const { procedimientos, moviles } = useDatos();
  const ahora = useAhora(30_000);
  const avisados = useRef(new Set<string>());
  useEffect(() => {
    for (const p of procedimientos) {
      if (!esActivo(p.estado)) continue;
      const t = respuestaEnVivo(p, ahora);
      if (t.etapa !== "por_aceptar" || t.minutosEtapa < MINUTOS_PARA_ACEPTAR) continue;
      const u = (p.unidades ?? []).find((x) => x.aCargo && x.estado !== "liberado");
      const clave = `${p.id}|${u?.id ?? ""}|${u?.asignadoEn ?? ""}`;
      if (avisados.current.has(clave)) continue;
      avisados.current.add(clave);
      const nombre = u?.nombre ?? moviles.find((m) => m.id === p.movilId)?.nombre ?? "La unidad";
      avisar(`${nombre} no ha aceptado ${p.folio} (${Math.round(t.minutosEtapa)} min). Llámalo por radio o envía otra unidad.`);
    }
  }, [procedimientos, ahora]);
  return null;
}
