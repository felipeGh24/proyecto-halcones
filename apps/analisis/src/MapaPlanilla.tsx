import workerMapa from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useMemo, useState } from "react";
import { normalizarDireccion, numero, porcentaje, type FilaPlanilla, type Punto } from "@plataforma/datos";
import { configurarWorkerMapa, Mapa } from "@plataforma/mapa";
import { Tarjeta } from "@plataforma/ui";

configurarWorkerMapa(workerMapa);

/**
 * Dónde ocurren los registros que dejan los filtros de la planilla (periodo, barrio, UV, tipo, estado, turno, halcón…).
 * Mapa de calor + los lugares que más se repiten. Lo traído de la planilla se ubica por su dirección con el callejero propio;
 * si no se encontró, queda en el centro de su unidad vecinal (aproximado).
 */
export function MapaPlanilla({ filas }: { filas: FilaPlanilla[] }) {
  const [enfoque, setEnfoque] = useState<Punto | null>(null);
  const conPunto = useMemo(() => filas.filter((x): x is FilaPlanilla & { ubicacion: Punto } => !!x.ubicacion), [filas]);
  const exactos = conPunto.filter((x) => !x.ubicacionAproximada).length;
  const lugares = useMemo(() => {
    const m = new Map<string, { direccion: string; n: number; punto: Punto; barrio: string; uv: number | null }>();
    for (const x of conPunto) {
      const k = normalizarDireccion(x.direccion) || `uv ${x.uv}`;
      const l = m.get(k);
      if (l) l.n++;
      else m.set(k, { direccion: x.direccion || `UV ${x.uv ?? "?"}`, n: 1, punto: x.ubicacion, barrio: x.barrio, uv: x.uv });
    }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 12);
  }, [conPunto]);
  const max = lugares[0]?.n ?? 1;

  return (
    <Tarjeta
      titulo="Mapa de los registros"
      subtitulo={`${numero(conPunto.length)} de ${numero(filas.length)} en el mapa · ${porcentaje(exactos / Math.max(1, conPunto.length))} en su dirección, el resto aproximado (calle o centro de la unidad vecinal). Usa los filtros de arriba.`}
    >
      <div className="mapa-planilla">
        <div className="mapa-planilla__mapa">
          <Mapa calor={conPunto} etiquetas={{ barrios: true }} enfocar={enfoque} capas={{ calor: true, procedimientos: false, moviles: false, recorridos: false }} />
        </div>
        <div className="mapa-planilla__lugares">
          <span className="ui-campo__etiqueta">Lugares que más se repiten</span>
          <ol className="ranking">
            {lugares.map((l) => (
              <li key={`${l.direccion}-${l.uv}`}>
                <button type="button" className="mapa-planilla__lugar" onClick={() => setEnfoque({ ...l.punto })} title="Ver en el mapa">
                  <span className="ranking__nombre">
                    {l.direccion}
                    <span className="texto-3 pequeno"> · UV {l.uv ?? "?"}</span>
                  </span>
                  <span className="ranking__barra" aria-hidden>
                    <i style={{ width: `${(l.n / max) * 100}%` }} />
                  </span>
                  <span className="num">{numero(l.n)}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Tarjeta>
  );
}
