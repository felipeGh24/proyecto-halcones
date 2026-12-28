import { useEffect, useState } from "react";
import { MODO_SERVIDOR } from "@plataforma/datos";
import { CAJA_COMPLETA, TRAZO_ALA, TRAZO_AVE, TRAZO_TEXTO } from "./Logo";

const CLAVE = "plataforma.entrada.v1";
let yaMostrada = false;

/**
 * ¿Corresponde mostrar la entrada animada? Cada vez que se abre (o recarga) la pantalla de ingreso,
 * una sola vez por carga de página, y nunca con «reducir movimiento».
 * Las pruebas automáticas la omiten guardando «plataforma.entrada.v1» en sessionStorage.
 */
export function debeMostrarEntrada(): boolean {
  try {
    if (yaMostrada) return false;
    if (sessionStorage.getItem(CLAVE)) return false;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Entrada de Halcones: el ala acero barre de izquierda a derecha, el halcón aparece con el mismo barrido,
 * brilla el ojo y sube la palabra HALCONES. Se puede saltar con un toque.
 */
export function EntradaAnimada({ onFin }: { onFin: () => void }) {
  const [saliendo, setSaliendo] = useState(false);

  useEffect(() => {
    yaMostrada = true;
    const t1 = window.setTimeout(() => setSaliendo(true), 3900);
    const t2 = window.setTimeout(onFin, 4400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onFin]);

  function saltar() {
    setSaliendo(true);
    window.setTimeout(onFin, 250);
  }

  return (
    <div className={`entrada${saliendo ? " entrada--sale" : ""}`} onClick={saltar} role="presentation">
      <div className="entrada__brillo" aria-hidden="true" />
      <div className="entrada__brillo entrada__brillo--2" aria-hidden="true" />
      <div className="entrada__estelas" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} style={{ top: `${30 + i * 9}%`, animationDelay: `${120 + i * 90}ms`, width: `${28 + ((i * 17) % 24)}vw` }} />
        ))}
      </div>
      <div className="entrada__centro">
        <div className="entrada__logo" role="img" aria-label="Halcones">
          <svg className="entrada__capa entrada__capa--ala" viewBox={CAJA_COMPLETA} aria-hidden="true">
            <path d={TRAZO_ALA} fill="#22d3ee" fillRule="evenodd" />
          </svg>
          <svg className="entrada__capa entrada__capa--ave" viewBox={CAJA_COMPLETA} aria-hidden="true">
            <path d={TRAZO_AVE} fill="#ffffff" fillRule="evenodd" />
            <circle className="entrada__ojo" cx="895" cy="452" r="30" fill="#fde68a" />
          </svg>
          <svg className="entrada__capa entrada__capa--texto" viewBox={CAJA_COMPLETA} aria-hidden="true">
            <path d={TRAZO_TEXTO} fill="#ffffff" fillRule="evenodd" />
          </svg>
          {/* destello que recorre el logo completo */}
          <svg className="entrada__capa entrada__capa--destello" viewBox={CAJA_COMPLETA} aria-hidden="true">
            <defs>
              <clipPath id="entrada-recorte">
                <path d={TRAZO_ALA} fillRule="evenodd" />
                <path d={TRAZO_AVE} fillRule="evenodd" />
                <path d={TRAZO_TEXTO} fillRule="evenodd" />
              </clipPath>
              <linearGradient id="entrada-luz" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
                <stop offset=".5" stopColor="#ffffff" stopOpacity=".95" />
                <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g clipPath="url(#entrada-recorte)">
              <rect className="entrada__luz" x="-200" y="0" width="260" height="1200" fill="url(#entrada-luz)" transform="skewX(-20)" />
            </g>
          </svg>
        </div>
        <p className="entrada__sub">Plataforma de Seguridad Pública · Municipalidad de Conchalí</p>
        {/* Con datos reales no se muestra nada de demostración. */}
        {!MODO_SERVIDOR && <span className="entrada__demo">Demo</span>}
      </div>
      <button type="button" className="entrada__saltar" onClick={saltar}>
        Saltar
      </button>
    </div>
  );
}
