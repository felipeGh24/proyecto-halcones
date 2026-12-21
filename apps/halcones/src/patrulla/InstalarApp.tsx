import { useState } from "react";
import { Boton, Insignia } from "@plataforma/ui";
import { useEffect } from "react";
import { obtenerCliente } from "@plataforma/datos";
import { useUsuario } from "@plataforma/ui";
import { mostrarAlertaSistema, pushConfigurado, suscribirPush, useApp } from "../appInstalable";
import { sonarAlerta } from "./AvisoDespacho";
import { sonarSirena, sonarTutGrave, vibrarApoyo, vibrarEmergencia } from "../comun/sirena";

/**
 * Tarjeta para dejar el celular listo: instalar Halcones como app, activar las alertas de despacho y probarlas.
 * `compacta` la muestra solo si falta algo (inicio de turno); completa en «Mi turno».
 */
export function InstalarApp({ compacta = false }: { compacta?: boolean }) {
  const app = useApp();
  const usuario = useUsuario();
  const [prueba, setPrueba] = useState<"" | "esperando" | "lista">("");
  const [push, setPush] = useState<"" | "activo" | "sin_servidor" | "no">("");

  // Con permiso concedido, el celular queda suscrito para recibir alertas con la app cerrada (si hay servidor).
  useEffect(() => {
    if (app.permiso !== "concedido") return;
    if (!pushConfigurado()) return setPush("sin_servidor");
    void suscribirPush().then((s) => {
      if (s) obtenerCliente().guardarSuscripcionPush(s, usuario);
      setPush(s ? "activo" : "no");
    });
  }, [app.permiso, usuario]);
  const listo = app.instalada && app.permiso === "concedido";
  if (compacta && (listo || !app.swDisponible)) return null;

  function probar() {
    setPrueba("esperando");
    // Da tiempo a bloquear la pantalla o salir de la app para ver cómo llega.
    window.setTimeout(() => {
      sonarAlerta();
      try {
        navigator.vibrate?.([600, 200, 600, 200, 1200]);
      } catch {
        /* sin vibración */
      }
      void mostrarAlertaSistema({ procedimientoId: "prueba", titulo: "PRUEBA · Te despacharon", cuerpo: "67 · Robo — Av. Independencia 3499. Esto es solo una prueba.", lat: -33.3846, lng: -70.6741 });
      setPrueba("lista");
    }, 5000);
  }

  return (
    <section className={`instalar ${listo ? "instalar--ok" : ""}`} aria-labelledby="instalar-titulo">
      <h2 id="instalar-titulo">{listo ? "Celular listo para recibir alertas" : "Deja tu celular listo para las alertas"}</h2>

      <div className="instalar__fila">
        <div>
          <strong>1. App en tu celular</strong>
          <p className="pequeno texto-2">
            {app.instalada
              ? "Halcones está instalada: ábrela desde su ícono."
              : app.sistema === "ios"
                ? "En Safari toca Compartir (el cuadrado con la flecha) y luego «Agregar a inicio». Abre Halcones desde ese ícono: en iPhone las alertas solo llegan así."
                : app.puedeInstalar
                  ? "Queda con el ícono del halcón, como cualquier app."
                  : app.sistema === "android"
                    ? "En Chrome toca el menú ⋮ y luego «Instalar app» o «Agregar a la pantalla principal»."
                    : "Abre esta dirección en el celular del patrullero para instalarla."}
          </p>
        </div>
        {app.instalada ? (
          <Insignia tono="ok">Instalada</Insignia>
        ) : app.puedeInstalar ? (
          <Boton variante="primario" onClick={() => void app.instalar()}>
            Instalar Halcones
          </Boton>
        ) : null}
      </div>

      <div className="instalar__fila">
        <div>
          <strong>2. Alertas de despacho</strong>
          <p className="pequeno texto-2">
            {app.permiso === "concedido"
              ? push === "activo"
                ? "Activadas, también con la app cerrada: el despacho llega como notificación con «Entendido» y «Cómo llegar»."
                : "Activadas con la app abierta o en segundo plano. Con la app cerrada llegarán cuando conectemos el servidor."
              : app.permiso === "negado"
                ? "Están bloqueadas. Actívalas en Ajustes del celular › Notificaciones › Halcones (o Chrome)."
                : app.permiso === "no_disponible"
                  ? "Este navegador no permite alertas. En iPhone, primero instala la app (paso 1)."
                  : "Permite las notificaciones para que el despacho te llegue aunque estés en otra app."}
          </p>
        </div>
        {app.permiso === "concedido" ? (
          <Insignia tono="ok">Activadas</Insignia>
        ) : app.permiso === "pendiente" ? (
          <Boton variante="primario" onClick={() => void app.pedirPermiso()}>
            Activar alertas
          </Boton>
        ) : (
          <Insignia tono="alerta">{app.permiso === "negado" ? "Bloqueadas" : "No disponible"}</Insignia>
        )}
      </div>

      {!compacta && (
        <div className="instalar__fila">
          <div>
            <strong>3. Probar</strong>
            <p className="pequeno texto-2" aria-live="polite">
              {prueba === "esperando"
                ? "En 5 segundos llega la alerta de prueba: bloquea la pantalla o sal de la app para ver cómo suena."
                : prueba === "lista"
                  ? "¿Te llegó con sonido y vibración? Si no, revisa el volumen y que el celular no esté en «No molestar»."
                  : "Escucha cómo suena la sirena de despachos y apoyo, o manda una alerta de prueba para ver cómo llega con el celular bloqueado."}
            </p>
          </div>
          <div className="instalar__botones">
            <Boton
              variante="primario"
              icono="sirena"
              onClick={() => {
                sonarSirena(4);
                vibrarEmergencia();
              }}
            >
              Sirena de despacho
            </Boton>
            <Boton
              icono="personas"
              onClick={() => {
                sonarTutGrave(3);
                vibrarApoyo();
              }}
            >
              Tono de apoyo
            </Boton>
            <Boton onClick={probar} disabled={prueba === "esperando"}>
              {prueba === "esperando" ? "Llega en 5 s…" : "Probar con pantalla bloqueada"}
            </Boton>
          </div>
        </div>
      )}
    </section>
  );
}
