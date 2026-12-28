import { useEffect, type ReactNode } from "react";
import { esActivo, MODO_SERVIDOR, precargarArchivo, puede, puedeIniciarComo, turnoCentralAbierto, TURNOS, useDatos, rolesDe } from "@plataforma/datos";
import { Marco, useUsuario } from "@plataforma/ui";
import { BarraTurnoCentral, PuertaCentral } from "./TurnoCentral";
import { ApoyoEnCentral, CambiosDeActividad, DespachosSinAceptar } from "./AlertasCentral";
import { PuertaPermisos } from "../comun/Permisos";

/**
 * Marco común de la Central con la navegación y los contadores en vivo.
 * Antes de operar se exige abrir el turno de Central (PuertaCentral).
 */
export function MarcoCentral({ titulo, subtitulo, acciones, children, sinTurno }: { titulo: string; subtitulo?: string; acciones?: ReactNode; children: ReactNode; /** Páginas de cuenta y administración: no exigen abrir el turno de Central. */ sinTurno?: boolean }) {
  const { procedimientos, moviles, reportes, turnosCentral } = useDatos();
  const usuario = useUsuario();
  const turno = turnoCentralAbierto(turnosCentral, usuario.id);
  const sinLeer = reportes.filter((r) => !r.leidoPorCentral).length;
  const activos = procedimientos.filter((p) => esActivo(p.estado)).length;
  const disponibles = moviles.filter((m) => m.estado === "disponible").length;
  const Puerta = sinTurno ? SinPuerta : PuertaCentral;
  // El archivo de Análisis se va bajando en segundo plano: al abrir Análisis aparece todo al instante.
  useEffect(() => {
    if (MODO_SERVIDOR) precargarArchivo();
  }, []);
  return (
    <PuertaPermisos ubicacionObligatoria={false}>
    <Puerta>
    <Marco
      titulo={titulo}
      subtitulo={subtitulo}
      persona={turno ? { nombre: turno.nombre, detalle: `Halcón ${turno.halcon} · Turno ${TURNOS[turno.turno].etiqueta}` } : undefined}
      acciones={
        <>
          {acciones}
          <BarraTurnoCentral />
        </>
      }
      nav={[
        { a: "/central", texto: "Tablero", icono: "inicio", fin: true, seccion: "Operación" },
        { a: "/central/procedimientos", texto: "Procedimientos", icono: "lista", cuenta: activos },
        { a: "/central/moviles", texto: "Móviles", icono: "auto", cuenta: disponibles },
        { a: "/central/reportes", texto: "Reportes de terreno", icono: "documento", cuenta: sinLeer || undefined },
        { a: "/central/bitacora", texto: "Bitácora del turno", icono: "reloj" },
        { a: "/central/turnos", texto: "Turnos de la Central", icono: "personas", seccion: "Gestión" },
        { a: "/central/lugares", texto: "Lugares y puntos fijos", icono: "pin" },
        { a: "/central/claves", texto: "Claves", icono: "filtro" },
        ...(usuario.rol === "administrador" ? [{ a: "/central/personal", texto: "Administrador", icono: "personas" as const }] : []),
        ...(MODO_SERVIDOR ? [{ a: "/central/mi-cuenta", texto: "Mi cuenta", icono: "candado" as const }] : []),
        ...(puede(usuario.rol, "configurar") && !MODO_SERVIDOR ? [{ a: "/central/ajustes", texto: "Ajustes (demo)", icono: "ajustes" as const }] : []),
        // Vuelve a «¿Cómo deseas iniciar?» para entrar como patrullero (si el rol lo permite).
        ...(puedeIniciarComo(rolesDe(usuario), "patrulla") ? [{ a: "/elegir", texto: "Cambiar a patrullero", icono: "telefono" as const }] : []),
      ]}
    >
      <ApoyoEnCentral />
      <CambiosDeActividad />
      <DespachosSinAceptar />
      {children}
    </Marco>
    </Puerta>
    </PuertaPermisos>
  );
}

function SinPuerta({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
