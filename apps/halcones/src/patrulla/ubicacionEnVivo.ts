import { useEffect, useRef, useState } from "react";
import { distanciaMetros, obtenerCliente, type EstadoUbicacionEnVivo, type Punto, type Usuario } from "@plataforma/datos";

/**
 * Ubicación en tiempo real del patrullero.
 * Solo funciona con el turno abierto: al cerrar el turno se deja de seguir y la Central borra el recorrido.
 */

export type EstadoGps = "buscando" | EstadoUbicacionEnVivo;

/** Cada cuánto se envía la posición aunque no haya cambios grandes, y desde qué distancia se envía al tiro. */
const CADA_MS = 15_000;
const DISTANCIA_M = 30;
/** Si el celular está quieto, igual se avisa que sigue conectado. */
const LATIDO_MS = 60_000;

/** Pide el permiso de ubicación una vez (para el paso del inicio de turno). */
export function pedirUbicacion(): Promise<{ estado: EstadoUbicacionEnVivo; punto?: Punto; precision?: number }> {
  return new Promise((ok) => {
    if (!("geolocation" in navigator)) return ok({ estado: "no_disponible" });
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ estado: "activa", punto: { lat: p.coords.latitude, lng: p.coords.longitude }, precision: Math.round(p.coords.accuracy) }),
      (e) => ok({ estado: e.code === e.PERMISSION_DENIED ? "denegada" : "no_disponible" }),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  });
}

export interface UbicacionEnVivo {
  estado: EstadoGps;
  /** Hora (ms) del último envío a la Central y precisión en metros. */
  ultimoEnvio: number | null;
  precision?: number;
  reintentar: () => void;
}

/** Sigue la posición del celular mientras el turno está abierto y la envía a la Central. */
export function useUbicacionEnVivo(unidadId: string | null, usuario: Usuario): UbicacionEnVivo {
  const [estado, setEstado] = useState<EstadoGps>("buscando");
  const [ultimoEnvio, setUltimoEnvio] = useState<number | null>(null);
  const [precision, setPrecision] = useState<number>();
  const [intento, setIntento] = useState(0);
  const quien = useRef(usuario);
  quien.current = usuario;

  useEffect(() => {
    if (!unidadId) return;
    const usuario = quien.current;
    const cliente = obtenerCliente();
    if (!("geolocation" in navigator)) {
      setEstado("no_disponible");
      cliente.estadoUbicacion(unidadId, "no_disponible", usuario);
      return;
    }
    setEstado("buscando");
    let enviadoEn = 0;
    let enviado: Punto | null = null;
    let ultimo: { punto: Punto; precision: number } | null = null;

    const enviar = (punto: Punto, prec: number) => {
      cliente.reportarUbicacion(unidadId, punto, prec, usuario);
      enviadoEn = Date.now();
      enviado = punto;
      setUltimoEnvio(enviadoEn);
      setPrecision(prec);
    };

    const id = navigator.geolocation.watchPosition(
      (p) => {
        const punto = { lat: p.coords.latitude, lng: p.coords.longitude };
        const prec = Math.round(p.coords.accuracy);
        ultimo = { punto, precision: prec };
        setEstado("activa");
        const movido = enviado ? distanciaMetros(enviado, punto) : Infinity;
        if (Date.now() - enviadoEn >= CADA_MS || movido >= DISTANCIA_M) enviar(punto, prec);
      },
      (e) => {
        const est: EstadoUbicacionEnVivo = e.code === e.PERMISSION_DENIED ? "denegada" : "no_disponible";
        // Un corte momentáneo (túnel, paso bajo nivel) no cambia el estado si ya había señal.
        if (est === "no_disponible" && ultimo) return;
        setEstado(est);
        cliente.estadoUbicacion(unidadId, est, usuario);
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
    const latido = window.setInterval(() => {
      if (ultimo && Date.now() - enviadoEn >= LATIDO_MS) enviar(ultimo.punto, ultimo.precision);
    }, 20_000);
    return () => {
      navigator.geolocation.clearWatch(id);
      window.clearInterval(latido);
    };
  }, [unidadId, usuario.id, intento]);

  return { estado, ultimoEnvio, precision, reintentar: () => setIntento((i) => i + 1) };
}

const CLAVE_PANTALLA = "plataforma.pantalla-encendida.v1";

/** Mantiene la pantalla encendida durante el turno (opcional; gasta más batería). */
export function usePantallaEncendida(activo: boolean) {
  const [quiere, setQuiere] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_PANTALLA) !== "no";
    } catch {
      return true;
    }
  });
  const [soportado] = useState(() => typeof navigator !== "undefined" && "wakeLock" in navigator);
  const bloqueo = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    if (!activo || !quiere || !soportado) return;
    let vivo = true;
    const pedir = async () => {
      try {
        if (document.visibilityState !== "visible") return;
        const wl = (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        const b = await wl.request("screen");
        if (vivo) bloqueo.current = b;
        else void b.release();
      } catch {
        /* el navegador lo rechazó (batería baja, vista incrustada): se sigue sin bloqueo */
      }
    };
    void pedir();
    const alVolver = () => void pedir();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", alVolver);
      void bloqueo.current?.release().catch(() => undefined);
      bloqueo.current = null;
    };
  }, [activo, quiere, soportado]);

  return {
    soportado,
    activa: quiere,
    cambiar(v: boolean) {
      setQuiere(v);
      try {
        localStorage.setItem(CLAVE_PANTALLA, v ? "si" : "no");
      } catch {
        /* sin almacenamiento */
      }
    },
  };
}
