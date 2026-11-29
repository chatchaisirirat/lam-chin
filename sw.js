/* Service worker: เก็บตัวแอปไว้ในเครื่อง เปิดได้แม้ไม่มีเน็ต และอัปเดตเองเมื่อมีเวอร์ชันใหม่ */
var VERSION = 'lam-chin-v1.0.0';
var FONT_CACHE = 'lc-fonts-v1';
var SHELL = [
  './',
  './index.html',
  './app.js',
  './phrases.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION)
      .then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('lam-chin-') === 0 && k !== VERSION; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function timeout(ms) {
  return new Promise(function (_, reject) { setTimeout(function () { reject(new Error('timeout')); }, ms); });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // ไฟล์ของแอปเอง: ลองเน็ตก่อน (ได้เวอร์ชันล่าสุด) ถ้าช้าหรือไม่มีเน็ตใช้ของในเครื่อง
  if (url.origin === self.location.origin) {
    e.respondWith(
      Promise.race([fetch(req), timeout(4000)])
        .then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(VERSION).then(function (c) { c.put(req, copy); });
          }
          return res;
        })
        .catch(function () {
          return caches.match(req, { ignoreSearch: true }).then(function (hit) {
            return hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error());
          });
        })
    );
    return;
  }

  // ฟอนต์จาก Google Fonts: เก็บไว้ใช้ซ้ำ
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.open(FONT_CACHE).then(function (c) {
        return c.match(req).then(function (hit) {
          if (hit) return hit;
          return fetch(req).then(function (res) {
            if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
            return res;
          });
        });
      })
    );
  }
  // บริการแปล: ไม่แตะ ปล่อยให้ไปที่เน็ตตามปกติ
});
