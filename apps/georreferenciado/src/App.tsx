import { Navigate, Route, Routes } from "react-router-dom";
import { Avisos, IrAlIngreso, PantallaSinAcceso, ProveedorSesion, RutaProtegida } from "@plataforma/ui";
import { EnVivo } from "./EnVivo";
import { Historico } from "./Historico";
import { Muro } from "./Muro";

export function App() {
  return (
    <ProveedorSesion sistema="georreferenciado">
      <Routes>
        <Route path="/ingreso" element={<IrAlIngreso />} />
        <Route path="/sin-acceso" element={<PantallaSinAcceso />} />
        <Route path="/mapa" element={<RutaProtegida><EnVivo /></RutaProtegida>} />
        <Route path="/historico" element={<RutaProtegida><Historico /></RutaProtegida>} />
        <Route path="/muro" element={<RutaProtegida><Muro /></RutaProtegida>} />
        <Route path="*" element={<Navigate to="/mapa" replace />} />
      </Routes>
      <Avisos />
    </ProveedorSesion>
  );
}
