/* Service worker de Halcones.
 * 1) Deja la app abrible sin señal (guarda la "cáscara" de la app).
 * 2) Muestra las alertas de despacho como notificación del sistema, con botones, aunque la app esté en segundo plano.
 * 3) Recibe notificaciones push (cuando haya servidor) aunque la app esté cerrada.
 * No guarda datos de procedimientos ni de personas: solo los archivos de la app. */
const VERSION = "halcones-v4";
const BASE = new URL("./", self.location).pathname; // "/halcones/"

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll([BASE, `${BASE}manifest.webmanifest`, `${BASE}iconos/icono-192.png`])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  // Pantallas: primero la red (siempre la versión nueva); sin señal, la última guardada.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copia = r.clone();
          caches.open(VERSION).then((c) => c.put(BASE, copia));
          return r;
        })
        .catch(() => caches.match(BASE)),
    );
    return;
  }
  // Archivos de la app con nombre versionado (assets/): primero lo guardado.
  if (url.pathname.startsWith(`${BASE}assets/`) || url.pathname.startsWith(`${BASE}iconos/`)) {
    e.respondWith(
      caches.match(req).then(
        (r) =>
          r ||
          fetch(req).then((resp) => {
            const copia = resp.clone();
            caches.open(VERSION).then((c) => c.put(req, copia));
            return resp;
          }),
      ),
    );
  }
});

const VIBRACION = [600, 200, 600, 200, 600, 200, 1200];
const VIBRACION_APOYO = [260, 60, 260, 60, 260, 60, 260, 60, 260, 60, 260, 60, 260, 60, 260, 60, 260, 60, 260];

// Tipos: despacho (Aceptar / Rechazar), apoyo (Voy en apoyo / Cómo llegar), mensaje y reporte (abrir).
function mostrarAlerta(a) {
  const tipo = a.tipo || "despacho";
  const acciones =
    tipo === "despacho"
      ? [{ action: "aceptar", title: "Aceptar" }, { action: "rechazar", title: "Rechazar" }]
      : tipo === "apoyo"
        ? [{ action: "voy", title: "Voy en apoyo" }, { action: "llegar", title: "Cómo llegar" }]
        : [];
  const urgente = tipo === "despacho" || tipo === "apoyo";
  // «Apoyo en camino» (para quien pidió apoyo): queda a la vista hasta tocarlo; cada unidad nueva la reemplaza.
  const importante = urgente || tipo === "apoyo_en_camino";
  return self.registration.showNotification(a.titulo, {
    body: a.cuerpo,
    tag: `${tipo}-${a.procedimientoId || a.reporteId || Date.now()}`,
    renotify: true,
    requireInteraction: importante,
    vibrate: tipo === "apoyo" ? VIBRACION_APOYO : urgente ? VIBRACION : tipo === "apoyo_en_camino" ? [300, 120, 300, 120, 300] : [200, 100, 200],
    icon: `${BASE}iconos/icono-192.png`,
    badge: `${BASE}iconos/monocromo-192.png`,
    timestamp: Date.now(),
    data: { ...a, tipo },
    actions: acciones,
  });
}

// Desde la app abierta en segundo plano (la página pide mostrar la alerta).
self.addEventListener("message", (e) => {
  if (e.data && e.data.tipo === "alerta-despacho") e.waitUntil(mostrarAlerta(e.data.alerta));
  if (e.data && e.data.tipo === "cerrar-alerta") {
    e.waitUntil(self.registration.getNotifications({ tag: `despacho-${e.data.procedimientoId}` }).then((ns) => ns.forEach((n) => n.close())));
  }
});

// Desde el servidor (push), con la app cerrada.
self.addEventListener("push", (e) => {
  let a = null;
  try {
    a = e.data ? e.data.json() : null;
  } catch (_) {
    a = { titulo: "Halcones", cuerpo: e.data ? e.data.text() : "Nueva alerta", procedimientoId: "x" };
  }
  if (a && a.tipo === "prueba") {
    // Prueba de terreno: se anota cuándo llegó, para que la app lo registre al abrirse.
    const nota = JSON.stringify({ recibido: Date.now(), enviadoEn: a.enviadoEn || null });
    e.waitUntil(caches.open("prueba-terreno").then((c) => c.put(`${BASE}__prueba-aviso`, new Response(nota))).then(() => mostrarAlerta(a)));
    return;
  }
  if (a) e.waitUntil(mostrarAlerta(a));
});

self.addEventListener("notificationclick", (e) => {
  const a = e.notification.data || {};
  e.notification.close();
  if (e.action === "llegar" && a.lat != null) {
    e.waitUntil(self.clients.openWindow(`https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lng}&travelmode=driving`));
    return;
  }
  // «entendido» se mantiene por compatibilidad con avisos antiguos: equivale a «aceptar».
  const accion = e.action === "entendido" ? "aceptar" : e.action || "abrir";
  let destino;
  if (a.tipo === "prueba") {
    e.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
        const abierta = cs.find((c) => new URL(c.url).pathname.startsWith(BASE));
        return abierta ? abierta.focus() : self.clients.openWindow(`${BASE}patrulla`);
      }),
    );
    return;
  }
  if (a.destino === "central" || a.tipo === "reporte") {
    destino = a.tipo === "reporte" ? `${BASE}central/reportes` : a.procedimientoId ? `${BASE}central/procedimientos?id=${encodeURIComponent(a.procedimientoId)}` : `${BASE}central`;
  } else {
    destino = `${BASE}patrulla?aviso=${encodeURIComponent(a.procedimientoId || "")}&tipo=${a.tipo || "despacho"}&accion=${accion}`;
  }
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
      const abierta = cs.find((c) => new URL(c.url).pathname.startsWith(BASE));
      if (abierta) {
        abierta.postMessage({ tipo: "click-alerta", procedimientoId: a.procedimientoId, accion, tipoAviso: a.tipo || "despacho", destino });
        return abierta.focus();
      }
      return self.clients.openWindow(destino);
    }),
  );
});
