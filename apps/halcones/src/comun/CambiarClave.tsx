import { useState, type FormEvent } from "react";
import { cambiarMiContrasena, MODO_SERVIDOR } from "@plataforma/datos";
import { avisar, Boton, Campo } from "@plataforma/ui";

/**
 * «Cambiar mi contraseña»: para quien recibió una contraseña temporal del administrador
 * o quiere cambiar la suya. Solo con datos reales (en la demo no hay contraseñas).
 */
export function CambiarClave({ className = "ui-tarjeta gps-turno" }: { className?: string }) {
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [ver, setVer] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | undefined>();
  if (!MODO_SERVIDOR) return null;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (nueva.length < 8) return setError("Usa al menos 8 caracteres.");
    if (nueva !== repetir) return setError("Las dos contraseñas no coinciden.");
    setOcupado(true);
    try {
      await cambiarMiContrasena(nueva);
      setNueva("");
      setRepetir("");
      avisar("Contraseña cambiada. Úsala la próxima vez que entres.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className={className} aria-labelledby="cambiar-clave-t">
      <h3 id="cambiar-clave-t">Cambiar mi contraseña</h3>
      <p className="pequeno texto-2">Si te entregaron una contraseña temporal, cámbiala aquí por una que solo tú conozcas.</p>
      <form className="form-clave" onSubmit={enviar} noValidate>
        <Campo etiqueta="Nueva contraseña" htmlFor="clave-nueva" ayuda="Mínimo 8 caracteres.">
          <input id="clave-nueva" className="ui-entrada" type={ver ? "text" : "password"} autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} />
        </Campo>
        <Campo etiqueta="Repite la contraseña" htmlFor="clave-repetir" error={error}>
          <input id="clave-repetir" className="ui-entrada" type={ver ? "text" : "password"} autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        </Campo>
        <label className="ver-clave">
          <input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar contraseña
        </label>
        <Boton type="submit" variante="primario" disabled={ocupado || !nueva || !repetir}>{ocupado ? "Guardando…" : "Cambiar contraseña"}</Boton>
      </form>
    </section>
  );
}
