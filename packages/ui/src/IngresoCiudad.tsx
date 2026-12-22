import { useState, type FormEvent, type ReactNode } from "react";
import { CONTRASENA_DEMO, modulosDe, ROLES, tieneAlgunAcceso, USUARIOS_DEMO_VISIBLES } from "@plataforma/datos";
import { Icono } from "./Icono";
import { LogoHalcones } from "./Logo";
import ciudadIzquierda from "./imagenes/ingreso-izquierda.webp";
import ciudadDerecha from "./imagenes/ingreso-derecha.webp";

/**
 * Ingreso de la plataforma con el diseño corporativo «Halcones en ciudad inteligente»:
 * ciudad de noche a los lados, logo con halo, tarjeta de vidrio al centro y los tres módulos al pie.
 * En modo demostración lo dice claramente y ofrece las cuentas de ejemplo.
 */
export function IngresoCiudad({
  correo,
  setCorreo,
  contrasena,
  setContrasena,
  error,
  setError,
  enviando,
  onEnviar,
  servidor,
}: {
  correo: string;
  setCorreo: (v: string) => void;
  contrasena: string;
  setContrasena: (v: string) => void;
  error: string;
  setError: (v: string) => void;
  enviando: boolean;
  onEnviar: (e: FormEvent) => void;
  /** Con cuentas reales: reemplaza el formulario y las cuentas de demostración. */
  servidor?: ReactNode;
}) {
  const [ver, setVer] = useState(false);
  const [cuentas, setCuentas] = useState(false);

  return (
    <div className="ic">
      <img className="ic__lado ic__lado--izq" src={ciudadIzquierda} alt="" aria-hidden="true" />
      <img className="ic__lado ic__lado--der" src={ciudadDerecha} alt="" aria-hidden="true" />
      <div className="ic__piso" aria-hidden="true" />

      <div className="ic__centro">
        <header className="ic__marca">
          <div className="ic__logo">
            <span className="ic__halo" aria-hidden="true" />
            <LogoHalcones alto={230} conTexto variante="claro" />
          </div>
          <h1 className="ic__titulo">Plataforma de Seguridad Pública</h1>
          <p className="ic__org">
            <i aria-hidden="true" />
            Municipalidad de Conchalí
            <i aria-hidden="true" />
          </p>
        </header>

        {!servidor && (
          <p className="ic__demo" role="note">
            <Icono nombre="alerta" tamano={15} /> Modo demostración · datos ficticios, solo en este navegador
          </p>
        )}

        <section className="ic__tarjeta" aria-labelledby="ic-titulo">
          {servidor ?? (<>
          <h2 id="ic-titulo">Ingresar</h2>

          {error && (
            <div className="ic__error" role="alert">
              <Icono nombre="alerta" tamano={16} />
              {error}
            </div>
          )}

          <form onSubmit={onEnviar} noValidate className="ic__form">
            <label className="ic__campo">
              <span className="solo-lector">Correo institucional</span>
              <Icono nombre="correo" />
              <input id="correo" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="Correo institucional" />
            </label>
            <label className="ic__campo">
              <span className="solo-lector">Contraseña</span>
              <Icono nombre="candado" />
              <input id="contrasena" type={ver ? "text" : "password"} autoComplete="current-password" value={contrasena} onChange={(e) => setContrasena(e.target.value)} placeholder="Contraseña" />
              <button type="button" className="ic__ojo" onClick={() => setVer((v) => !v)} aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}>
                <Icono nombre={ver ? "ojoNo" : "ojo"} />
              </button>
            </label>
            <button type="submit" className="ic__boton" disabled={enviando}>
              <span>{enviando ? "Verificando…" : "Ingresar"}</span>
              <Icono nombre="flecha" />
            </button>
          </form>

          <button type="button" className="ic__cuentas-boton" aria-expanded={cuentas} onClick={() => setCuentas((c) => !c)}>
            {cuentas ? "Ocultar cuentas de demostración" : "Usar una cuenta de demostración"}
          </button>
          {cuentas && (
            <div className="ic__cuentas">
              <p>
                No es un acceso real: cada cuenta entra solo a los módulos de su rol. Contraseña <code>{CONTRASENA_DEMO}</code>.
              </p>
              <div className="ic__cuentas-lista">
                {USUARIOS_DEMO_VISIBLES.map((u) => {
                  const permitido = tieneAlgunAcceso(u.rol);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={!permitido}
                      title={permitido ? `Completar con ${u.correo}` : `${ROLES[u.rol].etiqueta} no tiene acceso a la plataforma`}
                      onClick={() => {
                        setCorreo(u.correo);
                        setContrasena(CONTRASENA_DEMO);
                        setError("");
                      }}
                    >
                      <strong>{ROLES[u.rol].etiqueta}</strong>
                      <span>{modulosDe(u.rol).join(" · ")}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          </>)}

          <ul className="ic__modulos" aria-label="Módulos de la plataforma">
            <li>
              <Icono nombre="escudoCheck" tamano={30} />
              Halcones
            </li>
            <li>
              <Icono nombre="pin" tamano={30} />
              Mapa en vivo
            </li>
            <li>
              <Icono nombre="grafico" tamano={30} />
              Análisis de eventos
            </li>
          </ul>
        </section>

        <p className="ic__aviso">
          <Icono nombre="candado" tamano={13} /> Acceso exclusivo para personal autorizado. El acceso queda registrado.
        </p>
      </div>
    </div>
  );
}
