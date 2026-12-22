import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AVISO_INACTIVIDAD_MS, cerrarSesion, permiteRoles, registrarActividad, restanteSesion, sesionActual, tieneAlgunAcceso, tieneAcceso, type Rol, type Sesion, type Sistema } from "@plataforma/datos";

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

/** Usuario de la sesión. Solo usar dentro de una RutaProtegida. */
export function useUsuario() {
  const { sesion } = useSesion();
  if (!sesion) throw new Error("Sin sesión");
  return sesion.usuario;
}

/** Protege rutas: exige sesión, acceso al sistema y, opcionalmente, ciertos roles. */
export function RutaProtegida({ roles, plataforma, children }: { roles?: Rol[]; /** Basta con acceso a cualquier módulo (pantalla de elegir módulo). */ plataforma?: boolean; children: ReactNode }) {
  const { sesion, sistema } = useSesion();
  const ubicacion = useLocation();
  if (!sesion) return <Navigate to="/ingreso" replace state={{ desde: ubicacion.pathname }} />;
  const acceso = plataforma ? tieneAlgunAcceso(sesion.usuario.rol) : tieneAcceso(sesion.usuario.rol, sistema);
  if (!acceso || !permiteRoles(sesion.usuario.rol, roles)) {
    return <Navigate to="/sin-acceso" replace />;
  }
  return <>{children}</>;
}
