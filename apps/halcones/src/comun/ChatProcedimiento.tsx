import { useEffect, useRef, useState } from "react";
import { hora, useDatos } from "@plataforma/datos";
import { Boton, Icono } from "@plataforma/ui";

const FRASES_PATRULLA = ["Llegando al lugar", "Sin moradores", "Necesito Carabineros", "Necesito ambulancia", "Situación controlada", "Necesito más tiempo"];
const FRASES_CENTRAL = ["¿Cuál es tu situación?", "Apoyo en camino", "Carabineros avisado", "Ambulancia en camino", "Recibido", "Informa al llegar"];

/**
 * Mensajes cortos dentro de un procedimiento, entre la Central y las unidades.
 * Frases rápidas para no escribir en la calle; queda todo en el registro del procedimiento.
 */
export function ChatProcedimiento({
  procedimientoId,
  deCentral,
  onEnviar,
  abierto = false,
}: {
  procedimientoId: string;
  deCentral: boolean;
  onEnviar: (texto: string) => void;
  abierto?: boolean;
}) {
  const { mensajes } = useDatos();
  const lista = mensajes.filter((m) => m.procedimientoId === procedimientoId);
  const [texto, setTexto] = useState("");
  const [ver, setVer] = useState(abierto);
  const fin = useRef<HTMLLIElement>(null);
  const sinLeer = lista.filter((m) => m.deCentral !== deCentral).length;

  useEffect(() => {
    // Solo baja la lista de mensajes: scrollIntoView movía también el panel completo del detalle.
    const ul = fin.current?.parentElement;
    if (ver && ul) ul.scrollTop = ul.scrollHeight;
  }, [lista.length, ver]);

  function enviar(t: string) {
    const limpio = t.trim();
    if (!limpio) return;
    onEnviar(limpio);
    setTexto("");
  }

  return (
    <section className="chat" aria-label="Mensajes del procedimiento">
      <button type="button" className="chat__cabeza" aria-expanded={ver} onClick={() => setVer(!ver)}>
        <Icono nombre="mensaje" tamano={18} /> Mensajes {deCentral ? "con las unidades" : "con la Central"}
        {lista.length > 0 && <span className="chat__contador">{lista.length}</span>}
        {!ver && sinLeer > 0 && <span className="chat__ultimo">{lista[lista.length - 1].texto}</span>}
      </button>
      {ver && (
        <>
          <ul className="chat__lista">
            {lista.length === 0 && <li className="chat__vacio">Sin mensajes todavía.</li>}
            {lista.map((m) => (
              <li key={m.id} className={`chat__msg${m.deCentral === deCentral ? " chat__msg--mio" : ""}`}>
                <span className="chat__quien">
                  {m.deCentral ? "Central" : m.deNombre} · {hora(m.en)}
                </span>
                {m.texto}
              </li>
            ))}
            <li ref={fin} aria-hidden="true" />
          </ul>
          <div className="chat__frases">
            {(deCentral ? FRASES_CENTRAL : FRASES_PATRULLA).map((f) => (
              <button key={f} type="button" className="chat__frase" onClick={() => enviar(f)}>
                {f}
              </button>
            ))}
          </div>
          <form
            className="chat__form"
            onSubmit={(e) => {
              e.preventDefault();
              enviar(texto);
            }}
          >
            <input className="ui-entrada" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe un mensaje…" aria-label="Mensaje" maxLength={500} />
            <Boton type="submit" variante="primario" icono="enviar" disabled={!texto.trim()}>
              Enviar
            </Boton>
          </form>
        </>
      )}
    </section>
  );
}
