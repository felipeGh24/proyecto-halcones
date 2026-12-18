import { compararMoviles, describirSenal, ESTADOS_MOVIL, textoActividad, type Bateria, type Movil, type Punto, type TurnoPersonal } from "@plataforma/datos";

/** Unidades en turno (móviles, puntos estáticos y otros servicios) con su estado y la señal de GPS. */
export function Flota({
  moviles,
  personal,
  seleccionId,
  onMovil,
  onPersonal,
}: {
  moviles: Movil[];
  personal: TurnoPersonal[];
  seleccionId: string | null;
  onMovil: (id: string) => void;
  onPersonal: (p: Punto) => void;
}) {
  const enTurno = moviles.filter((m) => m.turno).sort(compararMoviles);
  if (!enTurno.length && !personal.length) {
    return (
      <p className="cola__vacia">
        <strong>Nadie en turno.</strong> Cuando un patrullero inicia su turno en la app, aparece aquí con su ubicación.
      </p>
    );
  }
  return (
    <ul className="flota" aria-label="Unidades en turno">
      {enTurno.map((m) => {
        const s = describirSenal({ ...m, ubicacionEnVivo: m.turno?.ubicacionEnVivo });
        return (
          <li key={m.id}>
            <button type="button" className="flota__fila" aria-pressed={seleccionId === m.id} onClick={() => onMovil(m.id)}>
              <span className={`flota__estado flota__estado--${m.actividad ? "actividad" : m.estado}`} aria-hidden="true" />
              <span className="flota__texto">
                <strong>
                  {m.nombre}
                  {m.turno?.halcon ? <span className="texto-3"> · H-{m.turno.halcon}</span> : null}
                </strong>
                <span>{m.turno?.patrullero}</span>
              </span>
              <span className="flota__lado">
                <span className={`flota__etiqueta${m.actividad ? " flota__etiqueta--actividad" : ""}`}>{m.actividad ? textoActividad(m.actividad) : ESTADOS_MOVIL[m.estado].etiqueta}</span>
                {m.turno?.bateria && <BateriaChip b={m.turno.bateria} />}
                <span className={`senal-gps senal-gps--${s.tipo}`} title={s.texto}>
                  {s.tipo === "vivo" ? "GPS" : s.tipo === "sin" ? "Sin GPS" : "—"}
                </span>
              </span>
            </button>
          </li>
        );
      })}
      {personal.map((p) => {
        const s = describirSenal(p);
        return (
          <li key={p.id}>
            <button type="button" className="flota__fila" onClick={() => onPersonal(p.ubicacion)}>
              <span className={`flota__estado flota__estado--${p.procedimientoId ? "asignado" : p.actividad ? "actividad" : "disponible"}`} aria-hidden="true" />
              <span className="flota__texto">
                <strong>
                  {p.modalidad === "punto_fijo" ? "Punto estático" : "Otro servicio"}
                  {p.halcon ? <span className="texto-3"> · H-{p.halcon}</span> : null}
                </strong>
                <span>
                  {p.patrullero} · {p.lugar}
                </span>
              </span>
              <span className="flota__lado">
                <span className={`flota__etiqueta${p.actividad ? " flota__etiqueta--actividad" : ""}`}>{p.procedimientoId ? "En procedimiento" : p.actividad ? textoActividad(p.actividad) : "Disponible"}</span>
                {p.bateria && <BateriaChip b={p.bateria} />}
                <span className={`senal-gps senal-gps--${s.tipo}`} title={s.texto}>
                  {s.tipo === "vivo" ? "GPS" : s.tipo === "sin" ? "Sin GPS" : "—"}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Batería del celular de la unidad; en rojo bajo 15 % (puede quedar sin GPS). */
function BateriaChip({ b }: { b: Bateria }) {
  const baja = b.nivel <= 15 && !b.cargando;
  return (
    <span className={`bateria-chip${baja ? " bateria-chip--baja" : ""}`} title={b.cargando ? "Cargando" : undefined}>
      {b.nivel}%{b.cargando ? " ⚡" : ""}
    </span>
  );
}
