import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { hace, obtenerCliente, unidadesEnTurno, useDatos } from "@plataforma/datos";
import { Boton, Campo, Icono, Modal, avisar, useUsuario } from "@plataforma/ui";
import { sonarAlerta } from "../patrulla/AvisoDespacho";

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
    sonarAlerta();
    const t = window.setInterval(() => {
      sonarAlerta();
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
                {p.apoyoDe!.patrullero} · {hace(p.creadoEn)} · {libres.length ? `más cercana: ${libres[0].nombre} a ${textoDistancia(libres[0].metros)}` : "no hay unidades libres"}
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
