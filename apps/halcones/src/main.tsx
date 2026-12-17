import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import { App } from "./App";
import "./app.css";
import "@plataforma/ui/src/tema.css";
import "./tema-app.css";
import { aplicarTema } from "@plataforma/ui";

aplicarTema();
import { registrarServiceWorker } from "./appInstalable";

registrarServiceWorker();

// Sin destello al abrir la app del patrullero de noche: el tema se aplica antes del primer dibujo.
try {
  const ruta = window.location.pathname + window.location.hash;
  const pref = localStorage.getItem("plataforma.modo-noche.v1") ?? "auto";
  const h = new Date().getHours();
  if (ruta.includes("/patrulla") && (pref === "siempre" || (pref === "auto" && (h >= 20 || h < 7)))) document.documentElement.dataset.tema = "noche";
} catch {
  /* sin almacenamiento */
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {import.meta.env.VITE_ENRUTADOR === "hash" ? (
      <HashRouter>
        <App />
      </HashRouter>
    ) : (
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <App />
      </BrowserRouter>
    )}
  </StrictMode>,
);
