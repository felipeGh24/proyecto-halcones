import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  actualizarPersona, aprobarSolicitud, cargarConexiones, cargarPersonal, crearPersona, escucharSolicitudes, estaEnLinea, fechaHora, haceCuanto, invitarCorreo, MODO_SERVIDOR, NOMBRE_SISTEMA, quitarInvitacion, restablecerContrasena, fijarRolesAdicionales, fijarNombreUsuario,
  rechazarSolicitud, ROLES, useDatos, type Conexion, type DatosPersonal, type PersonaConAcceso, type PersonaCreada, type Rol, type SistemaConexion, type SolicitudAcceso,
} from "@plataforma/datos";
import { avisar, Boton, Campo, Insignia, Modal, Segmentos, Tarjeta, useUsuario, Vacio } from "@plataforma/ui";
import { MarcoCentral } from "./MarcoCentral";

const ORDEN_ROLES: Rol[] = ["patrullero", "operador", "supervisor", "jefatura", "analista", "administrador"];

const ACCIONES: Record<string, string> = {
  aprobar_acceso: "Aprobó el acceso",
  rechazar_acceso: "Rechazó la solicitud",
  cambiar_rol: "Cambió rol o móvil",
  desactivar_usuario: "Desactivó la cuenta",
  reactivar_usuario: "Reactivó la cuenta",
  invitar: "Pre-autorizó un correo",
  quitar_invitacion: "Quitó una pre-autorización",
  restablecer_contrasena: "Restableció la contraseña",
  cambiar_roles: "Cambió los roles adicionales",
  cambiar_usuario: "Cambió el nombre de usuario",
  crear_persona: "Creó la cuenta",
};

/**
 * Módulo administrador (solo administrador, con datos reales): quién está conectado y en qué sistema, agregar
 * personas con su rol, aprobar solicitudes, cambiar roles, asignar móvil, desactivar o reactivar cuentas y
 * pre-autorizar correos. Todo queda registrado.
 */
export function Personal() {
  const usuario = useUsuario();
  const [datos, setDatos] = useState<DatosPersonal | null>(null);
  const [error, setError] = useState("");
  const [vista, setVista] = useState<"conectados" | "agregar" | "solicitudes" | "personal" | "invitar" | "registro">("conectados");
  const [conexiones, setConexiones] = useState<Conexion[]>([]);

  // Conectados: se actualiza cada 30 segundos mientras la pantalla está abierta.
  useEffect(() => {
    if (!MODO_SERVIDOR) return;
    let vivo = true;
    const leer = () => cargarConexiones().then((c) => vivo && setConexiones(c)).catch(() => {});
    void leer();
    const t = setInterval(leer, 30_000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, []);

  const recargar = useCallback(() => {
    cargarPersonal()
      .then((d) => {
        setDatos(d);
        setError("");
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!MODO_SERVIDOR) return;
    recargar();
    return escucharSolicitudes(recargar);
  }, [recargar]);

  if (!MODO_SERVIDOR) {
    return (
      <MarcoCentral titulo="Administrador" sinTurno>
        <div className="pagina">
          <Vacio icono="personas" titulo="Disponible con datos reales">
            En modo demostración las cuentas son ficticias. Con el servidor conectado, aquí se aprueban las solicitudes y se asignan los roles.
          </Vacio>
        </div>
      </MarcoCentral>
    );
  }

  const pendientes = datos?.solicitudes.filter((s) => s.estado === "pendiente") ?? [];
  const enLinea = conexiones.filter((c) => estaEnLinea(c)).length;

  return (
    <MarcoCentral titulo="Administrador" subtitulo="Quién está conectado, quién entra a la plataforma y con qué rol" sinTurno>
      <div className="pagina">
        {error && <div className="ui-alerta ui-alerta--error" role="alert">{error}</div>}
        <div className="barra-filtros">
          <Segmentos
            etiqueta="Sección"
            valor={vista}
            onCambio={setVista}
            opciones={[
              { valor: "conectados", texto: `Conectados ${enLinea}` },
              { valor: "agregar", texto: "Agregar persona" },
              { valor: "solicitudes", texto: `Solicitudes ${pendientes.length}` },
              { valor: "personal", texto: `Personal ${datos?.personas.length ?? 0}` },
              { valor: "invitar", texto: "Pre-autorizar correo" },
              { valor: "registro", texto: "Registro" },
            ]}
          />
        </div>
        {!datos ? (
          <p className="texto-2">Cargando…</p>
        ) : vista === "conectados" ? (
          <Conectados personas={datos.personas} conexiones={conexiones} miId={usuario.id} />
        ) : vista === "agregar" ? (
          <AgregarPersona alCambiar={recargar} irAPersonal={() => setVista("personal")} />
        ) : vista === "solicitudes" ? (
          <Solicitudes lista={pendientes} resueltas={datos.solicitudes.filter((s) => s.estado !== "pendiente").slice(0, 20)} alCambiar={recargar} />
        ) : vista === "personal" ? (
          <ListaPersonal personas={datos.personas} miId={usuario.id} alCambiar={recargar} datos={datos} />
        ) : vista === "invitar" ? (
          <Invitar datos={datos} alCambiar={recargar} />
        ) : (
          <Registro datos={datos} />
        )}
      </div>
    </MarcoCentral>
  );
}

function SelectorRol({ valor, onCambio, id }: { valor: Rol; onCambio: (r: Rol) => void; id?: string }) {
  return (
    <select id={id} className="ui-entrada" value={valor} onChange={(e) => onCambio(e.target.value as Rol)}>
      {ORDEN_ROLES.map((r) => (
        <option key={r} value={r}>
          {ROLES[r].etiqueta}
        </option>
      ))}
    </select>
  );
}

function SelectorMovil({ valor, onCambio, id }: { valor: string | null; onCambio: (m: string | null) => void; id?: string }) {
  const { moviles } = useDatos();
  const lista = useMemo(() => [...moviles].sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true })), [moviles]);
  return (
    <select id={id} className="ui-entrada" value={valor ?? ""} onChange={(e) => onCambio(e.target.value || null)}>
      <option value="">Sin móvil habitual</option>
      {lista.map((m) => (
        <option key={m.id} value={m.id}>
          {m.nombre}
        </option>
      ))}
    </select>
  );
}

function Solicitudes({ lista, resueltas, alCambiar }: { lista: SolicitudAcceso[]; resueltas: SolicitudAcceso[]; alCambiar: () => void }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {lista.length === 0 ? (
        <Vacio icono="personas" titulo="No hay solicitudes pendientes">
          Cuando alguien se registre en la app, aparecerá aquí para que le asignes un rol. También puedes crearle la cuenta tú en «Agregar persona».
        </Vacio>
      ) : (
        lista.map((s) => <TarjetaSolicitud key={s.id} s={s} alCambiar={alCambiar} />)
      )}
      {resueltas.length > 0 && (
        <Tarjeta titulo="Resueltas recientemente" sinRelleno>
          <div className="tabla-contenedor">
            <table className="ui-tabla">
              <thead>
                <tr><th>Persona</th><th>Estado</th><th>Fecha</th></tr>
              </thead>
              <tbody>
                {resueltas.map((s) => (
                  <tr key={s.id}>
                    <td>{s.nombre || s.correo}<div className="pequeno texto-2">{s.correo}</div></td>
                    <td><Insignia tono={s.estado === "aprobada" ? "ok" : "peligro"}>{s.estado === "aprobada" ? "Aprobada" : "Rechazada"}</Insignia>{s.motivo ? <div className="pequeno texto-2">{s.motivo}</div> : null}</td>
                    <td className="pequeno">{s.resueltaEn ? fechaHora(s.resueltaEn) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}
    </div>
  );
}

function TarjetaSolicitud({ s, alCambiar }: { s: SolicitudAcceso; alCambiar: () => void }) {
  const sugerido: Rol = /operador|central/i.test(s.cargo) ? "operador" : /supervis/i.test(s.cargo) ? "supervisor" : /jef|direc/i.test(s.cargo) ? "jefatura" : /anal/i.test(s.cargo) ? "analista" : "patrullero";
  const [rol, setRol] = useState<Rol>(sugerido);
  const [movil, setMovil] = useState<string | null>(null);
  const [nombre, setNombre] = useState(s.nombre);
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function aprobar() {
    setOcupado(true);
    try {
      await aprobarSolicitud(s.id, rol, rol === "patrullero" ? movil : null, nombre);
      avisar(`${nombre || s.correo} ya puede entrar como ${ROLES[rol].etiqueta}.`);
      alCambiar();
    } catch (e) {
      avisar((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Tarjeta
      titulo={s.nombre || "Sin nombre"}
      subtitulo={`${s.correo} · ${s.proveedor === "google" ? "cuenta Google" : "correo y contraseña"} · ${fechaHora(s.creadaEn)}`}
    >
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", alignItems: "end" }}>
        <Campo etiqueta="Nombre a mostrar" htmlFor={`n-${s.id}`}>
          <input id={`n-${s.id}`} className="ui-entrada" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </Campo>
        <Campo etiqueta="Cargo que indicó">
          <div className="ui-entrada" style={{ display: "flex", alignItems: "center" }}>{s.cargo || "—"}</div>
        </Campo>
        <Campo etiqueta="Rol que tendrá" htmlFor={`r-${s.id}`}>
          <SelectorRol id={`r-${s.id}`} valor={rol} onCambio={setRol} />
        </Campo>
        {rol === "patrullero" && (
          <Campo etiqueta="Móvil habitual (opcional)" htmlFor={`m-${s.id}`}>
            <SelectorMovil id={`m-${s.id}`} valor={movil} onCambio={setMovil} />
          </Campo>
        )}
      </div>
      <p className="pequeno texto-2" style={{ marginTop: 8 }}>{ROLES[rol].descripcion}.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <Boton variante="primario" icono="check" onClick={aprobar} disabled={ocupado}>Aprobar</Boton>
        <Boton variante="peligro" onClick={() => setRechazando(true)} disabled={ocupado}>Rechazar</Boton>
      </div>
      {rechazando && (
        <Modal
          titulo="Rechazar solicitud"
          subtitulo={s.correo}
          onCerrar={() => setRechazando(false)}
          pie={
            <>
              <Boton onClick={() => setRechazando(false)}>Cancelar</Boton>
              <Boton
                variante="peligro"
                onClick={async () => {
                  try {
                    await rechazarSolicitud(s.id, motivo);
                    setRechazando(false);
                    avisar("Solicitud rechazada.");
                    alCambiar();
                  } catch (e) {
                    avisar((e as Error).message);
                  }
                }}
              >
                Rechazar
              </Boton>
            </>
          }
        >
          <Campo etiqueta="Motivo (lo verá la persona)" htmlFor="motivo-rechazo">
            <input id="motivo-rechazo" className="ui-entrada" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: no pertenece a Seguridad Pública" />
          </Campo>
        </Modal>
      )}
    </Tarjeta>
  );
}

function ListaPersonal({ personas, miId, alCambiar, datos }: { personas: PersonaConAcceso[]; miId: string; alCambiar: () => void; datos: DatosPersonal }) {
  const [editando, setEditando] = useState<PersonaConAcceso | null>(null);
  const [filtro, setFiltro] = useState<"activos" | "inactivos">("activos");
  const { moviles } = useDatos();
  const nombreMovil = (id: string | null) => (id ? moviles.find((m) => m.id === id)?.nombre ?? id : "—");
  const lista = personas.filter((p) => (filtro === "activos" ? p.activo : !p.activo));
  return (
    <>
      <div className="barra-filtros">
        <Segmentos
          etiqueta="Estado"
          valor={filtro}
          onCambio={setFiltro}
          opciones={[
            { valor: "activos", texto: `Activos ${personas.filter((p) => p.activo).length}` },
            { valor: "inactivos", texto: `Desactivados ${personas.filter((p) => !p.activo).length}` },
          ]}
        />
      </div>
      <div className="ui-tarjeta tabla-contenedor">
        <table className="ui-tabla">
          <thead>
            <tr><th>Persona</th><th>Rol</th><th>Móvil habitual</th><th>Desde</th><th /></tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id}>
                <td>{p.nombre}{p.id === miId ? " (tú)" : ""}<div className="pequeno texto-2">{p.correo}{p.nombreUsuario ? ` · usuario: ${p.nombreUsuario}` : ""}</div></td>
                <td>{[p.rol, ...p.rolesExtra].map((r) => ROLES[r].etiqueta).join(" + ")}</td>
                <td>{p.rol === "patrullero" || p.rolesExtra.includes("patrullero") ? nombreMovil(p.movilId) : "—"}</td>
                <td className="pequeno">{fechaHora(p.aprobadoEn ?? p.creadoEn)}</td>
                <td className="derecha"><Boton onClick={() => setEditando(p)}>Cambiar</Boton></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editando && <EditarPersona p={editando} esYo={editando.id === miId} onCerrar={() => setEditando(null)} alCambiar={alCambiar} datos={datos} />}
    </>
  );
}

function EditarPersona({ p, esYo, onCerrar, alCambiar, datos }: { p: PersonaConAcceso; esYo: boolean; onCerrar: () => void; alCambiar: () => void; datos: DatosPersonal }) {
  const historial = datos.registro.filter((r) => r.afectadoId === p.id).slice(0, 8);
  const quien = (id: string | null) => (id ? datos.personas.find((x) => x.id === id)?.nombre ?? "—" : "Sistema");
  const [rol, setRol] = useState<Rol>(p.rol);
  const [extras, setExtras] = useState<Rol[]>(p.rolesExtra);
  const [nombreUsuario, setNombreUsuario] = useState(p.nombreUsuario ?? "");
  const [movil, setMovil] = useState<string | null>(p.movilId);
  const [ocupado, setOcupado] = useState(false);
  const extrasLimpios = extras.filter((r) => r !== rol).sort();
  const cambioExtras = extrasLimpios.join() !== [...p.rolesExtra].sort().join();
  const cambioUsuario = nombreUsuario.trim().toLowerCase() !== (p.nombreUsuario ?? "");
  const patrulla = rol === "patrullero" || extrasLimpios.includes("patrullero");
  const hayCambios = rol !== p.rol || movil !== p.movilId || cambioExtras || cambioUsuario;
  const [confirmarClave, setConfirmarClave] = useState(false);
  const [clave, setClave] = useState<string | null>(null);

  async function restablecer() {
    setOcupado(true);
    try {
      setClave(await restablecerContrasena(p.id));
      setConfirmarClave(false);
      alCambiar();
    } catch (e) {
      avisar((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function guardar(activo: boolean) {
    setOcupado(true);
    try {
      if (cambioExtras) await fijarRolesAdicionales(p.id, extrasLimpios);
      if (rol !== p.rol || movil !== p.movilId || activo !== p.activo) await actualizarPersona(p.id, { rol, movilId: patrulla ? movil : null, activo });
      if (cambioUsuario) await fijarNombreUsuario(p.id, nombreUsuario);
      avisar(activo ? `Cambios guardados para ${p.nombre}.` : `${p.nombre} ya no puede entrar a la plataforma.`);
      alCambiar();
      onCerrar();
    } catch (e) {
      avisar((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal
      titulo={p.nombre}
      subtitulo={p.correo}
      onCerrar={onCerrar}
      pie={
        <>
          {!esYo && p.activo && (
            <Boton variante="peligro" onClick={() => guardar(false)} disabled={ocupado}>Desactivar cuenta</Boton>
          )}
          {!p.activo && (
            <Boton onClick={() => guardar(true)} disabled={ocupado}>Reactivar</Boton>
          )}
          <Boton variante="primario" onClick={() => guardar(p.activo)} disabled={ocupado || !hayCambios}>Guardar</Boton>
        </>
      }
    >
      <div style={{ display: "grid", gap: 12 }}>
        <Campo etiqueta="Rol" htmlFor="editar-rol" ayuda={esYo ? "No puedes cambiar tu propio rol: pídeselo a otro administrador." : ROLES[rol].descripcion}>
          {esYo ? <div className="ui-entrada">{ROLES[p.rol].etiqueta}</div> : <SelectorRol id="editar-rol" valor={rol} onCambio={setRol} />}
        </Campo>
        {!esYo && rol !== "administrador" && (
          <fieldset className="roles-extra">
            <legend>Roles adicionales (doble rol)</legend>
            <p className="pequeno texto-2">Para quien cumple más de una función, por ejemplo un operador que también sale a patrullar. Al entrar elige el módulo y trabaja con el rol que corresponde.</p>
            <div className="roles-extra__opciones">
              {ORDEN_ROLES.filter((r) => r !== rol && r !== "administrador").map((r) => (
                <label key={r} className="roles-extra__opcion">
                  <input type="checkbox" checked={extras.includes(r)} onChange={(e) => setExtras((x) => (e.target.checked ? [...x, r] : x.filter((y) => y !== r)))} />
                  <span>{ROLES[r].etiqueta}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {patrulla && (
          <Campo etiqueta="Móvil habitual" htmlFor="editar-movil" ayuda="Se propone al iniciar turno; el patrullero puede elegir otro.">
            <SelectorMovil id="editar-movil" valor={movil} onCambio={setMovil} />
          </Campo>
        )}
        <Campo etiqueta="Nombre de usuario (opcional)" htmlFor="editar-usuario" ayuda="Para ingresar sin escribir el correo. De 3 a 30 letras sin tilde, números, punto o guion. Ej.: jperez">
          <input id="editar-usuario" className="ui-entrada" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={nombreUsuario} maxLength={30} onChange={(e) => setNombreUsuario(e.target.value.toLowerCase().replace(/\s/g, ""))} placeholder="jperez" />
        </Campo>
        <p className="pequeno texto-2">Desactivar quita el acceso de inmediato y conserva su historial. Cada cambio queda en el registro.</p>
        <section className="caja-clave" aria-labelledby="titulo-historial">
          <h3 id="titulo-historial">Historial de esta cuenta</h3>
          {historial.length ? (
            <ol className="historial-cuenta">
              {historial.map((r) => (
                <li key={r.id}>
                  <span className="pequeno texto-2">{fechaHora(r.en)} · {quien(r.porId)}</span>
                  <span>{ACCIONES[r.accion] ?? r.accion}{detalleAcceso(r.detalle) ? `: ${detalleAcceso(r.detalle)}` : ""}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="pequeno texto-2">Sin cambios registrados.</p>
          )}
        </section>
        {!esYo && p.activo && (
          <section className="caja-clave" aria-labelledby="titulo-clave">
            <h3 id="titulo-clave">Contraseña</h3>
            {clave ? (
              <>
                <p className="pequeno">Entrégale esta contraseña temporal a {p.nombre} en persona o por un medio seguro. No se volverá a mostrar.</p>
                <div className="clave-temporal">
                  <code>{clave}</code>
                  <Boton onClick={() => void navigator.clipboard?.writeText(clave).then(() => avisar("Contraseña copiada."), () => avisar("No se pudo copiar; anótala."))}>Copiar</Boton>
                </div>
                <p className="pequeno texto-2">Sus sesiones abiertas se cerraron. Al entrar, puede cambiarla en «Cambiar mi contraseña».</p>
              </>
            ) : confirmarClave ? (
              <>
                <p className="pequeno">Se creará una contraseña temporal y {p.nombre} saldrá de los equipos donde tenga la sesión abierta.</p>
                <div className="fila-botones">
                  <Boton onClick={() => setConfirmarClave(false)} disabled={ocupado}>Cancelar</Boton>
                  <Boton variante="primario" onClick={restablecer} disabled={ocupado}>Sí, restablecer</Boton>
                </div>
              </>
            ) : (
              <>
                <p className="pequeno texto-2">Si olvidó su contraseña, genera una temporal para entregársela.</p>
                <Boton icono="candado" onClick={() => setConfirmarClave(true)}>Restablecer contraseña</Boton>
              </>
            )}
          </section>
        )}
      </div>
    </Modal>
  );
}

function Invitar({ datos, alCambiar }: { datos: DatosPersonal; alCambiar: () => void }) {
  const [correo, setCorreo] = useState("");
  const [nombre, setNombre] = useState("");
  const [rol, setRol] = useState<Rol>("patrullero");
  const [movil, setMovil] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <Tarjeta titulo="Pre-autorizar un correo" subtitulo="Cuando esa persona se registre (con correo o con Google), entra directo con este rol, sin esperar aprobación.">
        <form
          style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", alignItems: "end" }}
          onSubmit={async (e) => {
            e.preventDefault();
            setOcupado(true);
            try {
              const r = await invitarCorreo(correo, rol, rol === "patrullero" ? movil : null, nombre);
              avisar(r === "aprobada" ? "Esa persona ya se había registrado: quedó aprobada." : "Correo pre-autorizado. Avísale que entre a la app y se registre con ese correo.");
              setCorreo("");
              setNombre("");
              alCambiar();
            } catch (err) {
              avisar((err as Error).message);
            } finally {
              setOcupado(false);
            }
          }}
        >
          <Campo etiqueta="Correo" htmlFor="inv-correo">
            <input id="inv-correo" className="ui-entrada" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="nombre@correo.cl" required />
          </Campo>
          <Campo etiqueta="Nombre" htmlFor="inv-nombre">
            <input id="inv-nombre" className="ui-entrada" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </Campo>
          <Campo etiqueta="Rol" htmlFor="inv-rol">
            <SelectorRol id="inv-rol" valor={rol} onCambio={setRol} />
          </Campo>
          {rol === "patrullero" && (
            <Campo etiqueta="Móvil habitual" htmlFor="inv-movil">
              <SelectorMovil id="inv-movil" valor={movil} onCambio={setMovil} />
            </Campo>
          )}
          <Boton type="submit" variante="primario" disabled={ocupado || !correo.trim()}>Pre-autorizar</Boton>
        </form>
      </Tarjeta>
      {datos.invitaciones.length > 0 && (
        <Tarjeta titulo="Correos pre-autorizados que aún no se registran" sinRelleno>
          <div className="tabla-contenedor">
            <table className="ui-tabla">
              <thead><tr><th>Correo</th><th>Rol</th><th>Desde</th><th /></tr></thead>
              <tbody>
                {datos.invitaciones.map((i) => (
                  <tr key={i.correo}>
                    <td>{i.nombre ? `${i.nombre} · ` : ""}{i.correo}</td>
                    <td>{ROLES[i.rol].etiqueta}</td>
                    <td className="pequeno">{fechaHora(i.creadaEn)}</td>
                    <td className="derecha">
                      <Boton onClick={async () => { await quitarInvitacion(i.correo).catch((e: Error) => avisar(e.message)); alCambiar(); }}>Quitar</Boton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}
    </div>
  );
}

const ORDEN_SISTEMAS: SistemaConexion[] = ["central", "patrulla", "georreferenciado", "analisis"];
const nombreSistema = (s: string) => NOMBRE_SISTEMA[s as SistemaConexion] ?? (s || "—");

/** Quién está conectado ahora y en qué sistema; y cuándo se conectó por última vez quien no lo está. */
function Conectados({ personas, conexiones, miId }: { personas: PersonaConAcceso[]; conexiones: Conexion[]; miId: string }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [conexiones]);
  const porId = useMemo(() => new Map(conexiones.map((c) => [c.usuarioId, c])), [conexiones]);
  const filas = personas
    .filter((p) => p.activo)
    .map((p) => {
      const c = porId.get(p.id);
      return { p, c, linea: c ? estaEnLinea(c, ahora) : false };
    })
    .sort((a, b) => Number(b.linea) - Number(a.linea) || (b.c?.ultimaEn ?? "").localeCompare(a.c?.ultimaEn ?? "") || a.p.nombre.localeCompare(b.p.nombre, "es"));
  const enLinea = filas.filter((f) => f.linea);
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="conectados-resumen">
        <div className="conectados-resumen__total">
          <strong>{enLinea.length}</strong>
          <span>{enLinea.length === 1 ? "persona conectada" : "personas conectadas"}</span>
        </div>
        {ORDEN_SISTEMAS.map((s) => (
          <div key={s} className="conectados-resumen__sistema">
            <strong>{enLinea.filter((f) => f.c?.sistema === s).length}</strong>
            <span>{NOMBRE_SISTEMA[s]}</span>
          </div>
        ))}
      </div>
      <div className="ui-tarjeta tabla-contenedor">
        <table className="ui-tabla">
          <thead>
            <tr><th>Persona</th><th>Rol</th><th>Estado</th><th>Sistema</th><th>Conexión</th></tr>
          </thead>
          <tbody>
            {filas.map(({ p, c, linea }) => (
              <tr key={p.id}>
                <td>{p.nombre}{p.id === miId ? " (tú)" : ""}<div className="pequeno texto-2">{p.nombreUsuario ? `usuario: ${p.nombreUsuario}` : p.correo}</div></td>
                <td>{[p.rol, ...p.rolesExtra].map((r) => ROLES[r].etiqueta).join(" + ")}</td>
                <td>{linea ? <Insignia tono="ok" punto>En línea</Insignia> : <Insignia>Desconectado</Insignia>}</td>
                <td>{c ? nombreSistema(c.sistema) : "—"}</td>
                <td className="pequeno">
                  {!c ? "Aún no se ha conectado" : linea ? `Desde ${fechaHora(c.desde)}` : `Última vez ${haceCuanto(c.salioEn && c.salioEn > c.ultimaEn ? c.salioEn : c.ultimaEn, ahora)} · ${fechaHora(c.ultimaEn)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pequeno texto-2">Se actualiza solo cada 30 segundos. Cada sistema avisa cada minuto mientras está abierto; si alguien cierra la app sin salir, aparece desconectado a los 3 minutos.</p>
    </div>
  );
}

/** El administrador crea la cuenta y da el rol, sin que la persona tenga que registrarse. */
function AgregarPersona({ alCambiar, irAPersonal }: { alCambiar: () => void; irAPersonal: () => void }) {
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [nombreUsuario, setNombreUsuario] = useState("");
  const [rol, setRol] = useState<Rol>("patrullero");
  const [movil, setMovil] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [creada, setCreada] = useState<(PersonaCreada & { nombre: string; rol: Rol }) | null>(null);

  async function crear(e: FormEvent) {
    e.preventDefault();
    setError("");
    setOcupado(true);
    try {
      const r = await crearPersona({ nombre, correo, usuario: nombreUsuario, rol, movilId: movil });
      setCreada({ ...r, nombre: nombre.trim(), rol });
      setNombre("");
      setCorreo("");
      setNombreUsuario("");
      setMovil(null);
      alCambiar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  const ingreso = creada ? creada.usuario ?? creada.correo ?? "" : "";
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {creada && (
        <Tarjeta titulo={`Cuenta creada: ${creada.nombre}`} subtitulo={`Rol: ${ROLES[creada.rol].etiqueta}`}>
          <div className="caja-clave" style={{ borderTop: 0, paddingTop: 0 }}>
            <p className="pequeno">Entrégale estos datos en persona o por un medio seguro. La contraseña no se volverá a mostrar.</p>
            <dl className="datos-cuenta">
              <dt>Ingresa con</dt>
              <dd><code>{ingreso}</code></dd>
              <dt>Contraseña temporal</dt>
              <dd className="clave-temporal"><code>{creada.clave}</code></dd>
            </dl>
            <div className="fila-botones">
              <Boton
                icono="check"
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(`Plataforma Halcones\nhttps://proyecto-halcones.vercel.app\nIngresa con: ${ingreso}\nContraseña temporal: ${creada.clave}\nAl entrar, cámbiala en «Mi cuenta».`)
                    .then(() => avisar("Datos copiados."), () => avisar("No se pudo copiar; anótalos."))
                }
              >
                Copiar datos de ingreso
              </Boton>
              <Boton onClick={irAPersonal}>Ver en Personal</Boton>
              <Boton onClick={() => setCreada(null)}>Agregar otra persona</Boton>
            </div>
            <p className="pequeno texto-2">Al entrar puede cambiar la contraseña en «Mi cuenta». Desde «Personal» le puedes cambiar el rol, darle un rol adicional o desactivar la cuenta.</p>
          </div>
        </Tarjeta>
      )}
      <Tarjeta titulo="Agregar persona" subtitulo="Creas su cuenta y le das su rol. Queda aprobada al tiro, con una contraseña temporal que le entregas tú.">
        {error && <div className="ui-alerta ui-alerta--error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
        <form style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", alignItems: "end" }} onSubmit={crear}>
          <Campo etiqueta="Nombre completo" htmlFor="ag-nombre">
            <input id="ag-nombre" className="ui-entrada" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Juan Pérez Soto" required minLength={3} />
          </Campo>
          <Campo etiqueta="Correo (opcional)" htmlFor="ag-correo">
            <input id="ag-correo" className="ui-entrada" type="email" autoCapitalize="none" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="nombre@correo.cl" />
          </Campo>
          <Campo etiqueta="Nombre de usuario (opcional)" htmlFor="ag-usuario">
            <input id="ag-usuario" className="ui-entrada" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={30} value={nombreUsuario} onChange={(e) => setNombreUsuario(e.target.value.toLowerCase().replace(/\s/g, ""))} placeholder="jperez" />
          </Campo>
          <Campo etiqueta="Rol" htmlFor="ag-rol">
            <SelectorRol id="ag-rol" valor={rol} onCambio={setRol} />
          </Campo>
          {rol === "patrullero" && (
            <Campo etiqueta="Móvil habitual (opcional)" htmlFor="ag-movil">
              <SelectorMovil id="ag-movil" valor={movil} onCambio={setMovil} />
            </Campo>
          )}
          <Boton type="submit" variante="primario" icono="check" disabled={ocupado || nombre.trim().length < 3 || (!correo.trim() && !nombreUsuario.trim())}>
            {ocupado ? "Creando…" : "Crear cuenta"}
          </Boton>
        </form>
        <p className="pequeno texto-2" style={{ marginTop: 10 }}>{ROLES[rol].descripcion}. Escribe un correo, un nombre de usuario o ambos: con eso ingresará. Sin correo, usa el nombre de usuario (por ejemplo, para patrulleros sin correo).</p>
      </Tarjeta>
    </div>
  );
}

/** Detalle legible de una entrada del registro de accesos: «Operador → Supervisor», móvil, motivo… */
function detalleAcceso(d: Record<string, unknown>): string {
  const antes = d.antes as { rol?: Rol; movil?: string | null; activo?: boolean } | undefined;
  const despues = d.despues as { rol?: Rol; movil?: string | null; activo?: boolean } | undefined;
  const partes: string[] = [];
  if (antes && despues) {
    if (antes.rol !== despues.rol) partes.push(`Rol: ${ROLES[antes.rol!]?.etiqueta ?? antes.rol} → ${ROLES[despues.rol!]?.etiqueta ?? despues.rol}`);
    else if (despues.rol) partes.push(`Rol: ${ROLES[despues.rol]?.etiqueta ?? despues.rol}`);
    if ((antes.movil ?? null) !== (despues.movil || null)) partes.push(`Móvil: ${antes.movil || "ninguno"} → ${despues.movil || "ninguno"}`);
    const ad = (x?: Rol[]) => (x?.length ? x.map((r) => ROLES[r]?.etiqueta ?? r).join(" + ") : "ninguno");
    const aa = (antes as { adicionales?: Rol[] }).adicionales;
    const da = (despues as { adicionales?: Rol[] }).adicionales;
    if (aa || da) partes.splice(0, partes.length, `Adicionales: ${ad(aa)} → ${ad(da)}`);
    const au = (antes as { usuario?: string | null }).usuario;
    const du = (despues as { usuario?: string | null }).usuario;
    if (au !== undefined || du !== undefined) partes.splice(0, partes.length, `Usuario: ${au || "ninguno"} → ${du || "ninguno"}`);
  } else {
    const r = (d.rol as Rol | undefined) ?? despues?.rol;
    if (r) partes.push(ROLES[r]?.etiqueta ?? r);
  }
  for (const k of ["correo", "motivo"] as const) if (typeof d[k] === "string" && d[k]) partes.push(d[k] as string);
  return partes.join(" · ");
}

function Registro({ datos }: { datos: DatosPersonal }) {
  const nombre = (id: string | null) => (id ? datos.personas.find((p) => p.id === id)?.nombre ?? datos.solicitudes.find((s) => s.usuarioId === id)?.correo ?? "—" : "—");
  const detalle = detalleAcceso;
  return (
    <div className="ui-tarjeta tabla-contenedor">
      <table className="ui-tabla">
        <thead><tr><th>Fecha</th><th>Quién</th><th>Acción</th><th>A quién</th><th>Detalle</th></tr></thead>
        <tbody>
          {datos.registro.map((r) => (
            <tr key={r.id}>
              <td className="pequeno">{fechaHora(r.en)}</td>
              <td>{nombre(r.porId)}</td>
              <td>{ACCIONES[r.accion] ?? r.accion}</td>
              <td>{nombre(r.afectadoId)}</td>
              <td className="pequeno texto-2">{detalle(r.detalle)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
