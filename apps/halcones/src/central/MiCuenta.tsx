import { ROLES } from "@plataforma/datos";
import { Tarjeta, useUsuario } from "@plataforma/ui";
import { MarcoCentral } from "./MarcoCentral";
import { CambiarClave } from "../comun/CambiarClave";
import { NombreUsuario } from "../comun/NombreUsuario";
import { rolesDe } from "@plataforma/datos";

/** Mi cuenta: datos de la sesión y cambio de contraseña. No exige abrir turno. */
export function MiCuenta() {
  const usuario = useUsuario();
  return (
    <MarcoCentral titulo="Mi cuenta" subtitulo={`${usuario.nombre} · ${ROLES[usuario.rol].etiqueta}`} sinTurno>
      <div className="pagina" style={{ maxWidth: 640 }}>
        <Tarjeta titulo="Sesión">
          <p className="texto-2">Entraste como <strong>{usuario.nombre}</strong>{usuario.correo ? ` (${usuario.correo})` : ""}, con {rolesDe(usuario).length > 1 ? "roles" : "rol"} {rolesDe(usuario).map((r) => ROLES[r].etiqueta.toLowerCase()).join(" y ")}.</p>
        </Tarjeta>
        <NombreUsuario className="ui-tarjeta" />
        <CambiarClave className="ui-tarjeta" />
      </div>
    </MarcoCentral>
  );
}
