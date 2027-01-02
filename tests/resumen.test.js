"use strict";
// Resumen.gs: crea los resúmenes en la hoja de Google sin estropear los datos. Las cifras no se pueden calcular aquí
// (harían falta las fórmulas de Google): se comprueba que cada una apunta a la columna que toca.
const test = require("node:test");
const assert = require("node:assert/strict");
const { crearScript } = require("./appsScript.js");
const M = require("../medios.js");
const { camposUrbano } = require("../logica.js");

const RESUMENES = ["Resumen", "Cuentas", "Coches", "Viajes y abonos", "Rankings"];
const formulas = (hoja) => hoja.celdas.flat().filter((v) => typeof v === "string" && v[0] === "=");
const urbano = (id, t) => ({ accion: "guardar", hoja: "Urbano", id, campos: camposUrbano({ fecha: "2027-01-05", ...t }) });

test("las columnas son las que manda la app", () => {
  const suyas = JSON.parse(crearScript("t").columnas());
  const deLaApp = { Urbano: camposUrbano({}).map(([c]) => c) };
  for (const hoja of Object.keys(M.MEDIOS)) deLaApp[hoja] = [...M.MEDIOS[hoja].campos.map((c) => c.c), ...(M.CALCULADAS[hoja] || []).map(([c]) => c)];
  assert.deepEqual(Object.fromEntries(Object.entries(suyas).map(([h, c]) => [h, c.split("|")])), deLaApp);
});

test("crea los resúmenes delante y las hojas de datos que falten, sin tocar los datos", () => {
  const s = crearScript("t");
  s.enviar(urbano("a", { km: 3, pago: 1.5 }));
  const antes = JSON.stringify(s.hojas.Urbano.celdas);
  assert.equal(s.resumir(), "Resúmenes listos, sin errores.");
  assert.deepEqual(s.orden.slice(0, 5), RESUMENES);
  assert.deepEqual(Object.keys(s.hojas).sort(), [...RESUMENES, "Urbano", ...Object.keys(M.MEDIOS)].sort());
  assert.equal(JSON.stringify(s.hojas.Urbano.celdas), antes);
  assert.equal(s.enviar(urbano("b", { km: 4 })).nueva, true);
  assert.equal(s.hojas.Urbano.getLastRow(), 3);                 // los resúmenes no estorban a la app
});

test("las fórmulas valen en cualquier idioma y están bien cerradas", () => {
  const s = crearScript("t");
  s.resumir();
  for (const n of RESUMENES) {
    assert.ok(formulas(s.hojas[n]).length, n);
    for (const f of formulas(s.hojas[n])) {
      const sinTextos = f.replace(/"[^"]*"/g, '""').replace(/'[^']*'!/g, "X!");
      assert.doesNotMatch(sinTextos, /,|\d\.\d|undefined|NaN|null/, `${n}: ${f}`);
      assert.equal((sinTextos.match(/\(/g) || []).length, (sinTextos.match(/\)/g) || []).length, f);
      assert.equal((f.match(/"/g) || []).length % 2, 0, f);
      assert.doesNotMatch(sinTextos, /!\$\$|!\$2/, f);        // una columna que no existe
    }
  }
});

test("si se mueven las columnas, las fórmulas van a su sitio al rehacerlas", () => {
  const s = crearScript("t");
  s.resumir();
  const letra = (f) => /Urbano!\$([A-Z]+)\$2:\$\1\)?\/?/.exec(f)[1];
  const espera = () => letra(s.hojas.Resumen.celdas[5][6]);
  assert.equal(espera(), "B");
  s.hojas.Urbano.celdas.forEach((f, i) => f.unshift(i ? "" : "Mi columna"));
  s.resumir();
  assert.equal(espera(), "C");
});

test("al repetirlo se conservan el año y tus coches, y no se duplica nada", () => {
  const s = crearScript("t", { coches: [["1111BBB", "Modelo A"], ["2222CCC", "Modelo B", "Ana", "Diésel"]], anteriores: { 2026: Array(12).fill(10), 2025: Array(12).fill(5) } });
  s.resumir();
  const coches = () => s.hojas.Coches.celdas.slice(4).map((f) => (f || []).slice(13, 17)).filter((f) => f[0]);
  assert.deepEqual(coches(), [["1111BBB", "Modelo A", "", ""], ["2222CCC", "Modelo B", "Ana", "Diésel"]]);
  s.hojas.Resumen.celdas[2][1] = 2028;
  s.hojas.Coches.celdas[4][14] = "Corregido";
  s.hojas.Coches.celdas[6][13] = "3333DDD";
  s.resumir();
  assert.equal(s.hojas.Resumen.celdas[2][1], 2028);
  assert.deepEqual(coches().map((f) => f[0] + f[1]), ["1111BBBCorregido", "2222CCCModelo B", "3333DDD"]);
  assert.equal(s.hojas.Resumen.graficos.length, 2);
  const meses = s.hojas.Resumen.celdas.find((f) => f && f[0] === "Mes");
  assert.deepEqual(meses.slice(-3), ["Total", "En 2026", "En 2025"]);
});

test("una hoja tuya que se llame igual no se borra", () => {
  const s = crearScript("t");
  s.resumir();
  s.hojas.Resumen.setName("x");
  s.libro.insertSheet("Resumen").appendRow(["Lo mío", 7]);
  s.resumir();
  assert.deepEqual(s.hojas["Resumen (anterior)"].celdas, [["Lo mío", 7]]);
  assert.equal(s.hojas.Resumen.celdas[0][0], "Mis trayectos");
  s.resumir();
  assert.equal(s.orden.filter((n) => /anterior/.test(n)).length, 1);
});

test("avisa de las celdas que Google no sepa calcular", () => {
  const s = crearScript("t");
  s.resumir();
  const { getDataRange } = s.hojas.Cuentas;
  s.hojas.Cuentas.getDataRange = () => ({ getDisplayValues: () => [["bien", "#¡REF!"], ["#N/A", "#3"]] });
  assert.equal(s.resumir(), "Hay 2 celdas con error: Cuentas!B1 (#¡REF!), Cuentas!A2 (#N/A)");
  s.hojas.Cuentas.getDataRange = getDataRange;
});
