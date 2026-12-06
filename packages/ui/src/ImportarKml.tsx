import { useState } from "react";
import { DESTINOS_KML, importarKml, leerKml, type DestinoKml, type LecturaKml, type ResultadoImportacion } from "@plataforma/datos";
import { Boton, Modal } from "./componentes";

/**
 * Importa el mapa hecho en Google My Maps (KML). Cada carpeta del mapa se asigna a un grupo
 * (GAMA, SAPU/SAR, Carabineros, bomberos, metro, puntos fijos) o queda como capa propia con su filtro.
 */
export function ImportarKml({ onCerrar }: { onCerrar: () => void }) {
  const [lectura, setLectura] = useState<LecturaKml | null>(null);
  const [destinos, setDestinos] = useState<Record<string, DestinoKml>>({});
  const [error, setError] = useState("");
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null);
  const [archivo, setArchivo] = useState("");

  async function leer(f: File) {
    setError("");
    setResultado(null);
    setArchivo(f.name);
    if (/\.kmz$/i.test(f.name)) {
      setError("El archivo es KMZ (comprimido). En Google My Maps vuelve a exportar marcando «Exportar a un archivo .KML».");
      return;
    }
    try {
      const l = leerKml(await f.text());
      if (!l.puntos.length) throw new Error("El mapa no tiene puntos para importar.");
      setLectura(l);
      setDestinos(Object.fromEntries(l.carpetas.map((c) => [c.nombre, c.sugerido])));
    } catch (e) {
      setLectura(null);
      setError(e instanceof Error ? e.message : "No se pudo leer el archivo");
    }
  }

  const aImportar = lectura ? lectura.carpetas.filter((c) => destinos[c.nombre] !== "omitir").reduce((s, c) => s + c.cantidad, 0) : 0;

  return (
    <Modal
      ancho
      titulo="Importar mapa de Google My Maps"
      subtitulo="Trae los lugares de tu mapa (KML) con su ubicación exacta. Cada capa del mapa queda como un filtro."
      onCerrar={onCerrar}
      pie={
        resultado ? (
          <Boton variante="primario" onClick={onCerrar}>
            Listo
          </Boton>
        ) : (
          <>
            <Boton onClick={onCerrar}>Cancelar</Boton>
            <Boton variante="primario" icono="check" disabled={!lectura || aImportar === 0} onClick={() => lectura && setResultado(importarKml(lectura, destinos))}>
              Importar {aImportar ? `${aImportar} lugares` : ""}
            </Boton>
          </>
        )
      }
    >
      {resultado ? (
        <div className="kml-resultado" role="status">
          <p>
            <strong>Importación lista.</strong>
          </p>
          <ul>
            {resultado.actualizados.length > 0 && (
              <li>
                {resultado.actualizados.length} lugares que ya existían quedaron con la ubicación exacta del mapa: {resultado.actualizados.slice(0, 6).join(", ")}
                {resultado.actualizados.length > 6 ? "…" : ""}.
              </li>
            )}
            {resultado.nuevos > 0 && <li>{resultado.nuevos} lugares nuevos.</li>}
            {resultado.fijos > 0 && <li>{resultado.fijos} puntos fijos actualizados o creados.</li>}
            {resultado.omitidos > 0 && <li>{resultado.omitidos} lugares no se importaron (marcados «No importar»).</li>}
          </ul>
          <p className="pequeno texto-3">Ya aparecen en el mapa y en el botón «Filtros». Si importas una versión nueva del mismo mapa, se actualiza sin duplicar.</p>
        </div>
      ) : (
        <div className="kml">
          <ol className="kml__pasos">
            <li>
              En <strong>Google My Maps</strong>, abre el mapa y toca el menú <strong>⋮</strong> junto al título.
            </li>
            <li>
              Elige <strong>Exportar a KML/KMZ</strong>, marca <strong>«Exportar a un archivo .KML»</strong> y descárgalo.
            </li>
            <li>Súbelo aquí.</li>
          </ol>
          <label className="kml__archivo">
            <input type="file" accept=".kml,.kmz,application/vnd.google-earth.kml+xml" onChange={(e) => e.target.files?.[0] && void leer(e.target.files[0])} />
            <span className="ui-boton ui-boton--secundario">{archivo ? `Cambiar archivo (${archivo})` : "Elegir archivo KML"}</span>
          </label>
          {error && (
            <div className="ui-alerta ui-alerta--error" role="alert">
              {error}
            </div>
          )}
          {lectura && (
            <>
              <p>
                <strong>{lectura.puntos.length} lugares</strong> en {lectura.carpetas.length} {lectura.carpetas.length === 1 ? "capa" : "capas"}. Revisa dónde va cada capa:
              </p>
              <table className="ui-tabla kml__tabla">
                <thead>
                  <tr>
                    <th scope="col">Capa del mapa</th>
                    <th scope="col">Lugares</th>
                    <th scope="col">Va a</th>
                  </tr>
                </thead>
                <tbody>
                  {lectura.carpetas.map((c) => (
                    <tr key={c.nombre}>
                      <td>{c.nombre}</td>
                      <td>{c.cantidad}</td>
                      <td>
                        <select className="ui-entrada" aria-label={`Destino de la capa ${c.nombre}`} value={destinos[c.nombre]} onChange={(e) => setDestinos({ ...destinos, [c.nombre]: e.target.value as DestinoKml })}>
                          {(Object.keys(DESTINOS_KML) as DestinoKml[]).map((d) => (
                            <option key={d} value={d}>
                              {DESTINOS_KML[d]}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(lectura.otrasFormas > 0 || lectura.fueraDeComuna > 0) && (
                <p className="pequeno texto-3">
                  {lectura.otrasFormas > 0 && `${lectura.otrasFormas} líneas o áreas (por ejemplo cuadrantes) se importarán en una próxima versión. `}
                  {lectura.fueraDeComuna > 0 && `${lectura.fueraDeComuna} lugares están fuera de los límites de Conchalí; se importan igual.`}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
