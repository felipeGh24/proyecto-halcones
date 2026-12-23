import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import {
  MEDIOS,
  nombreDerivacion,
  duracion,
  ESTADOS,
  fechaHora,
  infoDeClave,
  numero,
  obtenerClave,
  obtenerCliente,
  puede,
  tiemposDe,
  TURNOS,
  turnoDe,
  useDatos,
  type Mensaje,
  type Procedimiento,
  type Usuario,
} from "@plataforma/datos";
import { Boton, EnlacesModulos, Insignia, LogoHalcones, Semaforo, Tarjeta, useSesion, useUsuario, Vacio } from "@plataforma/ui";
import { MarcoAnalisis } from "./MarcoAnalisis";

const MAX_RESULTADOS = 60;

/** Quita tildes y pasa a minúsculas, para buscar «riña» escribiendo «rina». */
const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function textoBuscable(p: Procedimiento, conDatos: boolean): string {
  const clave = obtenerClave(p.claveNumero);
  const partes = [
    p.folio,
    `clave ${p.claveNumero}`,
    clave?.nombre ?? "",
    p.barrio ?? "",
    p.unidadVecinal ? `uv ${p.unidadVecinal}` : "",
    ...(p.unidades ?? []).map((u) => u.nombre),
  ];
  if (conDatos) partes.push(p.direccion, p.descripcion, p.resultado ?? "", ...(p.unidades ?? []).map((u) => u.patrullero));
  return normal(partes.join(" · "));
}

/**
 * Buscar un procedimiento en particular y descargar su ficha (PDF).
 * Jefatura ve la ficha completa; el analista, sin dirección, relato ni nombres (no tiene «ver_datos_personales»).
 */
export function Buscar() {
  const usuario = useUsuario();
  const { procedimientos, mensajes } = useDatos();
  const conDatos = puede(usuario.rol, "ver_datos_personales");
  const [texto, setTexto] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  // «?folio=P-…» (desde la Central o el Mapa en vivo): busca y abre esa ficha.
  const ruta = useLocation();
  useEffect(() => {
    const folio = new URLSearchParams(ruta.search).get("folio");
    const p = folio ? procedimientos.find((x) => x.folio === folio) : undefined;
    if (folio) setTexto(folio);
    if (p) setElegidoId(p.id);
    // Solo al llegar con el enlace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta.search]);

  const resultados = useMemo(() => {
    const q = normal(texto.trim());
    const d = desde ? new Date(`${desde}T00:00:00`).getTime() : -Infinity;
    const h = hasta ? new Date(`${hasta}T23:59:59`).getTime() : Infinity;
    return procedimientos
      .filter((p) => {
        const t = new Date(p.creadoEn).getTime();
        if (t < d || t > h) return false;
        if (!q) return true;
        // «67» o «clave 67» busca por número de clave; «P-2026-…» por folio.
        if (/^\d{1,2}$/.test(q)) return p.claveNumero === Number(q);
        return q.split(/\s+/).every((palabra) => textoBuscable(p, conDatos).includes(palabra));
      })
      .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  }, [procedimientos, texto, desde, hasta, conDatos]);

  const elegido = procedimientos.find((p) => p.id === elegidoId) ?? null;
  const chat = elegido ? mensajes.filter((m) => m.procedimientoId === elegido.id).sort((a, b) => a.en.localeCompare(b.en)) : [];

  return (
    <MarcoAnalisis titulo="Buscar procedimiento" subtitulo="Encuentra un procedimiento y descarga su ficha completa en PDF">
      <div className="buscar">
        <div className="buscar__lista">
          <div className="ui-tarjeta buscar__filtros" role="search">
            <label className="ui-campo">
              <span className="ui-campo__etiqueta">Folio, clave, sector o unidad{conDatos ? ", dirección o patrullero" : ""}</span>
              <input
                className="ui-entrada"
                type="search"
                placeholder={conDatos ? "Ej.: P-2026-000123 · 67 · robo · Independencia · Móvil 04" : "Ej.: P-2026-000123 · 67 · robo · UV 12 · Móvil 04"}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                aria-label="Buscar procedimiento"
              />
            </label>
            <div className="buscar__fechas">
              <label className="ui-campo">
                <span className="ui-campo__etiqueta">Desde</span>
                <input className="ui-entrada" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
              </label>
              <label className="ui-campo">
                <span className="ui-campo__etiqueta">Hasta</span>
                <input className="ui-entrada" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
              </label>
            </div>
            <p className="pequeno texto-3">
              {numero(resultados.length)} {resultados.length === 1 ? "procedimiento" : "procedimientos"}
              {resultados.length > MAX_RESULTADOS ? ` · se muestran los ${MAX_RESULTADOS} más recientes` : ""}
            </p>
          </div>
          <ul className="buscar__resultados ui-tarjeta" aria-label="Resultados">
            {resultados.length === 0 && (
              <li className="buscar__vacio">Sin resultados. Prueba con otro folio, número de clave o rango de fechas.</li>
            )}
            {resultados.slice(0, MAX_RESULTADOS).map((p) => (
              <li key={p.id}>
                <button type="button" className={`buscar__fila${p.id === elegidoId ? " buscar__fila--activa" : ""}`} onClick={() => setElegidoId(p.id)}>
                  <Semaforo claveNumero={p.claveNumero} />
                  <span className="buscar__fila-texto">
                    <b>
                      {p.claveNumero} · {obtenerClave(p.claveNumero)?.nombre ?? "Clave"}
                    </b>
                    <span>
                      {p.folio} · {fechaHora(p.creadoEn)}
                    </span>
                    <span className="texto-3">{conDatos ? p.direccion : [p.unidadVecinal ? `UV ${p.unidadVecinal}` : null, p.barrio].filter(Boolean).join(" · ") || "Sin sector"}</span>
                  </span>
                  <Insignia tono={ESTADOS[p.estado].activo ? "info" : "neutro"}>{ESTADOS[p.estado].corta}</Insignia>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="buscar__detalle">
          {elegido ? (
            <DetalleConDescarga proc={elegido} chat={chat} conDatos={conDatos} usuario={usuario} />
          ) : (
            <Tarjeta>
              <Vacio icono="buscar" titulo="Elige un procedimiento de la lista">
                Verás la ficha completa: tiempos, unidades, bitácora y mensajes. Desde ahí la descargas en PDF.
              </Vacio>
            </Tarjeta>
          )}
        </div>
      </div>
    </MarcoAnalisis>
  );
}

function DetalleConDescarga({ proc, chat, conDatos, usuario }: { proc: Procedimiento; chat: Mensaje[]; conDatos: boolean; usuario: Usuario }) {
  const { sesion } = useSesion();
  const demo = sesion?.modo === "demo";
  const [imprimiendo, setImprimiendo] = useState(false);

  useEffect(() => {
    if (!imprimiendo) return;
    const tituloAntes = document.title;
    // El título pasa a ser el nombre sugerido del PDF.
    document.title = `Procedimiento ${proc.folio}`;
    document.body.classList.add("imprimir-ficha");
    const fin = () => {
      document.body.classList.remove("imprimir-ficha");
      document.title = tituloAntes;
      setImprimiendo(false);
    };
    window.addEventListener("afterprint", fin, { once: true });
    const t = window.setTimeout(() => window.print(), 50);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", fin);
      document.body.classList.remove("imprimir-ficha");
      document.title = tituloAntes;
    };
  }, [imprimiendo, proc.folio]);

  const descargar = () => {
    obtenerCliente().registrarDescarga(usuario, proc);
    setImprimiendo(true);
  };

  return (
    <>
      <Tarjeta
        titulo={`Ficha ${proc.folio}`}
        subtitulo={conDatos ? "Ficha completa. Trátala como información reservada." : "Sin datos personales: sin dirección, relato ni nombres."}
        acciones={
          <Boton variante="primario" icono="descargar" onClick={descargar}>
            Descargar PDF
          </Boton>
        }
      >
        <FichaProcedimiento proc={proc} chat={chat} conDatos={conDatos} />
        <div style={{ marginTop: 12 }}>
          <EnlacesModulos proc={proc} />
        </div>
        <p className="pequeno texto-3" style={{ marginTop: 12 }}>
          Al descargar se abre la ventana de impresión: elige «Guardar como PDF». Cada descarga queda registrada con tu nombre.
        </p>
      </Tarjeta>
      {imprimiendo &&
        createPortal(
          <div id="ficha-impresion" className="ficha-impresion">
            <header className="ficha-impresion__cabecera">
              <LogoHalcones alto={40} conTexto />
              <div>
                <b>Municipalidad de Conchalí · Seguridad Pública</b>
                <span>Ficha de procedimiento {proc.folio}</span>
              </div>
            </header>
            {demo && <p className="ficha-impresion__demo">DOCUMENTO DE DEMOSTRACIÓN · DATOS FICTICIOS</p>}
            <FichaProcedimiento proc={proc} chat={chat} conDatos={conDatos} />
            <footer className="ficha-impresion__pie">
              Descargado por {usuario.nombre} el {fechaHora(new Date().toISOString())}. {conDatos ? "Documento reservado: contiene datos personales." : "Versión sin datos personales."}
            </footer>
          </div>,
          document.body,
        )}
    </>
  );
}

function FichaProcedimiento({ proc, chat, conDatos }: { proc: Procedimiento; chat: Mensaje[]; conDatos: boolean }) {
  const { moviles } = useDatos();
  const info = infoDeClave(proc.claveNumero);
  const t = tiemposDe(proc);
  // Procedimientos antiguos guardan solo el móvil a cargo (movilId), sin la lista de unidades.
  const movilACargo = proc.movilId ? moviles.find((m) => m.id === proc.movilId) : undefined;
  const unidades =
    proc.unidades && proc.unidades.length > 0
      ? proc.unidades
      : proc.movilId
        ? [{ id: proc.movilId, nombre: movilACargo?.nombre ?? proc.movilId, patrullero: "—", aCargo: true, asignadoEn: proc.eventos.find((e) => e.estado === "asignado")?.en ?? proc.creadoEn, estado: undefined }]
        : [];
  const meta = t.dentroDeMeta == null ? "Sin meta" : t.dentroDeMeta ? "Dentro de meta" : "Fuera de meta";
  const filas: [string, string][] = [
    ["Clave", `${proc.claveNumero} · ${obtenerClave(proc.claveNumero)?.nombre ?? "—"}`],
    ["Prioridad", `${info.etiqueta} (${info.respuesta.toLowerCase()})`],
    ["Estado", ESTADOS[proc.estado].etiqueta],
    ["Recepción", fechaHora(proc.creadoEn)],
    ["Turno de Central", TURNOS[turnoDe(proc.creadoEn)].etiqueta],
    ["Origen", proc.origen === "terreno" ? "Iniciado en terreno por un patrullero" : proc.origen === "planilla" ? "Traído de la Planilla central" : "Creado por la Central"],
    ["Sector", [proc.unidadVecinal ? `UV ${proc.unidadVecinal}` : null, proc.barrio].filter(Boolean).join(" · ") || "—"],
  ];
  if (conDatos) filas.push(["Dirección", proc.direccion || "—"]);
  if (proc.apoyoDe) filas.push(["Solicitud de apoyo", `Pedido por ${proc.apoyoDe.unidad}${conDatos ? ` (${proc.apoyoDe.patrullero})` : ""}`]);

  return (
    <div className="ficha">
      <dl className="ficha__datos">
        {filas.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <h3 className="ficha__titulo">Tiempos</h3>
      <dl className="ficha__tiempos">
        <div>
          <dt>Despacho</dt>
          <dd>{duracion(t.despacho)}</dd>
        </div>
        <div>
          <dt>Llegada</dt>
          <dd>{duracion(t.llegada)}</dd>
        </div>
        <div>
          <dt>Respuesta total</dt>
          <dd>{duracion(t.respuesta)}</dd>
        </div>
        <div>
          <dt>En el lugar</dt>
          <dd>{duracion(t.enLugar)}</dd>
        </div>
        <div>
          <dt>Meta</dt>
          <dd>{meta}</dd>
        </div>
      </dl>

      {conDatos && (proc.descripcion || proc.resultado) && (
        <>
          <h3 className="ficha__titulo">Relato</h3>
          {proc.descripcion && <p className="ficha__texto">{proc.descripcion}</p>}
          {proc.resultado && (
            <p className="ficha__texto">
              <b>Resultado:</b> {proc.resultado}
            </p>
          )}
        </>
      )}

      <h3 className="ficha__titulo">Unidades</h3>
      {unidades.length === 0 ? (
        <p className="ficha__texto texto-3">Sin unidades asignadas.</p>
      ) : (
        <table className="ficha__tabla">
          <thead>
            <tr>
              <th>Unidad</th>
              {conDatos && <th>Patrullero</th>}
              <th>Rol</th>
              <th>Asignada</th>
              <th>Estado final</th>
            </tr>
          </thead>
          <tbody>
            {unidades.map((u) => (
              <tr key={u.id}>
                <td>{u.nombre}</td>
                {conDatos && <td>{u.patrullero}</td>}
                <td>{u.aCargo ? "A cargo" : "Apoyo"}</td>
                <td>{fechaHora(u.asignadoEn)}</td>
                <td>{u.estado ? { asignado: "Asignada", en_camino: "En camino", en_el_lugar: "En el lugar", liberado: "Liberada" }[u.estado] : ESTADOS[proc.estado].etiqueta}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {(proc.derivaciones?.length ?? 0) > 0 && (
        <>
          <h3 className="ficha__titulo">Derivaciones</h3>
          <table className="ficha__tabla">
            <thead>
              <tr>
                <th>Institución</th>
                <th>Hora</th>
                <th>Medio</th>
                <th>Referencia</th>
                {conDatos && <th>Por</th>}
              </tr>
            </thead>
            <tbody>
              {proc.derivaciones!.map((d, i) => (
                <tr key={i}>
                  <td>{nombreDerivacion(d)}</td>
                  <td>{fechaHora(d.en)}</td>
                  <td>{MEDIOS[d.medio]}</td>
                  <td>{[d.referencia, d.nota].filter(Boolean).join(" · ") || "—"}</td>
                  {conDatos && <td>{d.porNombre}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {(proc.llamadasExtra?.length ?? 0) > 0 && <p className="ficha__texto">Llamadas por este hecho: {(proc.llamadasExtra?.length ?? 0) + 1}.</p>}

      <h3 className="ficha__titulo">Bitácora</h3>
      <table className="ficha__tabla">
        <thead>
          <tr>
            <th>Hora</th>
            <th>Estado</th>
            {conDatos && <th>Por</th>}
            <th>Nota</th>
          </tr>
        </thead>
        <tbody>
          {proc.eventos.map((e, i) => (
            <tr key={i}>
              <td>{fechaHora(e.en)}</td>
              <td>{ESTADOS[e.estado].etiqueta}</td>
              {conDatos && <td>{e.porNombre}</td>}
              <td>{e.nota ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {conDatos && chat.length > 0 && (
        <>
          <h3 className="ficha__titulo">Mensajes con la Central</h3>
          <ul className="ficha__chat">
            {chat.map((m) => (
              <li key={m.id}>
                <span className="texto-3">{fechaHora(m.en)}</span> <b>{m.deCentral ? "Central" : m.deNombre}:</b> {m.texto}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
