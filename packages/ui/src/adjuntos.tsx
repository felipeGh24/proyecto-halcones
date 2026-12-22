import { useEffect, useRef, useState } from "react";
import { fechaHora, guardarArchivo, tamano, urlDeAdjunto, type Adjunto, type Punto } from "@plataforma/datos";
import { Icono } from "./Icono";

const ORIGENES = [
  { id: "foto", texto: "Tomar foto", icono: "camara", accept: "image/*", capture: "environment", multiple: false },
  { id: "video", texto: "Grabar video", icono: "video", accept: "video/*", capture: "environment", multiple: false },
  { id: "galeria", texto: "Galería", icono: "mas", accept: "image/*,video/*", capture: undefined, multiple: true },
] as const;

/**
 * Fotos y videos: en el celular, «Tomar foto» y «Grabar video» abren directo la cámara trasera;
 * «Galería» permite elegir varios archivos. Las fotos se comprimen antes de guardarse.
 */
export function SelectorAdjuntos({
  adjuntos,
  onCambio,
  etiqueta,
  sello,
  maximo = 12,
}: {
  adjuntos: Adjunto[];
  onCambio: (a: Adjunto[]) => void;
  etiqueta?: string;
  /** Sello de evidencia que se imprime en cada foto (fecha y hora, halcón, dirección) y su ubicación. */
  sello?: () => { lineas: string[]; ubicacion?: Punto };
  /** Máximo de archivos por envío. */
  maximo?: number;
}) {
  const entradas = useRef<Record<string, HTMLInputElement | null>>({});
  const [progreso, setProgreso] = useState<{ hecho: number; total: number } | null>(null);
  const [error, setError] = useState("");
  const cargando = progreso !== null;
  const lleno = adjuntos.length >= maximo;

  async function agregar(lista: FileList) {
    setError("");
    const cupo = maximo - adjuntos.length;
    const archivos = Array.from(lista).slice(0, Math.max(0, cupo));
    if (lista.length > archivos.length) setError(`Máximo ${maximo} fotos o videos por envío: se agregaron ${archivos.length}.`);
    if (!archivos.length) return;
    const s = sello?.();
    const nuevos: Adjunto[] = [];
    setProgreso({ hecho: 0, total: archivos.length });
    for (const [i, f] of archivos.entries()) {
      try {
        nuevos.push(await guardarArchivo(f, s ? { sello: s.lineas, ubicacion: s.ubicacion } : {}));
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo guardar el archivo");
      }
      setProgreso({ hecho: i + 1, total: archivos.length });
    }
    setProgreso(null);
    if (nuevos.length) onCambio([...adjuntos, ...nuevos]);
  }

  return (
    <div className="adjuntos">
      {etiqueta && <span className="ui-campo__etiqueta">{etiqueta}</span>}
      <div className="adjuntos__botones" role="group" aria-label="Agregar fotos o videos">
        {ORIGENES.map((o) => (
          <span key={o.id}>
            <button type="button" className="ui-boton ui-boton--secundario adjuntos__boton" onClick={() => entradas.current[o.id]?.click()} disabled={cargando || lleno}>
              <Icono nombre={o.icono} /> {o.texto}
            </button>
            <input
              ref={(el) => {
                entradas.current[o.id] = el;
              }}
              data-origen={o.id}
              type="file"
              accept={o.accept}
              capture={o.capture}
              multiple={o.multiple}
              hidden
              onChange={(e) => {
                if (e.target.files?.length) void agregar(e.target.files);
                e.target.value = "";
              }}
            />
          </span>
        ))}
      </div>
      {progreso && (
        <span className="ui-campo__ayuda adjuntos__progreso" role="status">
          Guardando {progreso.hecho + 1 > progreso.total ? progreso.total : progreso.hecho + 1} de {progreso.total}…
          <span className="adjuntos__barra" style={{ width: `${Math.round((progreso.hecho / progreso.total) * 100)}%` }} />
        </span>
      )}
      {sello && <span className="ui-campo__ayuda">Las fotos llevan un sello con fecha, hora y lugar.</span>}
      {lleno && <span className="ui-campo__ayuda">Llegaste al máximo de {maximo} archivos en este envío.</span>}
      {error && <span className="ui-campo__error">{error}</span>}
      {adjuntos.length > 0 && <VistaAdjuntos adjuntos={adjuntos} onQuitar={(id) => onCambio(adjuntos.filter((a) => a.id !== id))} />}
    </div>
  );
}

/** Miniaturas de fotos y videos; al tocar una se abre el visor a pantalla completa (anterior, siguiente, descargar). */
export function VistaAdjuntos({ adjuntos, onQuitar }: { adjuntos: Adjunto[]; onQuitar?: (id: string) => void }) {
  const [urls, setUrls] = useState<Record<string, string | null>>({});
  const [abierto, setAbierto] = useState<number | null>(null);
  const firma = adjuntos.map((a) => a.id).join("|");

  useEffect(() => {
    let vivo = true;
    void Promise.all(adjuntos.map(async (a) => [a.id, await urlDeAdjunto(a.id, a.ruta)] as const)).then((pares) => {
      if (vivo) setUrls(Object.fromEntries(pares));
    });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firma]);

  return (
    <>
      <ul className="adjuntos__lista">
        {adjuntos.map((a, i) => {
          const u = urls[a.id];
          return (
            <li key={a.id} className="adjuntos__item">
              {u ? (
                <button type="button" className="adjuntos__mini" onClick={() => setAbierto(i)} aria-label={`Ver ${a.tipo === "video" ? "video" : "foto"} ${i + 1} de ${adjuntos.length}`}>
                  {a.tipo === "imagen" ? <img src={u} alt="" /> : <video src={u} preload="metadata" muted />}
                  {a.tipo === "video" && (
                    <span className="adjuntos__play" aria-hidden="true">
                      <Icono nombre="video" tamano={16} />
                    </span>
                  )}
                </button>
              ) : (
                <span className="adjuntos__mini adjuntos__ausente" title="El archivo está en el equipo que lo cargó; con la base de datos se verá en todos">
                  <Icono nombre={a.tipo === "video" ? "video" : "documento"} />
                </span>
              )}
              <span className="adjuntos__nombre" title={a.nombre}>
                {a.tipo === "video" ? "Video" : "Foto"} · {tamano(a.bytes)}
              </span>
              {onQuitar && (
                <button type="button" className="adjuntos__quitar" onClick={() => onQuitar(a.id)} aria-label={`Quitar ${a.nombre}`}>
                  <Icono nombre="cerrar" tamano={14} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {abierto !== null && <Visor adjuntos={adjuntos} urls={urls} inicial={abierto} onCerrar={() => setAbierto(null)} />}
    </>
  );
}

function Visor({ adjuntos, urls, inicial, onCerrar }: { adjuntos: Adjunto[]; urls: Record<string, string | null>; inicial: number; onCerrar: () => void }) {
  const [i, setI] = useState(inicial);
  const a = adjuntos[i];
  const u = a ? urls[a.id] : null;
  const total = adjuntos.length;
  const cerrar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cerrar.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
      if (e.key === "ArrowRight") setI((x) => (x + 1) % total);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + total) % total);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar, total]);

  if (!a) return null;
  return (
    <div className="visor" role="dialog" aria-modal="true" aria-label={`${a.tipo === "video" ? "Video" : "Foto"} ${i + 1} de ${total}`}>
      <div className="visor__barra">
        <span>
          {i + 1} / {total}
          {a.tomadaEn ? ` · ${fechaHora(a.tomadaEn)}` : ""} · {tamano(a.bytes)}
        </span>
        <span className="visor__acciones">
          {u && (
            <a className="visor__boton" href={u} download={a.nombre}>
              Descargar
            </a>
          )}
          <button ref={cerrar} type="button" className="visor__boton" onClick={onCerrar}>
            Cerrar
          </button>
        </span>
      </div>
      <div className="visor__cuerpo" onClick={(e) => e.target === e.currentTarget && onCerrar()}>
        {u ? a.tipo === "imagen" ? <img src={u} alt={a.sello ?? a.nombre} /> : <video src={u} controls autoPlay playsInline /> : <p>El archivo está en el equipo que lo cargó.</p>}
      </div>
      {total > 1 && (
        <>
          <button type="button" className="visor__flecha visor__flecha--izq" onClick={() => setI((x) => (x - 1 + total) % total)} aria-label="Anterior">
            ‹
          </button>
          <button type="button" className="visor__flecha visor__flecha--der" onClick={() => setI((x) => (x + 1) % total)} aria-label="Siguiente">
            ›
          </button>
        </>
      )}
    </div>
  );
}
