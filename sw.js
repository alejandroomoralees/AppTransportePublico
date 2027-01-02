// Service worker: cachea la app y los datos para que funcione sin conexion.
// Al cambiar cualquier archivo, sube el numero de VERSION para forzar la actualizacion.
const VERSION = "v35";
const CACHE = "trayectos-" + VERSION;
const ARCHIVOS = [
  "./", "index.html", "logica.js", "medios.js", "app.js", "formularios.js", "manifest.json",
  "icon-192.png", "icon-512.png", "icons/transport/bus.svg", "icons/transport/tram.svg", "icons/transport/metro.svg", "icons/transport/train.svg",
  "icons/transport/urbano.svg", "icons/transport/coche.svg", "icons/transport/tren.svg", "icons/transport/autobus.svg", "icons/transport/avion.svg",
  "icons/transport/otros.svg", "icons/transport/pasos.svg", "icons/transport/gastos.svg", "icons/transport/viajes.svg", "icons/transport/abonos.svg",
  "data/bahia-cadiz.json", "data/trambahia.json", "data/cercanias-cadiz.json", "data/urbano-cadiz.json", "data/madrid-metro.json", "data/cercanias-madrid.json", "data/tmb-barcelona-metro.json", "data/tmb-barcelona-bus.json", "data/rodalies-catalunya.json", "data/interurbanos-madrid.json", "data/urbano-madrid.json", "data/emt-madrid.json", "data/tussam-sevilla.json", "data/metrocentro-sevilla.json", "data/metro-ligero-madrid.json", "data/metro-granada.json", "data/aeropuertos.json",
];

self.addEventListener("install", (e) => {
  // «reload» evita la caché HTTP del navegador: GitHub Pages deja guardar cada fichero 10 minutos y,
  // sin esto, una versión nueva podía quedarse con ficheros de la anterior hasta la siguiente.
  const pedidos = ARCHIVOS.map((url) => new Request(url, { cache: "reload" }));
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(pedidos)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  if (new URL(e.request.url).origin !== self.location.origin) return;   // Google Sheets, etc.: sin caché
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      // Solo se guardan respuestas correctas: un 404 o 500 no debe quedarse en caché para siempre.
      if (res.ok) {
        const copia = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copia));
      }
      return res;
    }).catch((err) => {
      // Sin conexión: la app se abre igualmente, pero a un JSON no se le devuelve el HTML.
      if (e.request.mode === "navigate") return caches.match("index.html");
      throw err;
    }))
  );
});
