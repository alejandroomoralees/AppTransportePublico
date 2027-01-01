"use strict";
// Lógica de la app sin interfaz. Ejecutar todo con: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { calcularKm, etiquetasParadas, etiquetasSentidos, coloresInsignia, aCsv, zonaCercana, minutosCronometro } = require("../logica.js");
const L = require("../logica.js");

// Paradas separadas ~1,1 km entre sí, salvo A2, que está a unos 11 m de A.
const datos = {
  stops: {
    A: ["Alfa", 40.00, -3.7], B: ["Beta", 40.01, -3.7], C: ["Gamma", 40.02, -3.7],
    D: ["Delta", 40.03, -3.7], E: ["Épsilon", 40.04, -3.7], A2: ["Alfa", 40.0001, -3.7],
  },
};
const LINEAL = [["A", 500], ["B", 1500], ["C", 3000], ["D", 4000]];
const CERRADA = [["A", 100], ["B", 1100], ["C", 2100], ["A", 3100]];
const LAZO = [["A", 0], ["B", 1000], ["C", 2000], ["B", 3000], ["D", 4000]];   // pasa dos veces por B

/* ---------- Km ---------- */

test("los km son la diferencia de metros entre las dos paradas", () => {
  assert.equal(calcularKm(datos, LINEAL, 1, 3), 2.5);
});

test("en una línea que no es circular, el destino anterior al origen no tiene km", () => {
  assert.equal(calcularKm(datos, LINEAL, 2, 1), null);
});

test("origen y destino iguales no tienen km si la línea no es circular", () => {
  assert.equal(calcularKm(datos, LINEAL, 1, 1), null);
  assert.equal(calcularKm(datos, LAZO, 1, 1), null);
});

test("si la línea pasa dos veces por el destino, cuenta la pasada posterior al origen", () => {
  assert.equal(calcularKm(datos, LAZO, 2, 1), 1);
});

test("si la línea pasa dos veces por el origen, cuenta la pasada elegida", () => {
  assert.equal(calcularKm(datos, LAZO, 1, 4), 3);
  assert.equal(calcularKm(datos, LAZO, 3, 4), 1);
});

test("en una circular se puede pasar por la cabecera", () => {
  assert.equal(calcularKm(datos, CERRADA, 2, 1), 2);
});

test("en una circular, volver a la misma parada es una vuelta completa", () => {
  for (const [i, j] of [[0, 0], [0, 3], [3, 0], [3, 3], [1, 1]]) {
    assert.equal(calcularKm(datos, CERRADA, i, j), 3, `de ${i} a ${j}`);
  }
});

test("es circular aunque el andén de llegada tenga otro id, si está al lado del de salida", () => {
  assert.equal(calcularKm(datos, [["A", 0], ["B", 1000], ["C", 2000], ["A2", 3000]], 2, 1), 2);
});

/* ---------- Etiquetas ---------- */

test("una parada por la que se pasa dos veces se distingue en la lista", () => {
  assert.deepEqual(etiquetasParadas(datos, LAZO), ["Alfa", "Beta", "Gamma", "Beta (2.ª pasada)", "Delta"]);
});

test("el cierre de una circular no se marca como segunda pasada", () => {
  assert.deepEqual(etiquetasParadas(datos, CERRADA), ["Alfa", "Beta", "Gamma", "Alfa"]);
});

const sentidos = (dirs) => etiquetasSentidos(datos, { dirs }).map(([, etiqueta]) => etiqueta);
const lista = (ids) => ids.split(" ").map((s, i) => [s, i * 1000]);

test("un sentido sin cabecera se llama «origen → destino»", () => {
  assert.deepEqual(sentidos({ 0: { headsign: "", stops: lista("A B C") } }), ["Alfa → Gamma"]);
});

test("con cabecera propia se usa tal cual si no se repite", () => {
  assert.deepEqual(sentidos({ 0: { headsign: "Centro", stops: lista("A B") }, 1: { headsign: "Playa", stops: lista("B A") } }),
    ["Centro", "Playa"]);
});

test("dos variantes con la misma cabecera se distinguen por dónde empiezan", () => {
  assert.deepEqual(sentidos({ 0: { headsign: "Centro", stops: lista("A B D") }, "0-1": { headsign: "Centro", stops: lista("C B D") } }),
    ["Centro · desde Alfa", "Centro · desde Gamma"]);
});

test("dos variantes con los mismos extremos se distinguen por una parada propia", () => {
  assert.deepEqual(sentidos({ 0: { stops: lista("A B D") }, "0-1": { stops: lista("A C D") } }),
    ["Alfa → Delta · por Beta", "Alfa → Delta · por Gamma"]);
});

test("una variante corta de otra se distingue por el número de paradas", () => {
  assert.deepEqual(sentidos({ 0: { stops: lista("A B C D") }, "0-1": { stops: lista("A B D") }, "0-2": { stops: lista("A D") } }),
    ["Alfa → Delta · por Gamma", "Alfa → Delta · 3 paradas", "Alfa → Delta · 2 paradas"]);
});

test("los dos sentidos de una circular se distinguen por la primera parada", () => {
  assert.deepEqual(sentidos({ 0: { stops: lista("A B C D A") }, 1: { stops: lista("A D C B A") } }),
    ["Alfa → Alfa · hacia Beta", "Alfa → Alfa · hacia Delta"]);
});

test("las variantes se ordenan por número, no como texto", () => {
  const dirs = { "0-10": { headsign: "J", stops: lista("A B") }, "0-2": { headsign: "I", stops: lista("A C") }, 0: { headsign: "H", stops: lista("A D") } };
  assert.deepEqual(sentidos(dirs), ["H", "I", "J"]);
});

/* ---------- Insignia de la línea ---------- */

test("se respetan los colores del operador si se leen bien", () => {
  assert.deepEqual(coloresInsignia("1B3B8B", "FFFFFF"), { fondo: "#1B3B8B", texto: "#FFFFFF" });
});

test("el texto pasa a negro si no se lee sobre un fondo claro", () => {
  assert.deepEqual(coloresInsignia("FFF200", "FFFFFF"), { fondo: "#FFF200", texto: "#000000" });
  assert.deepEqual(coloresInsignia("33ff00", undefined), { fondo: "#33ff00", texto: "#000000" });
});

test("una línea sin color tiene una insignia visible", () => {
  for (const vacio of ["", undefined, "#"]) {
    assert.deepEqual(coloresInsignia(vacio, "#FFFFFF"), { fondo: "#007AFF", texto: "#FFFFFF" });
  }
});

/* ---------- CSV ---------- */

test("el CSV lleva las columnas de la hoja, con «;» y coma decimal", () => {
  const t = { fecha: "2027-01-10", tipo: "Autobús", ciudad: "Cádiz", lineaCodigo: "1", origen: "A", destino: 'B "sur"', espera: 0, trayecto: null, km: 4.5, aprox: true };
  const [cab, f1] = aCsv([t]).split("\r\n").map((l) => l.split(";"));
  const dato = (columna) => f1[cab.indexOf(columna)];
  assert.deepEqual(cab, L.camposUrbano({}).map(([c]) => c));
  assert.equal(f1.length, cab.length);
  assert.equal(dato("Distancia (km)"), '"4,5"');
  assert.equal(dato("Parada de llegada"), '"B ""sur"""');
  assert.equal(dato("¿Km estimados?"), '"Sí"');
});

/* ---------- Columnas de la hoja «Urbano» ---------- */

const columnasDe = (t) => Object.fromEntries(L.camposUrbano(t).map(([c, v]) => [c, v]));

test("las columnas siguen el orden de la plantilla de Excel", () => {
  assert.deepEqual(L.camposUrbano({}).map(([c]) => c), [
    "Fecha", "Tiempo de espera (min)", "Duración (min)", "Tipo", "Empresa", "Parada de salida", "Línea", "¿Transbordo?",
    "¿A qué línea?", "Parada de llegada", "Distancia (km)", "Hora", "¿El primero que pasó?", "¿Sentado?", "Ocupación (1-3)",
    "¿Km estimados?", "Motivo", "Viaje", "Pago", "¿Qué abono?", "Precio (€)", "Observaciones",
  ]);
});

test("lo que no se sabe va vacío y el cero se conserva", () => {
  const vacio = columnasDe({ fecha: "2027-01-10", espera: null, trayecto: undefined, km: null });
  for (const c of ["Tiempo de espera (min)", "Duración (min)", "Distancia (km)", "¿Km estimados?", "¿El primero que pasó?", "Hora", "Precio (€)"]) assert.equal(vacio[c], "", c);
  const cero = columnasDe({ espera: 0, trayecto: 7, km: 3 });
  assert.deepEqual([cero["Tiempo de espera (min)"], cero["Duración (min)"], cero["¿Km estimados?"]], [0, 7, "No"]);
});

test("los km a ojo o aproximados se marcan como estimados", () => {
  assert.equal(columnasDe({ km: 3, kmOjo: "Sí" })["¿Km estimados?"], "Sí");
  assert.equal(columnasDe({ km: 3, kmOjo: "No" })["¿Km estimados?"], "No");
  assert.equal(columnasDe({ km: 3, aprox: true })["¿Km estimados?"], "Sí");
});

test("tipo y empresa salen con los nombres de la plantilla", () => {
  const nombre = (tipo, ciudad) => { const c = columnasDe({ tipo, ciudad }); return [c.Tipo, c.Empresa]; };
  assert.deepEqual(nombre("Tren", "Cercanías de Cádiz"), ["Cercanías", "Cercanías de Cádiz"]);
  assert.deepEqual(nombre("Metro", "TMB Barcelona"), ["Metro", "Metro de Barcelona"]);
  assert.deepEqual(nombre("Autobús", "TMB Barcelona"), ["Autobús", "TMB Barcelona"]);
  assert.deepEqual(nombre("Autobús", "Otro: Bus urbano de Jerez"), ["Autobús", "Bus urbano de Jerez"]);
});

test("una parada publicada en mayúsculas se escribe igual que en los demás datos", () => {
  const casos = { "ARGÜELLES": "Argüelles", "PUERTA DEL SUR": "Puerta del Sur", "AEROPUERTO T4": "Aeropuerto T4", "ALFONSO XIII": "Alfonso XIII",
    "ALCOBENDAS-SAN SEBASTIÁN DE LOS REYES": "Alcobendas-San Sebastián de los Reyes", "Cádiz-Estadio": "Cádiz-Estadio", "T1": "T1", "": "" };
  for (const [antes, despues] of Object.entries(casos)) assert.equal(L.nombreLimpio(antes), despues);
  assert.equal(L.nombreLimpio(undefined), "");
});

/* ---------- Ciudad según la ubicación ---------- */

test("la ubicación se traduce en la ciudad que tiene transportes allí", () => {
  assert.equal(zonaCercana(40.4169, -3.7035), "Madrid");       // Puerta del Sol
  assert.equal(zonaCercana(36.6850, -6.1261), "Cádiz");        // Jerez
  assert.equal(zonaCercana(41.9831, 2.8249), "Barcelona");     // Girona, con Rodalies
});

test("lejos de todas las ciudades con datos no se elige ninguna", () => {
  assert.equal(zonaCercana(43.2630, -2.9350), "");             // Bilbao
  assert.equal(zonaCercana(36.7213, -4.4214), "");             // Málaga
});

/* ---------- Cronómetro ---------- */

const hora = (hms) => new Date("2026-12-10T" + hms).getTime();

test("el cronómetro da los minutos de espera y de trayecto", () => {
  assert.deepEqual(minutosCronometro({ espero: hora("08:00:00"), subo: hora("08:06:00"), bajo: hora("08:31:00") }), { espera: 6, trayecto: 25 });
});

test("los minutos se redondean al más cercano", () => {
  assert.deepEqual(minutosCronometro({ espero: hora("08:00:00"), subo: hora("08:02:29"), bajo: hora("08:05:00") }), { espera: 2, trayecto: 3 });
});

test("lo que aún no se ha marcado queda sin minutos", () => {
  assert.deepEqual(minutosCronometro({}), { espera: null, trayecto: null });
  assert.deepEqual(minutosCronometro({ espero: hora("08:00:00") }), { espera: null, trayecto: null });
  assert.deepEqual(minutosCronometro({ subo: hora("08:00:00"), bajo: hora("08:10:00") }), { espera: null, trayecto: 10 });
});

test("si cambia la hora del móvil hacia atrás no salen minutos negativos", () => {
  assert.deepEqual(minutosCronometro({ espero: hora("08:05:00"), subo: hora("08:00:00") }), { espera: 0, trayecto: null });
});

test("la hora es la de llegada a la parada o, sin ella, la de subida", () => {
  const a = new Date(2027, 0, 5, 8, 42).getTime(), b = new Date(2027, 0, 5, 8, 47).getTime();
  assert.equal(L.horaCronometro({ espero: a, subo: b }), "08:42");
  assert.equal(L.horaCronometro({ subo: b }), "08:47");
  assert.equal(L.horaCronometro({}), "");
});

/* ---------- Buscador, parada cercana, habituales y resumen ---------- */

test("el buscador ignora tildes, mayúsculas y orden de las palabras", () => {
  const t = ["Méndez Álvaro", "Atocha", "ÁLVARO MÉNDEZ-Norte"];
  assert.deepEqual(L.buscar(t, "alvaro mendez"), [0, 2]);
  assert.deepEqual(L.buscar(t, "  "), [0, 1, 2]);
  assert.deepEqual(L.buscar(t, "zzz"), []);
});

test("al buscar línea sale primero el código exacto y luego los que empiezan igual", () => {
  const t = ["15 · Sol", "151 · Alcobendas", "5 · Sol", "51 · Plaza", "N5 · Noche"];
  assert.deepEqual(L.buscar(t, "5", true), [2, 3, 0, 1, 4]);
  assert.deepEqual(L.buscar(t, "5"), [0, 1, 2, 3, 4]);         // las paradas siguen el orden de la línea
});

const LINEA = {
  stops: { a: ["Alfa", 40, -3.7], b: ["Beta", 40.01, -3.7], c: ["Ce", 40.02, -3.7], d: ["De", 40.03, -3.7] },
  routes: {
    r1: { code: "7", name: "Alfa – De", dirs: {
      "0": { headsign: "De", stops: [["a", 0], ["b", 1100], ["c", 2200], ["d", 3300]] },
      "1": { headsign: "Alfa", stops: [["d", 0], ["c", 1100], ["b", 2200], ["a", 3300]] } } },
    r2: { code: "8", name: "Otra", dirs: { "0": { headsign: "", stops: [["a", 0], ["d", 3300]] } } },
  },
};

test("la parada más cercana da su posición y la distancia", () => {
  const p = L.paradaCercana(LINEA, LINEA.routes.r1.dirs["1"].stops, 40.0105, -3.7);
  assert.equal(p.i, 2);
  assert.ok(Math.abs(p.metros - 56) < 2, String(p.metros));
});

test("un trayecto guardado se localiza en el sentido en el que se puede hacer", () => {
  const t = { lineaCodigo: "7", lineaNombre: "Alfa – De", origen: "Ce", destino: "Alfa", km: 2.2 };
  assert.deepEqual(L.localizarTrayecto(LINEA, t), { linea: "r1", sentido: "1", origen: 1, destino: 3 });
  // Si la línea cambió de nombre al actualizar los datos, vale el código cuando no hay dudas.
  assert.equal(L.localizarTrayecto(LINEA, { ...t, lineaNombre: "Antiguo" }).linea, "r1");
  assert.equal(L.localizarTrayecto(LINEA, { ...t, destino: "Suprimida" }), null);
});

test("entre variantes se localiza la que da los km guardados", () => {
  const datos = { stops: LINEA.stops, routes: { r: { code: "1", name: "X", dirs: {
    "0": { stops: [["a", 0], ["b", 5000], ["c", 9000]] }, "0-1": { stops: [["a", 0], ["c", 2200]] } } } } };
  const t = { lineaCodigo: "1", lineaNombre: "X", origen: "Alfa", destino: "Ce", km: 2.2 };
  assert.equal(L.localizarTrayecto(datos, t).sentido, "0-1");
});

const VIAJES = [
  { fecha: "2025-12-31", tipo: "Metro", ciudad: "Metro", lineaCodigo: "1", lineaNombre: "U", color: "#111111", colorTexto: "#FFFFFF", origen: "A", destino: "B", km: 2, espera: 4, trayecto: 10 },
  { fecha: "2026-01-05", tipo: "Metro", ciudad: "Metro", lineaCodigo: "1", lineaNombre: "U", color: "#111111", colorTexto: "#FFFFFF", origen: "A", destino: "B", km: 2.1, espera: 2, trayecto: 12 },
  { fecha: "2026-01-20", tipo: "Autobús", ciudad: "Bus", lineaCodigo: "1", lineaNombre: "V", color: "#222222", colorTexto: "#FFFFFF", origen: "C", destino: "D", km: 5, espera: 9, trayecto: 20 },
  { fecha: "2026-03-01", tipo: "Metro", ciudad: "Metro", lineaCodigo: "1", lineaNombre: "U", color: "#111111", colorTexto: "#FFFFFF", origen: "B", destino: "A", km: 2.1, espera: 3, trayecto: 11 },
  { fecha: "2026-03-02", tipo: "Otro", ciudad: "Otro: Barco", lineaCodigo: "", lineaNombre: "", origen: "", destino: "", km: null, espera: 1, trayecto: 5 },
];

test("los habituales van por número de veces y, a igualdad, el más reciente", () => {
  const h = L.habituales(VIAJES, 2);
  assert.deepEqual(h.map((t) => [t.origen, t.destino, t.veces]), [["A", "B", 2], ["B", "A", 1]]);
  assert.equal(L.habituales(VIAJES, 9).length, 3);              // sin línea ni paradas no se puede repetir
});

test("el resumen de un año suma solo sus trayectos y los reparte por meses", () => {
  const r = L.resumen(VIAJES, "2026");
  assert.deepEqual([r.viajes, r.km, r.espera, r.trayecto, r.sinKm], [4, 9.2, 15, 48, 1]);
  assert.equal(r.periodos.length, 12);
  assert.deepEqual(r.periodos.map((p) => p.viajes), [2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([r.periodos[0].km, r.periodos[0].espera], [7.1, 11]);
});

test("el resumen ordena transportes y líneas, sin mezclar líneas de operadores distintos", () => {
  const r = L.resumen(VIAJES, "2026");
  assert.deepEqual(r.tipos.map((t) => [t.tipo, t.viajes]), [["Metro", 2], ["Autobús", 1], ["Otro", 1]]);
  assert.deepEqual(r.lineas.map((l) => [l.operador, l.codigo, l.viajes, l.km, l.esperaMedia]), [["Metro", "1", 2, 4.2, 2.5], ["Bus", "1", 1, 5, 9]]);
});

test("la espera media no cuenta los trayectos sin espera apuntada", () => {
  const t = { ...VIAJES[0], fecha: "2027-01-02" };
  const media = (...esperas) => L.resumen(esperas.map((espera) => ({ ...t, espera })), "2027").lineas[0].esperaMedia;
  assert.equal(media(4, null), 4);
  assert.equal(media(4, 0), 2);
  assert.equal(media(null), null);
});

test("un trayecto con las paradas a mano no se ofrece para repetir", () => {
  assert.equal(L.habituales([{ ...VIAJES[0], manual: true }], 5).length, 0);
});

test("el resumen de todo reparte por años, incluidos los que no tienen trayectos", () => {
  const r = L.resumen([...VIAJES, { ...VIAJES[0], fecha: "2023-05-05" }], "");
  assert.deepEqual(r.periodos.map((p) => [p.clave, p.viajes]), [["2023", 1], ["2024", 0], ["2025", 1], ["2026", 4]]);
  assert.deepEqual(L.resumen([], "").periodos, []);
});

test("los minutos se leen como horas a partir de 60", () => {
  assert.deepEqual([0, 45, 60, 125, 6000].map(L.duracion), ["0 min", "45 min", "1 h", "2 h 5 min", "100 h"]);
});

test("un trayecto se reconoce aunque los datos nuevos cambien mayúsculas o tildes", () => {
  const t = { ...VIAJES[0], lineaCodigo: "7", lineaNombre: "ALFA – DÉ", origen: "ALFA", destino: "Cé", km: 2.2 };
  assert.deepEqual(L.localizarTrayecto(LINEA, t), { linea: "r1", sentido: "0", origen: 0, destino: 2 });
  assert.equal(L.habituales([VIAJES[0], { ...VIAJES[0], origen: "á" }], 5).length, 1);
});
