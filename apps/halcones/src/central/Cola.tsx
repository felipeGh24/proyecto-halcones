import { useState } from "react";
import { ESTADOS, hace, infoDeClave, obtenerClave, respuestaEnVivo, type Movil, type Procedimiento } from "@plataforma/datos";
import { Insignia, Segmentos, Semaforo, useAhora } from "@plataforma/ui";

/** Orden de la cola: semáforo, luego los no despachados, luego los más antiguos. */
export function ordenarCola(procs: Procedimiento[]): Procedimiento[] {
  return [...procs].sort((a, b) => {
    const pa = infoDeClave(a.claveNumero).orden;
    const pb = infoDeClave(b.claveNumero).orden;
    // Las solicitudes de apoyo de un patrullero van primero; después los rojos.
    const sa = a.apoyoDe ? -1 : infoDeClave(a.claveNumero).semaforo === "rojo" ? 0 : pa;
    const sb = b.apoyoDe ? -1 : infoDeClave(b.claveNumero).semaforo === "rojo" ? 0 : pb;
    if (sa !== sb) return sa - sb;
    const da = a.estado === "recibido" ? 0 : 1;
    const db = b.estado === "recibido" ? 0 : 1;
    if (da !== db) return da - db;
    if (pa !== pb) return pa - pb;
    return a.creadoEn.localeCompare(b.creadoEn);
  });
}

type Filtro = "todos" | "sin_despachar" | "en_curso";

export function Cola({ procedimientos, moviles, seleccionId, onSeleccionar }: { procedimientos: Procedimiento[]; moviles: Movil[]; seleccionId: string | null; onSeleccionar: (id: string) => void }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const ahora = useAhora();
  const lista = procedimientos.filter((p) => (filtro === "todos" ? true : filtro === "sin_despachar" ? p.estado === "recibido" : p.estado !== "recibido"));
  const sinDespachar = procedimientos.filter((p) => p.estado === "recibido").length;

  return (
    <div className="cola">
      <header className="cola__cabeza">
        <h2 className="sr-solo">Cola de procedimientos</h2>
        <Segmentos<Filtro>
          etiqueta="Filtrar cola"
          valor={filtro}
          onCambio={setFiltro}
          opciones={[
            { valor: "todos", texto: `Todos ${procedimientos.length}` },
            { valor: "sin_despachar", texto: `Sin despachar ${sinDespachar}` },
            { valor: "en_curso", texto: "En curso" },
          ]}
        />
      </header>
      <ul className="cola__lista" aria-label="Procedimientos activos">
        {lista.length === 0 && (
          <li>
            <p className="cola__vacia">
              <strong>{filtro === "sin_despachar" ? "Todo despachado." : "Sin procedimientos activos."}</strong> Los nuevos aparecen aquí al instante.
            </p>
          </li>
        )}
        {lista.map((p) => {
          const info = infoDeClave(p.claveNumero);
          const movil = moviles.find((m) => m.id === p.movilId);
          const esperando = p.estado === "recibido";
          const t = respuestaEnVivo(p, ahora);
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={p.id === seleccionId}
                className={`tarjeta-proc tarjeta-proc--${p.apoyoDe ? "rojo" : info.semaforo} ${p.id === seleccionId ? "tarjeta-proc--sel" : ""} ${esperando && (p.apoyoDe || info.semaforo === "rojo") ? "tarjeta-proc--urgente" : ""}`}
                onClick={() => onSeleccionar(p.id)}
              >
                <span className="tarjeta-proc__fila tarjeta-proc__fila--titulo">
                  {p.apoyoDe ? <Insignia tono="peligro">Pide apoyo · {p.apoyoDe.unidad}</Insignia> : <Semaforo claveNumero={p.claveNumero} />}
                  <strong className="tarjeta-proc__clave">
                    {p.claveNumero} · {obtenerClave(p.claveNumero)?.nombre}
                  </strong>
                  <span className="tarjeta-proc__tiempo num">{hace(p.creadoEn)}</span>
                </span>
                <span className="tarjeta-proc__dir">{p.direccion}</span>
                <span className="tarjeta-proc__fila">
                  <Insignia tono={esperando ? "peligro" : "info"} punto>
                    {ESTADOS[p.estado].etiqueta}
                  </Insignia>
                  {p.origen === "terreno" && <Insignia tono="alerta">Iniciado en terreno</Insignia>}
                  <span className="pequeno texto-3">{movil ? movil.nombre : `${p.folio}`}</span>
                </span>
                {t.etapa !== "cerrado" && (
                  <span className={`tiempo-respuesta tiempo-respuesta--${t.nivel}`}>
                    <span className="tiempo-respuesta__punto" aria-hidden="true" />
                    <span>{t.etapa === "sin_despachar" ? `Esperando ${t.texto.replace("Sin despachar ", "")}` : t.texto}</span>
                    {t.meta != null && t.etapa !== "en_el_lugar" && <span className="tiempo-respuesta__meta">meta {t.meta} min</span>}
                    {t.nivel === "atrasado" && <strong className="tiempo-respuesta__alerta">Atrasado</strong>}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
