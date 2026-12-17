import { useEffect, useState } from "react";
import { Icono } from "./Icono";

/** Modo claro u oscuro de los tableros. Se recuerda en este navegador y vale para los tres sistemas. */
export type Tema = "claro" | "oscuro";
const CLAVE = "plataforma.tema.v1";
const EVENTO = "plataforma:tema";

export function temaGuardado(): Tema {
  try {
    const t = localStorage.getItem(CLAVE);
    if (t === "claro" || t === "oscuro") return t;
  } catch {
    /* sin almacenamiento */
  }
  return "claro";
}

/** Aplica el tema al documento (atributo data-tema en <html>). Se llama al iniciar cada sistema. */
export function aplicarTema(t: Tema = temaGuardado()) {
  document.documentElement.dataset.tema = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "oscuro" ? "#0b1220" : "#0a2560");
}

export function useTema(): [Tema, (t: Tema) => void] {
  const [tema, setTema] = useState<Tema>(temaGuardado);
  useEffect(() => {
    aplicarTema(tema);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const oir = () => setTema(temaGuardado());
    window.addEventListener(EVENTO, oir);
    window.addEventListener("storage", oir);
    return () => {
      window.removeEventListener(EVENTO, oir);
      window.removeEventListener("storage", oir);
    };
  }, []);
  function cambiar(t: Tema) {
    try {
      localStorage.setItem(CLAVE, t);
    } catch {
      /* igual se aplica en esta pestaña */
    }
    aplicarTema(t);
    setTema(t);
    window.dispatchEvent(new Event(EVENTO));
  }
  return [tema, cambiar];
}

/** Botón sol / luna para cambiar entre modo claro y oscuro. */
export function BotonTema({ className = "" }: { className?: string }) {
  const [tema, cambiar] = useTema();
  const oscuro = tema === "oscuro";
  return (
    <button
      type="button"
      className={`boton-tema ${className}`}
      onClick={() => cambiar(oscuro ? "claro" : "oscuro")}
      aria-pressed={oscuro}
      title={oscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
    >
      <Icono nombre={oscuro ? "sol" : "luna"} tamano={18} />
      <span className="solo-lector">{oscuro ? "Modo claro" : "Modo oscuro"}</span>
    </button>
  );
}

aplicarTema();
