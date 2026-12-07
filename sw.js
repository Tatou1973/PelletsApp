// PelletsApp : copie hors-ligne (mode sans réseau)
// Garde sur l'appareil une copie de l'app et des deux outils qu'elle charge (Tailwind, Chart.js).
// - La page : réseau d'abord (pour recevoir les mises à jour tout de suite), copie si pas de réseau,
//   si le réseau est trop lent, ou si le serveur répond par une erreur.
// - Les outils : copie d'abord (ils ne changent pas), réseau la première fois.
// - Tout le reste (la météo notamment) passe directement par le réseau, sans copie.
// Tes données ne passent pas par ici : elles restent dans la mémoire de l'app.

const CACHE = 'pelletsapp-v31';
// Seuls ces outils sont gardés en copie (ils ne changent jamais à adresse égale)
const TOOL_HOSTS = ['cdn.tailwindcss.com', 'cdn.jsdelivr.net', 'cdn-icons-png.flaticon.com'];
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
    } else if (TOOL_HOSTS.includes(url.hostname)) {
        event.respondWith(toolCacheFirst(req));
    }
    // autres adresses (météo…) : le navigateur s'en occupe normalement, rien n'est gardé
});

// Une seule copie de la page, quelle que soit l'adresse (?v=26, dossier, index.html)
function pageKey(url) {
    const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    return url.origin + path;
}

// Réponse "propre" (une réponse issue d'une redirection ne peut pas servir à ouvrir une page)
function cleanResponse(res) {
    if (!res || !res.redirected) return res;
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

async function pageNetworkFirst(req, url) {
    const cache = await caches.open(CACHE);
    const key = pageKey(url);
    // "no-cache" : on vérifie toujours auprès du serveur s'il y a une nouvelle version
    const network = fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })).then(res => {
        res = cleanResponse(res);
        if (res && res.ok) cache.put(key, res.clone());
        return res;
    });
    network.catch(() => {}); // une erreur réseau tardive n'est pas un problème : la copie a déjà servi
    const cached = await cache.match(key);
    if (!cached) return network; // première visite : il faut le réseau
    const timeout = new Promise(resolve => setTimeout(() => resolve(null), PAGE_TIMEOUT_MS));
    try {
        const res = await Promise.race([network, timeout]);
        return (res && res.ok) ? res : cached; // erreur du serveur (404, 500…) ou trop lent : la copie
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
