/* جمعيتي — service worker: يخزّن الصفحة والخط باش التطبيق يخدم بلا نت نهائيًا.
   بدّل VERSION كل ما تعدّل في الملفات باش الموبايلات تاخذ النسخة الجديدة. */
const VERSION = 'v2';
const APP = 'jamiyati-app-' + VERSION;
const FONT = 'jamiyati-font-v1';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&display=swap';
const ASSETS = ['./', './index.html', './manifest.json', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png'];

/* خزّن ملف الخط وكل ملفات woff2 اللي فيه */
async function cacheFont() {
  const c = await caches.open(FONT);
  const res = await fetch(FONT_CSS, {mode: 'cors'});
  if (!res.ok) return;
  const css = await res.clone().text();
  await c.put(FONT_CSS, res);
  const urls = [...new Set([...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(m => m[1]))];
  await Promise.all(urls.map(u => fetch(u, {mode: 'cors'}).then(r => r.ok && c.put(u, r)).catch(() => {})));
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(APP);
    await c.addAll(ASSETS.map(u => new Request(u, {cache: 'reload'})));
    try { await cacheFont(); } catch (_) { /* بلا نت: الخط يتخزّن أول ما يتحمّل */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keep = [APP, FONT];
    await Promise.all((await caches.keys()).filter(k => k.startsWith('jamiyati-') && !keep.includes(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* الخط: من الذاكرة أولًا، ولو مش موجود نجيبوه ونخزّنوه */
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT).then(async c => {
      const hit = await c.match(req.url);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req.url, res.clone());
      return res;
    }));
    return;
  }

  if (url.origin !== location.origin) return;

  /* ملفات التطبيق: من الذاكرة فورًا، ونحدّثوها في الخلفية لو فيه نت */
  e.respondWith((async () => {
    const c = await caches.open(APP);
    const key = req.mode === 'navigate' ? './index.html' : req;
    const hit = await c.match(key, {ignoreSearch: req.mode === 'navigate'});
    const net = fetch(req).then(res => { if (res.ok && res.type === 'basic') c.put(key, res.clone()); return res; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    try { return await net; } catch (err) { return (await c.match('./index.html')) || Response.error(); }
  })());
});
