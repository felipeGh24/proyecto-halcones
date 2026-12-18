import { useState } from "react";
import { describirSenal, ESTADOS_MOVIL, obtenerClave, type Movil, type Procedimiento } from "@plataforma/datos";
import { Boton, Insignia } from "@plataforma/ui";
import { ElegirActividad, InsigniaActividad } from "../comun/Actividad";

export function DetalleMovil({ movil: m, procedimientos, onVerProcedimiento }: { movil: Movil; procedimientos: Procedimiento[]; onVerProcedimiento: (id: string) => void }) {
  const proc = procedimientos.find((p) => p.id === m.procedimientoId);
  const tono = ESTADOS_MOVIL[m.estado].tono;
  const [asignando, setAsignando] = useState(false);
  return (
    <div className="detalle">
      <header className="detalle__cabeza">
        <div className="detalle__fila">
          <Insignia tono={tono === "neutro" ? "neutro" : tono} punto>
            {ESTADOS_MOVIL[m.estado].etiqueta}
          </Insignia>
          <InsigniaActividad a={m.actividad} />
          <span className="pequeno texto-3" style={{ marginLeft: "auto" }}>
            {m.tipo}
          </span>
        </div>
        <h2>{m.nombre}</h2>
        {m.turno ? (
          <p>
            <strong>{m.turno.patrullero}</strong>
            {m.turno.acompanante && <span className="texto-2"> y {m.turno.acompanante}</span>}
          </p>
        ) : (
          <p className="texto-2">Sin patrullero en turno</p>
        )}
        {(() => {
          const s = describirSenal({ ...m, ubicacionEnVivo: m.turno?.ubicacionEnVivo });
          return <p className={`senal-gps senal-gps--${s.tipo}`}>{s.texto}</p>;
        })()}
      </header>
      {m.turno && (
        <div className="detalle__bloque">
          <h3>Actividad</h3>
          {m.actividad ? (
            <p>
              <InsigniaActividad a={m.actividad} />
              <span className="pequeno texto-3"> {m.actividad.porCentral ? `asignada por ${m.actividad.porNombre}` : "informada por el patrullero"}</span>
            </p>
          ) : (
            <p className="pequeno texto-2">Sin actividad especial: disponible para despachos{proc ? " al terminar el procedimiento" : ""}.</p>
          )}
          <Boton icono="escudo" onClick={() => setAsignando(true)}>
            {m.actividad ? "Cambiar o terminar actividad" : "Asignar servicio especial u otra actividad"}
          </Boton>
          {asignando && <ElegirActividad unidadId={m.id} nombreUnidad={m.nombre} actual={m.actividad} desdeCentral onCerrar={() => setAsignando(false)} />}
        </div>
      )}
      <div className="detalle__bloque">
        <h3>Procedimiento</h3>
        {proc ? (
          <>
            <p>
              <strong>
                {proc.claveNumero} · {obtenerClave(proc.claveNumero)?.nombre}
              </strong>
            </p>
            <p className="pequeno texto-2">{proc.direccion}</p>
            <Boton onClick={() => onVerProcedimiento(proc.id)}>Ver procedimiento</Boton>
          </>
        ) : (
          <p className="pequeno texto-2">Sin procedimiento asignado.</p>
        )}
      </div>
    </div>
  );
}
