"use strict";
// Lógica de la app sin interfaz. Ejecutar todo con: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { calcularKm, etiquetasParadas, etiquetasSentidos, coloresInsignia, aCsv, zonaCercana, minutosCronometro } = require("../logica.js");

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

test("el CSV usa «;», coma decimal y marca los km aproximados", () => {
  const base = { fecha: "2026-12-10", tipo: "Autobús", ciudad: "Cádiz", lineaCodigo: "1", origen: "A", destino: 'B "sur"', espera: 3, trayecto: 12 };
  const [cab, f1, f2, f3] = aCsv([{ ...base, km: 4.5, aprox: true }, { ...base, km: 2, aprox: false }, { ...base, km: null }]).split("\r\n");
  assert.equal(cab, "fecha;tipo;ciudad;linea;origen;destino;km;espera_min;trayecto_min;km_aprox");
  assert.equal(f1, '"2026-12-10";"Autobús";"Cádiz";"1";"A";"B ""sur""";"4,5";"3";"12";"sí"');
  assert.match(f2, /;"2";"3";"12";"no"$/);
  assert.match(f3, /;"";"3";"12";""$/);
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
