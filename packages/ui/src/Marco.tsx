import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { PLATAFORMA, ROLES, SISTEMAS, tieneAcceso, type Sistema, rolesDe } from "@plataforma/datos";
import { Boton, Insignia, Reloj } from "./componentes";
import { LogoHalcones } from "./Logo";
import { Icono, type NombreIcono } from "./Icono";
import { useSesion } from "./sesion";
import { BotonTema } from "./tema";

export interface ItemNav {
  a: string;
  texto: string;
  icono: NombreIcono;
  /** Título de grupo que se muestra antes de este enlace (ordena menús largos). */
  seccion?: string;
  cuenta?: number;
  fin?: boolean;
}

/** Dirección de cada módulo. En la demo publicada viven bajo el mismo dominio (/halcones, /georreferenciado, /analisis). */
export function urlSistema(s: Sistema): string {
  // Versión para ver en Claude: los tres sistemas son carpetas hermanas y se navega con rutas relativas.
  if (import.meta.env.VITE_ENRUTADOR === "hash") return `../${s}/index.html`;
  // En desarrollo (npm run dev:*) cada sistema corre en su propio puerto; en la demo compilada, bajo el mismo dominio
  // en cualquier puerto (antes fallaba si la demo arrancaba en 4174, 4175…).
  if (import.meta.env.DEV) return `${location.protocol}//${location.hostname}:${SISTEMAS[s].puertoDev}/${s}/`;
  return `/${s}/`;
}

/** Dirección de una pantalla de otro módulo, p. ej. urlRuta("halcones", "/elegir"). */
export function urlRuta(s: Sistema, ruta: string): string {
  const base = urlSistema(s);
  return import.meta.env.VITE_ENRUTADOR === "hash" ? `${base}#${ruta}` : `${base.replace(/\/$/, "")}${ruta}`;
}

/** Ingreso único a la plataforma (pantalla de Halcones). Los otros módulos redirigen aquí. */
export function IrAlIngreso() {
  useEffect(() => {
    location.replace(urlRuta("halcones", "/ingreso"));
  }, []);
  return null;
}

/**
 * Enlaces de un procedimiento hacia los otros módulos (interconexión):
 * Central (?proc=), Mapa en vivo (?proc=) y Análisis (?folio=). Solo los que el rol puede abrir.
 */
export function EnlacesModulos({ proc }: { proc: { id: string; folio: string } }) {
  const { sesion, sistema } = useSesion();
  if (!sesion) return null;
  const rol = rolesDe(sesion.usuario);
  const enlaces: { s: Sistema; texto: string; icono: NombreIcono; url: string }[] = [
    { s: "halcones", texto: "Abrir en la Central", icono: "escudo", url: urlRuta("halcones", `/central?proc=${encodeURIComponent(proc.id)}`) },
    { s: "georreferenciado", texto: "Ver en Mapa en vivo", icono: "mapa", url: urlRuta("georreferenciado", `/mapa?proc=${encodeURIComponent(proc.id)}`) },
    { s: "analisis", texto: "Ficha en Análisis", icono: "grafico", url: urlRuta("analisis", `/buscar?folio=${encodeURIComponent(proc.folio)}`) },
  ];
  const visibles = enlaces.filter((e) => e.s !== sistema && tieneAcceso(rol, e.s));
  if (!visibles.length) return null;
  return (
    <nav className="enlaces-modulos" aria-label="Ver este procedimiento en otros módulos">
      {visibles.map((e) => (
        <a key={e.s} href={e.url} className="enlaces-modulos__a">
          <Icono nombre={e.icono} tamano={15} />
          {e.texto}
        </a>
      ))}
    </nav>
  );
}

function iniciales(nombre: string) {
  return nombre
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function Marco({ titulo, subtitulo, nav, acciones, persona, children }: { titulo: string; subtitulo?: string; nav: ItemNav[]; acciones?: ReactNode; /** Quién está operando (por ejemplo, la persona del turno de Central) si no es el nombre de la cuenta. */ persona?: { nombre: string; detalle: string }; children: ReactNode }) {
  const { sesion, sistema, salir } = useSesion();
  const navegar = useNavigate();
  const usuario = sesion!.usuario;
  // Al cambiar de página, el contenido vuelve arriba (si no, la nueva página aparece a media altura).
  const contenido = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // En celular y tablet el menú lateral se abre con ☰ y se cierra al elegir una página, tocar afuera o con Esc.
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    contenido.current?.scrollTo?.({ top: 0 });
    setMenu(false);
  }, [pathname]);
  useEffect(() => {
    if (!menu) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [menu]);
  const otros = (Object.keys(SISTEMAS) as Sistema[]).filter((s) => s !== sistema && tieneAcceso(rolesDe(usuario), s));

  return (
    <div className={`ui-marco ui-marco--${sistema}${/\/(ajustes|claves|turnos)\b/.test(pathname) ? " ui-marco--config" : ""}${menu ? " ui-marco--menu" : ""}`}>
      {menu && <button type="button" className="ui-marco__velo" aria-label="Cerrar menú" onClick={() => setMenu(false)} />}
      <aside className="ui-marco__lateral" id="menu-principal">
        <div className="ui-marco__marca">
          <LogoHalcones alto={34} variante="claro" className="ui-marco__logo-h" />
          <div>
            <div className="ui-marco__nombre">{SISTEMAS[sistema].nombre}</div>
            <div className="ui-marco__org">{PLATAFORMA.nombre}</div>
          </div>
        </div>
        <nav className="ui-marco__nav" aria-label="Navegación principal">
          {nav.map((i) => (
            <Fragment key={i.a}>
              {i.seccion && <div className="ui-marco__seccion">{i.seccion}</div>}
              <NavLink to={i.a} end={i.fin} className="ui-nav">
                <Icono nombre={i.icono} />
                <span className="ui-nav__texto">{i.texto}</span>
                {i.cuenta != null && <span className="ui-nav__cuenta">{i.cuenta}</span>}
              </NavLink>
            </Fragment>
          ))}
          <div className="ui-marco__seccion">Módulos</div>
          {otros.map((s) => (
            <a key={s} className="ui-nav" href={s === "halcones" ? urlRuta("halcones", "/elegir") : urlSistema(s)}>
              <Icono nombre={s === "halcones" ? "escudo" : s === "georreferenciado" ? "mapa" : "grafico"} />
              <span className="ui-nav__texto">{s === "halcones" ? "Halcones: Central y app" : SISTEMAS[s].nombre}</span>
            </a>
          ))}
          <a className="ui-nav" href={urlRuta("halcones", "/elegir")}>
            <Icono nombre="inicio" />
            Cambiar de módulo
          </a>
        </nav>
        <div className="ui-marco__pie">
          <Boton
            variante="fantasma"
            icono="salir"
            bloque
            style={{ justifyContent: "flex-start" }}
            onClick={() => {
              salir();
              navegar("/ingreso", { replace: true });
            }}
          >
            Cerrar sesión
          </Boton>
        </div>
      </aside>

      <header className="ui-marco__superior">
        <button type="button" className="ui-marco__menu" aria-label="Abrir menú" aria-expanded={menu} aria-controls="menu-principal" onClick={() => setMenu(true)}>
          <Icono nombre="menu" />
        </button>
        <div className="ui-marco__titulo">
          <h1>{titulo}</h1>
          {subtitulo && <span className="pequeno texto-3">{subtitulo}</span>}
        </div>
        <div className="ui-marco__acciones">
          {acciones}
          {sesion?.modo === "demo" && (
            <Insignia tono="demo" punto>
              Demo
            </Insignia>
          )}
          <BotonTema />
          <Reloj />
          <div className="ui-usuario" title={`${persona?.nombre ?? usuario.nombre} · ${persona?.detalle ?? ROLES[usuario.rol].etiqueta}`}>
            <span className="ui-avatar" aria-hidden>
              {iniciales(persona?.nombre ?? usuario.nombre)}
            </span>
            <div className="ui-usuario__datos">
              <strong style={{ fontSize: 13 }}>{persona?.nombre ?? usuario.nombre}</strong>
              <span className="ui-usuario__rol">{persona?.detalle ?? ROLES[usuario.rol].etiqueta}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="ui-marco__contenido" ref={contenido}>{children}</main>
    </div>
  );
}
