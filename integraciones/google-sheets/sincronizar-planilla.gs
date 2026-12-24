/**
 * Planilla central → Plataforma de Seguridad Pública (Halcones, Mapa en vivo y Análisis). Versión 2.
 *
 * Revisa las hojas Enero … Diciembre y, si una cambió, la convierte aquí mismo (fechas, tipos y ubicación de cada
 * dirección, con la misma biblioteca de la plataforma) y la envía por partes. Solo LEE la planilla: no escribe nada
 * en ella. Las columnas NOMBRE, RUN y TELEFONO no se envían.
 *
 * Instalación (una vez):
 *   1. https://script.google.com → «Nuevo proyecto». Pega este archivo completo y guarda.
 *   2. Ejecuta «instalar» y autoriza con la cuenta que tiene acceso a la planilla.
 *   3. En el registro verás la clave generada: guárdala en Supabase como secreto PLANILLA_CLAVE.
 *   4. Ejecuta «sincronizarTodo» una vez. Desde ahí se sincroniza solo: al editar (como máximo una vez por minuto)
 *      y, por si acaso, cada 10 minutos. Si una pasada no alcanza (límite de 6 minutos de Google), sigue en la próxima.
 */

const PLANILLA_ID = "11ZxQA6-638kma8f7PyBX4ZJd43f6z84qZkcw7dfvH5w";
const URL_PLATAFORMA = "https://qtdklgmikgwuvgngdnad.supabase.co/functions/v1/planilla-sincronizar";
const URL_BIBLIOTECA = "https://proyecto-halcones.vercel.app/lib/planilla-v1.iife.js";
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const COLUMNAS = 19; // A–S
const RESERVADAS = ["NOMBRE", "RUN", "TELEFONO", "TELÉFONO"];
const POR_ENVIO = 500; // lotes chicos: cada uno debe caber en el tiempo máximo de la base
const TOPE_MS = 4.5 * 60 * 1000; // deja margen antes de los 6 minutos de Google

function instalar() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("CLAVE")) {
    props.setProperty("CLAVE", Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, ""));
  }
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("sincronizar").timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger("alCambiar").forSpreadsheet(PLANILLA_ID).onChange().create();
  console.log("Listo. Copia esta clave en Supabase (secreto PLANILLA_CLAVE): " + props.getProperty("CLAVE"));
}

/** Envía todas las hojas aunque no hayan cambiado. */
function sincronizarTodo() {
  sincronizar_(true);
}

/** Al editar la planilla: espera que pase al menos un minuto desde el último envío (las ediciones seguidas se juntan). */
function alCambiar() {
  const ultimo = Number(PropertiesService.getScriptProperties().getProperty("ultimo") || 0);
  if (Date.now() - ultimo < 60 * 1000) return;
  sincronizar_(false);
}

/** Envía solo las hojas que cambiaron desde la última vez. */
function sincronizar() {
  sincronizar_(false);
}

function enviar_(clave, cuerpo) {
  const r = UrlFetchApp.fetch(URL_PLATAFORMA, {
    method: "post",
    contentType: "application/json",
    headers: { "x-clave-planilla": clave },
    payload: JSON.stringify(cuerpo),
    muteHttpExceptions: true,
  });
  const texto = r.getContentText();
  if (r.getResponseCode() !== 200) throw new Error(cuerpo.accion + " (" + r.getResponseCode() + "): " + texto.slice(0, 300));
  return JSON.parse(texto);
}

function sincronizar_(todo) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    console.log("Ya hay una sincronización en curso.");
    return;
  }
  const inicio = Date.now();
  try {
    const props = PropertiesService.getScriptProperties();
    props.setProperty("ultimo", String(Date.now()));
    const clave = props.getProperty("CLAVE");
    if (!clave) throw new Error("Falta ejecutar «instalar».");
    if (todo) MESES.forEach((m) => props.deleteProperty("h_" + m));
    const libro = SpreadsheetApp.openById(PLANILLA_ID);
    let lib = null;

    for (const mes of MESES) {
      if (Date.now() - inicio > TOPE_MS) {
        console.log("Se acabó el tiempo de esta pasada: sigue en la próxima (en 10 minutos o menos).");
        break;
      }
      const hoja = libro.getSheetByName(mes);
      if (!hoja) continue;
      const filas = hoja.getLastRow();
      if (filas < 2) continue;
      const crudos = hoja.getRange(1, 1, filas, COLUMNAS).getDisplayValues();
      const cab = crudos[0].map((c) => String(c).trim().toUpperCase());
      const quitar = cab.map((c, i) => (RESERVADAS.indexOf(c) >= 0 ? i : -1)).filter((i) => i >= 0);
      const valores = crudos
        .map((f) => f.filter((_, i) => quitar.indexOf(i) < 0))
        .filter((f, i) => i === 0 || f.some((x) => String(x).trim() !== ""));
      const huella = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(valores), Utilities.Charset.UTF_8));
      if (props.getProperty("h_" + mes) === huella) continue;

      if (!lib) {
        // La misma conversión que usa la plataforma, descargada de ella.
        const codigo = UrlFetchApp.fetch(URL_BIBLIOTECA).getContentText();
        lib = new Function(codigo + "\nreturn PlanillaV1;")();
        lib.sembrarUbicaciones(enviar_(clave, { accion: "ubicaciones" }).ubicaciones || []);
      }
      // Un mes con error no detiene a los demás: se reintenta en la próxima pasada.
      try {
        const r = lib.convertirHojaPlanilla(mes, valores);
        if (!r.desde || !r.hasta) {
          console.log(mes + ": sin filas con fecha, no se envió.");
          props.setProperty("h_" + mes, huella);
          continue;
        }
        let nuevas = 0;
        let actualizadas = 0;
        for (let i = 0; i < r.registros.length; i += POR_ENVIO) {
          const g = enviar_(clave, { accion: "guardar", registros: r.registros.slice(i, i + POR_ENVIO) });
          nuevas += g.nuevas;
          actualizadas += g.actualizadas;
        }
        const l = enviar_(clave, { accion: "limpiar", desde: r.desde, hasta: r.hasta, ids: r.registros.map((x) => x.id) });
        props.setProperty("h_" + mes, huella);
        console.log(mes + ": " + r.registros.length + " registros · " + nuevas + " nuevos · " + actualizadas + " actualizados · " + l.borradas + " quitados" + (l.aviso ? " · AVISO: " + l.aviso : ""));
      } catch (e) {
        console.error(mes + ": " + (e && e.message ? e.message : e) + " (se reintenta en la próxima pasada)");
      }
    }
  } catch (e) {
    console.error(e && e.message ? e.message : e);
  } finally {
    lock.releaseLock();
  }
}
