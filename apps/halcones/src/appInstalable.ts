import { useEffect, useState } from "react";

/**
 * Halcones como app instalada en el celular (PWA): service worker, botón «Instalar» y alertas del sistema.
 * En la vista de demostración dentro de Claude (artefacto) no hay service worker: todo se degrada sin errores.
 */

const ES_ARTEFACTO = import.meta.env.VITE_ENRUTADOR === "hash";
const BASE = import.meta.env.BASE_URL; // "/halcones/"

export function registrarServiceWorker() {
  if (ES_ARTEFACTO || !("serviceWorker" in navigator)) return;
  const seguro = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
  if (!seguro) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE }).catch(() => undefined);
  });
}

interface EventoInstalar extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let eventoGuardado: EventoInstalar | null = null;
const avisar = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    eventoGuardado = e as EventoInstalar;
    avisar.forEach((f) => f());
  });
  window.addEventListener("appinstalled", () => {
    eventoGuardado = null;
    avisar.forEach((f) => f());
  });
}

export function estaInstalada(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function sistema(): "ios" | "android" | "otro" {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (ua.includes("Macintosh") && "ontouchend" in document)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "otro";
}

export type PermisoAlertas = "concedido" | "negado" | "pendiente" | "no_disponible";

export function permisoAlertas(): PermisoAlertas {
  if (!("Notification" in window)) return "no_disponible";
  return Notification.permission === "granted" ? "concedido" : Notification.permission === "denied" ? "negado" : "pendiente";
}

export async function pedirPermisoAlertas(): Promise<PermisoAlertas> {
  try {
    if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
  } catch {
    /* sin notificaciones */
  }
  return permisoAlertas();
}

/** Estado de instalación y permisos, que se actualiza solo. */
export function useApp() {
  const [, refrescar] = useState(0);
  useEffect(() => {
    const f = () => refrescar((n) => n + 1);
    avisar.add(f);
    const mq = window.matchMedia?.("(display-mode: standalone)");
    mq?.addEventListener?.("change", f);
    return () => {
      avisar.delete(f);
      mq?.removeEventListener?.("change", f);
    };
  }, []);
  return {
    instalada: estaInstalada(),
    puedeInstalar: !!eventoGuardado,
    sistema: sistema(),
    permiso: permisoAlertas(),
    swDisponible: !ES_ARTEFACTO && "serviceWorker" in navigator,
    async instalar() {
      if (!eventoGuardado) return false;
      await eventoGuardado.prompt();
      const r = await eventoGuardado.userChoice;
      eventoGuardado = null;
      refrescar((n) => n + 1);
      return r.outcome === "accepted";
    },
    async pedirPermiso() {
      const p = await pedirPermisoAlertas();
      refrescar((n) => n + 1);
      return p;
    },
  };
}

export interface AlertaSistema {
  procedimientoId: string;
  titulo: string;
  cuerpo: string;
  lat?: number;
  lng?: number;
}

/**
 * Notificación del sistema con botones (Entendido / Cómo llegar). Se muestra a través del service worker,
 * que es la única forma que funciona en Android; si no hay, se usa la notificación simple del navegador.
 */
export async function mostrarAlertaSistema(a: AlertaSistema) {
  if (permisoAlertas() !== "concedido") return;
  try {
    const reg = !ES_ARTEFACTO && "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration(BASE) : undefined;
    if (reg?.active) {
      reg.active.postMessage({ tipo: "alerta-despacho", alerta: a });
      return;
    }
    new Notification(a.titulo, { body: a.cuerpo, tag: `despacho-${a.procedimientoId}`, requireInteraction: true });
  } catch {
    /* sin notificaciones */
  }
}

export async function cerrarAlertaSistema(procedimientoId: string) {
  try {
    const reg = !ES_ARTEFACTO && "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration(BASE) : undefined;
    reg?.active?.postMessage({ tipo: "cerrar-alerta", procedimientoId });
  } catch {
    /* nada que cerrar */
  }
}

/** Cuando el patrullero toca la notificación (o su botón «Entendido») con la app abierta. */
export function useClickEnAlerta(alClic: (procedimientoId: string, accion: string) => void) {
  useEffect(() => {
    if (ES_ARTEFACTO || !("serviceWorker" in navigator)) return;
    const f = (e: MessageEvent) => {
      if (e.data?.tipo === "click-alerta") alClic(e.data.procedimientoId, e.data.accion);
    };
    navigator.serviceWorker.addEventListener("message", f);
    return () => navigator.serviceWorker.removeEventListener("message", f);
  }, [alClic]);
}

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

/** ¿Hay servidor para mandar alertas con la app cerrada? (clave pública VAPID configurada). */
export const pushConfigurado = () => !!VAPID && !ES_ARTEFACTO;

function base64AUint8(b64: string) {
  const relleno = "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/**
 * Suscribe este celular a las alertas push (con la app cerrada). Requiere permiso de notificaciones,
 * service worker y la clave pública VAPID. Devuelve la suscripción o null si no se puede.
 */
export async function suscribirPush(): Promise<{ endpoint: string; p256dh: string; auth: string; dispositivo: string } | null> {
  if (!pushConfigurado() || permisoAlertas() !== "concedido" || !("serviceWorker" in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    const actual = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64AUint8(VAPID!) }));
    const j = actual.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth) return null;
    const s = sistema();
    return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, dispositivo: `${s === "ios" ? "iPhone" : s === "android" ? "Android" : "Computador"}${estaInstalada() ? " · app" : " · navegador"}` };
  } catch {
    return null;
  }
}
