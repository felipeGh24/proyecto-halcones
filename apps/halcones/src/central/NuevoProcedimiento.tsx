import { useEffect, useRef, useState, type FormEvent } from "react";
import { buscarDirecciones, buscarEsquina, unidadesEnTurno, type SugerenciaDireccion, centroideUV, direccionDe, partirEsquina, ubicarPunto, historialCercano, leerPuntosInteres, leerPuntosFijos, recordarDireccion, obtenerClave, obtenerCliente, puede, UNIDADES_VECINALES, unidadVecinalDe, useDatos, sugerirTipoProcedimiento, type Clasificacion, type Punto } from "@plataforma/datos";
import { buscarDireccionesGoogle, direccionGoogle, enlaceGoogleMaps, googleConfigurado, Mapa, MapaGoogle } from "@plataforma/mapa";
import { avisar, Boton, Campo, EntradaDireccion, Modal, useUsuario } from "@plataforma/ui";
import { BuscadorClave } from "./BuscadorClave";
import { SelectorUnidades } from "./SelectorUnidades";
import { Antecedentes } from "./Antecedentes";
import { CamposPlanilla, camposCompletos } from "../comun/CamposPlanilla";

/**
 * Crear un procedimiento en menos de 30 segundos:
 * clave con semáforo → punto exacto en el mapa → dirección → crear (y despachar al más cercano).
 * La unidad vecinal y el barrio se calculan solos desde el punto.
 */
export function NuevoProcedimiento({ onCerrar, onCreado, telefonoInicial = "" }: { onCerrar: () => void; onCreado: (id: string) => void; /** Número del que llama (por ejemplo, desde la central telefónica). */ telefonoInicial?: string }) {
  const usuario = useUsuario();
  const { moviles, procedimientos, personal } = useDatos();
  // Unidades que van: la primera queda a cargo, el resto de apoyo. Por defecto, el móvil libre más cercano.
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const seleccionTocada = useRef(false);
  const [clave, setClave] = useState<number | null>(null);
  const [direccion, setDireccion] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [telefono, setTelefono] = useState(telefonoInicial);
  // Planilla de transcripción: el tipo de procedimiento se sugiere por la clave mientras no se toque.
  const [planilla, setPlanilla] = useState<Clasificacion>({ tipoIngreso: "CENTRAL_DE_SEGURIDAD_PÚBLICA_1425", tipoReporte: "REQUERIMIENTO ACOGIDOS POR LA CENTRAL 1425" });
  const tipoTocado = useRef(false);
  useEffect(() => {
    if (tipoTocado.current || clave == null) return;
    setPlanilla((p) => ({ ...p, tipoProcedimiento: sugerirTipoProcedimiento(obtenerClave(clave)?.nombre) }));
  }, [clave]);
  const [punto, setPunto] = useState<Punto | null>(null);
  const [enfoque, setEnfoque] = useState<Punto | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [calle, setCalle] = useState<string | null>(null);
  const [puntos] = useState(() => leerPuntosInteres());
  const [avisoRecinto, setAvisoRecinto] = useState("");
  const [verLista, setVerLista] = useState(false);
  // La dirección la escribe el operador; si la propuso el sistema, se puede reemplazar al mover el punto.
  const direccionPropuesta = useRef(true);
  const origenPunto = useRef<"mapa" | "direccion">("mapa");
  // Si el operador escribió la dirección y después corrigió el punto, el sistema la aprende para la próxima vez.
  const corrigioPunto = useRef(false);
  const [aproximado, setAproximado] = useState(false);
  const [fijos] = useState(() => leerPuntosFijos());
  // Crear y despachar se hace con Google Maps; si no está configurado o no carga, se avisa y se usa el mapa propio.
  const [google, setGoogle] = useState<"activo" | "no_configurado" | "fallo">(() => (googleConfigurado() ? "activo" : "no_configurado"));
  const [motivoGoogle, setMotivoGoogle] = useState("");
  const conGoogle = google === "activo";

  async function buscarConGoogle(t: string, signal?: AbortSignal): Promise<SugerenciaDireccion[]> {
    // Los lugares del municipio (GAMA, SAPU, puntos fijos) y direcciones ya confirmadas por el equipo van primero.
    const propios = (await buscarDirecciones(t, signal)).filter((x) => x.tipo === "lugar").slice(0, 2);
    try {
      return [...propios, ...(await buscarDireccionesGoogle(t, signal))];
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      setMotivoGoogle((e as Error).message);
      setGoogle("fallo");
      return propios;
    }
  }

  useEffect(() => {
    if (!punto || origenPunto.current !== "mapa") return;
    const ctl = new AbortController();
    (conGoogle ? direccionGoogle(punto) : direccionDe(punto, ctl.signal)).then((d) => {
      if (ctl.signal.aborted) return;
      if (d && (direccionPropuesta.current || !direccion.trim())) {
        setDireccion(d);
        direccionPropuesta.current = true;
      }
    });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [punto]);

  function marcarEnMapa(p: Punto) {
    if (!direccionPropuesta.current && direccion.trim().length >= 4) corrigioPunto.current = true;
    setAproximado(false);
    origenPunto.current = "mapa";
    setPunto(p);
  }
  const uv = punto ? unidadVecinalDe(punto) : null;
  const historial = punto ? historialCercano(procedimientos, punto) : null;
  const disponibles = punto ? unidadesEnTurno(moviles, personal, punto).filter((u) => u.libre) : [];
  const elegidas = seleccion.map((id) => disponibles.find((u) => u.id === id)).filter((u): u is NonNullable<typeof u> => !!u);
  const destino = elegidas[0];

  useEffect(() => {
    if (!punto || seleccionTocada.current) return;
    const libres = unidadesEnTurno(moviles, personal, punto).filter((u) => u.libre);
    const cercana = libres.find((u) => u.tipo === "movil") ?? libres[0];
    setSeleccion(cercana ? [cercana.id] : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [punto]);
  const puedeDespachar = puede(usuario.rol, "despachar");

  function validar() {
    const e: Record<string, string> = {};
    if (clave == null) e.clave = "Elige una clave.";
    if (!punto) e.punto = "Marca el punto exacto en el mapa.";
    else if (!uv) e.punto = "El punto está fuera de la comuna. Revísalo.";
    if (direccion.trim().length < 3) e.direccion = "Escribe la dirección o una referencia.";
    setErrores(e);
    return Object.keys(e).length === 0;
  }

  function crear(despachar: boolean) {
    if (!validar()) return;
    const cliente = obtenerCliente();
    const p = cliente.crearProcedimiento({ claveNumero: clave!, direccion, descripcion, ubicacion: punto!, telefono, clasificacion: planilla }, usuario);
    if (corrigioPunto.current) recordarDireccion(direccion, punto!);
    let texto = `${p.folio} creado; queda en la cola sin despachar`;
    if (despachar && elegidas.length) {
      try {
        cliente.agregarUnidades(p.id, elegidas.map((u) => u.id), usuario);
        texto = elegidas.length === 1 ? `${p.folio} despachado a ${destino!.nombre} (${destino!.patrullero})` : `${p.folio} despachado a ${elegidas.length} unidades: ${elegidas.map((u) => u.nombre).join(", ")}`;
      } catch (e) {
        texto = `${p.folio} creado. ${e instanceof Error ? e.message : ""}`;
      }
    }
    avisar(texto);
    onCreado(p.id);
  }

  function sumarLlamada(id: string) {
    const otro = procedimientos.find((x) => x.id === id);
    try {
      obtenerCliente().agregarLlamada(id, { telefono, descripcion }, usuario);
      avisar(`Llamada sumada a ${otro?.folio ?? "el procedimiento"}: no se creó uno nuevo`);
      onCreado(id);
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No se pudo sumar la llamada");
    }
  }

  return (
    <Modal
      ancho
      titulo="Nuevo procedimiento"
      subtitulo="Clave, dirección y descripción. El punto, la unidad vecinal y el móvil los completa el sistema."
      onCerrar={onCerrar}
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante={puedeDespachar ? "secundario" : "primario"} onClick={() => crear(false)}>
            {puedeDespachar ? "Crear sin despachar" : "Crear"}
          </Boton>
          {puedeDespachar && (
            <Boton variante="primario" icono="enviar" onClick={() => crear(true)} disabled={!destino} title={destino ? "" : punto ? "Elige al menos una unidad libre" : "Elige la dirección sugerida o marca el punto en el mapa"}>
              Crear y despachar{elegidas.length === 1 ? ` a ${destino!.nombre}` : elegidas.length > 1 ? ` (${elegidas.length} unidades)` : ""}
            </Boton>
          )}
        </>
      }
    >
      <form
        className="nuevo"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          crear(puedeDespachar);
        }}
      >
        <div className="nuevo__datos">
          <BuscadorClave valor={clave} onElegir={setClave} error={errores.clave} />
          <Campo etiqueta="Teléfono del que llama" htmlFor="telefono" ayuda="Opcional. Avisa si este número ya llamó antes.">
            <input id="telefono" className="ui-entrada" type="tel" inputMode="tel" autoComplete="off" placeholder="Ej.: 9 1234 5678" value={telefono} maxLength={16} onChange={(e) => setTelefono(e.target.value.replace(/[^\d +]/g, ""))} />
          </Campo>
          <Campo etiqueta="Dirección" htmlFor="direccion" error={errores.direccion} ayuda="Escribe calle y número o una esquina y elige la sugerencia: el punto se marca solo. También puedes hacer clic en el mapa.">
            <EntradaDireccion
              id="direccion"
              grande
              buscador={conGoogle ? buscarConGoogle : undefined}
              marca={conGoogle ? "Google Maps" : undefined}
              valor={direccion}
              error={!!errores.direccion}
              onCambio={(t) => {
                direccionPropuesta.current = false;
                setDireccion(t);
              }}
              onElegir={(s) => {
                origenPunto.current = "direccion";
                direccionPropuesta.current = false;
                corrigioPunto.current = false;
                setAproximado(!!s.aproximado);
                setPunto(s.punto);
                setEnfoque({ ...s.punto });
                setErrores((e) => ({ ...e, punto: "", direccion: "" }));
              }}
            />
          </Campo>
          {punto && <Antecedentes punto={punto} direccion={direccion} clave={clave} telefono={telefono} onSumarLlamada={sumarLlamada} />}
          <Campo etiqueta="Descripción" htmlFor="descripcion" ayuda="Qué pasa, en pocas palabras. Evita datos personales que no sean necesarios.">
            <textarea id="descripcion" className="ui-entrada" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={500} />
          </Campo>
          <details className="planilla-desplegable">
            <summary>
              Datos de la planilla <span className="pequeno texto-3">· tipo de ingreso, tipo de procedimiento, lugar y vecino ({camposCompletos(planilla).llenos} de {camposCompletos(planilla).total})</span>
            </summary>
            <CamposPlanilla
              id="np"
              valor={planilla}
              conVecino
              onCambio={(c) => {
                if (c.tipoProcedimiento !== planilla.tipoProcedimiento) tipoTocado.current = true;
                setPlanilla(c);
              }}
            />
          </details>
          {puedeDespachar && (
            <section className="asignacion" aria-label="Unidades que van">
              <span className="ui-campo__etiqueta">Unidades que van</span>
              {!punto ? (
                <span className="ui-campo__ayuda">Elige una dirección sugerida o marca el punto en el mapa: el sistema propone el móvil libre más cercano. Puedes sumar más unidades.</span>
              ) : (
                <>
                  {elegidas.length ? (
                    <ul className="asignacion__elegidas">
                      {elegidas.map((u, i) => (
                        <li key={u.id}>
                          <strong>{u.nombre}</strong>
                          <span className="pequeno texto-2"> · {u.patrullero}</span>
                          <span className={`asignacion__rol ${i === 0 ? "asignacion__rol--cargo" : ""}`}>{i === 0 ? "A cargo" : "Apoyo"}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="ui-campo__error">{disponibles.length ? "Ninguna unidad elegida: se creará sin despachar." : "No hay unidades libres en turno. Se creará sin despachar."}</span>
                  )}
                  <div className="asignacion__pie">
                    <span className="pequeno texto-3">{seleccionTocada.current ? "Elegidas por el operador" : "Propuesta: el móvil libre más cercano"}</span>
                    <button type="button" className="enlace-boton" aria-expanded={verLista} onClick={() => setVerLista((v) => !v)}>
                      {verLista ? "Ocultar lista" : "Cambiar o sumar unidades"}
                    </button>
                  </div>
                  {verLista && (
                    <SelectorUnidades
                      punto={punto}
                      moviles={moviles}
                      personal={personal}
                      procedimientos={procedimientos}
                      seleccion={elegidas.map((u) => u.id)}
                      onCambio={(ids) => {
                        seleccionTocada.current = true;
                        setSeleccion(ids);
                      }}
                    />
                  )}
                </>
              )}
            </section>
          )}
          <details className="ayudas">
            <summary>Ayudas para ubicar (opcional): unidad vecinal o recinto</summary>
            <div className="ayudas__cuerpo">
          <Campo etiqueta="Unidad vecinal" htmlFor="uv" ayuda="Acerca el mapa; después marca el punto exacto con un clic.">
            <select
              id="uv"
              className="ui-entrada"
              defaultValue=""
              onChange={(e) => {
                const c = centroideUV(Number(e.target.value));
                if (c) setEnfoque(c);
              }}
            >
              <option value="" disabled>
                Elegir…
              </option>
              {UNIDADES_VECINALES.features.map((f) => (
                <option key={f.properties.uv} value={f.properties.uv}>
                  {f.properties.nombre} · {f.properties.barrio}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Recinto (GAMA o asistencial)" htmlFor="recinto" ayuda={avisoRecinto || "Pone el punto y la dirección del recinto."}>
            <select
              id="recinto"
              className="ui-entrada"
              defaultValue=""
              onChange={(e) => {
                const r = puntos.find((x) => x.id === e.target.value);
                if (!r) return;
                setDireccion(`${r.codigo ? `${r.codigo} · ` : ""}${r.nombre} (${r.direccion})`);
                if (r.ubicacion) {
                  origenPunto.current = "direccion";
                  setPunto({ ...r.ubicacion });
                  setEnfoque({ ...r.ubicacion });
                  setAvisoRecinto("");
                } else {
                  // Intenta ubicarlo por su esquina y lo deja guardado para la próxima vez.
                  setAvisoRecinto("Buscando la esquina del recinto…");
                  const esq = partirEsquina(r.direccion);
                  void (esq ? buscarEsquina(esq[0], esq[1]) : Promise.resolve(null))
                    .catch(() => null)
                    .then((s) => {
                      if (s) {
                        ubicarPunto(r.id, s.punto);
                        r.ubicacion = s.punto;
                        origenPunto.current = "direccion";
                        setPunto({ ...s.punto });
                        setEnfoque({ ...s.punto });
                        setAvisoRecinto("Ubicado por su esquina. Revisa el punto y arrástralo si hace falta.");
                      } else setAvisoRecinto("No encontré la esquina: marca el punto a mano. Un supervisor puede ubicarlo en Georreferenciado.");
                    });
                }
              }}
            >
              <option value="" disabled>
                Elegir recinto…
              </option>
              {puntos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.codigo ? `${r.codigo} · ` : ""}
                  {r.nombre}
                  {r.ubicacion ? "" : " (sin ubicar)"}
                </option>
              ))}
            </select>
          </Campo>
            </div>
          </details>
          <button type="submit" hidden />
        </div>
        <div className="nuevo__mapa">
          {google !== "activo" && (
            <p className="nuevo__google" role="status">
              {google === "no_configurado"
                ? "Mapa propio de la plataforma. Google Maps se activa al configurar su clave."
                : `Google Maps no cargó (${motivoGoogle}). Se usa el mapa propio para no detener la operación.`}
            </p>
          )}
          <div className={`nuevo__lienzo ${errores.punto ? "nuevo__lienzo--error" : ""}`}>
            {conGoogle ? (
              <MapaGoogle
                marcador={punto}
                onMarcar={marcarEnMapa}
                enfocar={enfoque}
                onFallo={(m) => {
                  setMotivoGoogle(m);
                  setGoogle("fallo");
                }}
              />
            ) : (
            <Mapa
              compacto
              moviles={moviles}
              marcador={punto}
              onMoverMarcador={marcarEnMapa}
              onClicMapa={marcarEnMapa}
              onCalle={(c) => {
                setCalle(c);
                if (c && (!direccion.trim() || direccionPropuesta.current)) {
                  setDireccion(`${c} (completar número)`);
                  direccionPropuesta.current = true;
                }
              }}
              enfocar={enfoque}
              etiquetas={{ barrios: true }}
              puntosInteres={puntos}
              puntosFijos={fijos}
              conSatelite
              capas={{ procedimientos: false, recorridos: false }}
            />
            )}
          </div>
          {aproximado && punto && (
            <p className="nuevo__aproximado" role="status">
              Punto estimado: arrastra el marcador hasta la casa exacta. El sistema recordará esta dirección.
            </p>
          )}
          <p className={errores.punto ? "ui-campo__error" : "pequeno texto-2"}>
            {errores.punto
              ? errores.punto
              : punto
                ? `Punto: ${calle ? `cerca de ${calle} · ` : ""}${uv ? `${uv.nombre} · ${uv.barrio}` : "fuera de la comuna"} · ${punto.lat.toFixed(5)}, ${punto.lng.toFixed(5)} · arrastra el marcador para corregir`
                : "Haz clic en el mapa para fijar el punto exacto."}
          </p>
          {punto && (
            <a className="nuevo__enlace-google" href={enlaceGoogleMaps(punto)} target="_blank" rel="noopener noreferrer">
              Abrir este punto en Google Maps ↗
            </a>
          )}
          {historial && (
            <div className={`historial ${historial.n >= 5 ? "historial--alto" : ""}`}>
              <strong>{historial.n === 0 ? "Sin procedimientos cerca en los últimos 30 días" : `${historial.n} procedimientos a menos de ${historial.metros} m en los últimos ${historial.dias} días`}</strong>
              {historial.n > 0 && <span className="pequeno texto-2">Lo más frecuente: {historial.claves.map((c) => `${obtenerClave(c.numero)?.nombre.toLowerCase()} (${c.n})`).join(", ")}</span>}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
