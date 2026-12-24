import type { ReactNode } from "react";
import { Marco } from "@plataforma/ui";

export function MarcoAnalisis({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children: ReactNode }) {
  return (
    <Marco
      titulo={titulo}
      subtitulo={subtitulo}
      nav={[
        { a: "/panel", texto: "Panel de jefatura", icono: "grafico", seccion: "Indicadores" },
        { a: "/patrones", texto: "Patrones e inteligencia", icono: "capas" },
        { a: "/reincidencia", texto: "Reincidencia y respuesta", icono: "pin" },
        { a: "/terreno", texto: "Trabajo en terreno", icono: "navegar" },
        { a: "/reportes", texto: "Reportes y tipificación", icono: "lista" },
        { a: "/servicios", texto: "Servicios y puntos fijos", icono: "escudoCheck" },
        { a: "/planilla", texto: "Planilla de transcripción", icono: "documento" },
        { a: "/flota", texto: "Flota y checklist", icono: "auto" },
        { a: "/buscar", texto: "Buscar procedimiento", icono: "buscar", seccion: "Documentos" },
        { a: "/informes", texto: "Informes", icono: "documento" },
      ]}
    >
      {children}
    </Marco>
  );
}
