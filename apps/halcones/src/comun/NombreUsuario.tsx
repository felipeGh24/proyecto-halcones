import { useState, type FormEvent } from "react";
import { fijarNombreUsuario, MODO_SERVIDOR } from "@plataforma/datos";
import { avisar, Boton, Campo, useUsuario } from "@plataforma/ui";

/** «Mi nombre de usuario»: para ingresar sin escribir el correo. Solo con cuentas reales. */
export function NombreUsuario({ className = "ui-tarjeta gps-turno" }: { className?: string }) {
  const usuario = useUsuario();
  const [actual, setActual] = useState(usuario.nombreUsuario ?? "");
  const [valor, setValor] = useState(usuario.nombreUsuario ?? "");
  const [error, setError] = useState<string | undefined>();
  const [ocupado, setOcupado] = useState(false);
  if (!MODO_SERVIDOR) return null;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    const v = valor.trim().toLowerCase();
    if (v && !/^[a-z0-9][a-z0-9._-]{2,29}$/.test(v)) return setError("De 3 a 30 letras sin tilde, números, punto o guion. Ej.: jperez");
    setOcupado(true);
    try {
      await fijarNombreUsuario(usuario.id, v);
      setActual(v);
      avisar(v ? `Listo: ya puedes ingresar con «${v}».` : "Quitaste tu nombre de usuario: ingresa con tu correo.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className={className} aria-labelledby="nombre-usuario-t">
      <h3 id="nombre-usuario-t">Mi nombre de usuario</h3>
      <p className="pequeno texto-2">{actual ? <>Puedes ingresar con <strong>{actual}</strong> o con tu correo.</> : "Elige uno para ingresar sin escribir tu correo."}</p>
      <form className="form-clave" onSubmit={guardar} noValidate>
        <Campo etiqueta="Nombre de usuario" htmlFor="mi-usuario" error={error}>
          <input id="mi-usuario" className="ui-entrada" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={30} value={valor} onChange={(e) => setValor(e.target.value.toLowerCase().replace(/\s/g, ""))} placeholder="jperez" />
        </Campo>
        <Boton type="submit" disabled={ocupado || valor.trim().toLowerCase() === actual}>{ocupado ? "Guardando…" : "Guardar nombre de usuario"}</Boton>
      </form>
    </section>
  );
}
