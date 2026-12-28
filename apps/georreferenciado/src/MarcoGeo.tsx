import { useEffect, type ReactNode } from "react";
import { MODO_SERVIDOR, precargarArchivo } from "@plataforma/datos";
import { Marco } from "@plataforma/ui";

export function MarcoGeo({ titulo, subtitulo, acciones, children }: { titulo: string; subtitulo?: string; acciones?: ReactNode; children: ReactNode }) {
  // El archivo de Análisis se va bajando en segundo plano: al abrir Análisis aparece todo al instante.
  useEffect(() => {
    if (MODO_SERVIDOR) precargarArchivo();
  }, []);
  return (
    <Marco
      titulo={titulo}
      subtitulo={subtitulo}
      acciones={acciones}
      nav={[
        { a: "/mapa", texto: "Mapa en vivo", icono: "mapa" },
        { a: "/historico", texto: "Histórico y calor", icono: "capas" },
        { a: "/muro", texto: "Pantalla de muro", icono: "pantalla" },
      ]}
    >
      {children}
    </Marco>
  );
}
