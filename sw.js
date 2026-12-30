// foqs.romi - obvestila o povabilih. Strani in datotek namenoma ne shranjuje, zato nova različica vedno pride takoj.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch (_) {}
  e.waitUntil(self.registration.showNotification(d.title || 'Romi', { body: d.body || 'Nekdo te vabi na igro.', icon: 'icon-192.png', badge: 'badge-96.png', tag: d.tag || 'romi', renotify: true, lang: 'sl', data: { url: d.url || './', inv: d.inv || null } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const d = e.notification.data || {}; const u = new URL(d.url || './', self.registration.scope), url = u.origin === self.location.origin ? u.href : self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (l) => {
    const c = l.find((x) => x.url.startsWith(self.registration.scope));
    if (c) { try { await c.focus(); if (d.inv) c.postMessage({ t: 'inv', id: d.inv }); return; } catch (_) {} }
    return self.clients.openWindow(url);
  }));
});
