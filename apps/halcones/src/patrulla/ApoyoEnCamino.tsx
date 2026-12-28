import { useEffect, useRef, useState } from "react";
import { distanciaMetros, esActivo, hace, useDatos, type EstadoUnidad, type UnidadAsignada } from "@plataforma/datos";
import { avisar, Icono } from "@plataforma/ui";

const ESTADO: Record<EstadoUnidad, string> = { asignado: "Despachada", en_camino: "En camino", en_el_lugar: "En tu 76", liberado: "Liberada" };

const textoDistancia = (m: number) => (m < 1000 ? `a ${Math.round(m / 10) * 10} m` : `a ${(m / 1000).toFixed(1).replace(".", ",")} km`);

/** «Van 2 unidades a tu 76» (lo mismo que dice la notificación del servidor). */
export function tituloApoyo(n: number): string {
  if (n === 0) return "Apoyo solicitado: esperando que la Central despache";
  return n === 1 ? "Apoyo en camino: va 1 unidad a tu 76" : `Apoyo en camino: van ${n} unidades a tu 76`;
}

/**
 * Para el patrullero que pidió apoyo: qué unidades van (móvil y patrullero), en qué estado y a qué distancia.
 * Cuando la Central despacha una unidad más, o alguien responde «Voy en apoyo», vibra y avisa.
 * Con la app cerrada, el aviso llega como notificación desde el servidor (función enviar-alerta).
 */
export function ApoyoEnCamino({ unidadId }: { unidadId: string }) {
  const { procedimientos, moviles } = useDatos();
  const [oculto, setOculto] = useState<string | null>(null);
  const p = procedimientos
    .filter((x) => x.apoyoDe?.unidadId === unidadId && esActivo(x.estado))
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))[0];
  const van: UnidadAsignada[] = (p?.unidades ?? []).filter((u) => u.id !== unidadId && u.estado !== "liberado");
  const ids = van.map((u) => u.id).join(",");
  const previas = useRef<{ proc: string; ids: Set<string> } | null>(null);

  useEffect(() => {
    if (!p) {
      previas.current = null;
      return;
    }
    const actuales = new Set(van.map((u) => u.id));
    const antes = previas.current?.proc === p.id ? previas.current.ids : null;
    previas.current = { proc: p.id, ids: actuales };
    if (!antes) return;
    const nuevas = van.filter((u) => !antes.has(u.id));
    if (!nuevas.length) return;
    navigator.vibrate?.([300, 120, 300, 120, 300]);
    avisar(`${tituloApoyo(van.length)}: ${nuevas.map((u) => u.nombre).join(", ")}`);
    setOculto(null);
  }, [p?.id, ids]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!p || oculto === `${p.id}:${ids}`) return null;
  return (
    <section className={`apoyo-camino ${van.length ? "apoyo-camino--va" : ""}`} role="status" aria-live="polite">
      <div className="apoyo-camino__cabeza">
        <Icono nombre="personas" tamano={22} />
        <strong>{tituloApoyo(van.length)}</strong>
        <button type="button" className="apoyo-camino__cerrar" aria-label="Ocultar" onClick={() => setOculto(`${p.id}:${ids}`)}>
          <Icono nombre="cerrar" tamano={18} />
        </button>
      </div>
      {van.length ? (
        <ul className="apoyo-camino__lista">
          {van.map((u) => {
            const m = moviles.find((x) => x.id === u.id)?.posicion;
            const d = m ? distanciaMetros(m, p.ubicacion) : null;
            return (
              <li key={u.id}>
                <span className="apoyo-camino__unidad">{u.nombre}</span>
                <span className="apoyo-camino__persona">{u.patrullero}</span>
                <span className={`apoyo-camino__estado apoyo-camino__estado--${u.estado}`}>
                  {ESTADO[u.estado]}
                  {d != null && u.estado !== "en_el_lugar" ? ` · ${textoDistancia(d)}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="apoyo-camino__espera">Pedido {hace(p.creadoEn)}. Suena en la Central y en todos los patrulleros en turno.</p>
      )}
    </section>
  );
}
