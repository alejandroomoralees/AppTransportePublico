"use strict";
// Coherencia de los datos publicados y de la lista de ficheros que la app guarda sin conexión.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { etiquetasSentidos, zonaCercana, ZONAS } = require("../logica.js");
const { MEDIOS } = require("../medios.js");

const RAIZ = path.join(__dirname, "..");
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), "utf8");
const ficheros = fs.readdirSync(path.join(RAIZ, "data")).filter((f) => f.endsWith(".json")).map((f) => "data/" + f);
const deOperadores = ficheros.filter((f) => f !== "data/aeropuertos.json");       // los que tienen líneas y paradas

function* todosLosSentidos(datos) {
  for (const ruta of Object.values(datos.routes))
    for (const [clave, sentido] of Object.entries(ruta.dirs)) yield [ruta.code + "/" + clave, sentido];
}

for (const f of deOperadores) {
  const datos = JSON.parse(leer(f));

  test(`${f}: cada sentido tiene paradas que existen y metros que no retroceden`, () => {
    for (const [nombre, { stops }] of todosLosSentidos(datos)) {
      assert.ok(stops.length >= 2, nombre + ": menos de dos paradas");
      stops.forEach(([id, m], i) => {
        assert.ok(datos.stops[id], `${nombre}: la parada ${id} no existe`);
        assert.ok(i === 0 || m >= stops[i - 1][1], `${nombre}: los metros retroceden en ${id}`);
      });
    }
  });

  // El feed del CRTM junta a veces varios viajes en uno. Mismos límites que en scripts/gtfs_lib.py.
  test(`${f}: ningún sentido repite el recorrido varias veces`, () => {
    const malos = [];
    for (const [nombre, { stops }] of todosLosSentidos(datos)) {
      const tramos = stops.slice(1).map(([id], i) => stops[i][0] + ">" + id);
      const repetidos = 1 - new Set(tramos).size / tramos.length;
      if (repetidos > 0.15) malos.push(`${nombre}: ${Math.round(repetidos * 100)} % de tramos repetidos`);
    }
    assert.deepEqual(malos, []);
  });

  test(`${f}: ningún sentido aproximado serpentea mucho más que sus variantes ajustadas`, () => {
    const metros = (a, b) => Math.hypot(b[1] - a[1], (b[2] - a[2]) * Math.cos((a[1] * Math.PI) / 180)) * 111195;
    const sinuosidad = ({ stops }) => {
      const p = stops.map(([id]) => datos.stops[id]);
      return (stops[stops.length - 1][1] - stops[0][1]) / Math.max(...p.map((a) => Math.max(...p.map((b) => metros(a, b)))));
    };
    const malos = [];
    for (const ruta of Object.values(datos.routes)) {
      for (const [clave, sentido] of Object.entries(ruta.dirs)) {
        if (!sentido.aprox) continue;
        const mismaDireccion = ([k, d]) => k.split("-")[0] === clave.split("-")[0] && !d.aprox;
        const buenas = Object.entries(ruta.dirs).filter(mismaDireccion).map(([, d]) => sinuosidad(d));
        if (buenas.length && sinuosidad(sentido) > 2 * Math.max(...buenas)) malos.push(ruta.code + "/" + clave);
      }
    }
    assert.deepEqual(malos, []);
  });

  test(`${f}: no hay sentidos duplicados ni con el mismo nombre`, () => {
    const malos = [];
    for (const ruta of Object.values(datos.routes)) {
      const secuencias = Object.values(ruta.dirs).map((d) => JSON.stringify(d.stops));
      if (new Set(secuencias).size < secuencias.length) malos.push(ruta.code + ": duplicado");
      const etiquetas = etiquetasSentidos(datos, ruta).map(([, e]) => e);
      if (new Set(etiquetas).size < etiquetas.length) malos.push(ruta.code + ": mismo nombre");
    }
    assert.deepEqual(malos, []);
  });
}

test("la app funciona sin conexión: sw.js guarda todos los ficheros que se usan", () => {
  const guardados = leer("sw.js").match(/const ARCHIVOS = \[([\s\S]*?)\];/)[1].match(/"[^"]+"/g).map((s) => s.slice(1, -1));
  const usados = [
    ...(leer("app.js") + leer("formularios.js")).matchAll(/"((?:data|icons)\/[^"]+)"/g),
    ...leer("index.html").matchAll(/(?:src|href)="((?!https?:|#)[^"]+)"/g),
  ].map((m) => m[1]).concat(["urbano", ...Object.values(MEDIOS).map((m) => m.icono)].map((i) => `icons/transport/${i}.svg`));
  for (const f of guardados.filter((g) => g !== "./")) assert.ok(fs.existsSync(path.join(RAIZ, f)), "no existe " + f);
  assert.deepEqual([...new Set(usados)].filter((u) => !guardados.includes(u)), []);
  assert.deepEqual(ficheros.filter((f) => !usados.includes(f)), [], "datos que la app no usa");
});

test("cada aeropuerto tiene nombre, huso y coordenadas", () => {
  const { husos, aeropuertos } = JSON.parse(leer("data/aeropuertos.json"));
  const malos = Object.entries(aeropuertos).filter(([c, [nombre, pais, huso, lat, lon]]) =>
    !/^[A-Z0-9]{3}$/.test(c) || !nombre || !/^[A-Z]{2}$/.test(pais) || !husos[huso] || Math.abs(lat) > 90 || Math.abs(lon) > 180);
  assert.deepEqual(malos, []);
  husos.forEach((h) => new Intl.DateTimeFormat("es-ES", { timeZone: h }));
});

test("estando en cualquier parada se detecta la ciudad de su operador", () => {
  const operadores = [...leer("app.js").matchAll(/zona: "([^"]+)", data: "([^"]+)"/g)];
  assert.deepEqual(operadores.map((m) => m[2]).sort(), deOperadores, "operadores sin zona");
  for (const [, zona, f] of operadores) {
    assert.ok(ZONAS[zona], zona + " no está en ZONAS");
    const fuera = Object.values(JSON.parse(leer(f)).stops).filter(([, lat, lon]) => zonaCercana(lat, lon) !== zona);
    assert.deepEqual(fuera.map(([nombre]) => nombre), [], f);
  }
});
