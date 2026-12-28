import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AVISO_INACTIVIDAD_MS, cerrarSesion, marcarConexion, permiteRoles, registrarActividad, rolesDe, rolParaModo, restanteSesion, sesionActual, tieneAlgunAcceso, tieneAcceso, type Rol, type Sesion, type Sistema } from "@plataforma/datos";

interface ContextoSesion {
  sesion: Sesion | null;
  sistema: Sistema;
  entrar: (s: Sesion) => void;
  salir: () => void;
}

const Ctx = createContext<ContextoSesion | null>(null);

export function ProveedorSesion({ sistema, children }: { sistema: Sistema; children: ReactNode }) {
  const [sesion, setSesion] = useState<Sesion | null>(() => sesionActual());
  const [restante, setRestante] = useState<number | null>(null);

  // Cierre por inactividad: cada interacción renueva la sesión; cada minuto se revisa si caducó.
  useEffect(() => {
    if (!sesion) return;
    const renovar = () => {
      registrarActividad();
      setRestante(null);
    };
    const eventos = ["pointerdown", "keydown"] as const;
    eventos.forEach((e) => window.addEventListener(e, renovar, { passive: true }));
    const t = setInterval(() => {
      if (!sesionActual()) setSesion(null);
      const r = restanteSesion();
      setRestante(r !== null && r <= AVISO_INACTIVIDAD_MS ? r : null);
    }, 15000);
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, renovar));
      clearInterval(t);
    };
  }, [sesion]);

  // «Conectados ahora»: mientras la sesión está abierta y la pantalla visible, avisa al servidor cada minuto
  // en qué sistema está la persona (Central, app del patrullero, mapa en vivo o análisis).
  const conServidor = sesion?.modo === "supabase";
  const idUsuario = sesion?.usuario.id;
  useEffect(() => {
    if (!conServidor || !idUsuario) return;
    const avisar = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const enPatrulla = typeof location !== "undefined" && /\/patrulla(\/|$)/.test(location.pathname + location.hash);
      void marcarConexion(sistema === "halcones" ? (enPatrulla ? "patrulla" : "central") : sistema);
    };
    avisar();
    const t = setInterval(avisar, 60_000);
    document.addEventListener("visibilitychange", avisar);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", avisar);
    };
  }, [conServidor, idUsuario, sistema]);

  const entrar = useCallback((s: Sesion) => setSesion(s), []);
  const salir = useCallback(() => {
    cerrarSesion();
    setSesion(null);
  }, []);
  const valor = useMemo(() => ({ sesion, sistema, entrar, salir }), [sesion, sistema, entrar, salir]);
  return (
    <Ctx.Provider value={valor}>
      {children}
      {sesion && restante !== null && (
        <div className="ui-aviso-sesion" role="alertdialog" aria-live="assertive" aria-labelledby="aviso-sesion-t">
          <strong id="aviso-sesion-t">Tu sesión se cerrará en {Math.max(1, Math.ceil(restante / 60000))} min por inactividad</strong>
          <span>Toca el botón para seguir conectado.</span>
          <button
            type="button"
            className="ui-boton ui-boton--primario"
            onClick={() => {
              registrarActividad();
              setRestante(null);
            }}
          >
            Seguir conectado
          </button>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useSesion() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSesion debe usarse dentro de ProveedorSesion");
  return c;
}

/**
 * Usuario de la sesión. Solo usar dentro de una RutaProtegida.
 * Con doble rol, «rol» es el que corresponde al módulo abierto (patrullero en la app de patrulla,
 * su rol de Central en la Central); «rolesExtra» conserva los demás para ofrecer cambiar de módulo.
 */
export function useUsuario() {
  const { sesion } = useSesion();
  const { pathname } = useLocation();
  if (!sesion) throw new Error("Sin sesión");
  const u = sesion.usuario;
  if (!u.rolesExtra?.length) return u;
  const modo = pathname.startsWith("/patrulla") ? "patrulla" : pathname.startsWith("/central") ? "central" : null;
  const rol = rolParaModo(u, modo);
  return rol === u.rol ? u : { ...u, rol };
}

/** Protege rutas: exige sesión, acceso al sistema y, opcionalmente, ciertos roles. */
export function RutaProtegida({ roles, plataforma, children }: { roles?: Rol[]; /** Basta con acceso a cualquier módulo (pantalla de elegir módulo). */ plataforma?: boolean; children: ReactNode }) {
  const { sesion, sistema } = useSesion();
  const ubicacion = useLocation();
  if (!sesion) return <Navigate to="/ingreso" replace state={{ desde: ubicacion.pathname }} />;
  const todos = rolesDe(sesion.usuario);
  const acceso = plataforma ? tieneAlgunAcceso(todos) : tieneAcceso(todos, sistema);
  if (!acceso || !permiteRoles(todos, roles)) {
    return <Navigate to="/sin-acceso" replace />;
  }
  return <>{children}</>;
}
