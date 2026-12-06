import { compararMoviles, describirSenal, ESTADOS_MOVIL, type Movil, type Punto, type TurnoPersonal } from "@plataforma/datos";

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
              <span className={`flota__estado flota__estado--${m.estado}`} aria-hidden="true" />
              <span className="flota__texto">
                <strong>
                  {m.nombre}
                  {m.turno?.halcon ? <span className="texto-3"> · H-{m.turno.halcon}</span> : null}
                </strong>
                <span>{m.turno?.patrullero}</span>
              </span>
              <span className="flota__lado">
                <span className="flota__etiqueta">{ESTADOS_MOVIL[m.estado].etiqueta}</span>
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
              <span className={`flota__estado flota__estado--${p.procedimientoId ? "asignado" : "disponible"}`} aria-hidden="true" />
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
                <span className="flota__etiqueta">{p.procedimientoId ? "En procedimiento" : "Disponible"}</span>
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
