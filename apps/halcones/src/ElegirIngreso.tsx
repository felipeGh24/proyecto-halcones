import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PLATAFORMA, ROLES, puedeIniciarComo, tieneAcceso, useDatos, type Rol } from "@plataforma/datos";
import { Boton, IlustracionModuloAnalisis, IlustracionModuloCentral, IlustracionModuloMapa, IlustracionModuloPatrulla, Insignia, LogoHalcones, urlSistema, useSesion } from "@plataforma/ui";

type Modo = "central" | "patrulla" | "analisis" | "mapa";

const OPCIONES: { modo: Modo; titulo: string; texto: string; ruta: string; externo?: boolean }[] = [
  { modo: "central", titulo: "Central de Operaciones", texto: "Crear y despachar procedimientos, ver la flota y los reportes.", ruta: "/central" },
  { modo: "patrulla", titulo: "Patrullero", texto: "Móvil, punto estático u otro servicio. Checklist, reportes y procedimientos.", ruta: "/patrulla" },
  { modo: "mapa", titulo: "Mapa en vivo", texto: "Georreferenciado: móviles, procedimientos y lugares de la comuna en tiempo real.", ruta: urlSistema("georreferenciado"), externo: true },
  { modo: "analisis", titulo: "Análisis de eventos", texto: "Indicadores, zonas de calor, flota, búsqueda de procedimientos e informes.", ruta: urlSistema("analisis"), externo: true },
];

const permite = (rol: Rol, modo: Modo) =>
  modo === "analisis" ? tieneAcceso(rol, "analisis") : modo === "mapa" ? tieneAcceso(rol, "georreferenciado") : puedeIniciarComo(rol, modo);
const NOMBRE: Record<Modo, string> = { central: "la Central", patrulla: "la app del patrullero", analisis: "Análisis de eventos", mapa: "Mapa en vivo" };

/** Después del ingreso: el mismo usuario elige si entra como Central o como patrullero, según su rol. */
export function ElegirIngreso() {
  const { sesion, salir } = useSesion();
  const navegar = useNavigate();
  const { moviles } = useDatos();
  const [error, setError] = useState("");
  if (!sesion) return null;
  const u = sesion.usuario;
  const enTurno = moviles.some((m) => m.turno?.usuarioId === u.id);

  function elegir(o: (typeof OPCIONES)[number]) {
    if (!permite(u.rol, o.modo)) {
      setError(`Tu rol (${ROLES[u.rol].etiqueta}) no permite entrar a ${NOMBRE[o.modo]}. Si es un error, pide el acceso al administrador.`);
      return;
    }
    if (o.externo) location.assign(o.ruta);
    else navegar(o.ruta, { replace: true });
  }

  return (
    <main className="elegir">
      <div className="elegir__caja">
        <header className="elegir__cabeza">
          <LogoHalcones alto={64} variante="claro" />
          <div>
            <p className="elegir__plataforma">{PLATAFORMA.nombre}</p>
            <h1>¿A qué módulo quieres entrar?</h1>
            <p className="texto-2">
              {u.nombre} · {ROLES[u.rol].etiqueta}
            </p>
          </div>
        </header>
        {error && (
          <div className="ui-alerta ui-alerta--error" role="alert">
            {error}
          </div>
        )}
        <div className="elegir__opciones">
          {OPCIONES.map((o) => {
            const permitido = permite(u.rol, o.modo);
            return (
              <button key={o.modo} type="button" data-modo={o.modo} className={`elegir__opcion${permitido ? "" : " elegir__opcion--bloqueada"}`} onClick={() => elegir(o)}>
                {o.modo === "central" ? (
                  <IlustracionModuloCentral className="elegir__ilustracion" />
                ) : o.modo === "patrulla" ? (
                  <IlustracionModuloPatrulla className="elegir__ilustracion" />
                ) : o.modo === "mapa" ? (
                  <IlustracionModuloMapa className="elegir__ilustracion" />
                ) : (
                  <IlustracionModuloAnalisis className="elegir__ilustracion" />
                )}
                <span className="elegir__cuerpo">
                  <strong>{o.titulo}</strong>
                  <span className="texto-2">{o.texto}</span>
                  {!permitido && <Insignia tono="neutro">Tu rol no lo permite</Insignia>}
                  {permitido && o.modo === "patrulla" && enTurno && <Insignia tono="ok">Tienes un turno abierto</Insignia>}
                  {permitido && <span className="elegir__entrar" aria-hidden="true">Entrar →</span>}
                </span>
              </button>
            );
          })}
        </div>
        <Boton onClick={salir}>Ingresar con otra cuenta</Boton>
      </div>
    </main>
  );
}
