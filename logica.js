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

/* ---------- CSV ---------- */

// Formato de Excel en español: separador «;» y coma decimal, para que abra en columnas.
function aCsv(lista) {
  const cab = ["fecha", "tipo", "ciudad", "linea", "origen", "destino", "km", "espera_min", "trayecto_min", "km_aprox"];
  const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const filas = lista.map((t) => {
    const sinKm = t.km === null || t.km === undefined;
    return [t.fecha, t.tipo, t.ciudad, t.lineaCodigo, t.origen, t.destino,
      sinKm ? "" : String(t.km).replace(".", ","), t.espera, t.trayecto, sinKm ? "" : (t.aprox ? "sí" : "no")].map(q).join(";");
  });
  return [cab.join(";"), ...filas].join("\r\n");
}

if (typeof module !== "undefined") module.exports = { ZONAS, zonaCercana, minutosCronometro, esCircular, calcularKm, etiquetasParadas, etiquetasSentidos, coloresInsignia, aCsv };
