/* コショウノベル: ネットなしでも開けるように、ぜんぶの部品をしまっておく */
const VER = 'kn-1797430320';
const FILES = ["", "app.js", "audio.js", "compiler.js", "engine.wasm", "engine/engines.zip", "exporter.js", "fontgen.js", "fonts/LICENSE-Noto.txt", "fonts/NotoSansJP-sub.otf", "fonts/NotoSerifJP-sub.otf", "icon-180.png", "icon-192.png", "icon-512.png", "index.html", "model.js", "player.js", "sample/bg/night.jpg", "sample/bg/room.png", "sample/bgm/daily.mp3", "sample/cg/CG01_a.png", "sample/cg/CG01_b.png", "sample/chara/haru.png", "sample/chara/yuki_angry.png", "sample/chara/yuki_smile.png", "sample/system/title.png", "skins.js", "store.js", "style.css", "zip.js"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VER).then(c => c.addAll(FILES.map(f => './' + f))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).catch(() => caches.match('./index.html'))));
});
