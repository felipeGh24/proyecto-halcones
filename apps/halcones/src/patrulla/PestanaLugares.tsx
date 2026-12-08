import { useMemo, useState } from "react";
import { distanciaMetros, normalizarTexto, type Punto } from "@plataforma/datos";
import { useLugares, MAPA_GOOGLE_URL } from "@plataforma/mapa";
import { Icono } from "@plataforma/ui";

/**
 * Lugares para el patrullero: cuando la Central o el jefe dicen «ándate a GAMA 13» o a un punto estático,
 * lo busca aquí y lo abre en Google Maps (o Waze) con la ruta. Si ya conoce el lugar, no necesita usarlo.
 */

type Grupo = "gama" | "estatico" | "salud" | "policia" | "bomberos" | "metro" | "otro";

interface Lugar {
  id: string;
  grupo: Grupo;
  /** Nombre visible: siempre empieza con «GAMA 13» para los recintos municipales. */
  titulo: string;
  detalle: string;
  punto: Punto | null;
  aproximado: boolean;
  orden: number;
  buscar: string;
}

const FILTROS: { id: Grupo | "todos"; texto: string }[] = [
  { id: "todos", texto: "Todos" },
  { id: "gama", texto: "GAMA" },
  { id: "estatico", texto: "Puntos estáticos" },
  { id: "salud", texto: "SAPU / SAR" },
  { id: "policia", texto: "Carabineros" },
  { id: "bomberos", texto: "Bomberos" },
  { id: "metro", texto: "Metro" },
];

const ETIQUETA: Record<Grupo, string> = { gama: "GAMA", estatico: "Punto estático", salud: "Salud", policia: "Carabineros", bomberos: "Bomberos", metro: "Metro", otro: "Lugar" };

export const enlaceRutaGoogle = (p: Punto) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`;
export const enlaceRutaWaze = (p: Punto) => `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`;

function textoDistancia(m: number) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
}

export function PestanaLugares({ desde }: { desde: Punto | null }) {
  const { puntos, fijos } = useLugares();
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<Grupo | "todos">("todos");

  const lugares = useMemo<Lugar[]>(() => {
    const l: Lugar[] = [];
    for (const f of fijos.filter((x) => x.activo)) {
      l.push({ id: f.id, grupo: "estatico", titulo: `Punto estático · ${f.nombre}`, detalle: f.direccion, punto: f.ubicacion, aproximado: !!f.estimado, orden: 1, buscar: `punto estatico pf pe ${f.nombre} ${f.direccion}` });
    }
    for (const p of puntos) {
      const grupo: Grupo =
        p.grupo === "recintos_municipales" ? "gama" : p.tipo === "salud" ? "salud" : p.tipo === "policia" ? "policia" : p.tipo === "bomberos" ? "bomberos" : p.tipo === "metro" ? "metro" : "otro";
      const n = p.codigo?.match(/\d+/)?.[0];
      const titulo = grupo === "gama" ? `GAMA ${n ?? ""} · ${p.nombre}`.replace("GAMA  ·", "GAMA ·") : p.nombre;
      l.push({
        id: p.id,
        grupo,
        titulo,
        detalle: p.direccion,
        punto: p.ubicacion,
        aproximado: !!p.estimado,
        orden: grupo === "gama" ? 0 : 2,
        // «g13», «gama13», «gama 13» encuentran lo mismo.
        buscar: `${p.codigo ?? ""} ${n ? `g${n} gama${n} gama ${n}` : ""} ${p.nombre} ${p.corto ?? ""} ${p.direccion} ${ETIQUETA[grupo]}`,
      });
    }
    return l;
  }, [puntos, fijos]);

  const lista = useMemo(() => {
    const q = normalizarTexto(texto).replace(/\s+/g, " ").trim();
    const numero = q.match(/^(?:gama\s*|g\s*)?(\d{1,2})$/)?.[1];
    return lugares
      .filter((x) => filtro === "todos" || x.grupo === filtro)
      .filter((x) => {
        if (!q) return true;
        // «13» o «gama 13» va directo a la GAMA 13.
        if (numero) return x.grupo === "gama" && new RegExp(`\\bgama ${numero}\\b`).test(normalizarTexto(x.buscar));
        return q.split(" ").every((p) => normalizarTexto(x.buscar).includes(p));
      })
      .map((x) => ({ ...x, metros: desde && x.punto ? distanciaMetros(desde, x.punto) : null }))
      .sort((a, b) => a.orden - b.orden || (a.grupo === "gama" && b.grupo === "gama" ? numeroGama(a.titulo) - numeroGama(b.titulo) : (a.metros ?? 1e9) - (b.metros ?? 1e9)));
  }, [lugares, texto, filtro, desde]);

  return (
    <div className="lugares-p">
      <h1 className="pestana__titulo">Lugares</h1>
      <a className="mapa-google-enlace" href={MAPA_GOOGLE_URL} target="_blank" rel="noreferrer noopener">
        <Icono nombre="mapa" tamano={18} />
        Mapa HALCONES en Google (unidades vecinales)
      </a>
      <label className="lugares-p__buscar">
        <Icono nombre="buscar" tamano={20} />
        <input
          type="search"
          inputMode="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="GAMA 13, Metro, SAPU, comisaría…"
          aria-label="Buscar lugar"
          enterKeyHint="search"
        />
      </label>
      <div className="lugares-p__filtros" role="group" aria-label="Tipo de lugar">
        {FILTROS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filtro === f.id} className="lugares-p__filtro" onClick={() => setFiltro(f.id)}>
            {f.texto}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="texto-2">No encontré «{texto}». Prueba con el número de la GAMA o el nombre del lugar.</p>
      ) : (
        <ul className="lugares-p__lista">
          {lista.map((x) => (
            <li key={x.id} className={`lugar-p lugar-p--${x.grupo}`}>
              <div className="lugar-p__texto">
                <span className="lugar-p__tipo">{ETIQUETA[x.grupo]}</span>
                <strong>{x.titulo}</strong>
                <span className="pequeno texto-2">
                  {x.detalle}
                  {x.metros != null ? ` · a ${textoDistancia(x.metros)}` : ""}
                </span>
                {x.aproximado && <span className="pequeno lugar-p__aprox">Ubicación aproximada: confírmala al llegar</span>}
              </div>
              {x.punto ? (
                <div className="lugar-p__ir">
                  <a className="ui-boton ui-boton--primario" href={enlaceRutaGoogle(x.punto)} target="_blank" rel="noreferrer noopener" aria-label={`Ver ${x.titulo} en Google Maps`}>
                    <Icono nombre="navegar" tamano={18} /> Google Maps
                  </a>
                  <a className="ui-boton ui-boton--secundario" href={enlaceRutaWaze(x.punto)} target="_blank" rel="noreferrer noopener" aria-label={`Ir a ${x.titulo} con Waze`}>
                    Waze
                  </a>
                </div>
              ) : (
                <span className="pequeno texto-3">Sin ubicación todavía</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function numeroGama(t: string) {
  return Number(t.match(/GAMA (\d+)/)?.[1] ?? 999);
}
