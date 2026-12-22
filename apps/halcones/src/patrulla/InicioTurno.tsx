import { Link } from "react-router-dom";
import { pedirPermisoNotificaciones } from "./AvisoDespacho";
import { useState, useMemo } from "react";
import { centroideUV, checklistInicial, guardarUltimoTurno, leerUltimoTurno, COMBUSTIBLE, guardarPpu, leerPpu, novedadesChecklist, compararMoviles, leerPuntosFijos, leerPuntosInteres, obtenerCliente, UNIDADES_VECINALES, useDatos, type Modalidad, puedeIniciarComo, rolesDe } from "@plataforma/datos";
import { FormularioChecklist } from "./ChecklistMovil";
import { pedirUbicacion } from "./ubicacionEnVivo";
import { InstalarApp } from "./InstalarApp";
import type { EstadoUbicacionEnVivo, Punto } from "@plataforma/datos";
import { avisar, Boton, Campo, Insignia, Segmentos, SelectorAdjuntos, useUsuario, LogoHalcones, FOTO_MODULO, BotonTema } from "@plataforma/ui";
import type { Adjunto } from "@plataforma/datos";


/**
 * Inicio de turno del patrullero.
 * - En móvil: elige el móvil en que sale, su nombre, acompañante y checklist. El móvil queda «Libre» para despacho.
 * - En punto fijo: elige el recinto (por ejemplo un GAMA) o una unidad vecinal.
 * - A pie: elige el sector (unidad vecinal).
 */
export function InicioTurno() {
  const usuario = useUsuario();
  const { moviles, historialTurnos } = useDatos();
  // Lo del último turno de esta persona en este celular, para no escribirlo de nuevo.
  const [ultimo] = useState(() => leerUltimoTurno(usuario.id));
  const [recintos] = useState(() => leerPuntosInteres().filter((p) => p.ubicacion && p.grupo === "recintos_municipales"));
  const [gps, setGps] = useState<{ estado: EstadoUbicacionEnVivo | "pidiendo"; punto?: Punto; precision?: number } | null>(null);
  const [fijos] = useState(() => leerPuntosFijos().filter((p) => p.activo && p.ubicacion));
  const [modalidad, setModalidad] = useState<Modalidad>(ultimo?.modalidad ?? "movil");
  const [movilId, setMovilId] = useState(() => (ultimo?.movilId && moviles.some((m) => m.id === ultimo.movilId && !m.turno && m.estado !== "fuera_de_servicio") ? ultimo.movilId : ""));
  const [nombre, setNombre] = useState(ultimo?.nombre || usuario.nombre);
  const [acompanante, setAcompanante] = useState(ultimo?.acompanante ?? "");
  const [km, setKm] = useState("");
  const [combustible, setCombustible] = useState("FULL");
  const [checklist, setChecklist] = useState(checklistInicial);
  const [verChecklist, setVerChecklist] = useState(false);
  const novedadesMovil = novedadesChecklist(checklist);
  const [ppu, setPpu] = useState(() => (movilId ? leerPpu(movilId) : ""));
  const [lugar, setLugar] = useState(ultimo?.lugar ?? "");
  const [halcon, setHalcon] = useState(ultimo?.halcon ?? "");
  // Último kilometraje registrado de ese móvil (cierre del turno anterior): sirve de referencia y para detectar errores.
  const movilElegido = moviles.find((m) => m.id === movilId);
  const kmAnterior = useMemo(() => {
    if (!movilElegido) return null;
    const t = historialTurnos.find((x) => x.unidad === movilElegido.nombre && x.kmFinal != null);
    return t?.kmFinal ?? null;
  }, [historialTurnos, movilElegido]);
  const kmRaro = km !== "" && kmAnterior != null && (Number(km) < kmAnterior || Number(km) - kmAnterior > 2000);
  const [generales, setGenerales] = useState<Adjunto[]>([]);
  const [error, setError] = useState("");
  const conMovil = modalidad === "movil";
  const faltan = [
    nombre.trim().length < 3 && "tu nombre",
    conMovil && !movilId && "el móvil",
    conMovil && !/^\d+$/.test(km) && "el kilometraje inicial (solo números)",
    !conMovil && !lugar && "el lugar",
  ].filter(Boolean) as string[];
  const listo = faltan.length === 0;
  // Orden de la flota: Móvil 01 a 17, Alpha y RAM (los ocupados quedan en su lugar, deshabilitados).
  const ordenados = [...moviles].sort(compararMoviles);

  async function permitirUbicacion() {
    setGps({ estado: "pidiendo" });
    const r = await pedirUbicacion();
    setGps(r);
    return r;
  }

  async function iniciar() {
    setError("");
    // Para que los avisos de despacho lleguen aunque el celular tenga la app en segundo plano.
    pedirPermisoNotificaciones();
    // Si no pasó por el paso de ubicación, se pide ahora (no bloquea: se puede iniciar sin GPS).
    const ubic = gps && gps.estado !== "pidiendo" ? gps : await permitirUbicacion();
    const enVivo = ubic.estado === "pidiendo" ? "no_disponible" : ubic.estado;
    try {
      if (conMovil) {
        obtenerCliente().iniciarTurno(
          movilId,
          {
            patrullero: nombre.trim(),
            halcon: halcon.trim(),
            acompanante: acompanante.trim(),
            kmInicial: Number(km),
            combustible,
            observaciones: novedadesChecklist(checklist),
            adjuntosGenerales: generales,
            ppu: ppu.trim().toUpperCase(),
            checklist,
            ubicacionEnVivo: enVivo,
          },
          usuario,
          ubic.punto,
        );
        if (ppu.trim()) guardarPpu(movilId, ppu);
        guardarUltimoTurno(usuario.id, { modalidad, movilId, nombre: nombre.trim(), halcon: halcon.trim(), acompanante: acompanante.trim() });
      } else {
        const fijo = fijos.find((r) => r.id === lugar);
        const recinto = recintos.find((r) => r.id === lugar);
        const uv = lugar.startsWith("uv-") ? Number(lugar.slice(3)) : null;
        const ubicacion = fijo?.ubicacion ?? recinto?.ubicacion ?? (uv ? centroideUV(uv) : null);
        if (!ubicacion) throw new Error("Elige un lugar válido.");
        obtenerCliente().iniciarTurnoPersonal(
          {
            patrullero: nombre.trim(),
            halcon: halcon.trim(),
            acompanante: acompanante.trim(),
            modalidad,
            lugar: fijo ? fijo.nombre : recinto ? `${recinto.codigo ? `${recinto.codigo} · ` : ""}${recinto.nombre}` : `UV ${String(uv).padStart(2, "0")}`,
            puntoId: fijo?.id ?? recinto?.id,
            ubicacion,
            ubicacionEnVivo: enVivo,
          },
          usuario,
        );
        guardarUltimoTurno(usuario.id, { modalidad, lugar, nombre: nombre.trim(), halcon: halcon.trim(), acompanante: acompanante.trim() });
      }
      avisar("Turno iniciado: la Central ya te ve en servicio");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo iniciar el turno");
    }
  }

  return (
    <div className="patrulla">
      <header className="patrulla__cabeza">
        <LogoHalcones alto={34} variante="azul" />
        <div className="patrulla__cabeza-texto">
          <h1 className="patrulla__titulo">Inicio de turno</h1>
          <div className="pequeno texto-3">Halcones · app del patrullero</div>
        </div>
        <span className="patrulla__cabeza-acciones">
          <BotonTema className="boton-tema--patrulla" />
          {puedeIniciarComo(rolesDe(usuario), "central") && (
            <Link to="/elegir" className="patrulla__enlace">
              Entrar como Central
            </Link>
          )}
          <Insignia tono="demo">Demo</Insignia>
        </span>
      </header>
      <main className="patrulla__cuerpo" style={{ display: "grid", gap: 16 }}>
        {error && (
          <div className="ui-alerta ui-alerta--error" role="alert">
            {error}
          </div>
        )}
        <div className="patrulla__bienvenida">
          <img className="patrulla__ilustracion patrulla__foto" src={FOTO_MODULO.patrulla} alt="" />
          <p>
            <strong>Buen turno.</strong> Elige cómo sales hoy y revisa el móvil antes de partir.
          </p>
        </div>
        {ultimo && (
          <p className="patrulla__recordado" role="status">
            Completamos con tu último turno{ultimo.movilId && movilElegido ? ` (${movilElegido.nombre}${ultimo.halcon ? ` · halcón ${ultimo.halcon}` : ""})` : ""}. Revisa y cambia lo que sea distinto hoy.
          </p>
        )}
        <section className="paso-turno" aria-labelledby="paso-1">
        <h2 className="paso-turno__titulo" id="paso-1"><span>1</span> ¿Cómo sales hoy?</h2>
        <Segmentos<Modalidad>
          etiqueta="Servicio"
          valor={modalidad}
          onCambio={(m) => {
            setModalidad(m);
            setLugar("");
          }}
          opciones={[
            { valor: "movil", texto: "En móvil" },
            { valor: "punto_fijo", texto: "Punto estático" },
            { valor: "a_pie", texto: "Otro servicio" },
          ]}
        />
        {conMovil ? (
          <Campo etiqueta="Móvil en que sales" htmlFor="movil" ayuda="Los móviles que ya tienen un patrullero en turno no se pueden elegir.">
            <select
              id="movil"
              className="ui-entrada"
              value={movilId}
              onChange={(e) => {
                setMovilId(e.target.value);
                setPpu(leerPpu(e.target.value));
              }}
            >
              <option value="">Elegir móvil…</option>
              {ordenados.map((m) => (
                <option key={m.id} value={m.id} disabled={!!m.turno || m.estado === "fuera_de_servicio"}>
                  {m.nombre}
                  {m.turno ? ` — en turno: ${m.turno.patrullero}` : m.estado === "fuera_de_servicio" ? " — fuera de servicio" : ""}
                </option>
              ))}
            </select>
          </Campo>
        ) : (
          <Campo etiqueta={modalidad === "punto_fijo" ? "Dónde está tu punto fijo" : "Sector que patrullas"} htmlFor="lugar">
            <select id="lugar" className="ui-entrada" value={lugar} onChange={(e) => setLugar(e.target.value)}>
              <option value="">Elegir…</option>
              {modalidad === "punto_fijo" && fijos.length > 0 && (
                <optgroup label="Puntos fijos">
                  {fijos.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nombre}
                      {r.direccion ? ` · ${r.direccion}` : ""}
                    </option>
                  ))}
                </optgroup>
              )}
              {modalidad === "punto_fijo" && recintos.length > 0 && (
                <optgroup label="Recintos municipales (GAMA)">
                  {recintos.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.codigo ? `${r.codigo} · ` : ""}
                      {r.nombre}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Unidades vecinales">
                {UNIDADES_VECINALES.features.map((f) => (
                  <option key={f.properties.uv} value={`uv-${f.properties.uv}`}>
                    {f.properties.nombre} · {f.properties.barrio}
                  </option>
                ))}
              </optgroup>
            </select>
          </Campo>
        )}
        </section>
        <section className="paso-turno" aria-labelledby="paso-2">
        <h2 className="paso-turno__titulo" id="paso-2"><span>2</span> Tripulación</h2>
        <Campo etiqueta="Tu nombre" htmlFor="nombre" ayuda="Así te verá la Central.">
          <input id="nombre" className="ui-entrada" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" />
        </Campo>
        <div className="dos-columnas dos-columnas--estrecha">
          <Campo etiqueta="N.º de halcón" htmlFor="halcon" ayuda="Opcional">
            <input id="halcon" className="ui-entrada" inputMode="numeric" value={halcon} onChange={(e) => setHalcon(e.target.value.slice(0, 10))} placeholder="Ej.: 12" />
          </Campo>
          <Campo etiqueta="Acompañante" htmlFor="acomp" ayuda="Opcional">
            <input id="acomp" className="ui-entrada" value={acompanante} onChange={(e) => setAcompanante(e.target.value)} />
          </Campo>
        </div>
        </section>
        {conMovil && (
          <section className="paso-turno" aria-labelledby="paso-3">
            <h2 className="paso-turno__titulo" id="paso-3"><span>3</span> Revisión del móvil</h2>
            <div className="dos-columnas">
              <Campo
                etiqueta="Kilometraje inicial"
                htmlFor="km"
                ayuda={kmRaro ? undefined : kmAnterior != null ? `Último registrado: ${kmAnterior.toLocaleString("es-CL")} km` : undefined}
                error={kmRaro ? `Revisa: el último registrado fue ${kmAnterior!.toLocaleString("es-CL")} km` : undefined}
              >
                <input id="km" className="ui-entrada" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, ""))} placeholder={kmAnterior != null ? String(kmAnterior) : "Ej.: 84250"} />
              </Campo>
              <Campo etiqueta="Combustible inicio" htmlFor="comb">
                <select id="comb" className="ui-entrada" value={combustible} onChange={(e) => setCombustible(e.target.value)}>
                  {COMBUSTIBLE.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Campo>
            </div>
            <Campo etiqueta="PPU (patente)" htmlFor="ppu" ayuda="Queda guardada para el próximo turno en este móvil.">
              <input id="ppu" className="ui-entrada" value={ppu} maxLength={10} autoCapitalize="characters" placeholder="Ej.: VXWW-84" onChange={(e) => setPpu(e.target.value.toUpperCase())} />
            </Campo>
            <div className={`revision-rapida${novedadesMovil.length ? " revision-rapida--novedad" : ""}`}>
              <span className="revision-rapida__icono" aria-hidden="true">{novedadesMovil.length ? "!" : "✓"}</span>
              <div className="revision-rapida__texto">
                <strong>{novedadesMovil.length ? `${novedadesMovil.length} ${novedadesMovil.length === 1 ? "novedad" : "novedades"} en el checklist` : "Checklist: todo en orden"}</strong>
                <span className="pequeno texto-2">{novedadesMovil.length ? novedadesMovil.slice(0, 3).join(" · ") : "Equipamiento completo, luces, sirena y radio operativos."}</span>
              </div>
              <Boton variante="secundario" aria-expanded={verChecklist} onClick={() => setVerChecklist((v) => !v)}>
                {verChecklist ? "Ocultar" : novedadesMovil.length ? "Revisar" : "Hay algo distinto"}
              </Boton>
            </div>
            {verChecklist && <FormularioChecklist valor={checklist} onCambio={setChecklist} />}
            <details className="fotos-movil">
              <summary>Fotos y videos del móvil (opcional){generales.length ? ` · ${generales.length}` : ""}</summary>
              <p className="pequeno texto-3">Por ejemplo, los cuatro costados y el tablero al salir.</p>
              <SelectorAdjuntos adjuntos={generales} onCambio={setGenerales} />
            </details>
          </section>
        )}
        <InstalarApp compacta />
        <section className={`paso-turno gps-paso gps-paso--${gps?.estado ?? "nuevo"}`} aria-labelledby="gps-titulo">
          <div className="gps-paso__cabeza">
            <span className="gps-paso__icono" aria-hidden="true" />
            <div>
              <h2 id="gps-titulo">{conMovil ? "4" : "3"} · Ubicación en tiempo real</h2>
              <p className="pequeno texto-2">La Central te verá en el mapa <strong>solo mientras dure tu turno</strong>. Al cerrarlo se deja de compartir.</p>
            </div>
          </div>
          {!gps && (
            <Boton variante="primario" bloque icono="pin" onClick={() => void permitirUbicacion()}>
              Permitir ubicación
            </Boton>
          )}
          {gps?.estado === "pidiendo" && <p className="gps-paso__estado" aria-live="polite">Esperando el permiso del celular…</p>}
          {gps?.estado === "activa" && (
            <p className="gps-paso__estado" aria-live="polite">
              <Insignia tono="ok">Ubicación activa</Insignia> {gps.precision ? `precisión ± ${gps.precision} m` : ""}
            </p>
          )}
          {gps?.estado === "denegada" && (
            <div className="gps-paso__estado" aria-live="polite">
              <Insignia tono="alerta">Permiso negado</Insignia>
              <p className="pequeno texto-2">Puedes iniciar igual, pero la Central no te verá. Para activarlo: toca el candado junto a la dirección del navegador › Ubicación › Permitir, y vuelve a intentar.</p>
              <Boton onClick={() => void permitirUbicacion()}>Volver a intentar</Boton>
            </div>
          )}
          {gps?.estado === "no_disponible" && (
            <div className="gps-paso__estado" aria-live="polite">
              <Insignia tono="neutro">GPS no disponible</Insignia>
              <p className="pequeno texto-2">Revisa que la ubicación del celular esté encendida. En esta vista de demostración puede que el navegador no la permita.</p>
              <Boton onClick={() => void permitirUbicacion()}>Volver a intentar</Boton>
            </div>
          )}
        </section>
      </main>
      <footer className="patrulla__pie">
        {!listo && (
          <p className="patrulla__falta" id="inicio-falta" aria-live="polite">
            Falta: {faltan.join(", ")}.
          </p>
        )}
        <Boton variante="primario" grande bloque disabled={!listo} onClick={() => void iniciar()} aria-describedby={listo ? undefined : "inicio-falta"}>
          Iniciar turno
        </Boton>
      </footer>
    </div>
  );
}
