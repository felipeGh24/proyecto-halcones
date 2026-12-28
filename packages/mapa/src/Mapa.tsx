import { colorCapa } from "./FiltrosMapa";
import { desplazamientos } from "./separar";
import { useEffect, useRef, useState } from "react";
import {
  Map as MapaGL,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { agregarAvenidas, agregarLugares, calleEn, LUGARES, OPACIDAD_UV_CON_BASE, primeraCapaDeTexto, primeraCapaDeVias, resolverEstilo, type TipoLugar } from "./base";
import { agregarCallesLocales, agregarSatelite, etiquetarCalles, modoCallesLocales } from "./callesLocales";
import {
  ESTADOS,
  ESTADOS_MOVIL,
  LIMITES_COMUNA,
  obtenerClave,
  semaforoDeClave,
  SEMAFOROS,
  UNIDADES_VECINALES,
  esActivo,
  BARRIOS,
  centroideUV,
  calleEnPunto,
  type PuntoFijo,
  type Movil,
  type PuntoInteres,
  type Procedimiento,
  type Punto,
  TIPOS_PUNTO,
} from "@plataforma/datos";

/**
 * Motor de mapas único de la plataforma (MapLibre GL).
 *
 * Mapa base con calles: ver base.ts (OpenFreeMap por defecto, configurable con VITE_MAPA_ESTILO_URL).
 * Si el mapa base no carga, se muestran solo las unidades vecinales sobre fondo claro y todo sigue funcionando.
 */

export function configurarWorkerMapa(url: string) {
  setWorkerUrl(url);
}


/** Zoom desde el cual se ocultan los nombres de barrio y aparecen los números de UV. */
const ZOOM_CERCA = 14.3;

export interface Capas {
  unidadesVecinales: boolean;
  procedimientos: boolean;
  moviles: boolean;
  calor: boolean;
  recorridos: boolean;
  avenidas: boolean;
  salud: boolean;
  bomberos: boolean;
  policia: boolean;
  municipal: boolean;
}

export const CAPAS_INICIALES: Capas = {
  unidadesVecinales: true,
  procedimientos: true,
  moviles: true,
  calor: false,
  recorridos: true,
  avenidas: false,
  salud: false,
  bomberos: false,
  policia: false,
  municipal: false,
};

export type Seleccion = { tipo: "procedimiento" | "movil"; id: string } | null;

/** Marca sobre el mapa (recomendación del motor de patrones, foco, etc.). */
export interface MarcaMapa {
  id: string;
  punto: Punto;
  texto: string;
  tipo: "punto_fijo" | "patrullaje" | "alza" | "respuesta" | "personal" | "reporte" | "foco";
  titulo?: string;
}

/**
 * Un color definido por barrio: todas las unidades vecinales de un barrio llevan el mismo color.
 * Tonos distinguibles entre sí y que no se confunden con el semáforo de los procedimientos (rojo, amarillo, verde intensos).
 */
export const COLORES_BARRIO: Record<string, string> = {
  "Barrio Central": "#2563EB", // azul
  "Barrio Vivaceta-Barón": "#16A34A", // verde
  "Barrio Balneario": "#0891B2", // celeste
  "Barrio El Cortijo": "#D97706", // ámbar
  "Barrio Vespucio Oriente": "#7C3AED", // violeta
  "Barrio Sur": "#DB2777", // rosado
  "Barrio Juanita Aguirre": "#0D9488", // verde azulado
};

/** Expresión de MapLibre: color del barrio de cada UV. */
const COLOR_POR_BARRIO = (() => {
  const e: unknown[] = ["match", ["get", "barrio"]];
  for (const [b, c] of Object.entries(COLORES_BARRIO)) e.push(b, c);
  e.push("#98A2B3");
  return e;
})();

/** Escala secuencial azul (claro → oscuro) para valores 0–1. */
export function colorSecuencial(t: number) {
  const x = Math.max(0, Math.min(1, t));
  const m = (a: number, b: number) => Math.round(a + (b - a) * x);
  return `rgb(${m(239, 23)}, ${m(244, 37)}, ${m(255, 84)})`;
}

interface PropsMapa {
  procedimientos?: Procedimiento[];
  /** Registros para el mapa de calor. `peso` agranda su aporte (gravedad); `tono` colorea su punto. */
  calor?: PuntoCalorMapa[];
  /** Tamaño de las zonas de calor: amplias, normal o detalle. */
  radioCalor?: "amplio" | "normal" | "detalle";
  /** Muestra cada registro del calor como un punto (por defecto, sí). */
  puntosCalor?: boolean;
  moviles?: Movil[];
  capas?: Partial<Capas>;
  seleccion?: Seleccion;
  onSeleccionar?: (s: Seleccion) => void;
  onClicMapa?: (p: Punto) => void;
  /** Marcador arrastrable para fijar una ubicación exacta. */
  marcador?: Punto | null;
  onMoverMarcador?: (p: Punto) => void;
  /** Centrar y acercar a este punto cuando cambie. */
  enfocar?: Punto | null;
  className?: string;
  compacto?: boolean;
  /** Valor 0–1 por unidad vecinal: pinta cada UV con la escala secuencial (mapa coroplético). */
  coropleta?: Record<number, number> | null;
  /** Muestra los nombres de los 7 barrios y los números de UV. */
  etiquetas?: { barrios?: boolean; uvs?: boolean };
  marcas?: MarcaMapa[];
  onMarca?: (id: string) => void;
  /** Al tocar un punto del mapa de calor (registro de la planilla o procedimiento): su id, para abrir la ficha. */
  onPuntoCalor?: (id: string) => void;
  /** Id del punto de calor seleccionado (se marca con un anillo). */
  puntoCalorSeleccionado?: string | null;
  /** Ruta sugerida (línea punteada en el orden dado). */
  ruta?: Punto[];
  /** Pinta cada barrio con su color claro (por defecto sí, salvo que haya mapa coroplético). */
  colorBarrios?: boolean;
  /** Puntos de interés propios del municipio (edificios municipales, sedes, etc.). */
  puntosInteres?: PuntoInteres[];
  /** Recorrido reciente por GPS de cada unidad (id → puntos), dibujado como línea continua. */
  rastros?: Record<string, { lat: number; lng: number }[]>;
  /** Nombre de la calle más cercana al punto tocado. */
  onCalle?: (nombre: string | null) => void;
  /** Puntos fijos del municipio (personal apostado). */
  puntosFijos?: PuntoFijo[];
  /** Id del punto de interés o punto fijo destacado (por ejemplo, el GAMA elegido en los filtros). */
  resaltado?: string | null;
  /** Muestra el selector «Plano / Satélite» (por defecto sí, salvo en mapas compactos). */
  conSatelite?: boolean;
}

/** Las etiquetas de barrio y UV son solo texto: no deben ser botones para el teclado ni para lectores de pantalla. */
function etiquetaDecorativa(marker: Marker) {
  const el = marker.getElement();
  el.removeAttribute("role");
  el.removeAttribute("aria-label");
  el.setAttribute("aria-hidden", "true");
  el.tabIndex = -1;
  return marker;
}

function fcProcedimientos(procs: Procedimiento[], seleccionId: string | null) {
  return {
    type: "FeatureCollection" as const,
    features: procs.map((p) => ({
      type: "Feature" as const,
      id: Number(p.id.replace(/\D/g, "")),
      properties: {
        id: p.id,
        color: SEMAFOROS[semaforoDeClave(p.claveNumero)].color,
        // Segunda señal además del color: rojo grande, amarillo mediano, verde chico.
        tamano: { rojo: 9, amarillo: 7, verde: 5.5 }[semaforoDeClave(p.claveNumero)],
        critica: obtenerClave(p.claveNumero)?.prioridad === "critica" ? 1 : 0,
        sel: p.id === seleccionId ? 1 : 0,
        titulo: `${p.folio} · ${p.claveNumero} ${obtenerClave(p.claveNumero)?.nombre ?? ""}`,
        estado: ESTADOS[p.estado].etiqueta,
      },
      geometry: { type: "Point" as const, coordinates: [p.ubicacion.lng, p.ubicacion.lat] },
    })),
  };
}

const COLOR_MOVIL: Record<Movil["estado"], string> = {
  sin_turno: "#98A2B3",
  disponible: "#0F766E",
  asignado: "#1D4ED8",
  en_procedimiento: "#1D4ED8",
  fuera_de_servicio: "#98A2B3",
};

function fcMoviles(moviles: Movil[], seleccionId: string | null) {
  const ahora = Date.now();
  return {
    type: "FeatureCollection" as const,
    // Los móviles sin turno están en el cuartel: no se dibujan.
    features: moviles.filter((m) => m.estado !== "sin_turno").map((m) => {
      const sinSenal = ahora - new Date(m.ultimaSenal).getTime() > 2 * 60000;
      const gps = m.turno?.ubicacionEnVivo === "activa" && !sinSenal;
      return {
        type: "Feature" as const,
        properties: {
          id: m.id,
          color: sinSenal ? "#98A2B3" : COLOR_MOVIL[m.estado],
          sel: m.id === seleccionId ? 1 : 0,
          titulo: `${m.nombre}${m.turno ? ` (${m.turno.patrullero})` : ""} · ${ESTADOS_MOVIL[m.estado].etiqueta}${sinSenal ? " · sin señal reciente" : gps ? ` · GPS en vivo${m.precision ? ` ± ${m.precision} m` : ""}` : ""}`,
          ocupado: m.estado === "asignado" || m.estado === "en_procedimiento" ? 1 : 0,
        },
        geometry: { type: "Point" as const, coordinates: [m.posicion.lng, m.posicion.lat] },
      };
    }),
  };
}

function fcRecorridos(procs: Procedimiento[], moviles: Movil[]) {
  return {
    type: "FeatureCollection" as const,
    features: procs
      .filter((p) => p.movilId && (p.estado === "asignado" || p.estado === "en_desplazamiento"))
      .flatMap((p) => {
        const m = moviles.find((x) => x.id === p.movilId);
        return m
          ? [{ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: [[m.posicion.lng, m.posicion.lat], [p.ubicacion.lng, p.ubicacion.lat]] } }]
          : [];
      }),
  };
}

export interface PuntoCalorMapa {
  id?: string;
  ubicacion: Punto;
  etiqueta?: string;
  peso?: number;
  tono?: "critica" | "alta" | "media" | "baja" | "sin";
}

/** Color del punto de cada registro según su gravedad. */
export const COLOR_TONO_CALOR: Record<NonNullable<PuntoCalorMapa["tono"]>, string> = { critica: "#7a0916", alta: "#c0272d", media: "#e07b00", baja: "#2563eb", sin: "#475467" };

function fcCalor(procs: PuntoCalorMapa[]) {
  return {
    type: "FeatureCollection" as const,
    features: procs.map((p) => ({
      type: "Feature" as const,
      properties: { id: p.id ?? "", titulo: p.etiqueta ?? "", peso: p.peso ?? 1, color: COLOR_TONO_CALOR[p.tono ?? "sin"] ?? "#101828" },
      geometry: { type: "Point" as const, coordinates: [p.ubicacion.lng, p.ubicacion.lat] },
    })),
  };
}

const RADIO_CALOR = { amplio: 1.7, normal: 1, detalle: 0.6 } as const;
const radioCalorExpr = (f: number) => ["interpolate", ["linear"], ["zoom"], 11, 14 * f, 12, 18 * f, 14, 28 * f, 16, 48 * f, 18, 80 * f];

/** Rampa de colores de las zonas de calor (como en QGIS): azul → verde → amarillo → naranjo → rojo. */
export const RAMPA_CALOR = ["#2b83ba", "#2fb34a", "#f2e64b", "#f39c32", "#d7191c"];

function metrosEntre(a: Punto, b: Punto) {
  return Math.hypot((a.lng - b.lng) * 93000, (a.lat - b.lat) * 111000);
}

export function Mapa({
  procedimientos = [],
  calor = [],
  puntosCalor = true,
  radioCalor = "normal",
  onPuntoCalor,
  puntoCalorSeleccionado = null,
  ruta,
  moviles = [],
  capas: capasParciales,
  seleccion = null,
  onSeleccionar,
  onClicMapa,
  marcador,
  onMoverMarcador,
  enfocar,
  className,
  compacto,
  coropleta = null,
  etiquetas,
  marcas = [],
  onMarca,
  colorBarrios = true,
  puntosInteres = [],
  onCalle,
  puntosFijos = [],
  resaltado = null,
  conSatelite,
  rastros,
}: PropsMapa) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaGL | null>(null);
  const pin = useRef<Marker | null>(null);
  const [listo, setListo] = useState(false);
  const [fallo, setFallo] = useState("");
  const [conBase, setConBase] = useState(false);
  const [cerca, setCerca] = useState(false);
  const [fondo, setFondo] = useState<"plano" | "satelite">("plano");
  const [sinSatelite, setSinSatelite] = useState(false);
  const fondoRef = useRef(fondo);
  fondoRef.current = fondo;
  const capas = { ...CAPAS_INICIALES, ...capasParciales };

  // Callbacks siempre actuales sin recrear el mapa.
  const cb = useRef({ onSeleccionar, onClicMapa, onMoverMarcador, onMarca, onCalle, onPuntoCalor });
  cb.current = { onSeleccionar, onClicMapa, onMoverMarcador, onMarca, onCalle, onPuntoCalor };
  const puntosHtml = useRef<Marker[]>([]);
  const marcadoresHtml = useRef<Marker[]>([]);
  const etiquetasHtml = useRef<Marker[]>([]);

  useEffect(() => {
    if (!contenedor.current) return;
    let cancelado = false;
    let m: MapaGL | null = null;
    let obs: ResizeObserver | null = null;
    const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 10, className: "mapa-popup" });
    void resolverEstilo().then((estilo) => {
    if (cancelado || !contenedor.current) return;
    const base = typeof estilo === "string";
    try {
      m = new MapaGL({
        container: contenedor.current,
        style: estilo,
        bounds: [
          [LIMITES_COMUNA.minLng, LIMITES_COMUNA.minLat],
          [LIMITES_COMUNA.maxLng, LIMITES_COMUNA.maxLat],
        ],
        fitBoundsOptions: { padding: compacto ? 16 : 40 },
        attributionControl: { compact: true, customAttribution: "Calles © colaboradores de OpenStreetMap" },
        maxBounds: [
          [LIMITES_COMUNA.minLng - 0.06, LIMITES_COMUNA.minLat - 0.05],
          [LIMITES_COMUNA.maxLng + 0.06, LIMITES_COMUNA.maxLat + 0.05],
        ],
        dragRotate: false,
      });
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "No se pudo iniciar el mapa");
      return;
    }
    const mm = m as MapaGL;
    mapa.current = mm;
    // Para las pruebas automáticas (ubicar un punto en pantalla y tocarlo).
    (contenedor.current as HTMLDivElement & { __mapa?: MapaGL }).__mapa = mm;
    setConBase(base);
    mm.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
    const actualizarCerca = () => setCerca(mm.getZoom() >= ZOOM_CERCA);
    mm.on("zoomend", actualizarCerca);

    mm.on("load", () => {
      const m = mm;
      const antesDeTextos = base ? primeraCapaDeTexto(m) : undefined;
      if (base) agregarAvenidas(m, antesDeTextos);
      m.addSource("uv", { type: "geojson", data: UNIDADES_VECINALES as unknown as Parameters<GeoJSONSource["setData"]>[0] });
      // Con calles, las UV van semitransparentes y debajo de los nombres de calles para no estorbar la lectura.
      m.addLayer({ id: "uv-relleno", type: "fill", source: "uv", paint: { "fill-color": "#FFFFFF", "fill-opacity": base ? 0.05 : 1 } }, base ? primeraCapaDeVias(m) : undefined);
      m.addLayer({ id: "uv-borde", type: "line", source: "uv", paint: { "line-color": base ? "#667085" : "#98A2B3", "line-width": base ? 1.2 : 1, "line-opacity": base ? 0.7 : 1 } }, antesDeTextos);
      // Fotos satelitales sobre el mapa base y debajo de los bordes de UV; calles propias cuando no hay mapa base (o sobre el satélite).
      agregarSatelite(m, base ? "uv-borde" : "uv-relleno");
      agregarCallesLocales(m, base ? "oculto" : "plano");
      if (base) agregarLugares(m);

      m.addSource("calor", { type: "geojson", data: fcCalor([]) });
      m.addLayer({
        id: "calor",
        type: "heatmap",
        source: "calor",
        layout: { visibility: "none" },
        paint: {
          "heatmap-weight": ["coalesce", ["get", "peso"], 1],
          "heatmap-radius": radioCalorExpr(1) as never,
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 12, 0.6, 16, 1.2],
          // Al acercarse baja un poco, para leer calles y números bajo las zonas.
          "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0.82, 16, 0.7, 18, 0.55],
          "heatmap-color": [
            "interpolate", ["linear"], ["heatmap-density"],
            0, "rgba(43,131,186,0)",
            0.08, "rgba(43,131,186,0.45)",
            0.25, RAMPA_CALOR[0],
            0.45, RAMPA_CALOR[1],
            0.65, RAMPA_CALOR[2],
            0.82, RAMPA_CALOR[3],
            1, RAMPA_CALOR[4],
          ],
        },
      });
      // Cada registro como un punto sobre las zonas de calor, con el color de su gravedad. Se tocan para ver su ficha.
      m.addLayer({
        id: "calor-puntos",
        type: "circle",
        source: "calor",
        layout: { visibility: "none" },
        minzoom: 11.5,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.5, 2, 13, 3.4, 15, 5, 17, 7.5],
          "circle-color": ["coalesce", ["get", "color"], "#101828"],
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 11.5, 0.75, 14, 0.95],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11.5, 0.5, 15, 1.4],
        },
      });
      // El punto elegido: anillo alrededor.
      m.addLayer({
        id: "calor-sel",
        type: "circle",
        source: "calor",
        filter: ["==", ["get", "id"], "__ninguno__"],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 9, 15, 13, 17, 16],
          "circle-color": "rgba(0,0,0,0)",
          "circle-stroke-color": "#1d4ed8",
          "circle-stroke-width": 3,
        },
      });
      m.on("mouseenter", "calor-puntos", (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        const t = f ? String(f.properties.titulo ?? "") : "";
        m.getCanvas().style.cursor = "pointer";
        if (t) popup.setLngLat(e.lngLat).setText(cb.current.onPuntoCalor ? `${t} · tocar para ver la ficha` : t).addTo(m);
      });
      m.on("mouseleave", "calor-puntos", () => {
        m.getCanvas().style.cursor = "";
        popup.remove();
      });
      m.on("click", "calor-puntos", (e: MapLayerMouseEvent) => {
        const id = String(e.features?.[0]?.properties.id ?? "");
        if (id && cb.current.onPuntoCalor) {
          popup.remove();
          cb.current.onPuntoCalor(id);
        }
      });

      m.addSource("ruta", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "ruta", type: "line", source: "ruta", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#1d4ed8", "line-width": 4, "line-opacity": 0.85, "line-dasharray": [1.5, 1.5] } });

      m.addSource("rastros", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "rastros", type: "line", source: "rastros", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0e7490", "line-width": 3, "line-opacity": 0.55 } });

      m.addSource("recorridos", { type: "geojson", data: fcRecorridos([], []) });
      m.addLayer({ id: "recorridos", type: "line", source: "recorridos", paint: { "line-color": "#1D4ED8", "line-width": 2, "line-dasharray": [2, 2], "line-opacity": 0.8 } });

      m.addSource("procedimientos", { type: "geojson", data: fcProcedimientos([], null) });
      m.addLayer({
        id: "proc-halo",
        type: "circle",
        source: "procedimientos",
        filter: ["any", ["==", ["get", "sel"], 1], ["==", ["get", "critica"], 1]],
        paint: { "circle-radius": ["case", ["==", ["get", "sel"], 1], 17, 14], "circle-color": ["get", "color"], "circle-opacity": 0.18 },
      });
      m.addLayer({
        id: "procedimientos",
        type: "circle",
        source: "procedimientos",
        paint: {
          "circle-radius": ["case", ["==", ["get", "critica"], 1], 10, ["get", "tamano"]],
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": ["case", ["==", ["get", "sel"], 1], 3, 2],
        },
      });

      m.addSource("moviles", { type: "geojson", data: fcMoviles([], null) });
      m.addLayer({
        id: "moviles",
        type: "circle",
        source: "moviles",
        paint: {
          "circle-radius": ["case", ["==", ["get", "sel"], 1], 9, 6],
          "circle-color": "#FFFFFF",
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": ["case", ["==", ["get", "ocupado"], 1], 4, 3],
        },
      });

      for (const capa of ["procedimientos", "moviles"] as const) {
        m.on("mouseenter", capa, (e: MapLayerMouseEvent) => {
          m.getCanvas().style.cursor = "pointer";
          const f = e.features?.[0];
          if (f) popup.setLngLat(e.lngLat).setText(String(f.properties.titulo)).addTo(m);
        });
        m.on("mouseleave", capa, () => {
          m.getCanvas().style.cursor = "";
          popup.remove();
        });
        m.on("click", capa, (e: MapLayerMouseEvent) => {
          const f = e.features?.[0];
          if (f) cb.current.onSeleccionar?.({ tipo: capa === "procedimientos" ? "procedimiento" : "movil", id: String(f.properties.id) });
          e.originalEvent.stopPropagation();
        });
      }
      m.on("click", (e) => {
        const tocados = m.queryRenderedFeatures(e.point, { layers: ["procedimientos", "moviles"] });
        if (tocados.length) return;
        cb.current.onCalle?.((base && fondoRef.current === "plano" ? calleEn(m, e.point.x, e.point.y) : null) ?? calleEnPunto({ lat: e.lngLat.lat, lng: e.lngLat.lng })?.nombre ?? null);
        cb.current.onClicMapa?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        if (!cb.current.onClicMapa) cb.current.onSeleccionar?.(null);
      });
      actualizarCerca();
      setListo(true);
    });
    mm.on("error", (e) => {
      if ((e as unknown as { sourceId?: string }).sourceId === "satelite") setSinSatelite(true);
      else console.warn("[mapa]", e.error?.message);
    });
    const quitarEtiquetas = etiquetarCalles(mm, () => fondoRef.current === "satelite");
    mm.once("remove", quitarEtiquetas);
    obs = new ResizeObserver(() => mm.resize());
    obs.observe(contenedor.current);
    });
    return () => {
      cancelado = true;
      obs?.disconnect();
      popup.remove();
      (m as MapaGL | null)?.remove();
      mapa.current = null;
      setListo(false);
    };
    // El mapa se crea una sola vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selProc = seleccion?.tipo === "procedimiento" ? seleccion.id : null;
  const selMovil = seleccion?.tipo === "movil" ? seleccion.id : null;

  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    (m.getSource("procedimientos") as GeoJSONSource).setData(fcProcedimientos(procedimientos.filter((p) => esActivo(p.estado) || p.id === selProc), selProc));
    (m.getSource("moviles") as GeoJSONSource).setData(fcMoviles(moviles, selMovil));
    (m.getSource("recorridos") as GeoJSONSource).setData(fcRecorridos(procedimientos, moviles));
    (m.getSource("calor") as GeoJSONSource).setData(fcCalor(calor));
    // Con muchos registros todo se vería rojo: la intensidad baja con la cantidad (ponderada), para que el rojo marque solo los focos.
    const pesoTotal = calor.reduce((n, p) => n + (p.peso ?? 1), 0);
    const k = Math.min(1, 7 / Math.sqrt(Math.max(1, pesoTotal)));
    m.setPaintProperty("calor", "heatmap-intensity", ["interpolate", ["linear"], ["zoom"], 12, 0.9 * k, 14, 1.3 * k, 16, 2 * k]);
  }, [listo, procedimientos, moviles, calor, selProc, selMovil]);

  // Recorrido por GPS de las unidades que comparten su ubicación.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const features = Object.entries(rastros ?? {})
      .filter(([, pts]) => pts.length > 1)
      .map(([id, pts]) => ({ type: "Feature" as const, properties: { id }, geometry: { type: "LineString" as const, coordinates: pts.map((p) => [p.lng, p.lat]) } }));
    (m.getSource("rastros") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
  }, [listo, rastros]);

  // Mapa coroplético: cada UV con el color de su valor.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    if (!coropleta) {
      if (colorBarrios) {
        // Cada UV con el color de su barrio (7 colores, uno por barrio).
        m.setPaintProperty("uv-relleno", "fill-color", COLOR_POR_BARRIO as never);
        m.setPaintProperty("uv-relleno", "fill-opacity", fondo === "satelite" ? 0.18 : conBase ? (OPACIDAD_UV_CON_BASE as never) : 0.3);
      } else {
        m.setPaintProperty("uv-relleno", "fill-color", "#FFFFFF");
        m.setPaintProperty("uv-relleno", "fill-opacity", fondo === "satelite" ? 0 : conBase ? 0.05 : 0.3);
      }
      return;
    }
    const expr: unknown[] = ["match", ["get", "uv"]];
    for (const [uv, v] of Object.entries(coropleta)) expr.push(Number(uv), colorSecuencial(v));
    expr.push("#FFFFFF");
    m.setPaintProperty("uv-relleno", "fill-color", expr as never);
    m.setPaintProperty("uv-relleno", "fill-opacity", conBase ? 0.55 : 1);
  }, [listo, coropleta, colorBarrios, conBase, fondo]);

  // Plano o satélite: con satélite se ven las fotos, las calles propias encima en blanco y sus nombres.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo || !m.getLayer("satelite")) return;
    m.setLayoutProperty("satelite", "visibility", fondo === "satelite" ? "visible" : "none");
    if (conBase) m.moveLayer("uv-relleno", fondo === "satelite" ? "uv-borde" : primeraCapaDeVias(m));
    modoCallesLocales(m, fondo === "satelite" ? "satelite" : conBase ? "oculto" : "plano");
    m.setPaintProperty("uv-borde", "line-color", fondo === "satelite" ? "#FFFFFF" : colorBarrios ? (COLOR_POR_BARRIO as never) : conBase ? "#667085" : "#98A2B3");
    m.fire("moveend");
  }, [listo, fondo, conBase, colorBarrios]);

  // Nombres de barrios y números de UV (marcadores HTML: no dependen de fuentes del proveedor de mapas).
  const conBarrios = !!etiquetas?.barrios;
  const conUVs = !!etiquetas?.uvs;
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    etiquetasHtml.current.forEach((x) => x.remove());
    etiquetasHtml.current = [];
    if (conUVs || conBarrios) {
      for (const f of UNIDADES_VECINALES.features) {
        // Número donde lo pone el mapa de My Maps de la municipalidad; si no, al centro de la UV.
        const e = f.properties.etiqueta;
        const c = e ? { lng: e[0], lat: e[1] } : centroideUV(f.properties.uv);
        if (!c) continue;
        const el = document.createElement("span");
        el.className = "mapa-etiqueta-uv";
        el.textContent = String(f.properties.uv);
        etiquetasHtml.current.push(etiquetaDecorativa(new Marker({ element: el })).setLngLat([c.lng, c.lat]).addTo(m));
      }
    }
    if (conBarrios) {
      for (const b of BARRIOS) {
        const cs = UNIDADES_VECINALES.features.filter((f) => f.properties.barrio === b).map((f) => centroideUV(f.properties.uv)!).filter(Boolean);
        const c = { lat: cs.reduce((s, x) => s + x.lat, 0) / cs.length, lng: cs.reduce((s, x) => s + x.lng, 0) / cs.length };
        const el = document.createElement("span");
        el.className = "mapa-etiqueta-barrio";
        el.textContent = b.replace(/^Barrio /, "");
        etiquetasHtml.current.push(etiquetaDecorativa(new Marker({ element: el })).setLngLat([c.lng, c.lat]).addTo(m));
      }
    }
  }, [listo, conBarrios, conUVs]);

  // Marcas del motor de patrones.
  const firmaMarcas = marcas.map((x) => `${x.id}:${x.punto.lat}:${x.punto.lng}`).join("|");
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    marcadoresHtml.current.forEach((x) => x.remove());
    marcadoresHtml.current = marcas.map((x) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `mapa-marca mapa-marca--${x.tipo}`;
      el.textContent = x.texto;
      el.title = x.titulo ?? x.texto;
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        cb.current.onMarca?.(x.id);
      });
      return new Marker({ element: el }).setLngLat([x.punto.lng, x.punto.lat]).addTo(m);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, firmaMarcas]);

  const vis = (b: boolean) => (b ? "visible" : "none");
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    m.setLayoutProperty("uv-borde", "visibility", vis(capas.unidadesVecinales));
    m.setLayoutProperty("procedimientos", "visibility", vis(capas.procedimientos));
    m.setLayoutProperty("proc-halo", "visibility", vis(capas.procedimientos));
    m.setLayoutProperty("moviles", "visibility", vis(capas.moviles));
    m.setLayoutProperty("calor", "visibility", vis(capas.calor));
    m.setLayoutProperty("calor-puntos", "visibility", vis(capas.calor && puntosCalor));
    m.setLayoutProperty("calor-sel", "visibility", vis(capas.calor));
    m.setLayoutProperty("recorridos", "visibility", vis(capas.recorridos));
    m.setLayoutProperty("rastros", "visibility", vis(capas.moviles));
    if (m.getLayer("avenidas")) m.setLayoutProperty("avenidas", "visibility", vis(capas.avenidas));
    for (const t of Object.keys(LUGARES) as TipoLugar[]) {
      if (!m.getLayer(`lugar-${t}`)) continue;
      m.setLayoutProperty(`lugar-${t}`, "visibility", vis(capas[t]));
      m.setLayoutProperty(`lugar-${t}-texto`, "visibility", vis(capas[t]));
    }
  }, [listo, capas.unidadesVecinales, capas.procedimientos, capas.moviles, capas.calor, puntosCalor, capas.recorridos, capas.avenidas, capas.salud, capas.bomberos, capas.policia, capas.municipal]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    m.setFilter("calor-sel", ["==", ["get", "id"], puntoCalorSeleccionado || "__ninguno__"]);
  }, [listo, puntoCalorSeleccionado]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const coords = (ruta ?? []).map((p) => [p.lng, p.lat]);
    (m.getSource("ruta") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: coords.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }] : [],
    });
  }, [listo, ruta]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    m.setPaintProperty("calor", "heatmap-radius", radioCalorExpr(RADIO_CALOR[radioCalor] ?? 1) as never);
  }, [listo, radioCalor]);

  // Puntos de interés: íconos chicos (cruz para SAPU/SAR, escudo para Carabineros, edificio para GAMA…);
  // al tocarlos se abre una ficha con el nombre, la dirección y «Cómo llegar».
  // Una estación de metro que además es punto fijo se muestra una sola vez (como punto fijo).
  const conUbicacion = puntosInteres.filter(
    (p) => p.ubicacion && !(p.tipo === "metro" && puntosFijos.some((f) => f.activo && f.ubicacion && Math.abs(f.ubicacion.lat - p.ubicacion!.lat) < 0.0005 && Math.abs(f.ubicacion.lng - p.ubicacion!.lng) < 0.0005)),
  );
  const firmaPuntos = conUbicacion.map((p) => `${p.id}:${p.ubicacion!.lat}:${p.ubicacion!.lng}`).join("|");
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    puntosHtml.current.forEach((x) => x.remove());
    puntosHtml.current = conUbicacion.map((p) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `mapa-icono mapa-icono--${p.tipo} ${p.estimado ? "mapa-icono--estimado" : ""} ${p.id === resaltado ? "mapa-icono--resaltado" : ""}`;
      if (p.capa) {
        el.innerHTML = `<b>${escapar(p.capa.trim().charAt(0).toUpperCase())}</b>`;
        el.style.background = colorCapa(p.capa);
        el.classList.add("mapa-icono--capa");
      } else el.innerHTML = `<span class="mapa-icono__emoji">${EMOJI_LUGAR[p.tipo] ?? EMOJI_LUGAR.otro}</span>`;
      const numero = p.grupo === "recintos_municipales" ? p.codigo?.match(/\d+/)?.[0] : undefined;
      if (numero) el.insertAdjacentHTML("beforeend", `<i>${numero}</i>`);
      const titulo = `${p.capa ? `${p.capa}: ` : ""}${p.codigo ? `${p.codigo} · ` : ""}${p.nombre}`;
      el.setAttribute("aria-label", `${titulo}${p.direccion ? ` · ${p.direccion}` : ""}`);
      const ficha = fichaLugar(p.codigo ? `${p.codigo} · ${p.nombre}` : p.nombre, TIPOS_PUNTO[p.tipo], p.direccion, p.ubicacion!, p.estimado, p.horario);
      const mk = new Marker({ element: el }).setLngLat([p.ubicacion!.lng, p.ubicacion!.lat]).setPopup(new Popup({ closeButton: true, offset: 16, className: "mapa-popup", maxWidth: "260px" }).setDOMContent(ficha)).addTo(m);
      if (p.id === resaltado) mk.togglePopup();
      return mk;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, firmaPuntos, resaltado]);

  // Puntos fijos: pin con «PF» y el nombre.
  const firmaFijos = puntosFijos.filter((p) => p.ubicacion).map((p) => `${p.id}:${p.ubicacion!.lat}:${p.ubicacion!.lng}:${p.nombre}`).join("|");
  const fijosHtml = useRef<Marker[]>([]);
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    fijosHtml.current.forEach((x) => x.remove());
    fijosHtml.current = puntosFijos
      .filter((p) => p.ubicacion && p.activo)
      .map((p) => {
        const el = document.createElement("button");
        el.type = "button";
        el.className = `mapa-icono mapa-icono--fijo ${p.estimado ? "mapa-icono--estimado" : ""} ${p.id === resaltado ? "mapa-icono--resaltado" : ""}`;
        el.innerHTML = `<span class="mapa-icono__emoji">${EMOJI_LUGAR.fijo}</span>`;
        el.setAttribute("aria-label", `Punto estático · ${p.nombre}${p.direccion ? ` · ${p.direccion}` : ""}`);
        const ficha = fichaLugar(p.nombre, "Punto estático", p.direccion, p.ubicacion!, p.estimado);
        const mk = new Marker({ element: el }).setLngLat([p.ubicacion!.lng, p.ubicacion!.lat]).setPopup(new Popup({ closeButton: true, offset: 16, className: "mapa-popup", maxWidth: "260px" }).setDOMContent(ficha)).addTo(m);
        if (p.id === resaltado) mk.togglePopup();
        return mk;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, firmaFijos, resaltado]);

  // Íconos de lugares y puntos fijos que quedan uno encima del otro: se abren en abanico según el zoom.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const separar = () => {
      const marcas = [...puntosHtml.current, ...fijosHtml.current];
      const d = desplazamientos(marcas.map((x) => m.project(x.getLngLat())));
      marcas.forEach((x, i) => x.setOffset(d[i]));
    };
    separar();
    m.on("zoomend", separar);
    m.on("resize", separar);
    return () => {
      m.off("zoomend", separar);
      m.off("resize", separar);
    };
  }, [listo, firmaPuntos, firmaFijos, resaltado]);

  // Marcador arrastrable para la ubicación exacta.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    if (!marcador) {
      pin.current?.remove();
      pin.current = null;
      return;
    }
    if (!pin.current) {
      pin.current = new Marker({ draggable: true, color: "#1D4ED8" }).setLngLat([marcador.lng, marcador.lat]).addTo(m);
      pin.current.on("dragend", () => {
        const ll = pin.current!.getLngLat();
        cb.current.onMoverMarcador?.({ lat: ll.lat, lng: ll.lng });
      });
    } else {
      pin.current.setLngLat([marcador.lng, marcador.lat]);
    }
  }, [listo, marcador]);

  const marcadorRef = useRef(marcador);
  marcadorRef.current = marcador;
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo || !enfocar) return;
    // Si se centra en una dirección marcada, se acerca a nivel de casa (se ven los números y las construcciones).
    const pinAhi = marcadorRef.current && metrosEntre(marcadorRef.current, enfocar) < 5;
    m.easeTo({ center: [enfocar.lng, enfocar.lat], zoom: Math.max(m.getZoom(), pinAhi ? (compacto ? 16 : 17) : 14.5), duration: 500 });
  }, [listo, enfocar]);

  return (
    <div className={`mapa ${cerca ? "mapa--cerca" : ""} ${etiquetas?.uvs ? "mapa--uv-siempre" : ""} ${className ?? ""}`}>
      <div ref={contenedor} className="mapa__lienzo" />
      {fallo && <div className="mapa__aviso">No se pudo mostrar el mapa en este equipo ({fallo}).</div>}
      {listo && !fallo && (conSatelite ?? !compacto) && (
        <div className="mapa__fondo" role="group" aria-label="Fondo del mapa">
          <button type="button" aria-pressed={fondo === "plano"} onClick={() => setFondo("plano")}>
            Plano
          </button>
          <button type="button" aria-pressed={fondo === "satelite"} onClick={() => { setSinSatelite(false); setFondo("satelite"); }}>
            Satélite
          </button>
        </div>
      )}
      {fondo === "satelite" && sinSatelite && (
        <div className="mapa__base" role="status">
          Las fotos satelitales necesitan internet y aquí no cargaron; las calles siguen visibles.
        </div>
      )}
    </div>
  );
}

/** Emoji por tipo de lugar (elegidos por el usuario el 07-12-2026). */
export const EMOJI_LUGAR: Record<string, string> = {
  municipal: "🏛️",
  salud: "🏥",
  policia: "🚓",
  bomberos: "🚒",
  metro: "🚇",
  educacion: "🏫",
  seguridad: "🛡️",
  fijo: "📍",
  otro: "📌",
};

function escapar(t: string) {
  return t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Ficha que se abre al tocar un lugar: nombre, tipo, dirección y «Cómo llegar» en Google Maps. */
function fichaLugar(nombre: string, tipo: string, direccion: string | undefined, p: { lat: number; lng: number }, estimado?: boolean, horario?: string) {
  const d = document.createElement("div");
  d.className = "mapa-ficha";
  d.innerHTML = `<span class="mapa-ficha__tipo">${escapar(tipo)}</span><strong>${escapar(nombre)}</strong>${direccion ? `<span>${escapar(direccion)}</span>` : ""}${horario ? `<span>${escapar(horario)}</span>` : ""}${estimado ? '<span class="mapa-ficha__aprox">Ubicación aproximada</span>' : ""}<a href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}" target="_blank" rel="noreferrer noopener">Cómo llegar ›</a>`;
  return d;
}
