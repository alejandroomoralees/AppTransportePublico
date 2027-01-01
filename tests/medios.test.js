"use strict";
// Coche, tren, autobús, avión, otros, pasos, gastos, viajes y abonos, sin interfaz.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const M = require("../medios.js");
const { crearScript } = require("./appsScript.js");

const AER = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "aeropuertos.json"), "utf8"));
const reg = (hoja, datos, mas) => ({ id: Math.random().toString(36).slice(2), hoja, sync: false, version: 1, datos, calc: M.calcular(hoja, datos, AER), ...mas });

/* ---------- Columnas ---------- */

// Las de la plantilla de Excel, en su orden: así se puede copiar de Google Sheets y pegar.
const PLANTILLA = {
  "Coche": "Fecha|Hora de salida|Duración (min)|Coche|Conductor|Nº de personas|Punto de salida|Punto de llegada|Distancia (km)|¿Km estimados?|¿Había atasco?|Minutos parado por el camino|¿Dónde parasteis?|Motivo|Viaje|Observaciones",
  "Tren": "Fecha|Compañía|Servicio|Nº Tren|Clase|Nº de Vagón|Nº de Asiento|¿Asiento elegido?|Salida|Salida prevista|Salida real|Llegada|Llegada prevista|Llegada real|Distancia (km)|¿Km estimados?|Pago|¿Qué abono?|Precio (€)|Fecha de compra|Causa del retraso|Indemnización (€)|Motivo|Viaje|Observaciones",
  "Autobús": "Fecha|Compañía|Ciudad de salida|Salida prevista|Salida real|Ciudad de llegada|Llegada prevista|Llegada real|Distancia (km)|¿Km estimados?|Pago|¿Qué abono?|Precio (€)|Fecha de compra|Causa del retraso|Nº de Asiento|Motivo|Viaje|Observaciones",
  "Avión": "Fecha|Aerolínea|Nº de Vuelo|Modelo|Matrícula|Aeropuerto de salida|Salida programada|Aeropuerto de llegada|Llegada programada|Nº de Asiento|¿Asiento elegido?|Clase|Pago|Precio (€)|Fecha de compra|Llegué al aeropuerto|Terminal|Puerta de embarque|Hora de pushback|Hora de despegue|Pista de despegue|Hora de aterrizaje|Pista de aterrizaje|Hora de parking|Distancia (km)|¿Comida?|Turbulencias|Causa del retraso|Motivo|Viaje|Observaciones",
  "Otros": "Fecha|Medio|Compañía|Origen|Destino|Hora de salida|Llegada prevista|Hora de llegada|Distancia (km)|¿Km estimados?|Pago|Precio (€)|Motivo|Viaje|Observaciones",
  "A pie": "Fecha|Pasos|Distancia (km)|Ciudad|Pisos subidos|Observaciones",
  "Gastos coche": "Fecha|Coche|Concepto|Importe total (€)|Lo que pagué yo (€)|Litros|Cuentakilómetros|Viaje|Observaciones",
  "Viajes": "Viaje|Desde|Hasta|Destino|País|Con quién|Observaciones",
  "Abonos": "Abono|Desde|Hasta|Precio (€)|Observaciones",
};

test("cada hoja tiene las columnas de la plantilla y en el mismo orden", () => {
  assert.deepEqual(Object.keys(M.MEDIOS).sort(), Object.keys(PLANTILLA).sort());
  for (const [hoja, columnas] of Object.entries(PLANTILLA)) {
    assert.deepEqual(M.MEDIOS[hoja].campos.map((c) => c.c).filter((c) => !c.startsWith("_")), columnas.split("|"), hoja);
  }
});

test("todos los campos salen una vez en el formulario, y lo que se exige o falta existe", () => {
  for (const [hoja, m] of Object.entries(M.MEDIOS)) {
    const enPantalla = m.secciones.flatMap((s) => [...s.campos, ...(s.dentro || [])]);
    assert.deepEqual([...enPantalla].sort(), m.campos.map((c) => c.c).sort(), hoja);
    [...m.exige, ...m.falta.map(([c]) => c), ...m.repite, m.de, m.a, m.sale, m.llega, m.prevista].filter(Boolean)
      .forEach((c) => assert.ok(M.campoDe(hoja, c), `${hoja}: ${c}`));
    m.campos.filter((c) => c.lista).forEach((c) => assert.ok(M.LISTAS_BASE[c.lista], `${hoja}: lista ${c.lista}`));
  }
});

/* ---------- Horas ---------- */

test("los minutos entre dos horas pasan de medianoche", () => {
  assert.equal(M.minutosEntre("2027-01-05", "15:03", "17:47"), 164);
  assert.equal(M.minutosEntre("2027-01-05", "23:30", "00:10"), 40);
  assert.equal(M.minutosEntre("2027-01-05", "", "10:00"), null);
});

test("el retraso es negativo si llega antes, también a medianoche", () => {
  assert.equal(M.minutosRetraso("17:57", "17:47"), -10);
  assert.equal(M.minutosRetraso("23:55", "00:15"), 20);
  assert.equal(M.minutosRetraso("00:05", "23:58"), -7);
  assert.equal(M.minutosRetraso("", "23:58"), null);
});

test("un vuelo entre husos distintos dura lo que dura", () => {
  const vuelo = (fecha, de, a, sale, llega) => M.calcular("Avión", { Fecha: fecha, "Aeropuerto de salida": de, "Aeropuerto de llegada": a, "Hora de pushback": sale, "Hora de parking": llega }, AER).min;
  assert.equal(vuelo("2027-01-21", "AGP", "ARN", "11:28", "15:34"), 246);            // mismo huso
  assert.equal(vuelo("2027-01-21", "MAD", "LIS", "10:00", "10:20"), 80);             // una hora menos
  assert.equal(vuelo("2027-07-21", "MAD", "RVN", "10:00", "15:30"), 270);            // una hora más, en verano
  assert.equal(vuelo("2027-01-21", "MAD", "JFK", "12:00", "14:10"), 490);            // seis horas menos
  assert.equal(vuelo("2027-01-21", "JFK", "MAD", "19:00", "08:30"), 450);            // llega al día siguiente
  assert.equal(vuelo("2027-03-20", "MAD", "JFK", "12:00", "15:10"), 490);            // EE. UU. cambia la hora antes: cinco
  assert.equal(vuelo("2027-01-21", "MAD", "QQQ", "12:00", "14:10"), null);           // huso desconocido: mejor nada
});

test("la hora de «Ahora» es la del aeropuerto y no la del iPhone", () => {
  const ms = Date.parse("2027-01-21T13:34:00Z");
  assert.equal(M.horaEn(ms, M.husoDe(AER, "MAD")), "14:34");
  assert.equal(M.horaEn(ms, M.husoDe(AER, "RVN")), "15:34");
  assert.equal(M.horaEn(Date.parse("2027-01-21T23:05:00Z"), "Europe/Madrid"), "00:05");
});

/* ---------- Cálculos ---------- */

test("sin km volados cuenta la línea recta, y se sabe que lo es", () => {
  const c = (d) => M.calcular("Avión", { "Aeropuerto de salida": "XRY", "Aeropuerto de llegada": "MAD", ...d }, AER);
  assert.ok(Math.abs(c({}).km - 467) < 3, String(c({}).km));
  assert.deepEqual([c({}).recta, c({ "Distancia (km)": 512 }).km, c({ "Distancia (km)": 512 }).recta], [true, 512, false]);
});

test("la media del coche descuenta lo que estuvo parado", () => {
  assert.equal(M.calcular("Coche", { "Duración (min)": 90, "Distancia (km)": 60, "Minutos parado por el camino": 30 }).kmh, 60);
  assert.equal(M.calcular("Coche", { "Distancia (km)": 60 }).kmh, null);
});

test("dice lo que falta, y el precio o el abono solo si tocan", () => {
  const d = { Fecha: "2027-01-10", Compañía: "Renfe", Servicio: "AVE", Salida: "Cádiz", Llegada: "Madrid Atocha", "Llegada prevista": "17:57" };
  assert.deepEqual(M.queFalta("Tren", d), ["hora de salida", "llegada real", "km", "pago"]);
  const todo = { ...d, "Salida real": "13:00", "Llegada real": "17:50", "Distancia (km)": 650 };
  assert.deepEqual(M.queFalta("Tren", { ...todo, Pago: "Billete" }), ["precio"]);
  assert.deepEqual(M.queFalta("Tren", { ...todo, Pago: "Abono" }), ["qué abono"]);
  assert.deepEqual(M.queFalta("Tren", { ...todo, Pago: "Gratis" }), []);
  assert.deepEqual(M.queFalta("Coche", { "Duración (min)": 0, Coche: "A", Conductor: "B", "Punto de salida": "C", "Punto de llegada": "D", "Distancia (km)": 1 }), []);
});

test("al guardar, lo oculto no cuenta, los números son números y vacío sigue siendo vacío", () => {
  const d = M.limpiar("Tren", { Fecha: "2027-01-10", Pago: "Abono", "Precio (€)": "20", "¿Qué abono?": " Abono  X ", "Distancia (km)": "470.8", "Nº Tren": "2156", otra: "x" }, { retraso: null });
  assert.deepEqual([d["Precio (€)"], d["¿Qué abono?"], d["Distancia (km)"], d["Nº Tren"], d["Salida real"], d.otra], ["", "Abono X", 470.8, "2156", "", undefined]);
  const c = M.limpiar("Coche", { "Minutos parado por el camino": "0", "Distancia (km)": "-3", "¿Dónde parasteis?": "Área" }, {});
  assert.deepEqual([c["Minutos parado por el camino"], c["Distancia (km)"], c["¿Dónde parasteis?"]], [0, "", ""]);
});

/* ---------- Sugerencias ---------- */

test("las listas van de lo más usado a lo menos, sin repetir", () => {
  const rs = [reg("Autobús", { Compañía: "Comes" }), reg("Autobús", { Compañía: "Comes" }), reg("Autobús", { Compañía: "Nueva" })];
  assert.deepEqual(M.opcionesDe("companiasBus", rs, {}, []).slice(0, 3), ["Comes", "Nueva", "ALSA"]);
  assert.deepEqual(M.opcionesDe("coches", [], { coches: ["Uno", "Dos"] }, []), ["Uno", "Dos"]);
  const abonos = M.opcionesDe("abonos", [reg("Abonos", { Abono: "B", Desde: "2027-01-01", Hasta: "2027-01-30" })], {}, [{ abono: "A" }, { viaje: "V" }]);
  assert.deepEqual(abonos, ["A", "B"]);
});

test("propone los km de la última vez en ese sentido o, si no hay, los del contrario", () => {
  const rs = [reg("Coche", { Fecha: "2027-01-01", "Punto de salida": "A", "Punto de llegada": "B", "Distancia (km)": 10 }),
    reg("Coche", { Fecha: "2027-01-02", "Punto de salida": "A", "Punto de llegada": "B", "Distancia (km)": 11 }),
    reg("Coche", { Fecha: "2027-01-03", "Punto de salida": "B", "Punto de llegada": "A", "Distancia (km)": 12, "¿Km estimados?": "Sí" })];
  assert.deepEqual(M.kmConocidos(rs, [], "Coche", "A", "B"), { km: 11, ojo: "", contrario: false });
  assert.deepEqual(M.kmConocidos(rs.slice(2), [], "Coche", "A", "B"), { km: 12, ojo: "Sí", contrario: true });
  assert.equal(M.kmConocidos(rs, [["Coche", "A", "B", 99]], "Coche", "A", "B").km, 11);
  assert.deepEqual(M.kmConocidos([], [["Tren", "A", "B", 650]], "Tren", "B", "A"), { km: 650, ojo: "", contrario: true });
  assert.equal(M.kmConocidos(rs, [["Tren", "A", "C", 1]], "Coche", "A", "C"), null);
  assert.equal(M.kmConocidos(rs, [], "Coche", "A", "A"), null);
});

test("el viaje sale de la fecha; si hay dos a la vez, el más corto", () => {
  const v = (n, a, b) => reg("Viajes", { Viaje: n, Desde: a, Hasta: b });
  const rs = [v("Navidad", "2027-12-20", "2028-01-07"), v("Nieve", "2027-12-27", "2027-12-30")];
  assert.deepEqual(["2027-12-19", "2027-12-20", "2027-12-28", "2028-01-07"].map((f) => M.viajeDeFecha(rs, f)), ["", "Navidad", "Nieve", "Navidad"]);
});

test("para repetir, primero la vuelta del último y luego lo más habitual", () => {
  const c = (f, a, b, coche) => reg("Coche", { Fecha: f, "Punto de salida": a, "Punto de llegada": b, Coche: coche, "Duración (min)": 9 });
  const r = M.rutasRepetibles([c("2027-01-01", "A", "B", "x"), c("2027-01-02", "A", "B", "y"), c("2027-01-03", "C", "D", "z")], "Coche", 6);
  assert.deepEqual(r.map((x) => x.de + x.a + (x.vuelta ? "*" : "")), ["DC*", "AB", "CD"]);
  assert.deepEqual(r[1].datos, { Coche: "y", "Punto de salida": "A", "Punto de llegada": "B" });     // del más reciente, y sin la duración
  assert.deepEqual(M.rutasRepetibles([c("2027-01-01", "A", "A", "x")], "Coche", 6), []);
});

test("los pasos siguen por el primer día sin apuntar, sin pasar de hoy", () => {
  const p = (f) => reg("A pie", { Fecha: f, Pasos: 1 });
  assert.equal(M.diaSinPasos([], "2027-01-10"), "2027-01-10");
  assert.equal(M.diaSinPasos([p("2027-01-05"), p("2027-01-04")], "2027-01-10"), "2027-01-06");
  assert.equal(M.diaSinPasos([p("2027-01-10")], "2027-01-10"), "2027-01-10");
  assert.equal(M.diaSinPasos([p("2027-03-27")], "2027-04-10"), "2027-03-28");       // cambio de hora
});

/* ---------- Resumen e historial ---------- */

test("cuenta los usos del abono entre sus fechas, en urbano y en lo demás", () => {
  const ficha = reg("Abonos", { Abono: "X", Desde: "2027-01-07", Hasta: "2027-02-05", "Precio (€)": 10 });
  const urbanos = [{ abono: "X", fecha: "2027-01-07" }, { abono: "X", fecha: "2027-02-06" }, { abono: "Y", fecha: "2027-01-08" }];
  assert.equal(M.usosAbono(ficha, [ficha, reg("Tren", { Fecha: "2027-02-05", "¿Qué abono?": "X" })], urbanos), 2);
  assert.deepEqual(M.describir(ficha, 2).detalle, ["10 €", "2 trayectos", "5 € cada uno"]);
});

test("el gasto suma billetes, abonos y tu parte del coche, sin contarla dos veces", () => {
  const rs = [reg("Tren", { Fecha: "2027-01-10", "Precio (€)": 20.5 }), reg("Abonos", { Abono: "X", Desde: "2027-01-07", Hasta: "2027-02-05", "Precio (€)": 10 }),
    reg("Gastos coche", { Fecha: "2027-01-10", "Importe total (€)": 48.3, "Lo que pagué yo (€)": 24.15 }), reg("Tren", { Fecha: "2026-12-10", "Precio (€)": 99 }),
    reg("A pie", { Fecha: "2027-01-10", Pasos: 6979 })];
  assert.deepEqual(M.extras(rs, [{ fecha: "2027-01-09", precio: 1.5 }, { fecha: "2027-01-09", precio: null }], "2027"), { gasto: 56.15, pasos: 6979 });
  assert.equal(M.extras(rs, [], "").gasto, 153.65);
});

test("describe cada registro con lo que se sabe", () => {
  const t = M.describir(reg("Tren", { Fecha: "2027-01-10", Compañía: "Ouigo", Servicio: "Ouigo", Salida: "Cádiz", Llegada: "Madrid Atocha", "Salida real": "13:00", "Llegada real": "17:20", "Llegada prevista": "17:00", "Distancia (km)": 650 }), 0);
  assert.deepEqual(t, { titulo: "Ouigo", ruta: "Cádiz → Madrid Atocha", detalle: ["650 km", "4 h 20 min", "20 min tarde"] });
  assert.deepEqual(M.describir(reg("Otros", { Fecha: "2027-01-10", Medio: "Bici" }), 0), { titulo: "Bici", ruta: "", detalle: [] });
});

/* ---------- Envío, CSV y copias ---------- */

test("todas las hojas se guardan en Google con sus columnas, y una corrección no duplica", () => {
  const { hojas, enviar } = crearScript("t");
  for (const hoja of Object.keys(M.MEDIOS)) {
    const datos = Object.fromEntries(M.MEDIOS[hoja].campos.map((c) => [c.c, { fecha: "2027-01-10", hora: "08:42", numero: 3.5, texto: "Sí" }[c.t]]));
    const r = { id: "r1", hoja, datos };
    const envio = () => ({ accion: "guardar", hoja, id: r.id, campos: M.camposRegistro(r) });
    assert.equal(enviar(envio()).nueva, true, hoja);
    r.datos.Observaciones = "otra";
    assert.equal(enviar(envio()).nueva, false, hoja);
    assert.equal(hojas[hoja].getLastRow(), 2);
    assert.deepEqual(hojas[hoja].celdas[0], [...PLANTILLA[hoja].split("|"), "id", "registrado_en"]);
    assert.equal(hojas[hoja].celdas[1][PLANTILLA[hoja].split("|").indexOf("Observaciones")], "otra");
  }
});

test("el atajo de los pasos y la app rellenan la misma fila sin borrarse", () => {
  const { hojas, enviar } = crearScript("t");
  const { token, ...atajo } = JSON.parse(M.textoAtajo("t").replaceAll("FECHA", "2027-01-10").replace('"PASOS"', '"6979"').replace('"KM"', '"4.8"'));
  assert.equal(token, "t");
  assert.equal(enviar(atajo).ok, true);
  const r = { id: M.idPasos("2027-01-10"), hoja: "A pie", datos: { Fecha: "2027-01-10", Pasos: "", "Distancia (km)": "", Ciudad: "Madrid" } };
  assert.equal(enviar({ accion: "guardar", hoja: "A pie", id: r.id, campos: M.camposRegistro(r) }).nueva, false);
  const h = hojas["A pie"], f = Object.fromEntries(h.celdas[0].map((c, i) => [c, h.celdas[1][i]]));
  assert.deepEqual([h.getLastRow(), f.Pasos, f["Distancia (km)"], f.Ciudad], [2, 6979, 4.8, "Madrid"]);
});

test("el CSV lleva coma decimal y solo la hoja pedida, por fecha", () => {
  const rs = [reg("Abonos", { Abono: "B", Desde: "2027-02-01", Hasta: "2027-02-28", "Precio (€)": 10.5 }), reg("Abonos", { Abono: 'A "x"', Desde: "2027-01-01", Hasta: "2027-01-30" }), reg("Otros", { Fecha: "2027-01-01" })];
  assert.equal(M.aCsvRegistros("Abonos", rs), 'Abono;Desde;Hasta;Precio (€);Observaciones\r\n"A ""x""";"2027-01-01";"2027-01-30";"";""\r\n"B";"2027-02-01";"2027-02-28";"10,5";""');
});

test("al restaurar una copia gana la versión más reciente y nada se duplica", () => {
  assert.deepEqual(M.unir([{ id: 1, version: 5 }, { id: 2 }], [{ id: "1", version: 4 }, { id: 2, version: 1 }, { id: 3 }]), [{ id: 1, version: 5 }, { id: 2, version: 1 }, { id: 3 }]);
});

test("una copia se lee sin lo que no encaja, y un fichero cualquiera se rechaza", () => {
  assert.equal(M.leerCopia("hola"), null);
  assert.equal(M.leerCopia('{"app":"otra"}'), null);
  const c = M.leerCopia(JSON.stringify({ app: "mis-trayectos", urbanos: [{ id: 1, fecha: "2027-01-01", tipo: "Metro", ciudad: "x" }, { id: 2 }, null],
    registros: [{ id: 1, hoja: "Coche", datos: { Fecha: "2027-01-01" } }, { id: 2, hoja: "Cohete", datos: {} }, { id: 3, hoja: "Coche", datos: { Fecha: "ayer" } }],
    listas: { coches: ["A", "", 3], inventada: ["x"] }, km: [["Coche", "A", "B", 3], ["Coche", "A", "B", 0], "x"] }));
  assert.deepEqual([c.urbanos.length, c.registros.length, c.listas, c.km.length], [1, 1, { coches: ["A"] }, 1]);
});
