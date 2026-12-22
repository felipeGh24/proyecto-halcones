import { useState, type FormEvent } from "react";
import { cerrarSesion, completarSolicitud, pedirRecuperacion, registrarCuenta, type EstadoAcceso } from "@plataforma/datos";
import { Icono } from "./Icono";

/**
 * Ingreso con cuentas reales (modo servidor): correo y contraseña. Todos se registran con «Solicitar acceso».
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
  recordar,
  setRecordar,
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
  recordar: boolean;
  setRecordar: (v: boolean) => void;
}) {
  const [ver, setVer] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [cargo, setCargo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [recuperando, setRecuperando] = useState(false);

  if (acceso && acceso.tipo !== "activo" && acceso.tipo !== "sin_sesion") {
    return <EnEspera acceso={acceso} onSalir={() => { cerrarSesion(); setAcceso(null); }} />;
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
      setAviso("Solicitud enviada. Cuando un administrador la apruebe, ingresa aquí con tu correo y contraseña.");
      setRegistrando(false);
      return;
    }
    setAcceso(r.acceso);
  }

  async function recuperar(e: FormEvent) {
    e.preventDefault();
    setError("");
    setAviso("");
    setOcupado(true);
    const r = await pedirRecuperacion(correo);
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    setAviso("Si el correo tiene cuenta, te llegará un enlace en unos minutos (revisa también «Spam»). Ábrelo en este mismo teléfono o computador.");
  }

  if (recuperando) {
    return (
      <>
        <h2 id="ic-titulo">Recuperar contraseña</h2>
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
        <form onSubmit={recuperar} noValidate className="ic__form">
          <label className="ic__campo">
            <span className="solo-lector">Correo</span>
            <Icono nombre="correo" />
            <input id="correo" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="Correo de tu cuenta" />
          </label>
          <button type="submit" className="ic__boton" disabled={ocupado}>
            <span>{ocupado ? "Enviando…" : "Enviarme un enlace"}</span>
            <Icono nombre="flecha" />
          </button>
          <p className="ic__nota">Te enviaremos un enlace para crear una contraseña nueva. Si no llega, pídele al administrador una contraseña temporal.</p>
        </form>
        <button type="button" className="ic__cuentas-boton" onClick={() => { setRecuperando(false); setError(""); setAviso(""); }}>
          Volver a ingresar
        </button>
      </>
    );
  }

  const campos = (
    <>
      <label className="ic__campo">
        <span className="solo-lector">{registrando ? "Correo" : "Correo o nombre de usuario"}</span>
        <Icono nombre={registrando ? "correo" : "personas"} />
        <input id="correo" type={registrando ? "email" : "text"} inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete={registrando ? "email" : "username"} value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder={registrando ? "Correo" : "Correo o nombre de usuario"} />
      </label>
      {/* div y no label: en iPhone, tocar el ojo dentro de un label enfoca el campo en vez de mostrar la contraseña */}
      <div className="ic__campo">
        <label htmlFor="contrasena" className="solo-lector">Contraseña</label>
        <Icono nombre="candado" />
        <input id="contrasena" type={ver ? "text" : "password"} autoComplete={registrando ? "new-password" : "current-password"} value={contrasena} onChange={(e) => setContrasena(e.target.value)} placeholder={registrando ? "Contraseña (mínimo 8 caracteres)" : "Contraseña"} />
        <button type="button" className="ic__ojo" onClick={() => setVer((v) => !v)} aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"} aria-pressed={ver}>
          <Icono nombre={ver ? "ojoNo" : "ojo"} />
        </button>
      </div>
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
          <div className="ic__opciones">
            <label className="ic__recordar">
              <input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} />
              <span>Recordar mi cuenta en este equipo</span>
            </label>
            <button type="button" className="ic__enlace" onClick={() => { setRecuperando(true); setError(""); setAviso(""); }}>
              ¿Olvidaste tu contraseña?
            </button>
          </div>
          <button type="submit" className="ic__boton" disabled={enviando}>
            <span>{enviando ? "Verificando…" : "Ingresar"}</span>
            <Icono nombre="flecha" />
          </button>
        </form>
      )}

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
