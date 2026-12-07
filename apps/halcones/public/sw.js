/* Service worker de Halcones.
 * 1) Deja la app abrible sin señal (guarda la "cáscara" de la app).
 * 2) Muestra las alertas de despacho como notificación del sistema, con botones, aunque la app esté en segundo plano.
 * 3) Recibe notificaciones push (cuando haya servidor) aunque la app esté cerrada.
 * No guarda datos de procedimientos ni de personas: solo los archivos de la app. */
const VERSION = "halcones-v1";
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

function mostrarAlerta(a) {
  return self.registration.showNotification(a.titulo, {
    body: a.cuerpo,
    tag: `despacho-${a.procedimientoId}`,
    renotify: true,
    requireInteraction: true,
    vibrate: VIBRACION,
    icon: `${BASE}iconos/icono-192.png`,
    badge: `${BASE}iconos/monocromo-192.png`,
    timestamp: Date.now(),
    data: a,
    actions: [
      { action: "entendido", title: "Entendido" },
      { action: "llegar", title: "Cómo llegar" },
    ],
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
  if (a) e.waitUntil(mostrarAlerta(a));
});

self.addEventListener("notificationclick", (e) => {
  const a = e.notification.data || {};
  e.notification.close();
  if (e.action === "llegar" && a.lat != null) {
    e.waitUntil(self.clients.openWindow(`https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lng}&travelmode=driving`));
    return;
  }
  const destino = `${BASE}patrulla?aviso=${encodeURIComponent(a.procedimientoId || "")}${e.action === "entendido" ? "&entendido=1" : ""}`;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
      const abierta = cs.find((c) => new URL(c.url).pathname.startsWith(BASE));
      if (abierta) {
        abierta.postMessage({ tipo: "click-alerta", procedimientoId: a.procedimientoId, accion: e.action || "abrir" });
        return abierta.focus();
      }
      return self.clients.openWindow(destino);
    }),
  );
});
