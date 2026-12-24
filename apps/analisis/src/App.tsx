import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Avisos, Cargando, IrAlIngreso, PantallaSinAcceso, ProveedorSesion, RutaProtegida } from "@plataforma/ui";
import { ProveedorFiltros } from "./filtros";
import { Buscar } from "./Buscar";
import { Flota } from "./Flota";
import { Reincidencia } from "./Reincidencia";
import { Informes } from "./Informes";
import { Panel } from "./Panel";
const Patrones = lazy(async () => ({ default: (await import("./Patrones")).Patrones }));
import { Terreno } from "./Terreno";
import { Reportes } from "./Reportes";
import { Planilla } from "./Planilla";
import { Servicios } from "./Servicios";

export function App() {
  return (
    <ProveedorSesion sistema="analisis">
      <Routes>
        <Route path="/ingreso" element={<IrAlIngreso />} />
        <Route path="/sin-acceso" element={<PantallaSinAcceso />} />
        <Route
          path="/*"
          element={
            <RutaProtegida>
              <ProveedorFiltros>
                <Routes>
                  <Route path="/panel" element={<Panel />} />
                  <Route path="/patrones" element={<Suspense fallback={<Cargando texto="Cargando el mapa…" />}><Patrones /></Suspense>} />
                  <Route path="/terreno" element={<Terreno />} />
                  <Route path="/reportes" element={<Reportes />} />
                  <Route path="/planilla" element={<Planilla />} />
                  <Route path="/servicios" element={<Servicios />} />
                  <Route path="/flota" element={<Flota />} />
                  <Route path="/reincidencia" element={<Reincidencia />} />
                  <Route path="/buscar" element={<Buscar />} />
                  <Route path="/informes" element={<Informes />} />
                  <Route path="*" element={<Navigate to="/panel" replace />} />
                </Routes>
              </ProveedorFiltros>
            </RutaProtegida>
          }
        />
      </Routes>
      <Avisos />
    </ProveedorSesion>
  );
}
