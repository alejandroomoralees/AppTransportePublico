"use strict";
// Code.gs ejecutado contra una imitación de Google Sheets.
const test = require("node:test");
const assert = require("node:assert/strict");
const { crearScript } = require("./appsScript.js");
const { camposUrbano } = require("../logica.js");

const TRAYECTO = { fecha: "2027-01-05", tipo: "Metro", ciudad: "Metro de Madrid", lineaCodigo: "6", origen: "ARGÜELLES", destino: "PRÍNCIPE PÍO",
  km: 1.5, espera: 0, trayecto: null, hora: "08:42", pago: "Abono Joven", viaje: "Sierra" };
const guardar = (id, t) => ({ accion: "guardar", hoja: "Urbano", id, campos: camposUrbano(t) });
const fila = (hoja, n) => Object.fromEntries(hoja.celdas[0].map((c, i) => [c, hoja.celdas[n - 1][i] ?? ""]));

test("crea la hoja con las columnas de la plantilla y guarda cada dato con su tipo", () => {
  const { hojas, enviar } = crearScript("t");
  assert.deepEqual(enviar(guardar("a", TRAYECTO)), { ok: true, version: 2, nueva: true });
  const h = hojas.Urbano;
  assert.deepEqual(h.celdas[0], [...camposUrbano({}).map(([c]) => c), "id", "registrado_en"]);
  const f = fila(h, 2);
  assert.deepEqual([f.Fecha.getFullYear(), f.Fecha.getMonth(), f.Fecha.getDate()], [2027, 0, 5]);
  assert.equal(Math.round(f.Hora * 1440), 8 * 60 + 42);
  assert.deepEqual([f["Tiempo de espera (min)"], f["Duración (min)"], f["Parada de salida"]], [0, "", "Argüelles"]);
  assert.equal(h.formatos["2," + (h.celdas[0].indexOf("Hora") + 1)], "hh:mm");
});

test("repetir un envío no duplica la fila y una corrección la actualiza", () => {
  const { hojas, enviar } = crearScript("t");
  enviar(guardar("a", TRAYECTO)); enviar(guardar("b", TRAYECTO));
  const registrado = fila(hojas.Urbano, 2).registrado_en;
  assert.equal(enviar(guardar("a", { ...TRAYECTO, espera: 5, pago: 1.5, viaje: "" })).nueva, false);
  assert.equal(hojas.Urbano.getLastRow(), 3);
  const f = fila(hojas.Urbano, 2);
  assert.deepEqual([f["Tiempo de espera (min)"], f.Pago, f.Viaje, f.registrado_en], [5, 1.5, "", registrado]);
  assert.equal(fila(hojas.Urbano, 3)["Tiempo de espera (min)"], 0);
});

test("respeta las columnas movidas o añadidas a mano", () => {
  const { hojas, enviar } = crearScript("t");
  enviar(guardar("a", TRAYECTO));
  const h = hojas.Urbano;
  h.celdas.forEach((f, i) => f.unshift(i ? "mía" : "Mi columna"));
  enviar(guardar("a", { ...TRAYECTO, km: 9 })); enviar(guardar("b", TRAYECTO));
  assert.deepEqual([fila(h, 2)["Mi columna"], fila(h, 2)["Distancia (km)"]], ["mía", 9]);
  assert.deepEqual([fila(h, 3)["Mi columna"], fila(h, 3).id], ["", "b"]);
});

test("amplía la hoja si hacen falta más columnas o filas de las que trae", () => {
  const { hojas, enviar } = crearScript("t");
  const campos = Array.from({ length: 37 }, (_, i) => ["c" + i, i, "numero"]);
  assert.equal(enviar({ accion: "guardar", hoja: "Avión", id: "v", campos }).ok, true);
  assert.equal(fila(hojas["Avión"], 2).c36, 36);
  hojas["Avión"].filas = 2;
  assert.equal(enviar({ accion: "guardar", hoja: "Avión", id: "w", campos }).ok, true);
});

test("rechaza un token o una hoja que no son, y no ejecuta fórmulas", () => {
  const { hojas, enviar } = crearScript("t");
  assert.deepEqual(enviar({ ...guardar("a", TRAYECTO), token: "x" }), { ok: false, error: "token" });
  assert.deepEqual(enviar({ ...guardar("a", TRAYECTO), hoja: "Nóminas" }), { ok: false, error: "datos" });
  assert.deepEqual(Object.keys(hojas), []);
  enviar(guardar("a", { ...TRAYECTO, viaje: "=1+1" }));
  assert.equal(fila(hojas.Urbano, 2).Viaje, "'=1+1");
});

test("sigue aceptando los envíos de la versión anterior de la app", () => {
  const { hojas, enviar } = crearScript("t");
  const viejo = { id: "z", fecha: "2026-12-30", tipo: "Metro", ciudad: "Metro de Madrid", lineaCodigo: "6", km: 1.5, espera: 3, trayecto: 2 };
  assert.deepEqual(enviar(viejo), { ok: true });
  assert.deepEqual(enviar(viejo), { ok: true, duplicado: true });
  assert.equal(hojas.Trayectos.getLastRow(), 2);
  assert.equal(enviar({ accion: "ping" }).version, 2);
});
