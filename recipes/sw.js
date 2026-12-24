/* Offline support: app shell cache-first, recipe data network-first. */
const VERSION = 'wrb-v11';
const SHELL = ['./', 'index.html', 'app.css', 'js/parse.js', 'js/kitchen.js', 'js/tips.js', 'js/app.js', 'icon.svg', 'icon-192.png', 'manifest.webmanifest', 'data/recipes.json',
  'fonts/cormorant-garamond.woff2', 'fonts/cormorant-garamond-italic.woff2', 'fonts/jost.woff2', 'brand/icons/favicon.svg', 'brand/logos/svg/waynesdays-wordmark-signed-green.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  if (!sameOrigin) return; // web imports, GitHub API, proxies: straight to network
  // network-first for the data file and navigations so updates show up; cache as fallback
  if ((url.pathname.endsWith('/data/recipes.json') || req.mode === 'navigate' || /\.(js|css|html)$/.test(url.pathname))) {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  })));
});

// photo reminders: tapping the notification opens the app on that recipe or the journal
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const go = (e.notification.data && e.notification.data.url) || '#/journal';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const c = list[0];
    if (c) { c.postMessage({ go }); return c.focus(); }
    return self.clients.openWindow('./' + go);
  }));
});
