// PelletsApp : copie hors-ligne (mode sans réseau)
// Garde sur l'appareil une copie de l'app et des deux outils qu'elle charge (Tailwind, Chart.js).
// - La page : réseau d'abord (pour recevoir les mises à jour), copie si pas de réseau.
// - Les outils : copie d'abord (ils ne changent pas), réseau la première fois.
// Tes données ne passent pas par ici : elles restent dans la mémoire de l'app comme avant.

const CACHE = 'pelletsapp-v28';
const PAGE_TIMEOUT_MS = 4000; // réseau trop lent : on prend la copie

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE)
            .then(cache => cache.add(new Request('./index.html', { cache: 'reload' })).catch(() => {}))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin === self.location.origin) {
        event.respondWith(pageNetworkFirst(req, url));
    } else {
        event.respondWith(toolCacheFirst(req));
    }
});

// Une seule copie de la page, quelle que soit l'adresse (?v=26, dossier, index.html)
function pageKey(url) {
    const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    return url.origin + path;
}

async function pageNetworkFirst(req, url) {
    const cache = await caches.open(CACHE);
    const key = pageKey(url);
    const network = fetch(req).then(res => {
        if (res && res.ok) cache.put(key, res.clone());
        return res;
    });
    const cached = await cache.match(key);
    if (!cached) return network; // première visite : il faut le réseau
    const timeout = new Promise(resolve => setTimeout(() => resolve(null), PAGE_TIMEOUT_MS));
    try {
        const res = await Promise.race([network, timeout]);
        return res || cached;
    } catch (e) {
        return cached; // pas de réseau
    }
}

async function toolCacheFirst(req) {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req);
    if (cached) return cached;
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
}
