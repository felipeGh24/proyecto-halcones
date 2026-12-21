import { useState, type FormEvent } from "react";
import { cerrarSesion, completarSolicitud, ingresarConGoogle, registrarCuenta, type EstadoAcceso } from "@plataforma/datos";
import { Icono } from "./Icono";

/**
 * Ingreso con cuentas reales (modo servidor): correo y contraseña, cuenta de Google o solicitud de acceso.
 * Quien se registra queda «pendiente» hasta que un administrador le asigna un rol.
 */
export function IngresoServidor({
  correo,
  setCorreo,
  contrasena,
  setContrasena,
  error,
  setError,
  enviando,
  onEnviar,
  acceso,
  setAcceso,
}: {
  correo: string;
  setCorreo: (v: string) => void;
  contrasena: string;
  setContrasena: (v: string) => void;
  error: string;
  setError: (v: string) => void;
  enviando: boolean;
  onEnviar: (e: FormEvent) => void;
  acceso: EstadoAcceso | null;
  setAcceso: (a: EstadoAcceso | null) => void;
}) {
  const [ver, setVer] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [cargo, setCargo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");

  if (acceso && acceso.tipo !== "activo" && acceso.tipo !== "sin_sesion") {
    return <EnEspera acceso={acceso} onSalir={() => { cerrarSesion(); setAcceso(null); }} />;
  }

  async function google() {
    setError("");
    setOcupado(true);
    const r = await ingresarConGoogle();
    if (!r.ok) {
      setError(r.error);
      setOcupado(false);
    }
  }

  async function registrar(e: FormEvent) {
    e.preventDefault();
    setError("");
    setAviso("");
    setOcupado(true);
    const r = await registrarCuenta({ nombre, correo, contrasena, cargo });
    setOcupado(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    if (r.revisarCorreo) {
      setAviso("Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego vuelve a ingresar.");
      setRegistrando(false);
      return;
    }
    setAcceso(r.acceso);
  }

  const campos = (
    <>
      <label className="ic__campo">
        <span className="solo-lector">Correo</span>
        <Icono nombre="correo" />
        <input id="correo" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="Correo" />
      </label>
      <label className="ic__campo">
        <span className="solo-lector">Contraseña</span>
        <Icono nombre="candado" />
        <input id="contrasena" type={ver ? "text" : "password"} autoComplete={registrando ? "new-password" : "current-password"} value={contrasena} onChange={(e) => setContrasena(e.target.value)} placeholder={registrando ? "Contraseña (mínimo 8 caracteres)" : "Contraseña"} />
        <button type="button" className="ic__ojo" onClick={() => setVer((v) => !v)} aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}>
          <Icono nombre={ver ? "ojoNo" : "ojo"} />
        </button>
      </label>
    </>
  );

  return (
    <>
      <h2 id="ic-titulo">{registrando ? "Solicitar acceso" : "Ingresar"}</h2>
      {error && (
        <div className="ic__error" role="alert">
          <Icono nombre="alerta" tamano={16} />
          {error}
        </div>
      )}
      {aviso && (
        <div className="ic__ok" role="status">
          <Icono nombre="check" tamano={16} />
          {aviso}
        </div>
      )}

      {registrando ? (
        <form onSubmit={registrar} noValidate className="ic__form">
          <label className="ic__campo">
            <span className="solo-lector">Nombre completo</span>
            <Icono nombre="personas" />
            <input type="text" autoComplete="name" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre completo" />
          </label>
          <label className="ic__campo">
            <span className="solo-lector">Cargo o función</span>
            <Icono nombre="escudoCheck" />
            <input type="text" value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Cargo (p. ej. patrullero, operador)" />
          </label>
          {campos}
          <button type="submit" className="ic__boton" disabled={ocupado}>
            <span>{ocupado ? "Enviando…" : "Enviar solicitud"}</span>
            <Icono nombre="flecha" />
          </button>
          <p className="ic__nota">Un administrador revisa tu solicitud y te asigna el rol. Hasta entonces no podrás ver información.</p>
        </form>
      ) : (
        <form onSubmit={onEnviar} noValidate className="ic__form">
          {campos}
          <button type="submit" className="ic__boton" disabled={enviando}>
            <span>{enviando ? "Verificando…" : "Ingresar"}</span>
            <Icono nombre="flecha" />
          </button>
        </form>
      )}

      <div className="ic__separador" aria-hidden="true"><span>o</span></div>
      <button type="button" className="ic__google" onClick={google} disabled={ocupado}>
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.6 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        Continuar con Google
      </button>

      <button
        type="button"
        className="ic__cuentas-boton"
        onClick={() => {
          setRegistrando((r) => !r);
          setError("");
          setAviso("");
        }}
      >
        {registrando ? "Ya tengo cuenta: ingresar" : "¿Primera vez? Solicitar acceso"}
      </button>
    </>
  );
}

/** Cuenta creada pero sin rol todavía (o rechazada, o desactivada). */
function EnEspera({ acceso, onSalir }: { acceso: Exclude<EstadoAcceso, { tipo: "activo" } | { tipo: "sin_sesion" }>; onSalir: () => void }) {
  const [nombre, setNombre] = useState(acceso.tipo === "pendiente" ? acceso.nombre : "");
  const [cargo, setCargo] = useState(acceso.tipo === "pendiente" ? acceso.cargo : "");
  const [msg, setMsg] = useState("");
  const faltanDatos = acceso.tipo === "pendiente" && (!acceso.nombre || acceso.nombre.length < 3 || !acceso.cargo);

  return (
    <div className="ic__espera">
      <h2 id="ic-titulo">
        {acceso.tipo === "pendiente" ? "Solicitud enviada" : acceso.tipo === "rechazada" ? "Solicitud no aprobada" : "Acceso desactivado"}
      </h2>
      <p>
        {acceso.tipo === "pendiente" && (
          <>Tu cuenta <strong>{acceso.correo}</strong> está esperando que un administrador te asigne un rol. Cuando lo haga, vuelve a abrir la app o toca «Revisar de nuevo».</>
        )}
        {acceso.tipo === "rechazada" && <>El administrador no aprobó el acceso de <strong>{acceso.correo}</strong>.{acceso.motivo ? ` Motivo: ${acceso.motivo}.` : ""} Si crees que es un error, habla con tu jefatura.</>}
        {acceso.tipo === "inactivo" && <>La cuenta <strong>{acceso.correo}</strong> fue desactivada. Si crees que es un error, habla con el administrador.</>}
      </p>
      {faltanDatos && (
        <form
          className="ic__form"
          onSubmit={async (e) => {
            e.preventDefault();
            const err = await completarSolicitud(nombre, cargo);
            setMsg(err ?? "Datos guardados. El administrador los verá en tu solicitud.");
          }}
        >
          <p className="ic__nota">Completa tus datos para que el administrador te reconozca:</p>
          <label className="ic__campo">
            <span className="solo-lector">Nombre completo</span>
            <Icono nombre="personas" />
            <input type="text" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre completo" />
          </label>
          <label className="ic__campo">
            <span className="solo-lector">Cargo</span>
            <Icono nombre="escudoCheck" />
            <input type="text" value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Cargo (p. ej. patrullero, operador)" />
          </label>
          <button type="submit" className="ic__boton"><span>Guardar mis datos</span></button>
          {msg && <p className="ic__nota" role="status">{msg}</p>}
        </form>
      )}
      <div className="ic__acciones">
        <button type="button" className="ic__boton" onClick={() => location.reload()}>
          <span>Revisar de nuevo</span>
        </button>
        <button type="button" className="ic__cuentas-boton" onClick={onSalir}>
          Ingresar con otra cuenta
        </button>
      </div>
    </div>
  );
}
