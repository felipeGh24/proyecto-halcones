import "./mapa.css";

export * from "./Mapa";
export * from "./Leyenda";
export * from "./base";
export * from "./FiltrosMapa";
export * from "./google/cargar";
export * from "./google/buscarGoogle";
export * from "./google/MapaGoogle";

/**
 * Mapa «HALCONES» de la municipalidad en Google My Maps (unidades vecinales con sus colores y números).
 * Se puede cambiar con VITE_MAPA_GOOGLE_URL. No es secreto: es el enlace para compartir.
 */
export const MAPA_GOOGLE_URL: string =
  ((import.meta.env?.VITE_MAPA_GOOGLE_URL as string | undefined) ?? "").trim() ||
  "https://www.google.com/maps/d/viewer?mid=1YStUdGv-cGgHn2EByYbfyq-ZdhdCl7c";
export * from "./FiltrosCalor";
export * from "./FichaPunto";
