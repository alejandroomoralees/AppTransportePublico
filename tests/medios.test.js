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
  "Coche": "Fecha|Matrícula|Traza|Conductor|Nº de personas|Punto de salida|Punto de llegada|Distancia (km)|Duración (min)|Viaje",
  "Tren": "Fecha|Compañía|Servicio|Nº Tren|Clase|Nº de Vagón|Nº de Asiento|¿Asiento elegido?|Salida|Salida prevista|Salida real|Llegada|Llegada prevista|Llegada real|Distancia (km)|Traza|Pago|Fecha de compra|Causa del retraso|Indemnización (€)|Viaje|Observaciones",
  "Autobús": "Fecha|Compañía|Ciudad de salida|Salida prevista|Salida real|Ciudad de llegada|Llegada prevista|Llegada real|Distancia (km)|Traza|Pago|Fecha de compra|Causa del retraso|Nº de Asiento|Viaje|Observaciones",
  "Avión": "Fecha|Aerolínea|Nº de Vuelo|Modelo|Matrícula|Aeropuerto de salida|Salida programada|Aeropuerto de llegada|Llegada programada|Nº de Asiento|¿Asiento elegido?|Clase|Precio del billete (€)|¿Maleta incluida?|Precio de la maleta (€)|Fecha de compra|Llegué al aeropuerto|Terminal|Puerta de embarque|Hora de pushback|Hora de despegue|Pista de despegue|Hora de aterrizaje|Pista de aterrizaje|Hora de parking|Distancia (km)|¿Comida?|Turbulencias|Causa del retraso|Viaje|Observaciones",
  "Otros": "Fecha|Medio|Traza|Compañía|Origen|Destino|Hora de salida|Llegada prevista|Hora de llegada|Distancia (km)|Pago|Viaje|Observaciones",
  "A pie": "Fecha|Pasos|Distancia (km)|Ciudad|Pisos subidos|Observaciones",
  "Gastos coche": "Fecha|Matrícula|Concepto|Importe total (€)|¿Quién pagó?|¿Entre quiénes?|Litros|Cuentakilómetros|Viaje|Observaciones",
  "Viajes": "Viaje|Desde|Hasta|Destino|País|Con quién|Observaciones",
  "Abonos": "Abono|Desde|Hasta|Precio (€)|Observaciones",
};

test("cada hoja tiene las columnas de la plantilla y en el mismo orden", () => {
  assert.deepEqual(Object.keys(M.MEDIOS).sort(), Object.keys(PLANTILLA).sort());
  for (const [hoja, columnas] of Object.entries(PLANTILLA)) {
    assert.deepEqual(M.MEDIOS[hoja].campos.map((c) => c.c), columnas.split("|"), hoja);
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

test("la velocidad media sale de los km y la duración", () => {
  assert.equal(M.calcular("Coche", { "Duración (min)": 90, "Distancia (km)": 60 }).kmh, 40);
  assert.equal(M.calcular("Coche", { "Distancia (km)": 60 }).kmh, null);
});

test("dice lo que falta; en coche, con traza, los km y la duración no", () => {
  const d = { Fecha: "2027-01-10", Compañía: "Renfe", Servicio: "AVE", Salida: "Cádiz", Llegada: "Madrid Atocha", "Llegada prevista": "17:57" };
  assert.deepEqual(M.queFalta("Tren", d), ["hora de salida", "llegada real", "km", "pago"]);
  assert.deepEqual(M.queFalta("Tren", { ...d, "Salida real": "13:00", "Llegada real": "17:50", "Distancia (km)": 650, Pago: 0 }), []);
  const c = { Matrícula: "1234BBB", Conductor: "Yo", "Punto de salida": "A" };
  assert.deepEqual(M.queFalta("Coche", c), ["llegada", "km", "duración"]);
  assert.deepEqual(M.queFalta("Coche", { ...c, Traza: "1234#1" }), ["llegada"]);
  assert.deepEqual([M.queFalta("Gastos coche", { Concepto: "Peaje" }), M.queFalta("Gastos coche", { Concepto: "Bizum" })], [["matrícula"], []]);
});

test("al guardar, lo oculto no cuenta, los números son números y vacío sigue siendo vacío", () => {
  const d = M.limpiar("Tren", { Fecha: "2027-01-10", Pago: " Abono  X ", "Distancia (km)": "470.8", "Nº Tren": "2156", Traza: " tren#2 ", otra: "x" }, { retraso: null });
  assert.deepEqual([d.Pago, d["Distancia (km)"], d["Nº Tren"], d["Salida real"], d.Traza, d.otra], ["Abono X", 470.8, "2156", "", "TREN#2", undefined]);
  const g = M.limpiar("Gastos coche", { Concepto: "Peaje", Litros: "33", "Importe total (€)": "-3" }, {});
  assert.deepEqual([g.Litros, g["Importe total (€)"]], ["", ""]);
  const v = (incluida) => M.limpiar("Avión", { "¿Maleta incluida?": incluida, "Precio de la maleta (€)": "0" }, {})["Precio de la maleta (€)"];
  assert.deepEqual([v("No"), v("Sí"), v("")], [0, "", ""]);
});

/* ---------- Pago ---------- */

test("el pago es un precio o un abono, en una sola casilla", () => {
  assert.deepEqual(["1,50", "1.5", "0", "", null, "Abono Joven", 7].map(M.leerPago), [1.5, 1.5, 0, "", "", "Abono Joven", 7]);
  assert.deepEqual([1.5, 0, "", "Abono Joven"].map(M.textoPago), ["1,50 €", "Gratis", "", "Abono Joven"]);
  const r = (Pago) => M.camposRegistro({ hoja: "Tren", datos: { Pago } }).find(([c]) => c === "Pago");
  assert.deepEqual([r(7), r("Abono Joven"), r("")], [["Pago", 7, "numero"], ["Pago", "Abono Joven", "texto"], ["Pago", "", "texto"]]);
});

test("lo que se guardó con las tres casillas de antes pasa a una", () => {
  const p = (pago, abono = "", precio = null) => M.pagoAntiguo({ pago, abono, precio });
  assert.deepEqual([p("Abono", "X"), p("Abono"), p("Billete", "", 1.2), p("Billete"), p("Gratis"), p("Lo pagó otro"), p("")], ["X", "", 1.2, "", 0, 0, ""]);
});

test("se ofrecen los abonos registrados, primero los que valen ese día", () => {
  const a = (n, d, h) => reg("Abonos", { Abono: n, Desde: d, Hasta: h });
  const rs = [a("A", "2027-01-01", "2027-01-30"), a("B", "2027-02-01", "2027-02-28"), a("A", "2027-03-01", "2027-03-30")];
  assert.deepEqual(M.abonosPara(rs, "2027-02-10").map((x) => [x.nombre, x.vale]), [["B", true], ["A", false]]);
  assert.deepEqual(M.abonosPara(rs, "2027-01-10")[0], { nombre: "A", vale: true, desde: "2027-01-01", hasta: "2027-01-30" });
  assert.deepEqual(M.abonosPara([], "2027-01-10"), []);
});

/* ---------- Trazas y sitios ---------- */

test("la traza es la matrícula y el número de viaje de esa matrícula", () => {
  assert.deepEqual(["1234BBB", "1234 bbb", "M-1234-AB", "ABC-123", "", undefined].map(M.prefijoMatricula), ["1234", "1234", "1234", "ABC123", null, null]);
  assert.equal(M.normalizarMatricula(" 1234 bbb "), "1234BBB");
  const t = (Traza) => reg("Coche", { Fecha: "2027-01-01", Traza });
  assert.equal(M.siguienteTraza([], "1234"), "1234#1");
  assert.equal(M.siguienteTraza([t("1234#1"), t("1234#2"), t("5678#9"), t("12340#50"), t("")], "1234"), "1234#3");
  assert.equal(M.siguienteTraza([t("1234#1"), t("1234#12")], "1234"), "1234#13");         // borrar uno intermedio no repite números
  assert.deepEqual(["Tren", "Autobús"].map((h) => M.MEDIOS[h].codigo({})), ["TREN", "BUS"]);
  M.campoDe("Otros", "Medio").sel.forEach((Medio) => assert.match(M.MEDIOS.Otros.codigo({ Medio }), /^[A-Z]+$/, Medio));
  ["Coche", "Otros"].forEach((h) => assert.equal(M.MEDIOS[h].codigo({}), null));
});

test("reconoce el sitio más cercano, con varios puntos y radios distintos", () => {
  const s = M.conSitio(M.conSitio({}, "Casa", 36.5, -6.28), "Casa", 36.51, -6.28);
  assert.equal(s.Casa.length, 2);
  s.Aeropuerto = [[36.7446, -6.0601, 1500]];
  const en = (lat, lon) => M.sitioCercano(s, lat, lon);
  assert.deepEqual([en(36.5015, -6.28), en(36.5095, -6.28), en(36.505, -6.28), en(36.75, -6.07), en(0, 0)], ["Casa", "Casa", "", "Aeropuerto", ""]);
  assert.equal(M.sitioCercano(undefined, 1, 1), "");
});

/* ---------- Cuentas ---------- */

const gasto = (Concepto, importe, paga, entre, mas) => reg("Gastos coche", { Fecha: "2027-01-10", Matrícula: "1234BBB", Concepto, "Importe total (€)": importe, "¿Quién pagó?": paga, "¿Entre quiénes?": entre, ...mas });

test("reparte a partes iguales y dice quién debe a quién", () => {
  assert.deepEqual(M.reparto({ "Importe total (€)": 30, "¿Entre quiénes?": "Yo, Ana, Leo" }), { personas: ["Yo", "Ana", "Leo"], cada: 10, mia: 10 });
  const rs = [gasto("Gasolina", 30, "Yo", "Yo, Ana, Leo"), gasto("Peaje", 8, "Ana", "Yo, Ana"), gasto("Parking", 100, "Ana", "Ana, Leo")];
  assert.deepEqual(M.saldos(rs), [["Leo", 10], ["Ana", 6]]);                     // lo que se pagan entre ellos no cuenta
  assert.deepEqual(M.saldos([...rs, gasto("Bizum", 10, "Leo", "Yo")]), [["Ana", 6]]);
  assert.deepEqual(M.saldos([gasto("Taller", 50, "Leo", "Yo")]), [["Leo", -50]]);
  assert.deepEqual(M.saldos([gasto("Taller", 50, "Leo", "Yo"), gasto("Bizum", 50, "Yo", "Leo")]), []);
  assert.deepEqual(M.saldos([gasto("Peaje", 10, "Yo", "Yo, Ana, Leo"), gasto("Bizum", 3.33, "Ana", "Yo"), gasto("Bizum", 3.33, "Leo", "Yo")]), []);   // 10 entre 3
});

test("el consumo sale de dos repostajes con cuentakilómetros, sin contar el primero", () => {
  const g = (importe, Litros, km) => gasto("Gasolina", importe, "Yo", "Yo", { Litros, Cuentakilómetros: km });
  const [c] = M.cuentasCoches([g(60, 40, 10000), g(45, 30, 10500), gasto("Peaje", 10, "Ana", "Yo, Ana"), gasto("Bizum", 5, "Yo", "Ana")]);
  assert.deepEqual([c.matricula, c.total, c.mia, c.consumo, Math.round(c.cada100 * 100) / 100], ["1234BBB", 115, 110, 6, 9]);
  assert.equal(M.cuentasCoches([g(60, 40, 10000)])[0].consumo, null);
  assert.deepEqual(M.cuentasCoches([gasto("Bizum", 5, "Yo", "Ana")]), []);
});

/* ---------- Sugerencias ---------- */

test("las listas van de lo más usado a lo menos, sin repetir", () => {
  const rs = [reg("Autobús", { Compañía: "Comes" }), reg("Autobús", { Compañía: "Comes" }), reg("Autobús", { Compañía: "Nueva" })];
  assert.deepEqual(M.opcionesDe("companiasBus", rs, {}).slice(0, 3), ["Comes", "Nueva", "ALSA"]);
  assert.deepEqual(M.opcionesDe("matriculas", [], { matriculas: ["1111BBB", "2222CCC"] }), ["1111BBB", "2222CCC"]);
  assert.deepEqual(M.opcionesDe("personas", [gasto("Peaje", 1, "Ana", "Leo, Ana, Yo")], { personas: ["Eva"] }), ["Yo", "Ana", "Leo", "Eva"]);      // «Yo», siempre el primero
});

test("propone los km de la última vez en ese sentido o, si no hay, los del contrario", () => {
  const rs = [reg("Coche", { Fecha: "2027-01-01", "Punto de salida": "A", "Punto de llegada": "B", "Distancia (km)": 10 }),
    reg("Coche", { Fecha: "2027-01-02", "Punto de salida": "A", "Punto de llegada": "B", "Distancia (km)": 11 }),
    reg("Coche", { Fecha: "2027-01-03", "Punto de salida": "B", "Punto de llegada": "A", "Distancia (km)": 12 })];
  assert.deepEqual(M.kmConocidos(rs, [], "Coche", "A", "B"), { km: 11, contrario: false });
  assert.deepEqual(M.kmConocidos(rs.slice(2), [], "Coche", "A", "B"), { km: 12, contrario: true });
  assert.equal(M.kmConocidos(rs, [["Coche", "A", "B", 99]], "Coche", "A", "B").km, 11);
  assert.deepEqual(M.kmConocidos([], [["Tren", "A", "B", 650]], "Tren", "B", "A"), { km: 650, contrario: true });
  assert.equal(M.kmConocidos(rs, [["Tren", "A", "C", 1]], "Coche", "A", "C"), null);
  assert.equal(M.kmConocidos(rs, [], "Coche", "A", "A"), null);
});

test("el viaje sale de la fecha; si hay dos a la vez, el más corto", () => {
  const v = (n, a, b) => reg("Viajes", { Viaje: n, Desde: a, Hasta: b });
  const rs = [v("Navidad", "2027-12-20", "2028-01-07"), v("Nieve", "2027-12-27", "2027-12-30")];
  assert.deepEqual(["2027-12-19", "2027-12-20", "2027-12-28", "2028-01-07"].map((f) => M.viajeDeFecha(rs, [], f)), ["", "Navidad", "Nieve", "Navidad"]);
});

test("sin fechas, el viaje sigue el resto del día y no pasa al siguiente", () => {
  const rs = [reg("Viajes", { Viaje: "Sierra", Desde: "", Hasta: "" }), reg("Coche", { Fecha: "2027-01-10", Viaje: "Sierra" }, { id: "b" })];
  assert.deepEqual(["2027-01-09", "2027-01-10", "2027-01-11"].map((f) => M.viajeDeFecha(rs, [], f)), ["", "Sierra", ""]);
  assert.equal(M.viajeDeFecha(rs, [{ id: "c", fecha: "2027-01-10", viaje: "" }], "2027-01-10"), "");     // se quitó en el último
});

test("un viaje suma sus trayectos, km y gastos de todos los medios", () => {
  const rs = [reg("Coche", { Fecha: "2027-01-11", Viaje: "V", "Distancia (km)": 10.5 }), reg("Tren", { Fecha: "2027-01-10", Viaje: "V", "Distancia (km)": 100, Pago: 20 }), gasto("Peaje", 8, "Ana", "Yo, Ana", { Viaje: "V" }), reg("Viajes", { Viaje: "V" }), reg("Viajes", { Viaje: "W" })];
  const s = M.sumaViaje("V", rs, [{ fecha: "2027-01-12", viaje: "V", km: 2, pago: 1.5 }, { fecha: "2027-01-12", viaje: "V", km: 2, pago: "Abono" }]);
  assert.deepEqual(s, { trayectos: 4, km: 114.5, gasto: 25.5, desde: "2027-01-10", hasta: "2027-01-12" });
  assert.deepEqual(M.viajesPor(rs, []), ["V", "W"]);
  assert.deepEqual(M.describir(rs[3], s).detalle, ["10 ene – 12 ene", "4 trayectos", "114,5 km", "25,50 €"]);
});

test("para repetir, primero la vuelta del último y luego lo más habitual", () => {
  const c = (f, a, b, coche) => reg("Coche", { Fecha: f, "Punto de salida": a, "Punto de llegada": b, Matrícula: coche, "Duración (min)": 9 });
  const r = M.rutasRepetibles([c("2027-01-01", "A", "B", "x"), c("2027-01-02", "A", "B", "y"), c("2027-01-03", "C", "D", "z")], "Coche", 6);
  assert.deepEqual(r.map((x) => x.de + x.a + (x.vuelta ? "*" : "")), ["DC*", "AB", "CD"]);
  assert.deepEqual(r[1].datos, { Matrícula: "y", "Punto de salida": "A", "Punto de llegada": "B" });     // del más reciente, y sin la duración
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
  const urbanos = [{ pago: "X", fecha: "2027-01-07" }, { pago: "X", fecha: "2027-02-06" }, { pago: "Y", fecha: "2027-01-08" }];
  assert.equal(M.usosAbono(ficha, [ficha, reg("Tren", { Fecha: "2027-02-05", Pago: "X" })], urbanos), 2);
  assert.deepEqual(M.describir(ficha, 2).detalle, ["10 €", "2 trayectos", "5 € cada uno"]);
});

test("el gasto suma billetes, maletas, abonos y tu parte del coche, sin contarla dos veces", () => {
  const rs = [reg("Tren", { Fecha: "2027-01-10", Pago: 20.5 }), reg("Tren", { Fecha: "2027-01-10", Pago: "X" }), reg("Abonos", { Abono: "X", Desde: "2027-01-07", Hasta: "2027-02-05", "Precio (€)": 10 }),
    gasto("Gasolina", 48.3, "Yo", "Yo, Ana"), gasto("Bizum", 24.15, "Ana", "Yo"), reg("Tren", { Fecha: "2026-12-10", Pago: 99 }),
    reg("Avión", { Fecha: "2027-01-10", "Precio del billete (€)": 30, "Precio de la maleta (€)": 12 }), reg("A pie", { Fecha: "2027-01-10", Pasos: 6979 })];
  assert.deepEqual(M.extras(rs, [{ fecha: "2027-01-09", pago: 1.5 }, { fecha: "2027-01-09", pago: "X" }, { fecha: "2027-01-09" }], "2027"), { gasto: 98.15, pasos: 6979 });
  assert.equal(M.extras(rs, [], "").gasto, 195.65);
});

test("describe cada registro con lo que se sabe", () => {
  const t = M.describir(reg("Tren", { Fecha: "2027-01-10", Compañía: "Ouigo", Servicio: "Ouigo", Salida: "Cádiz", Llegada: "Madrid Atocha", "Salida real": "13:00", "Llegada real": "17:20", "Llegada prevista": "17:00", "Distancia (km)": 650, Pago: 9 }), 0);
  assert.deepEqual(t, { titulo: "Ouigo", ruta: "Cádiz → Madrid Atocha", detalle: ["650 km", "4 h 20 min", "20 min tarde", "9 €"] });
  assert.deepEqual(M.describir(reg("Otros", { Fecha: "2027-01-10", Medio: "Bici" }), 0), { titulo: "Bici", ruta: "", detalle: [] });
  const c = M.describir(reg("Coche", { Fecha: "2027-01-10", Matrícula: "1234BBB", Traza: "1234#1", Conductor: "Yo", "Punto de salida": "A" }), 0);
  assert.deepEqual(c, { titulo: "1234BBB", ruta: "A → ?", detalle: ["1234#1", "conduces tú"] });
  assert.deepEqual(M.describir(gasto("Gasolina", 30, "Ana", "Yo, Ana, Leo", { Litros: 20 }), 0), { titulo: "Gasolina", ruta: "1234BBB · pagó Ana", detalle: ["30 €", "10 € cada uno (Yo, Ana, Leo)", "1,50 €/l"] });
  assert.deepEqual(M.describir(gasto("Bizum", 10, "Leo", "Yo"), 0), { titulo: "Bizum", ruta: "Leo → Yo", detalle: ["10 €"] });
});

/* ---------- Envío, CSV y copias ---------- */

test("todas las hojas se guardan en Google con sus columnas, y una corrección no duplica", () => {
  const { hojas, enviar } = crearScript("t");
  for (const hoja of Object.keys(M.MEDIOS)) {
    const calc = { min: 5, retraso: -2, km: 7 };
    const datos = Object.fromEntries(M.MEDIOS[hoja].campos.map((c) => [c.c, { fecha: "2027-01-10", hora: "08:42", numero: 3.5, texto: "Sí", pago: 1.5 }[c.t]]));
    const r = { id: "r1", hoja, datos, calc };
    const envio = () => ({ accion: "guardar", hoja, id: r.id, campos: M.camposRegistro(r) });
    assert.equal(enviar(envio()).nueva, true, hoja);
    const ultima = PLANTILLA[hoja].split("|").pop();
    r.datos[ultima] = "otra";
    assert.equal(enviar(envio()).nueva, false, hoja);
    assert.equal(hojas[hoja].getLastRow(), 2);
    assert.deepEqual(hojas[hoja].celdas[0], [...PLANTILLA[hoja].split("|"), ...(M.CALCULADAS[hoja] || []).map(([c]) => c), "id", "registrado_en"]);
    assert.equal(hojas[hoja].celdas[1][PLANTILLA[hoja].split("|").indexOf(ultima)], "otra");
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
    listas: { matriculas: ["A", "", 3], inventada: ["x"] }, km: [["Coche", "A", "B", 3], ["Coche", "A", "B", 0], "x"], coches: { A: "Ford", B: 3 }, sitios: { X: [[36, -6], [99, 0]], Y: "no" } }));
  assert.deepEqual([c.urbanos.length, c.registros.length, c.listas, c.km.length, c.coches, c.sitios], [1, 1, { matriculas: ["A"] }, 1, { A: "Ford" }, { X: [[36, -6]] }]);
});
