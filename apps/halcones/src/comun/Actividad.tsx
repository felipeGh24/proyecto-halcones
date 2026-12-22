import { useState } from "react";
import { ACTIVIDADES, bonito, hora, obtenerCliente, textoActividad, TIPOS_INGRESO, type Actividad, type TipoActividad } from "@plataforma/datos";
import { avisar, Boton, Campo, Icono, Modal, useUsuario } from "@plataforma/ui";
import type { NombreIcono } from "@plataforma/ui";

/** Tipos de servicio especial de la planilla de transcripción. */
const SERVICIOS = TIPOS_INGRESO.find((t) => t.codigo === "SERVICIOS_ESPECIALES")?.tipos ?? [];

/**
 * Elegir una actividad propia del turno (colación, servicio especial, combustible/taller, trámite).
 * La usa el patrullero en su app y la Central para asignarla a una unidad.
 */
export function ElegirActividad({
  unidadId,
  nombreUnidad,
  actual,
  onCerrar,
  desdeCentral = false,
}: {
  unidadId: string;
  nombreUnidad: string;
  actual: Actividad | null | undefined;
  onCerrar: () => void;
  desdeCentral?: boolean;
}) {
  const usuario = useUsuario();
  const [tipo, setTipo] = useState<TipoActividad | null>(actual?.tipo ?? null);
  const [detalle, setDetalle] = useState(actual?.detalle ?? "");
  const falta = tipo === "servicio_especial" && !detalle;

  function guardar(a: { tipo: TipoActividad; detalle?: string } | null) {
    try {
      obtenerCliente().fijarActividad(unidadId, a, usuario);
      avisar(
        a
          ? desdeCentral
            ? `${nombreUnidad}: ${textoActividad({ ...a, desde: "", porNombre: "", porCentral: true })}. Le llega el aviso en su app.`
            : `La Central ya ve: ${textoActividad({ ...a, desde: "", porNombre: "", porCentral: false })}.`
          : desdeCentral
            ? `${nombreUnidad} quedó disponible.`
            : "Volviste a estar disponible. La Central ya lo ve.",
      );
      onCerrar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No se pudo cambiar el estado");
    }
  }

  return (
    <Modal
      titulo={desdeCentral ? `Asignar actividad a ${nombreUnidad}` : "Cambiar mi estado"}
      subtitulo={desdeCentral ? "Mientras dure no se le propone para despachos. El patrullero recibe el aviso en su app." : "La Central lo ve al instante y no te propone para despachos mientras dure."}
      onCerrar={onCerrar}
      pie={
        <>
          {actual && (
            <Boton variante="fantasma" icono="check" onClick={() => guardar(null)}>
              {desdeCentral ? "Dejar disponible" : "Volver a disponible"}
            </Boton>
          )}
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" disabled={!tipo || falta} onClick={() => tipo && guardar({ tipo, detalle })}>
            {desdeCentral ? "Asignar" : "Informar a la Central"}
          </Boton>
        </>
      }
    >
      <div className="actividades" role="radiogroup" aria-label="Actividad">
        {(Object.keys(ACTIVIDADES) as TipoActividad[]).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tipo === t}
            className={`actividad${tipo === t ? " actividad--elegida" : ""}`}
            onClick={() => {
              setTipo(t);
              if (t !== tipo) setDetalle("");
            }}
          >
            <Icono nombre={ACTIVIDADES[t].icono as NombreIcono} tamano={24} />
            <strong>{ACTIVIDADES[t].etiqueta}</strong>
            <span>{ACTIVIDADES[t].ayuda}</span>
          </button>
        ))}
      </div>
      {tipo === "servicio_especial" && (
        <Campo etiqueta="¿Qué servicio especial?" htmlFor="act-servicio">
          <select id="act-servicio" className="ui-entrada" value={detalle} onChange={(e) => setDetalle(e.target.value)}>
            <option value="">Elige el servicio…</option>
            {SERVICIOS.map((s) => (
              <option key={s} value={s}>
                {bonito(s)}
              </option>
            ))}
          </select>
        </Campo>
      )}
      {tipo && tipo !== "servicio_especial" && (
        <Campo etiqueta="Detalle (opcional)" htmlFor="act-detalle">
          <input id="act-detalle" className="ui-entrada" value={detalle} maxLength={80} onChange={(e) => setDetalle(e.target.value)} placeholder={tipo === "tramite" ? "Ej.: entrega de detenido en 4.ª Comisaría" : tipo === "combustible_taller" ? "Ej.: carga en Copec Independencia" : "Ej.: 30 minutos"} />
        </Campo>
      )}
    </Modal>
  );
}

/** Insignia con la actividad y desde qué hora. */
export function InsigniaActividad({ a }: { a: Actividad | null | undefined }) {
  if (!a) return null;
  // Ficha que se ajusta al ancho: el detalle largo (p. ej. «Servicio tránsito MTT») baja de línea y no se sale.
  return (
    <span className="ficha-actividad" title={`${textoActividad(a)} · desde ${hora(a.desde)}`}>
      <span className="ficha-actividad__punto" aria-hidden="true" />
      <span>
        <strong>{textoActividad(a)}</strong>
        <span className="ficha-actividad__hora"> · desde {hora(a.desde)}</span>
      </span>
    </span>
  );
}
