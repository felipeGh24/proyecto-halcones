import { useEffect, useState, type ReactNode } from "react";
import { MODO_SERVIDOR, obtenerCliente } from "@plataforma/datos";
import { Boton, FOTO_MODULO, Icono, useUsuario } from "@plataforma/ui";
import { estaInstalada, permisoAlertas, pedirPermisoAlertas, pushConfigurado, sistema, suscribirPush } from "../appInstalable";

/**
 * Permisos al iniciar: ubicación (obligatoria para el patrullero) y notificaciones (despachos, apoyo,
 * mensajes y reportes con la app cerrada). Se explica para qué sirve cada uno antes de que el sistema pregunte.
 */

type EstadoPermiso = "concedido" | "negado" | "pendiente" | "no_disponible";

async function estadoUbicacion(): Promise<EstadoPermiso> {
  if (!("geolocation" in navigator)) return "no_disponible";
  try {
    const r = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    if (r) return r.state === "granted" ? "concedido" : r.state === "denied" ? "negado" : "pendiente";
  } catch {
    /* Safari antiguo no informa el estado: se pregunta igual */
  }
  return sessionStorage.getItem("plataforma.ubicacion.ok") === "1" ? "concedido" : "pendiente";
}

function pedirUbicacion(): Promise<EstadoPermiso> {
  return new Promise((ok) => {
    navigator.geolocation.getCurrentPosition(
      () => {
        sessionStorage.setItem("plataforma.ubicacion.ok", "1");
        ok("concedido");
      },
      (e) => ok(e.code === e.PERMISSION_DENIED ? "negado" : "concedido"),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });
}

/** Deja el equipo suscrito a las alertas push (si hay servidor y permiso). Se llama al entrar. */
export function useSuscripcionAlertas() {
  const usuario = useUsuario();
  useEffect(() => {
    if (permisoAlertas() !== "concedido" || !pushConfigurado()) return;
    void suscribirPush().then((s) => s && obtenerCliente().guardarSuscripcionPush(s, usuario));
  }, [usuario]);
}

/** En la demostración no hay alertas reales: los permisos se piden dentro de la app, como antes. */
export function PuertaPermisos(props: { ubicacionObligatoria: boolean; children: ReactNode }) {
  return MODO_SERVIDOR ? <Puerta {...props} /> : <>{props.children}</>;
}

function Puerta({ ubicacionObligatoria, children }: { ubicacionObligatoria: boolean; children: ReactNode }) {
  const usuario = useUsuario();
  const [ubic, setUbic] = useState<EstadoPermiso | null>(ubicacionObligatoria ? null : "concedido");
  const [notif, setNotif] = useState<EstadoPermiso>(() => permisoAlertas());
  const [omitido, setOmitido] = useState(() => sessionStorage.getItem("plataforma.permisos.vistos") === "1");
  const ios = sistema() === "ios";
  const iosSinInstalar = ios && !estaInstalada();

  useEffect(() => {
    if (ubicacionObligatoria) void estadoUbicacion().then(setUbic);
  }, [ubicacionObligatoria]);
  useSuscripcionAlertas();

  if (ubic === null) return null;
  const faltaUbicacion = ubicacionObligatoria && ubic !== "concedido" && ubic !== "no_disponible";
  const faltaNotif = notif === "pendiente" && !iosSinInstalar;
  if (!faltaUbicacion && (!faltaNotif || omitido)) return <>{children}</>;

  async function activarNotificaciones() {
    const p = await pedirPermisoAlertas();
    setNotif(p);
    if (p === "concedido" && pushConfigurado()) {
      const s = await suscribirPush();
      if (s) obtenerCliente().guardarSuscripcionPush(s, usuario);
    }
  }

  const listo = (ok: boolean) => (
    <span className={`permisos__estado${ok ? " permisos__estado--ok" : ""}`}>{ok ? "Activado" : "Pendiente"}</span>
  );

  return (
    <main className="permisos">
      <div className="permisos__tarjeta">
        <div className="permisos__portada">
          <img src={ubicacionObligatoria ? FOTO_MODULO.patrulla : FOTO_MODULO.central} alt="" />
          <div className="permisos__portada-texto">
            <h1>Antes de empezar</h1>
            <p>{ubicacionObligatoria ? "Activa estos permisos para recibir despachos y que la Central te vea en el mapa." : "Activa las notificaciones para enterarte de reportes y mensajes aunque la pestaña esté en segundo plano."}</p>
          </div>
        </div>

        <div className="permisos__cuerpo">
          {ubicacionObligatoria && (
            <section className={`permisos__fila${ubic === "concedido" ? " permisos__fila--ok" : ""}`}>
              <span className="permisos__icono"><Icono nombre="pin" tamano={26} /></span>
              <div>
                <div className="permisos__titulo"><strong>Ubicación</strong>{listo(ubic === "concedido")}</div>
                <p className="pequeno texto-2">Obligatoria. La Central ve dónde está tu unidad para despacharte lo más cercano. Solo durante el turno; el recorrido se borra al cerrarlo.</p>
                {ubic === "negado" && (
                  <p className="pequeno permisos__ayuda">
                    {ios
                      ? "Está bloqueada. Ve a Ajustes › Privacidad › Localización › Safari (o Halcones) y elige «Mientras se usa la app». Luego vuelve aquí."
                      : "Está bloqueada. Toca el candado junto a la dirección (o Ajustes › Apps › Halcones › Permisos) y permite «Ubicación». Luego vuelve aquí."}
                  </p>
                )}
              </div>
              {ubic !== "concedido" && (
                <Boton variante="primario" grande bloque icono="pin" onClick={async () => setUbic(await pedirUbicacion())}>
                  {ubic === "negado" ? "Reintentar" : "Permitir ubicación"}
                </Boton>
              )}
            </section>
          )}

          <section className={`permisos__fila${notif === "concedido" ? " permisos__fila--ok" : ""}`}>
            <span className="permisos__icono"><Icono nombre="sirena" tamano={26} /></span>
            <div>
              <div className="permisos__titulo"><strong>Notificaciones</strong>{listo(notif === "concedido")}</div>
              <p className="pequeno texto-2">Despachos con Aceptar o Rechazar, solicitudes de apoyo, mensajes y reportes nuevos, aunque la app esté cerrada.</p>
              {iosSinInstalar && (
                <p className="pequeno permisos__ayuda">En iPhone solo funcionan con la app instalada: en Safari toca Compartir › «Agregar a inicio» y ábrela desde el ícono.</p>
              )}
              {notif === "negado" && <p className="pequeno permisos__ayuda">Están bloqueadas: actívalas en los ajustes del teléfono para no perder despachos.</p>}
            </div>
            {notif === "pendiente" && !iosSinInstalar && (
              <Boton variante="primario" grande bloque icono="sirena" onClick={activarNotificaciones}>
                Permitir notificaciones
              </Boton>
            )}
          </section>

          <div className="permisos__pie">
            {faltaUbicacion ? (
              <p className="pequeno texto-3">Sin ubicación no se puede iniciar el turno.</p>
            ) : (
              <Boton
                variante="primario"
                grande
                bloque
                icono="flecha"
                onClick={() => {
                  sessionStorage.setItem("plataforma.permisos.vistos", "1");
                  setOmitido(true);
                }}
              >
                Continuar
              </Boton>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
