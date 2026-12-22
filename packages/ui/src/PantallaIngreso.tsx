import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { cambiarMiContrasena, consultarAcceso, correoRecordado, MODO_SERVIDOR, recienSalio, recordarCorreo, vieneDeRecuperacion, type EstadoAcceso } from "@plataforma/datos";
import { IngresoServidor } from "./IngresoServidor";
import { CONTRASENA_DEMO, iniciarSesion, modulosDe, PLATAFORMA, ROLES, SISTEMAS, tieneAlgunAcceso, USUARIOS_DEMO_VISIBLES, type Sesion } from "@plataforma/datos";
import { urlRuta } from "./Marco";
import { Boton, Campo, Insignia } from "./componentes";
import { EmblemaHalcon, IlustracionCentralPatrulla } from "./Ilustraciones";
import { Icono } from "./Icono";
import { useSesion } from "./sesion";
import { LogoHalcones } from "./Logo";
import { debeMostrarEntrada, EntradaAnimada } from "./Entrada";
import { IngresoCiudad } from "./IngresoCiudad";

/** «Pantalla al lado» del ingreso de Halcones: la Central y el celular del patrullero, con datos de ejemplo. */
function VistaHalcones() {
  return (
    <div className="vista-h" aria-hidden="true">
      <div className="vista-h__pantalla">
        <div className="vista-h__barra">
          <i /> <i /> <i /> <span>Central de Operaciones</span>
        </div>
        <div className="vista-h__cuerpo">
          <div className="vista-h__kpis">
            <div><b>14</b><span>Móviles en turno</span></div>
            <div><b>6</b><span>Procedimientos activos</span></div>
            <div><b>7:40</b><span>Llegada promedio</span></div>
          </div>
          <div className="vista-h__mapa">
            <span className="vista-h__punto vista-h__punto--1" />
            <span className="vista-h__punto vista-h__punto--2" />
            <span className="vista-h__punto vista-h__punto--3" />
            <span className="vista-h__alerta" />
          </div>
          <ul className="vista-h__cola">
            <li><em className="rojo" />67 · Robo<small>Independencia 3499</small></li>
            <li><em className="ambar" />2 · Riña<small>Pasarela Mall</small></li>
            <li><em className="verde" />Ronda preventiva<small>UV 09</small></li>
          </ul>
        </div>
      </div>
      <div className="vista-h__celular">
        <div className="vista-h__aviso">
          <strong>Te despacharon</strong>
          <span>67 · Robo · a 600 m</span>
          <b>Entendido</b>
        </div>
      </div>
    </div>
  );
}

/**
 * Pantalla de ingreso común a los tres sistemas.
 * En modo demostración lo dice claramente y ofrece las cuentas de ejemplo.
 */
export function PantallaIngreso({ puntos, destino }: { puntos: string[]; destino: (s: Sesion) => string }) {
  const { sistema, entrar } = useSesion();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [correo, setCorreo] = useState(() => (MODO_SERVIDOR ? correoRecordado() : ""));
  const [recordar, setRecordar] = useState(true);
  // Se abrió desde el enlace del correo «Recuperar contraseña»: primero se crea la contraseña nueva.
  const [recuperacion, setRecuperacion] = useState<"no" | "revisando" | "lista" | "vencida">(() => (MODO_SERVIDOR && vieneDeRecuperacion() ? "revisando" : "no"));
  const [contrasena, setContrasena] = useState("");
  const [ver, setVer] = useState(false);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const info = SISTEMAS[sistema];
  const esHalcones = sistema === "halcones";
  const [entrada, setEntrada] = useState(() => esHalcones && debeMostrarEntrada());
  const [acceso, setAcceso] = useState<EstadoAcceso | null>(null);
  const [revisando, setRevisando] = useState(MODO_SERVIDOR && !recienSalio());

  function irDentro(s: Sesion) {
    entrar(s);
    const desde = (ubicacion.state as { desde?: string } | null)?.desde;
    navegar(!esHalcones && desde && desde !== "/ingreso" ? desde : destino(s), { replace: true });
  }

  // Con cuentas reales: si ya hay sesión (o se vuelve de Google), se revisa el acceso sin pedir la contraseña.
  useEffect(() => {
    if (!MODO_SERVIDOR) return;
    if (recienSalio()) {
      if (!esHalcones) location.assign(urlRuta("halcones", "/ingreso"));
      return;
    }
    let vivo = true;
    void consultarAcceso()
      .then((a) => {
        if (!vivo) return;
        if (recuperacion === "revisando") {
          setRecuperacion(a.tipo === "sin_sesion" ? "vencida" : "lista");
          return;
        }
        if (a.tipo === "activo") irDentro(a.sesion);
        else if (a.tipo !== "sin_sesion") setAcceso(a);
        else if (!esHalcones) location.assign(urlRuta("halcones", "/ingreso"));
      })
      .catch((e: Error) => vivo && setError(e.message))
      .finally(() => vivo && setRevisando(false));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!correo.trim() || !contrasena) {
      setError(MODO_SERVIDOR ? "Ingresa tu correo o nombre de usuario y tu contraseña." : "Ingresa tu correo institucional y tu contraseña.");
      return;
    }
    setEnviando(true);
    const r = await iniciarSesion(correo, contrasena, sistema);
    setEnviando(false);
    if (!r.ok) {
      if (r.acceso) setAcceso(r.acceso);
      setError(r.error);
      return;
    }
    recordarCorreo(recordar ? correo : null);
    // En Halcones siempre se elige cómo iniciar (Central o patrullero), aunque la sesión anterior quedara en otra pantalla.
    irDentro(r.sesion);
  }

  if (esHalcones) {
    return (
      <main className="ui-ingreso-ciudad">
        {entrada && <EntradaAnimada onFin={() => setEntrada(false)} />}
        <IngresoCiudad
          correo={correo}
          setCorreo={setCorreo}
          contrasena={contrasena}
          setContrasena={setContrasena}
          error={error}
          setError={setError}
          enviando={enviando}
          onEnviar={enviar}
          servidor={
            MODO_SERVIDOR ? (
              revisando ? (
                <p className="ic__nota" role="status">Revisando tu acceso…</p>
              ) : recuperacion === "lista" || recuperacion === "vencida" ? (
                <ClaveNueva
                  vencida={recuperacion === "vencida"}
                  onListo={async () => {
                    history.replaceState(null, "", location.pathname);
                    setRecuperacion("no");
                    const a = await consultarAcceso().catch(() => null);
                    if (a?.tipo === "activo") irDentro(a.sesion);
                    else if (a && a.tipo !== "sin_sesion") setAcceso(a);
                  }}
                  onVolver={() => {
                    history.replaceState(null, "", location.pathname);
                    setRecuperacion("no");
                  }}
                />
              ) : (
                <IngresoServidor recordar={recordar} setRecordar={setRecordar} correo={correo} setCorreo={setCorreo} contrasena={contrasena} setContrasena={setContrasena} error={error} setError={setError} enviando={enviando} onEnviar={enviar} acceso={acceso} setAcceso={setAcceso} />
              )
            ) : undefined
          }
        />
      </main>
    );
  }

  if (MODO_SERVIDOR) {
    return (
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
        <p className="texto-2" role="status">{error || "Revisando tu acceso…"}</p>
      </main>
    );
  }

  return (
    <main className={`ui-ingreso${esHalcones ? " ui-ingreso--halcones" : ""}`}>
      {entrada && <EntradaAnimada onFin={() => setEntrada(false)} />}
      {esHalcones ? (
        <aside className="ui-ingreso__lado ingreso-h">
          <div className="ingreso-h__marca">
            <LogoHalcones alto={400} conTexto variante="claro" className="ingreso-h__logo" />
          </div>
          <VistaHalcones />
        </aside>
      ) : (
      <aside className="ui-ingreso__lado">
        <div className="ui-ingreso__marca">
          <span className="ui-marco__logo">
            <EmblemaHalcon tamano={40} />
          </span>
          <div>
            <div className="ui-marco__nombre">Seguridad Pública</div>
            <div className="ui-marco__org">Municipalidad de Conchalí</div>
          </div>
        </div>
        <div>
          <IlustracionCentralPatrulla className="ui-ingreso__ilustracion" />
          <p className="ui-ingreso__sistema">
            {info.nombre}
          </p>
          <h1 className="ui-ingreso__titulo" style={{ marginTop: 8 }}>
            {info.descripcion}
          </h1>
          <ul className="ui-ingreso__lista">
            {puntos.map((p) => (
              <li key={p}>
                <Icono nombre="check" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="pequeno ui-ingreso__pie">Plataforma integrada: Halcones · Mapa en vivo · Análisis de eventos</p>
      </aside>
      )}

      <section className="ui-ingreso__form">
        {esHalcones && (
          <div className="ingreso-h__movil">
            <LogoHalcones alto={150} conTexto variante="claro" className="ingreso-h__logo" />
          </div>
        )}
        <div className="ingreso-demo-cinta" role="note">
          <Icono nombre="alerta" tamano={16} /> MODO DEMOSTRACIÓN · datos ficticios, solo en este navegador
        </div>
        <div>
          <p className="ingreso-plataforma">{PLATAFORMA.nombre} · {PLATAFORMA.organizacion}</p>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
            <h2 style={{ fontSize: 24 }}>Ingresar</h2>
            <Insignia tono="demo">Demo</Insignia>
          </div>
          <p className="texto-2">Un solo ingreso para Halcones, Mapa en vivo y Análisis de eventos. El acceso queda registrado.</p>
        </div>

        {error && (
          <div className="ui-alerta ui-alerta--error" role="alert">
            <Icono nombre="alerta" />
            {error}
          </div>
        )}

        <form onSubmit={enviar} noValidate>
          <Campo etiqueta="Correo institucional" htmlFor="correo">
            <input id="correo" className="ui-entrada" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="nombre@municipio.cl" />
          </Campo>
          <Campo etiqueta="Contraseña" htmlFor="contrasena">
            <div className="ui-ingreso__clave">
              <input id="contrasena" className="ui-entrada" type={ver ? "text" : "password"} autoComplete="current-password" value={contrasena} onChange={(e) => setContrasena(e.target.value)} />
              <Boton className="ui-ingreso__ojo" variante="fantasma" soloIcono icono={ver ? "ojoNo" : "ojo"} onClick={() => setVer((v) => !v)}>
                {ver ? "Ocultar contraseña" : "Mostrar contraseña"}
              </Boton>
            </div>
          </Campo>
          <Boton type="submit" variante="primario" bloque disabled={enviando}>
            {enviando ? "Verificando…" : "Ingresar"}
          </Boton>
        </form>

        <div className="ui-demo">
          <div>
            <strong style={{ fontSize: 13 }}>Modo demostración</strong>
            <p className="pequeno texto-2">
              No es un acceso real: los datos son ficticios y se guardan solo en este navegador. Cada cuenta entra solo a los módulos de su rol (con «Administrador» se ve todo). Contraseña <code>{CONTRASENA_DEMO}</code>.
            </p>
          </div>
          <div className="ui-demo__cuentas">
            {USUARIOS_DEMO_VISIBLES.map((u) => {
              const permitido = tieneAlgunAcceso(u.rol);
              const modulos = modulosDe(u.rol).join(" · ");
              return (
                <button
                  key={u.id}
                  type="button"
                  className="ui-demo__cuenta"
                  disabled={!permitido}
                  title={permitido ? `Completar con ${u.correo} · entra a: ${modulos}` : `${ROLES[u.rol].etiqueta} no tiene acceso a la plataforma`}
                  onClick={() => {
                    setCorreo(u.correo);
                    setContrasena(CONTRASENA_DEMO);
                    setError("");
                  }}
                >
                  <strong>{ROLES[u.rol].etiqueta}</strong>
                  <span>{u.correo}</span>
                  <span className="ui-demo__modulos">{modulos}</span>
                </button>
              );
            })}
          </div>
        </div>

        <p className="ui-ingreso__aviso">
          <Icono nombre="candado" tamano={14} /> Acceso exclusivo para personal autorizado. La sesión de la Central se cierra tras 2 horas sin uso (con aviso antes) y el acceso se bloquea por 5 minutos tras 5 intentos fallidos.
        </p>
      </section>
    </main>
  );
}

export function PantallaSinAcceso() {
  const { salir, sistema } = useSesion();
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <div className="ui-tarjeta" style={{ padding: 32, maxWidth: 440, textAlign: "center", display: "grid", gap: 12 }}>
        <h1 style={{ fontSize: 20 }}>Sin acceso</h1>
        <p className="texto-2">Tu rol no tiene permiso para esta sección de {SISTEMAS[sistema].nombre}. Si crees que es un error, pide acceso al administrador.</p>
        <Boton variante="primario" onClick={() => location.assign(urlRuta("halcones", "/elegir"))}>
          Elegir otro módulo
        </Boton>
        <Boton onClick={salir}>Ingresar con otra cuenta</Boton>
      </div>
    </main>
  );
}

/** Pantalla que se abre desde el enlace del correo: crear la contraseña nueva. */
function ClaveNueva({ vencida, onListo, onVolver }: { vencida: boolean; onListo: () => void; onVolver: () => void }) {
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [ver, setVer] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  if (vencida) {
    return (
      <>
        <h2 id="ic-titulo">El enlace ya no sirve</h2>
        <div className="ic__error" role="alert">
          <Icono nombre="alerta" tamano={16} />
          El enlace venció o se abrió en otro equipo. Pide uno nuevo desde «¿Olvidaste tu contraseña?», en este mismo teléfono o computador.
        </div>
        <button type="button" className="ic__cuentas-boton" onClick={onVolver}>Volver a ingresar</button>
      </>
    );
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (nueva.length < 8) return setError("Usa al menos 8 caracteres.");
    if (nueva !== repetir) return setError("Las dos contraseñas no coinciden.");
    setOcupado(true);
    try {
      await cambiarMiContrasena(nueva);
      onListo();
    } catch (err) {
      setError((err as Error).message);
      setOcupado(false);
    }
  }

  return (
    <>
      <h2 id="ic-titulo">Crea tu contraseña nueva</h2>
      {error && (
        <div className="ic__error" role="alert">
          <Icono nombre="alerta" tamano={16} />
          {error}
        </div>
      )}
      <form onSubmit={guardar} noValidate className="ic__form">
        <div className="ic__campo">
          <label htmlFor="clave-nueva" className="solo-lector">Contraseña nueva</label>
          <Icono nombre="candado" />
          <input id="clave-nueva" type={ver ? "text" : "password"} autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder="Contraseña nueva (mínimo 8)" />
          <button type="button" className="ic__ojo" onClick={() => setVer((v) => !v)} aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"} aria-pressed={ver}>
            <Icono nombre={ver ? "ojoNo" : "ojo"} />
          </button>
        </div>
        <div className="ic__campo">
          <label htmlFor="clave-repetir" className="solo-lector">Repite la contraseña</label>
          <Icono nombre="candado" />
          <input id="clave-repetir" type={ver ? "text" : "password"} autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} placeholder="Repite la contraseña" />
        </div>
        <button type="submit" className="ic__boton" disabled={ocupado}>
          <span>{ocupado ? "Guardando…" : "Guardar y entrar"}</span>
          <Icono nombre="flecha" />
        </button>
      </form>
    </>
  );
}
