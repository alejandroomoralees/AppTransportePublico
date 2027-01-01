"use strict";

// Cálculos de la app que no tocan la pantalla. app.js los usa como funciones globales y los
// tests (tests/logica.test.js) los cargan con require.
//
// «lista» es siempre la lista de paradas de un sentido: [[id_parada, metros], ...]. Las paradas
// se identifican por su posición en ella y no por su id, porque una línea puede pasar varias
// veces por la misma parada.

/* ---------- Km ---------- */

// Un sentido es circular si termina donde empieza: misma parada, o paradas a menos de
// 200 m (algunos GTFS usan ids distintos para el andén de salida y el de llegada).
// Se mira por sentido y no por línea: en una línea marcada «circular» puede haber
// sentidos o ramales que no cierran el bucle.
function esCircular(datos, lista) {
  if (lista.length < 2) return false;
  const a = lista[0][0], z = lista[lista.length - 1][0];
  if (a === z) return true;
  const pa = datos.stops[a], pz = datos.stops[z];
  if (!pa || !pz || pa[1] == null || pz[1] == null) return false;
  const rad = Math.PI / 180;
  const dLat = (pz[1] - pa[1]) * rad;
  const dLon = (pz[2] - pa[2]) * rad * Math.cos(((pa[1] + pz[1]) / 2) * rad);
  return Math.hypot(dLat, dLon) * 6371000 < 200;
}

// Km a lo largo del trazado entre las posiciones i (origen) y j (destino).
// null si en ese sentido no se puede ir de una a otra.
function calcularKm(datos, lista, i, j) {
  const circular = esCircular(datos, lista);
  const total = lista[lista.length - 1][1] - lista[0][1];
  if (lista[i][0] === lista[j][0] && circular) return total / 1000;   // vuelta completa
  if (i === j) return null;
  if (j < i) {
    // Se eligió una pasada anterior al origen: vale la siguiente vez que pase por esa parada.
    const otra = lista.findIndex(([id], n) => n > i && id === lista[j][0]);
    if (otra !== -1) j = otra;
    else if (circular) return (total - lista[i][1] + lista[j][1]) / 1000;
    else return null;
  }
  return (lista[j][1] - lista[i][1]) / 1000;
}

/* ---------- Textos de los desplegables ---------- */

function etiquetasParadas(datos, lista) {
  const pasadas = {};
  return lista.map(([id], n) => {
    pasadas[id] = (pasadas[id] || 0) + 1;
    const cierre = n === lista.length - 1 && id === lista[0][0];
    return datos.stops[id][0] + (pasadas[id] > 1 && !cierre ? ` (${pasadas[id]}.ª pasada)` : "");
  });
}

// [[clave, texto], ...] de los sentidos de una línea. El texto es la cabecera que trae el operador
// o, si no la hay, «origen → destino». Muchas líneas tienen variantes con la misma cabecera: a esas
// se les añade lo primero que las distinga (dónde empiezan, por dónde pasan, cuántas paradas...).
function etiquetasSentidos(datos, ruta) {
  const sentidos = Object.keys(ruta.dirs)
    .sort((a, b) => a.localeCompare(b, "es", { numeric: true }))
    .map((clave) => {
      const { headsign, stops } = ruta.dirs[clave];
      const nombres = stops.map(([id]) => datos.stops[id][0]);
      const ini = nombres[0], fin = nombres[nombres.length - 1];
      const km = (stops[stops.length - 1][1] - stops[0][1]) / 1000;
      return { clave, headsign, nombres, ini, fin, km, circular: esCircular(datos, stops), texto: headsign || ini + " → " + fin };
    });

  const distintivos = [
    (s) => (s.headsign ? "desde " + s.ini : ""),
    (s) => (s.headsign ? "hasta " + s.fin : ""),
    (s) => (s.circular ? "hacia " + s.nombres[1] : ""),
    (s, grupo) => {
      const propia = s.nombres.find((n) => grupo.every((o) => o === s || !o.nombres.includes(n)));
      return propia ? "por " + propia : "";
    },
    (s) => s.nombres.length + " paradas",
    (s) => s.km.toFixed(1).replace(".", ",") + " km",
    (s, grupo) => "variante " + (grupo.indexOf(s) + 1),
  ];
  for (const distintivo of distintivos) {
    const grupos = {};
    sentidos.forEach((s) => (grupos[s.texto] = grupos[s.texto] || []).push(s));
    for (const grupo of Object.values(grupos)) {
      if (grupo.length < 2) continue;
      const extras = grupo.map((s) => distintivo(s, grupo));
      if (new Set(extras).size < 2) continue;          // no distingue nada: se prueba el siguiente
      grupo.forEach((s, n) => { if (extras[n]) s.texto += " · " + extras[n]; });
    }
  }
  return sentidos.map((s) => [s.clave, s.texto]);
}

/* ---------- Insignia de la línea ---------- */

function contraste(a, b) {
  const luz = (hex) => {
    const [r, g, z] = [1, 3, 5].map((n) => parseInt(hex.slice(n, n + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * z;
  };
  const x = luz(a), y = luz(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Colores del operador (con o sin «#»), salvo que falten o que el texto no se lea sobre el fondo:
// algunos feeds no traen el color del texto y dejarían blanco sobre amarillo.
function coloresInsignia(color, colorTexto) {
  const hex = (c, defecto) => {
    const v = String(c || "").replace("#", "");
    return "#" + (/^[0-9a-f]{6}$/i.test(v) ? v : defecto);
  };
  const fondo = hex(color, "007AFF"), texto = hex(colorTexto, "FFFFFF");
  if (contraste(fondo, texto) >= 2) return { fondo, texto };
  return { fondo, texto: contraste(fondo, "#000000") > contraste(fondo, "#FFFFFF") ? "#000000" : "#FFFFFF" };
}

/* ---------- Ciudad según la ubicación ---------- */

// Centro de cada ciudad y radio que cubre las paradas de todos sus operadores (los tests lo comprueban).
const ZONAS = {
  "Barcelona": { lat: 41.39, lon: 2.17, radioKm: 200 },      // Rodalies llega hasta Caspe
  "Cádiz": { lat: 36.53, lon: -6.20, radioKm: 70 },
  "Granada": { lat: 37.17, lon: -3.60, radioKm: 25 },
  "Madrid": { lat: 40.42, lon: -3.70, radioKm: 130 },        // interurbanos, hasta Castilla-La Mancha
  "Sevilla": { lat: 37.39, lon: -5.98, radioKm: 30 },
};

// Ciudad más cercana entre las que llegan hasta ese punto, o "" si no hay ninguna.
function zonaCercana(lat, lon) {
  let mejor = "", minimo = Infinity;
  for (const [nombre, z] of Object.entries(ZONAS)) {
    const km = Math.hypot(lat - z.lat, (lon - z.lon) * Math.cos((z.lat * Math.PI) / 180)) * 111.2;
    if (km <= z.radioKm && km < minimo) { mejor = nombre; minimo = km; }
  }
  return mejor;
}

/* ---------- Cronómetro ---------- */

// marcas: { espero, subo, bajo } en milisegundos. null en lo que aún no se puede saber.
function minutosCronometro({ espero, subo, bajo }) {
  const minutos = (a, b) => (a && b ? Math.max(0, Math.round((b - a) / 60000)) : null);
  return { espera: minutos(espero, subo), trayecto: minutos(subo, bajo) };
}

// Hora local («08:42») a la que se llegó a la parada o, si no se marcó, a la que se subió. "" si no hay marcas.
function horaCronometro({ espero, subo }) {
  const d = new Date(espero || subo || NaN);
  return isNaN(d) ? "" : [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":");
}

/* ---------- Buscador de los desplegables ---------- */

const normalizar = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Posiciones de los textos que contienen todas las palabras escritas. Con porCodigo (líneas), sale
// primero la que tiene ese código y luego las que empiezan por él.
function buscar(textos, consulta, porCodigo) {
  const q = normalizar(consulta).trim(), palabras = q.split(/\s+/);
  const orden = (t) => (t.startsWith(q + " ") ? 0 : t.startsWith(q) ? 1 : 2);
  const hallados = textos.map((t, i) => [i, normalizar(t)]).filter(([, t]) => palabras.every((p) => t.includes(p)));
  if (porCodigo && q) hallados.sort((a, b) => orden(a[1]) - orden(b[1]) || a[0] - b[0]);
  return hallados.map(([i]) => i);
}

// Parada de la lista más cercana a un punto: { i, metros }.
function paradaCercana(datos, lista, lat, lon) {
  let mejor = null;
  lista.forEach(([id], i) => {
    const [, la, lo] = datos.stops[id];
    if (la == null || lo == null) return;
    const metros = Math.hypot(la - lat, (lo - lon) * Math.cos((lat * Math.PI) / 180)) * 111195;
    if (!mejor || metros < mejor.metros) mejor = { i, metros };
  });
  return mejor;
}

/* ---------- Trayectos habituales ---------- */

// Los más repetidos y, a igualdad, los más recientes. Solo los que tienen línea y paradas de los datos
// (las escritas a mano no se pueden volver a localizar).
function habituales(lista, max) {
  const grupos = new Map();
  for (const t of lista) {
    if (t.manual || !t.lineaCodigo || !t.origen || !t.destino) continue;
    const clave = [t.tipo, t.ciudad, t.lineaCodigo, normalizar(t.origen), normalizar(t.destino)].join("|");
    const g = grupos.get(clave) || { veces: 0, fecha: "" };
    grupos.set(clave, { ...(t.fecha >= g.fecha ? t : g), veces: g.veces + 1 });
  }
  return [...grupos.values()].sort((a, b) => b.veces - a.veces || b.fecha.localeCompare(a.fecha)).slice(0, max);
}

// Busca un trayecto guardado en los datos actuales: { linea, sentido, origen, destino } (paradas por
// posición), o null si ya no existe. Entre variantes, la que más se acerca a los km guardados.
function localizarTrayecto(datos, t) {
  const mismas = Object.entries(datos.routes).filter(([, r]) => r.code === t.lineaCodigo);
  const exactas = mismas.filter(([, r]) => normalizar(r.name) === normalizar(t.lineaNombre));
  const candidatas = exactas.length ? exactas : mismas.length === 1 ? mismas : [];
  let mejor = null, minimo = Infinity;
  for (const [linea, ruta] of candidatas) {
    for (const [sentido, { stops }] of Object.entries(ruta.dirs)) {
      const donde = (nombre) => stops.flatMap(([id], i) => (normalizar(datos.stops[id][0]) === normalizar(nombre) ? [i] : []));
      for (const origen of donde(t.origen)) for (const destino of donde(t.destino)) {
        const km = calcularKm(datos, stops, origen, destino);
        const dif = km === null ? Infinity : Math.abs(km - (t.km ?? km));
        if (dif < minimo) { minimo = dif; mejor = { linea, sentido, origen, destino }; }
      }
    }
  }
  return mejor;
}

/* ---------- Resumen ---------- */

const aDecimas = (n) => Math.round(n * 10) / 10;

// Totales de un año («2026») o de todo (""), con el reparto por meses (o por años), transportes y líneas.
function resumen(lista, anio) {
  const suyos = lista.filter((t) => !anio || t.fecha.startsWith(anio + "-"));
  const sumar = (ts) => ({
    viajes: ts.length,
    km: aDecimas(ts.reduce((s, t) => s + (t.km || 0), 0)),
    espera: ts.reduce((s, t) => s + (t.espera || 0), 0),
    trayecto: ts.reduce((s, t) => s + (t.trayecto || 0), 0),
  });
  // Un trayecto sin espera apuntada no cuenta como cero.
  const media = (ts) => {
    const con = ts.filter((t) => t.espera !== null && t.espera !== undefined);
    return con.length ? aDecimas(con.reduce((s, t) => s + t.espera, 0) / con.length) : null;
  };
  const agrupar = (ts, clave) => {
    const g = new Map();
    ts.forEach((t) => g.set(clave(t), [...(g.get(clave(t)) || []), t]));
    return [...g.values()].map((v) => [v[v.length - 1], { ...sumar(v), esperaMedia: media(v) }])
      .sort((a, b) => b[1].viajes - a[1].viajes || b[1].km - a[1].km);
  };

  let claves = [];
  if (anio) claves = Array.from({ length: 12 }, (_, m) => `${anio}-${String(m + 1).padStart(2, "0")}`);
  else if (suyos.length) {
    const anios = suyos.map((t) => Number(t.fecha.slice(0, 4)));
    for (let a = Math.min(...anios); a <= Math.max(...anios); a++) claves.push(String(a));
  }
  return {
    ...sumar(suyos),
    sinKm: suyos.filter((t) => t.km === null || t.km === undefined).length,
    periodos: claves.map((clave) => ({ clave, ...sumar(suyos.filter((t) => t.fecha.startsWith(clave))) })),
    tipos: agrupar(suyos, (t) => t.tipo).map(([t, suma]) => ({ tipo: t.tipo, ...suma })),
    lineas: agrupar(suyos.filter((t) => t.lineaCodigo), (t) => [t.ciudad, t.lineaCodigo, t.lineaNombre].join("|"))
      .map(([t, suma]) => ({ codigo: t.lineaCodigo, nombre: t.lineaNombre, operador: t.ciudad, color: t.color, colorTexto: t.colorTexto,
        ...suma })),
  };
}

function duracion(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return !h ? m + " min" : h + " h" + (m ? ` ${m} min` : "");
}

/* ---------- Columnas de la hoja «Urbano» ---------- */

const MENORES = new Set(["a", "al", "de", "del", "el", "en", "la", "las", "los", "y"]);

// Algunos operadores publican las paradas en mayúsculas y otros no («ARGÜELLES» y «Argüelles»). Se dejan
// iguales para que en la hoja no cuenten como dos paradas distintas. Lo que ya lleva minúsculas no se toca.
function nombreLimpio(nombre) {
  const t = String(nombre ?? "").trim().replace(/\s+/g, " ");
  if (t !== t.toUpperCase() || !/\p{L}{3}/u.test(t)) return t;
  return t.split(" ").map((palabra, i) => {
    if (/\d/.test(palabra) || /^[IVX]+$/.test(palabra)) return palabra;             // T4, Alfonso XIII
    const min = palabra.toLowerCase();
    if (i && MENORES.has(min)) return min;
    return min.replace(/(^|[^\p{L}])(\p{L})/gu, (_, antes, letra) => antes + letra.toUpperCase());
  }).join(" ");
}

function nombreEmpresa({ tipo, ciudad }) {
  if (tipo === "Metro" && ciudad === "TMB Barcelona") return "Metro de Barcelona";    // el autobús se llama igual
  return String(ciudad ?? "").replace(/^Otro: /, "");
}

// Un trayecto como [columna, valor, tipo de dato], en el mismo orden que la hoja «Urbano» de la plantilla.
// "" es «no se sabe»: nunca se sustituye por 0 ni por No.
function camposUrbano(t) {
  const num = (v) => (v === null || v === undefined || v === "" ? "" : Number(v));
  const txt = (v) => String(v ?? "");
  const km = num(t.km);
  return [
    ["Fecha", t.fecha, "fecha"],
    ["Tiempo de espera (min)", num(t.espera), "numero"],
    ["Duración (min)", num(t.trayecto), "numero"],
    ["Tipo", t.tipo === "Tren" ? "Cercanías" : txt(t.tipo), "texto"],
    ["Empresa", nombreEmpresa(t), "texto"],
    ["Parada de salida", nombreLimpio(t.origen), "texto"],
    ["Línea", txt(t.lineaCodigo), "texto"],
    ["¿Transbordo?", txt(t.transbordo), "texto"],
    ["¿A qué línea?", txt(t.transbordoLinea), "texto"],
    ["Parada de llegada", nombreLimpio(t.destino), "texto"],
    ["Distancia (km)", km, "numero"],
    ["Hora", txt(t.hora), "hora"],
    ["¿El primero que pasó?", txt(t.primero), "texto"],
    ["¿Sentado?", txt(t.sentado), "texto"],
    ["Ocupación (1-3)", num(t.ocupacion), "numero"],
    ["¿Km estimados?", km === "" ? "" : t.aprox || t.kmOjo === "Sí" ? "Sí" : "No", "texto"],
    ["Motivo", txt(t.motivo), "texto"],
    ["Viaje", txt(t.viaje), "texto"],
    ["Pago", txt(t.pago), "texto"],
    ["¿Qué abono?", txt(t.abono), "texto"],
    ["Precio (€)", num(t.precio), "numero"],
    ["Observaciones", txt(t.obs), "texto"],
  ];
}

/* ---------- CSV ---------- */

// Mismas columnas que la hoja «Urbano». Formato de Excel en español: separador «;» y coma decimal.
function aCsv(lista) {
  const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const filas = lista.map((t) => camposUrbano(t)
    .map(([, valor, tipo]) => q(tipo === "numero" ? String(valor).replace(".", ",") : valor)).join(";"));
  return [camposUrbano({}).map(([columna]) => columna).join(";"), ...filas].join("\r\n");
}

if (typeof module !== "undefined") module.exports = {
  ZONAS, zonaCercana, minutosCronometro, horaCronometro, esCircular, calcularKm, etiquetasParadas, etiquetasSentidos, coloresInsignia,
  buscar, paradaCercana, habituales, localizarTrayecto, resumen, duracion, nombreLimpio, camposUrbano, aCsv,
};
