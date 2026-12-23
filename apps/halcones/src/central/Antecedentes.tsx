import { useEffect, useState } from "react";
import { antecedentesPlanilla, bonito, ESTADOS, hace, type AntecedentePlanilla, historialDireccion, llamadasDelNumero, notasCerca, obtenerClave, obtenerCliente, posiblesDuplicados, puede, useDatos, type Procedimiento, type Punto } from "@plataforma/datos";
import { avisar, Boton, Icono, useUsuario } from "@plataforma/ui";

const cuando = (iso: string) => {
  const h = (Date.now() - new Date(iso).getTime()) / 3600000;
  return h < 24 ? hace(iso) : new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
};
const nombreClave = (p: Procedimiento) => `${p.claveNumero} · ${obtenerClave(p.claveNumero)?.nombre ?? ""}`;
const distancia = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);

/**
 * Antecedentes de un lugar y de quien llama, como en un CAD:
 * notas de alerta del domicilio, posible duplicado, llamadas anteriores del número e historial de la dirección.
 * En «nuevo» ofrece sumar la llamada a un procedimiento abierto; en «detalle», unir este procedimiento a otro.
 */
export function Antecedentes({
  punto,
  direccion,
  clave,
  telefono,
  actual,
  onSumarLlamada,
}: {
  punto: Punto;
  direccion: string;
  clave?: number | null;
  telefono?: string;
  /** El procedimiento que se está viendo (modo detalle). */
  actual?: Procedimiento;
  /** Modo nuevo: la llamada es por un hecho que ya está en curso. */
  onSumarLlamada?: (procedimientoId: string) => void;
}) {
  const { procedimientos, notasDomicilio, reportes } = useDatos();
  const [planilla, setPlanilla] = useState<AntecedentePlanilla[] | null>(null);
  // Lo que pasó antes en el lugar según la Planilla central (archivo de Análisis): se consulta al servidor con una pausa.
  useEffect(() => {
    let vigente = true;
    const t = setTimeout(() => {
      antecedentesPlanilla(punto, direccion, reportes)
        .then((a) => vigente && setPlanilla(a))
        .catch(() => vigente && setPlanilla([]));
    }, 500);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [punto.lat, punto.lng, direccion]);
  const usuario = useUsuario();
  const puedeEditar = puede(usuario.rol, "crear_procedimiento");
  const [nota, setNota] = useState("");
  const [escribiendo, setEscribiendo] = useState(false);
  const [uniendo, setUniendo] = useState<string | null>(null);

  const notas = notasCerca(notasDomicilio, punto);
  const duplicados = !actual || (actual.estado === "recibido" || actual.estado === "asignado") ? posiblesDuplicados(procedimientos, punto, { clave, excluirId: actual?.id }).filter((d) => !actual || (d.p.creadoEn <= actual.creadoEn && (d.p.claveNumero === actual.claveNumero || d.metros <= 120))) : [];
  const llamadas = telefono ? llamadasDelNumero(procedimientos, telefono, { excluirId: actual?.id }) : [];
  const historial = historialDireccion(procedimientos, punto, direccion, { excluirId: actual?.id });
  const cliente = obtenerCliente();

  function guardarNota() {
    try {
      cliente.agregarNotaDomicilio({ direccion: direccion || "Punto del mapa", ubicacion: punto, texto: nota }, usuario);
      setNota("");
      setEscribiendo(false);
      avisar("Nota guardada: aparecerá en cada llamada desde este lugar");
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No se pudo guardar");
    }
  }

  return (
    <section className="antecedentes" aria-label="Antecedentes del lugar y de la llamada">
      {notas.map((n) => (
        <div key={n.id} className="antecedentes__nota" role="note">
          <Icono nombre="alerta" />
          <div>
            <strong>{n.texto}</strong>
            <span className="pequeno">
              Nota del domicilio · {n.direccion} · {n.porNombre}, {cuando(n.creadaEn)}
            </span>
          </div>
          {puedeEditar && (
            <button type="button" className="enlace pequeno" onClick={() => cliente.quitarNotaDomicilio(n.id, usuario)} aria-label={`Quitar la nota «${n.texto}»`}>
              Quitar
            </button>
          )}
        </div>
      ))}

      {duplicados.length > 0 && (
        <div className="antecedentes__bloque antecedentes__bloque--duplicado">
          <strong>{actual ? "¿Es el mismo hecho que otro procedimiento?" : "Posible duplicado: ya hay un procedimiento cerca"}</strong>
          <ul>
            {duplicados.map(({ p, metros }) => (
              <li key={p.id}>
                <span>
                  <b>{nombreClave(p)}</b>
                  <span className="pequeno texto-2">
                    {p.folio} · {ESTADOS[p.estado].etiqueta} · {hace(p.creadoEn)} · a {distancia(metros)}
                    {p.llamadasExtra?.length ? ` · ${p.llamadasExtra.length + 1} llamadas` : ""}
                  </span>
                </span>
                {onSumarLlamada && puedeEditar && (
                  <Boton variante="secundario" onClick={() => onSumarLlamada(p.id)}>
                    Es el mismo: sumar llamada
                  </Boton>
                )}
                {actual && puedeEditar && uniendo !== p.id && (
                  <Boton variante="secundario" onClick={() => setUniendo(p.id)}>
                    Unir a {p.folio}
                  </Boton>
                )}
                {actual && uniendo === p.id && (
                  <span className="antecedentes__confirmar">
                    <span className="pequeno">
                      {actual.folio} se cierra como duplicado y su llamada queda en {p.folio}.
                    </span>
                    <Boton
                      variante="primario"
                      onClick={() => {
                        try {
                          cliente.marcarDuplicado(actual.id, p.id, usuario);
                          avisar(`${actual.folio} unido a ${p.folio}`);
                        } catch (e) {
                          avisar(e instanceof Error ? e.message : "No se pudo unir");
                        }
                        setUniendo(null);
                      }}
                    >
                      Unir
                    </Boton>
                    <Boton variante="fantasma" onClick={() => setUniendo(null)}>
                      No
                    </Boton>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {llamadas.length > 0 && (
        <div className="antecedentes__bloque">
          <strong>
            Este número llamó {llamadas.length} {llamadas.length === 1 ? "vez" : "veces"} en 90 días
          </strong>
          <ul>
            {llamadas.slice(0, 3).map((p) => (
              <li key={p.id}>
                <span>
                  <b>{nombreClave(p)}</b>
                  <span className="pequeno texto-2">
                    {p.folio} · {cuando(p.creadoEn)} · {p.direccion}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="antecedentes__bloque">
        <strong>{historial.lista.length ? `${historial.lista.length} ${historial.lista.length === 1 ? "procedimiento" : "procedimientos"} en esta dirección (90 días)` : "Sin procedimientos en esta dirección en 90 días"}</strong>
        {historial.lista.length > 0 && (
          <ul>
            {historial.lista.slice(0, 3).map((p) => (
              <li key={p.id}>
                <span>
                  <b>{nombreClave(p)}</b>
                  <span className="pequeno texto-2">
                    {p.folio} · {cuando(p.creadoEn)}
                    {p.resultado ? ` · ${p.resultado}` : ` · ${ESTADOS[p.estado].etiqueta}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {planilla && planilla.length > 0 && (
          <div className="antecedentes__planilla">
            <strong>
              Planilla central: {planilla.length === 20 ? "20 o más" : planilla.length} {planilla.length === 1 ? "hecho anterior" : "hechos anteriores"} en este lugar
            </strong>
            <ul>
              {planilla.slice(0, 4).map((a, i) => (
                <li key={`${a.en}-${i}`}>
                  <span>
                    <b>{bonito(a.tipo)}</b>
                    <span className="pequeno texto-2">
                      {new Date(a.en).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" })}
                      {a.estado ? ` · ${bonito(a.estado)}` : ""}
                      {a.direccion ? ` · ${a.direccion}` : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {puedeEditar &&
          (escribiendo ? (
            <div className="antecedentes__nueva">
              <input
                className="ui-entrada"
                aria-label="Nota de alerta del domicilio"
                placeholder="Ej.: perros sueltos, acceso por pasaje, agresor conocido"
                value={nota}
                maxLength={200}
                autoFocus
                onChange={(e) => setNota(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    guardarNota();
                  }
                }}
              />
              <Boton variante="primario" disabled={nota.trim().length < 3} onClick={guardarNota}>
                Guardar nota
              </Boton>
            </div>
          ) : (
            <button type="button" className="enlace pequeno antecedentes__agregar" onClick={() => setEscribiendo(true)}>
              + Agregar nota de alerta a este domicilio
            </button>
          ))}
      </div>
    </section>
  );
}
