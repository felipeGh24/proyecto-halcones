import { useSyncExternalStore, type ReactNode } from "react";
import { estadoSincronizacion, MODO_SERVIDOR, numero, suscribirEstadoSincronizacion } from "@plataforma/datos";
import { Marco } from "@plataforma/ui";

/** Mientras baja el archivo (decenas de miles de registros), se dice que se está cargando en vez de mostrar «sin datos». */
function AvisoCarga() {
  const e = useSyncExternalStore(suscribirEstadoSincronizacion, estadoSincronizacion);
  if (!MODO_SERVIDOR || e.listo) return null;
  const pct = e.carga ? Math.round((e.carga.hechos / Math.max(1, e.carga.total)) * 100) : null;
  return (
    <div className="ui-tarjeta aviso-carga" role="status" aria-live="polite">
      <div className="aviso-carga__texto">
        <strong>Cargando el archivo de análisis…</strong>
        <span className="texto-2 pequeno">
          {e.carga ? `${numero(e.carga.hechos)} de ${numero(e.carga.total)} registros (${pct} %). ` : "Conectando con el servidor. "}
          Las cifras aparecen al terminar.
        </span>
      </div>
      <div className="aviso-carga__pista" aria-hidden>
        <div className={`aviso-carga__relleno${pct == null ? " aviso-carga__relleno--indef" : ""}`} style={pct == null ? undefined : { width: `${pct}%` }} />
      </div>
    </div>
  );
}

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
      <AvisoCarga />
      {children}
    </Marco>
  );
}
