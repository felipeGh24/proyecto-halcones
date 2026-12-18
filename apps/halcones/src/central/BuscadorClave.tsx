import { useId, useMemo, useState } from "react";
import { buscarClaves, infoDeClave, obtenerClave, useDatos } from "@plataforma/datos";

/** Las claves más usadas en los últimos 30 días (para elegir con un clic). */
function useClavesFrecuentes(n = 6) {
  const { procedimientos } = useDatos();
  return useMemo(() => {
    const desde = Date.now() - 30 * 86400000;
    const m = new Map<number, number>();
    for (const p of procedimientos) if (Date.parse(p.creadoEn) >= desde) m.set(p.claveNumero, (m.get(p.claveNumero) ?? 0) + 1);
    const top = [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    // Sin historial todavía: las más comunes en seguridad municipal.
    return (top.length >= 3 ? top : [67, 66, 2, 23, 39, 27]).slice(0, n);
  }, [procedimientos, n]);
}
import { Semaforo } from "@plataforma/ui";

/** Buscador de claves por número o nombre, con teclado (↑ ↓ Enter) y semáforo visible. */
export function BuscadorClave({ valor, onElegir, error }: { valor: number | null; onElegir: (n: number | null) => void; error?: string }) {
  const id = useId();
  const elegida = valor != null ? obtenerClave(valor) : undefined;
  const [texto, setTexto] = useState(elegida ? `${elegida.numero} · ${elegida.nombre}` : "");
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const frecuentes = useClavesFrecuentes();
  // Sin texto se listan las 81 claves en orden; al escribir se filtra por número o nombre.
  const opciones = buscarClaves(elegida && texto === `${elegida.numero} · ${elegida.nombre}` ? "" : texto, 81);

  function elegir(n: number) {
    const c = obtenerClave(n)!;
    onElegir(n);
    setTexto(`${c.numero} · ${c.nombre}`);
    setAbierto(false);
  }

  return (
    <div className="buscador-clave">
      <label className="ui-campo__etiqueta" htmlFor={id}>
        Clave
      </label>
      <div className="buscador-clave__control">
        <input
          id={id}
          className={`ui-entrada ${error ? "ui-entrada--error" : ""}`}
          role="combobox"
          aria-expanded={abierto}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder="Escribe número o nombre (ej.: 67 o robo) o elige de la lista"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setAbierto(true);
            setActivo(0);
            onElegir(null);
          }}
          onFocus={() => setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setAbierto(true);
              setActivo((a) => Math.min(a + 1, opciones.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActivo((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && abierto && opciones[activo]) {
              e.preventDefault();
              elegir(opciones[activo].numero);
            }
          }}
        />
        {elegida && (
          <span className="buscador-clave__semaforo">
            <Semaforo claveNumero={elegida.numero} />
          </span>
        )}
      </div>
      {abierto && opciones.length > 0 && (
        <ul id={`${id}-lista`} role="listbox" className="buscador-clave__lista">
          {opciones.map((c, i) => (
            <li
              key={c.numero}
              role="option"
              aria-selected={i === activo}
              className={i === activo ? "activa" : ""}
              onMouseDown={(e) => {
                e.preventDefault();
                elegir(c.numero);
              }}
              onMouseEnter={() => setActivo(i)}
            >
              <span className="num buscador-clave__num">{c.numero}</span>
              <span>{c.nombre}</span>
              <span style={{ marginLeft: "auto" }}>
                <Semaforo claveNumero={c.numero} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {!elegida && (
        <div className="buscador-clave__frecuentes" role="group" aria-label="Claves frecuentes">
          <span className="pequeno texto-3">Frecuentes:</span>
          {frecuentes.map((n) => (
            <button key={n} type="button" className="chip-clave" onClick={() => elegir(n)} data-semaforo={infoDeClave(n).semaforo}>
              <b className="num">{n}</b> {obtenerClave(n)?.nombre}
            </button>
          ))}
        </div>
      )}
      {error ? (
        <span className="ui-campo__error">{error}</span>
      ) : elegida ? (
        <span className="ui-campo__ayuda">Respuesta esperada: {infoDeClave(elegida.numero).respuesta}</span>
      ) : null}
    </div>
  );
}
