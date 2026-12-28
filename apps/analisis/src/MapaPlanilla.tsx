import workerMapa from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useMemo, useState } from "react";
import { bonito, cargarFicha, normalizarDireccion, numero, porcentaje, useDatos, type FilaPlanilla, type Punto, type PuntoPlanilla } from "@plataforma/datos";
import { configurarWorkerMapa, LeyendaCalor, Mapa, useFichaPunto, useReproduccion } from "@plataforma/mapa";
import { Tarjeta } from "@plataforma/ui";

configurarWorkerMapa(workerMapa);

/**
 * Dónde ocurren los registros que dejan los filtros de la planilla (periodo, barrio, UV, tipo, estado, turno, halcón…).
 * Mapa de calor + los lugares que más se repiten. Lo traído de la planilla se ubica por su dirección con el callejero propio;
 * si no se encontró, queda en el centro de su unidad vecinal (aproximado).
 */
export function MapaPlanilla({ filas }: { filas: FilaPlanilla[] }) {
  const [enfoque, setEnfoque] = useState<Punto | null>(null);
  const [verPuntos, setVerPuntos] = useState(true);
  const [soloNovedad, setSoloNovedad] = useState(true);
  const conPunto = useMemo(
    () =>
      filas.filter(
        (x): x is FilaPlanilla & { ubicacion: Punto } => !!x.ubicacion && (!soloNovedad || (!!x.c.tipoProcedimiento && x.c.tipoProcedimiento.toUpperCase() !== "SIN NOVEDAD")),
      ),
    [filas, soloNovedad],
  );
  const fmt = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Santiago" });
  const { reportes, procedimientos } = useDatos();
  const ficha = useFichaPunto((id) => cargarFicha(id, reportes, procedimientos));
  // Avance en el tiempo: el reproductor trabaja con el instante de cada fila.
  const comoPuntos = useMemo(() => conPunto.map((x) => ({ id: x.id, t: x.t, ubicacion: x.ubicacion }) as PuntoPlanilla), [conPunto]);
  const repro = useReproduccion(comoPuntos);
  const visibles = useMemo(() => {
    if (!repro.activo) return conPunto;
    const ids = new Set(repro.visibles.map((p) => p.id));
    return conPunto.filter((x) => ids.has(x.id));
  }, [repro.activo, repro.visibles, conPunto]);
  const calor = useMemo(
    () =>
      visibles.map((x) => ({
        id: x.origen === "importado" || x.origen === "reporte" ? x.id : `proc:${x.id}`,
        ubicacion: x.ubicacion,
        etiqueta: [bonito(x.c.tipoProcedimiento ?? "") || "Registro", fmt.format(new Date(x.t)), x.direccion, x.c.estado ? bonito(x.c.estado) : ""].filter(Boolean).join(" · "),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibles],
  );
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
      subtitulo={`Zonas de calor (azul = menos, rojo = más) y cada registro como punto. ${numero(conPunto.length)} en el mapa · ${porcentaje(exactos / Math.max(1, conPunto.length))} en su dirección, el resto aproximado. Filtra arriba por periodo, barrio, UV, tipo, estado, turno, horario o halcón.`}
    >
      <div className="mapa-planilla">
        <div className="mapa-planilla__mapa">
          <div className="mapa-con-ficha">
            <Mapa
              calor={calor}
              puntosCalor={verPuntos}
              etiquetas={{ barrios: true }}
              enfocar={enfoque}
              onPuntoCalor={ficha.abrir}
              puntoCalorSeleccionado={ficha.id}
              capas={{ calor: true, procedimientos: false, moviles: false, recorridos: false }}
            />
            {ficha.panel}
          </div>
        </div>
        <div className="mapa-planilla__tiempo">{repro.control}</div>
        <div className="mapa-planilla__lugares">
          <div className="mapa-planilla__opciones">
            <label className="filtros-calor__check">
              <input type="checkbox" checked={soloNovedad} onChange={(e) => setSoloNovedad(e.target.checked)} />
              <span>Solo hechos con novedad</span>
            </label>
            <label className="filtros-calor__check">
              <input type="checkbox" checked={verPuntos} onChange={(e) => setVerPuntos(e.target.checked)} />
              <span>Ver cada registro como punto (al acercar)</span>
            </label>
            <LeyendaCalor />
          </div>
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
