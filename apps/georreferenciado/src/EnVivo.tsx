import { useLocation } from "react-router-dom";
import { useMemo, useState, useEffect } from "react";
import { buscarLocal, calorDe, calorDeProcedimientos, cargarFicha, cargarPuntosPlanilla, filtrarCalor, FILTRO_CALOR_INICIAL, numero, type FiltroCalor, describirSenal, MODO_SERVIDOR, puntosPlanillaDe, type PuntoPlanilla, analizarPatrones, esActivo, leerPuntosInteres, ubicarPunto, normalizar, obtenerClave, TIPOS_REPORTE, useDatos, type PuntoInteres, type Punto } from "@plataforma/datos";
import { CAPAS_INICIALES, FiltrosCalor, useFichaPunto, MAPA_GOOGLE_URL, EscalaCoropleta, LeyendaBarrios, LeyendaMapa, Mapa, type Capas, type MarcaMapa, type Seleccion } from "@plataforma/mapa";
import { avisar, Icono, Insignia, Semaforo, useUsuario } from "@plataforma/ui";
import { MarcoGeo } from "./MarcoGeo";
import { PuntosPropios } from "./PuntosPropios";
import { PanelDetalle } from "./PanelDetalle";

const NOMBRES_CAPAS: { clave: keyof Capas; texto: string }[] = [
  { clave: "procedimientos", texto: "Procedimientos activos" },
  { clave: "moviles", texto: "Móviles" },
  { clave: "recorridos", texto: "Recorridos al destino" },
  { clave: "unidadesVecinales", texto: "Límites de unidades vecinales" },
  { clave: "calor", texto: "Mapa de calor (últimos 30 días)" },
];

const NOMBRES_LUGARES: { clave: keyof Capas; texto: string; color: string }[] = [
  { clave: "avenidas", texto: "Avenidas principales", color: "#F2C94C" },
  { clave: "salud", texto: "Centros de salud (SAPU, CESFAM, hospitales)", color: "#6941C6" },
  { clave: "bomberos", texto: "Bomberos", color: "#C11574" },
  { clave: "policia", texto: "Carabineros y PDI", color: "#155B75" },
  { clave: "municipal", texto: "Edificios municipales del mapa base", color: "#0F766E" },
];

type Extras = { colores: boolean; barrios: boolean; uvs: boolean; conflicto: boolean; sugerencias: boolean; reportes: boolean; planilla: boolean };
const NOMBRES_EXTRAS: { clave: keyof Extras; texto: string }[] = [
  { clave: "colores", texto: "Colores por barrio" },
  { clave: "barrios", texto: "Nombres de barrios (al acercar: números de UV)" },
  { clave: "uvs", texto: "Números de UV siempre visibles" },
  { clave: "conflicto", texto: "Índice de conflicto por UV" },
  { clave: "sugerencias", texto: "Puntos fijos y patrullajes sugeridos" },
  { clave: "reportes", texto: "Reportes de terreno (últimas 12 h)" },
  { clave: "planilla", texto: "Mapa de calor de la planilla central" },
];
const LETRA_REPORTE = { patrullaje_preventivo: "PP", procedimiento: "PR", punto_estatico: "PE" } as const;

export function EnVivo() {
  const { procedimientos, moviles, personal, reportes, recorridos } = useDatos();
  const [capas, setCapas] = useState<Capas>(CAPAS_INICIALES);
  const [puntos, setPuntos] = useState<PuntoInteres[]>(() => leerPuntosInteres());
  const [verPuntos, setVerPuntos] = useState(true);
  const [ubicando, setUbicando] = useState<PuntoInteres | null>(null);
  const usuario = useUsuario();
  const puedeEditarPuntos = usuario.rol === "administrador" || usuario.rol === "supervisor";
  const [extras, setExtras] = useState<Extras>({ colores: true, barrios: true, uvs: false, conflicto: false, sugerencias: false, reportes: true, planilla: false });
  const patrones = useMemo(() => (extras.conflicto || extras.sugerencias ? analizarPatrones(procedimientos, Date.now(), 84, reportes) : null), [procedimientos, reportes, extras.conflicto, extras.sugerencias]);
  const coropleta = useMemo(() => {
    if (!extras.conflicto || !patrones) return null;
    const max = Math.max(...patrones.uvs.map((u) => u.indice), 1);
    return Object.fromEntries(patrones.uvs.map((u) => [Number(u.clave), u.indice / max]));
  }, [extras.conflicto, patrones]);
  const marcas: MarcaMapa[] = extras.sugerencias && patrones ? patrones.recomendaciones.filter((r) => r.punto).map((r) => ({ id: r.id, punto: r.punto!, tipo: r.tipo, texto: r.tipo === "punto_fijo" ? "Punto fijo" : "Patrullaje", titulo: r.titulo })) : [];
  const [seleccion, setSeleccion] = useState<Seleccion>(null);
  const [texto, setTexto] = useState("");
  const [enfoque, setEnfoque] = useState<Punto | null>(null);
  /** Dirección o lugar buscado: queda marcado en el mapa hasta que se busque otra cosa. */
  const [buscado, setBuscado] = useState<Punto | null>(null);
  // «?proc=ID» (desde la Central o Análisis): abre ese procedimiento y centra el mapa en él.
  const ruta = useLocation();
  useEffect(() => {
    const id = new URLSearchParams(ruta.search).get("proc");
    const p = id ? procedimientos.find((x) => x.id === id) : undefined;
    if (p) {
      setSeleccion({ tipo: "procedimiento", id: p.id });
      setEnfoque(p.ubicacion);
    }
    // Solo al llegar con el enlace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta.search]);

  const activos = useMemo(() => procedimientos.filter((p) => esActivo(p.estado)), [procedimientos, reportes]);
  const [delServidor, setDelServidor] = useState<PuntoPlanilla[] | null>(null);
  useEffect(() => {
    if (!extras.planilla || !MODO_SERVIDOR || delServidor) return;
    cargarPuntosPlanilla()
      .then(setDelServidor)
      .catch(() => {
        setDelServidor([]);
        avisar("No se pudo cargar la planilla central");
      });
  }, [extras.planilla, delServidor]);
  const [filtroCalor, setFiltroCalor] = useState<FiltroCalor>(FILTRO_CALOR_INICIAL);
  const ficha = useFichaPunto((id) => cargarFicha(id, reportes, procedimientos));
  const todosPlanilla = useMemo(() => (extras.planilla ? (MODO_SERVIDOR ? (delServidor ?? []) : puntosPlanillaDe(reportes)) : []), [extras.planilla, delServidor, reportes]);
  const planilla = useMemo(() => filtrarCalor(todosPlanilla, filtroCalor), [todosPlanilla, filtroCalor]);
  const calor = useMemo(() => {
    const desde = Date.now() - 30 * 86400000;
    const propios = capas.calor ? calorDeProcedimientos(procedimientos.filter((p) => new Date(p.creadoEn).getTime() >= desde), filtroCalor.gravedad) : [];
    return [...propios, ...calorDe(planilla, filtroCalor.gravedad)];
  }, [procedimientos, capas.calor, planilla, filtroCalor.gravedad]);

  const resultados = useMemo(() => {
    const q = normalizar(texto.trim());
    if (q.length < 2) return [];
    const procs = activos
      .filter((p) => normalizar(`${p.folio} ${p.claveNumero} ${obtenerClave(p.claveNumero)?.nombre} ${p.direccion}`).includes(q))
      .map((p) => ({ tipo: "procedimiento" as const, id: p.id, titulo: `${p.claveNumero} · ${obtenerClave(p.claveNumero)?.nombre}`, sub: p.direccion, punto: p.ubicacion, clave: p.claveNumero }));
    const movs = moviles
      .filter((m) => normalizar(m.nombre).includes(q))
      .map((m) => ({ tipo: "movil" as const, id: m.id, titulo: m.nombre, sub: m.tipo, punto: m.posicion, clave: null }));
    // Direcciones, esquinas y lugares de Conchalí (callejero y direcciones embebidas, sin internet).
    const dirs =
      q.length >= 3
        ? buscarLocal(texto, 5).map((s, i) => ({ tipo: "direccion" as const, id: `dir-${i}`, titulo: s.texto, sub: s.detalle, punto: s.punto, clave: null }))
        : [];
    return [...procs.slice(0, 4), ...movs.slice(0, 3), ...dirs].slice(0, 9);
  }, [texto, activos, moviles]);

  return (
    <MarcoGeo
      titulo="Mapa en vivo"
      subtitulo={`${activos.length} procedimientos activos · ${moviles.filter((m) => m.estado === "disponible").length} móviles disponibles`}
      acciones={
        <a className="ui-boton ui-boton--secundario mapa-google-boton" href={MAPA_GOOGLE_URL} target="_blank" rel="noreferrer noopener" title="Abre el mapa HALCONES de Google My Maps en otra pestaña">
          Mapa HALCONES (Google) ↗
        </a>
      }
    >
      <div className="geo">
        <aside className="geo__panel ui-tarjeta">
          <div className="geo__buscar">
            <Icono nombre="buscar" />
            <input className="ui-entrada" type="search" placeholder="Folio, clave, dirección o móvil" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar en el mapa" />
          </div>
          {resultados.length > 0 && (
            <ul className="geo__resultados">
              {resultados.map((r) => (
                <li key={`${r.tipo}-${r.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      if (r.tipo === "direccion") {
                        setSeleccion(null);
                        setBuscado({ ...r.punto });
                      } else {
                        setSeleccion({ tipo: r.tipo, id: r.id });
                        setBuscado(null);
                      }
                      setEnfoque({ ...r.punto });
                      setTexto("");
                    }}
                  >
                    <strong>{r.titulo}</strong>
                    <span className="pequeno texto-3">{r.sub}</span>
                    {r.clave != null ? <Semaforo claveNumero={r.clave} /> : <Insignia>{r.tipo === "direccion" ? "Dirección" : "Móvil"}</Insignia>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <fieldset className="geo__capas">
            <legend>Capas</legend>
            {NOMBRES_CAPAS.map((c) => (
              <label key={c.clave} className="interruptor">
                <input type="checkbox" checked={capas[c.clave]} onChange={(e) => setCapas((x) => ({ ...x, [c.clave]: e.target.checked }))} />
                <span>{c.texto}</span>
              </label>
            ))}
          </fieldset>
          <details className="geo__grupo">
            <summary>
              Lugares de OpenStreetMap
              <span className="geo__grupo-cuenta">{NOMBRES_LUGARES.filter((c) => capas[c.clave]).length || ""}</span>
            </summary>
            <fieldset className="geo__capas">
              <legend className="solo-lector">Lugares (datos de OpenStreetMap)</legend>
              {NOMBRES_LUGARES.map((c) => (
                <label key={c.clave} className="interruptor">
                  <input type="checkbox" checked={capas[c.clave]} onChange={(e) => setCapas((x) => ({ ...x, [c.clave]: e.target.checked }))} />
                  <i className="muestra" style={{ background: c.color }} aria-hidden />
                  <span>{c.texto}</span>
                </label>
              ))}
            </fieldset>
          </details>
          <PuntosPropios
            puntos={puntos}
            visibles={verPuntos}
            onVisibles={setVerPuntos}
            puedeEditar={puedeEditarPuntos}
            ubicandoId={ubicando?.id ?? null}
            onUbicar={(p) => {
              setUbicando(p);
              if (p?.ubicacion) setEnfoque({ ...p.ubicacion });
            }}
            onIr={(p) => p.ubicacion && setEnfoque({ ...p.ubicacion })}
            onRecargar={() => setPuntos(leerPuntosInteres())}
          />
          <fieldset className="geo__capas">
            <legend>Territorio y patrones</legend>
            {NOMBRES_EXTRAS.map((c) => (
              <label key={c.clave} className="interruptor">
                <input type="checkbox" checked={extras[c.clave]} onChange={(e) => setExtras((x) => ({ ...x, [c.clave]: e.target.checked }))} />
                <span>{c.texto}</span>
              </label>
            ))}
          </fieldset>
          {extras.planilla && (
            <div className="envivo__calor">
              <span className="pequeno texto-2">
                {delServidor === null && MODO_SERVIDOR ? "Cargando la planilla…" : `${numero(planilla.length)} de ${numero(todosPlanilla.length)} registros en el mapa`}
              </span>
              <FiltrosCalor puntos={todosPlanilla} valor={filtroCalor} onCambio={setFiltroCalor} compacto />
            </div>
          )}
          {extras.conflicto && <EscalaCoropleta titulo="Índice de conflicto (12 semanas)" min="menor" max="mayor" />}
          {extras.colores && !extras.conflicto && <LeyendaBarrios />}
          <LeyendaMapa />
        </aside>

        <section className="geo__mapa ui-tarjeta" aria-label="Mapa">
          {ubicando && (
            <div className="geo__ubicando" role="status">
              <span>
                Ubicando <strong>{ubicando.codigo ?? ubicando.nombre}</strong>: haz clic en <strong>{ubicando.direccion}</strong>.
              </span>
              <button type="button" className="enlace" onClick={() => setUbicando(null)}>
                Cancelar
              </button>
            </div>
          )}
          <Mapa
            procedimientos={procedimientos}
            moviles={moviles}
            rastros={recorridos}
            calor={calor}
            radioCalor={filtroCalor.radio}
            puntosCalor={filtroCalor.puntos}
            onPuntoCalor={ficha.abrir}
            puntoCalorSeleccionado={ficha.id}
            capas={extras.planilla ? { ...capas, calor: true } : capas}
            seleccion={seleccion}
            onSeleccionar={setSeleccion}
            enfocar={enfoque}
            marcador={buscado}
            coropleta={coropleta}
            etiquetas={{ barrios: extras.barrios, uvs: extras.uvs }}
            marcas={[
              ...(capas.moviles ? personal.map((p) => ({ id: p.id, punto: p.ubicacion, tipo: "personal" as const, texto: p.modalidad === "punto_fijo" ? "PE" : "OS", titulo: `${p.patrullero} · ${p.lugar} · ${describirSenal(p).texto}` })) : []),
              ...marcas,
              ...(extras.reportes
                ? reportes
                    .filter((r) => r.ubicacion && Date.now() - new Date(r.creadoEn).getTime() < 12 * 3600000)
                    .slice(0, 60)
                    .map((r) => ({
                      id: r.id,
                      punto: r.ubicacion!,
                      tipo: "reporte" as const,
                      texto: LETRA_REPORTE[r.tipo],
                      titulo: `${r.folio} · ${TIPOS_REPORTE[r.tipo]} · ${r.halcon ? `Halcón ${r.halcon} · ` : ""}${new Date(r.creadoEn).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}${r.observaciones ? ` · ${r.observaciones.slice(0, 80)}` : ""}`,
                    }))
                : []),
            ]}
            colorBarrios={extras.colores}
            puntosInteres={verPuntos ? puntos : []}
            onClicMapa={
              ubicando
                ? (p) => {
                    ubicarPunto(ubicando.id, p);
                    setPuntos(leerPuntosInteres());
                    avisar(`${ubicando.codigo ?? ubicando.nombre} ubicado`);
                    setUbicando(null);
                  }
                : undefined
            }
          />
          {ficha.panel}
        </section>

        {seleccion && (
          <aside className="geo__detalle ui-tarjeta">
            <PanelDetalle seleccion={seleccion} onCerrar={() => setSeleccion(null)} onSeleccionar={setSeleccion} />
          </aside>
        )}
      </div>
    </MarcoGeo>
  );
}
