import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Avisos, Cargando, PantallaIngreso, PantallaSinAcceso, ProveedorSesion, RutaProtegida, useSesion } from "@plataforma/ui";

// Carga diferida: la Central (con el mapa) y la app del patrullero se descargan por separado.
const central = () => import("./central/rutas");
const pantalla = <K extends keyof Awaited<ReturnType<typeof central>>>(k: K) =>
  lazy(async () => ({ default: (await central())[k] as ComponentType }));
const Tablero = pantalla("Tablero");
const ListaProcedimientos = pantalla("ListaProcedimientos");
const Moviles = pantalla("Moviles");
const Bitacora = pantalla("Bitacora");
const Reportes = pantalla("Reportes");
const Claves = pantalla("Claves");
const Ajustes = pantalla("Ajustes");
const TurnosCentral = pantalla("TurnosCentral");
const Lugares = pantalla("Lugares");
const Personal = pantalla("Personal");
const MiCuenta = pantalla("MiCuenta");
const Patrulla = lazy(async () => ({ default: (await import("./patrulla/Patrulla")).Patrulla }));

import { ElegirIngreso } from "./ElegirIngreso";
import { PuertaPermisos } from "./comun/Permisos";

const CENTRAL = ["administrador", "jefatura", "supervisor", "operador"] as const;

function Inicio() {
  const { sesion } = useSesion();
  if (!sesion) return <Navigate to="/ingreso" replace />;
  return <Navigate to="/elegir" replace />;
}

export function App() {
  return (
    <ProveedorSesion sistema="halcones">
      <Suspense fallback={<Cargando texto="Cargando…" />}>
      <ArribaAlCambiar />
      <Routes>
        <Route
          path="/ingreso"
          element={
            <PantallaIngreso
              destino={() => "/elegir"}
              puntos={[
                "Crea y despacha un procedimiento en menos de 30 segundos.",
                "Cola ordenada por el semáforo de cada clave.",
                "El patrullero recibe su procedimiento en el celular y avanza los estados.",
                "Cada paso queda con hora, autor y ubicación.",
              ]}
            />
          }
        />
        <Route path="/elegir" element={<RutaProtegida plataforma><ElegirIngreso /></RutaProtegida>} />
        <Route path="/sin-acceso" element={<PantallaSinAcceso />} />
        <Route path="/" element={<Inicio />} />
        <Route path="/central" element={<RutaProtegida roles={[...CENTRAL]}><Tablero /></RutaProtegida>} />
        <Route path="/central/procedimientos" element={<RutaProtegida roles={[...CENTRAL]}><ListaProcedimientos /></RutaProtegida>} />
        <Route path="/central/moviles" element={<RutaProtegida roles={[...CENTRAL]}><Moviles /></RutaProtegida>} />
        <Route path="/central/bitacora" element={<RutaProtegida roles={[...CENTRAL]}><Bitacora /></RutaProtegida>} />
        <Route path="/central/reportes" element={<RutaProtegida roles={[...CENTRAL]}><Reportes /></RutaProtegida>} />
        <Route path="/central/turnos" element={<RutaProtegida roles={[...CENTRAL]}><TurnosCentral /></RutaProtegida>} />
        <Route path="/central/lugares" element={<RutaProtegida roles={[...CENTRAL]}><Lugares /></RutaProtegida>} />
        <Route path="/central/claves" element={<RutaProtegida roles={[...CENTRAL]}><Claves /></RutaProtegida>} />
        <Route path="/central/mi-cuenta" element={<RutaProtegida roles={[...CENTRAL]}><MiCuenta /></RutaProtegida>} />
        <Route path="/central/personal" element={<RutaProtegida roles={["administrador"]}><Personal /></RutaProtegida>} />
        <Route path="/central/ajustes" element={<RutaProtegida roles={["administrador", "supervisor"]}><Ajustes /></RutaProtegida>} />
        <Route path="/patrulla/*" element={<RutaProtegida roles={["patrullero", "administrador"]}><PuertaPermisos ubicacionObligatoria><Patrulla /></PuertaPermisos></RutaProtegida>} />
        <Route path="*" element={<Inicio />} />
      </Routes>
      </Suspense>
      <Avisos />
    </ProveedorSesion>
  );
}

/** Cada pantalla nueva parte desde arriba (en el celular, el ingreso dejaba la página a media altura). */
function ArribaAlCambiar() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo?.({ top: 0 });
  }, [pathname]);
  return null;
}
