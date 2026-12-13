/* FocoFlow service worker: apenas página offline.
   Não armazena dados da API nem páginas autenticadas em cache (privacidade). */
const CACHE = "focoflow-shell-v3";
const OFFLINE_ASSETS = ["/offline.html", "/api/push/icon?v=4&size=192"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(OFFLINE_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html")));
});

/* Web Push: alertas de venda/IC do Traqueamento.
   Payload JSON {title, body, url, tag} vindo do servidor. */
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const title = data.title || "Venda Aprovada!";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: data.icon || "https://focoflownovo.vercel.app/api/push/icon?v=4&size=192",
      badge: data.badge || "https://focoflownovo.vercel.app/api/push/badge?v=3",
      tag: data.tag || "focoflow-traqueamento",
      renotify: true,
      vibrate: [200, 100, 200],
      data: { url: data.url || "/traqueamento" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/traqueamento";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          if ("navigate" in client) client.navigate(url).catch(() => undefined);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

self.addEventListener("message",(e)=>{if(e.data&&e.data.type==="SKIP_WAITING")self.skipWaiting();});
