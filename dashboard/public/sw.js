// CoderHelm's service worker: Web Push for runs on your machine. A push
// carries a title, a body and the signed-in page it opens; nothing else.
// A notification never acts: a tap only opens CoderHelm.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title : "CoderHelm";
  const body = typeof data.body === "string" ? data.body : "";
  const link = typeof data.link === "string" ? data.link : "/";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: link,
      data: { link },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.link) || "/";
  let url;
  try {
    url = new URL(raw, self.location.origin);
  } catch {
    url = new URL("/", self.location.origin);
  }
  // Only CoderHelm's own pages.
  if (url.origin !== self.location.origin) url = new URL("/", self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c && "navigate" in c) return c.navigate(url.href).then((w) => (w || c).focus());
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
