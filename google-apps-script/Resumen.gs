/**
 * Resúmenes dentro de la propia hoja de Google, a partir de lo que manda la app.
 *
 * Es un segundo archivo del mismo proyecto de Apps Script (va junto a Code.gs, que no se toca). Se ejecuta una vez
 * «crearResumenes» y ya está: todo son fórmulas, así que se actualiza solo con cada trayecto. No hay que volver a
 * implementar nada. Se puede repetir cuando se quiera, también desde el menú «Mis trayectos» de la hoja.
 *
 * Crea Resumen, Cuentas, Coches, Viajes y abonos, y Rankings. De lo que haya en ellas solo conserva el año de Resumen y
 * la tabla «Tus coches»; las hojas de datos no las cambia, salvo el aspecto de los títulos.
 */

// Lo que la app no sabe. Se puede dejar vacío. Si este archivo está en un repositorio público, no lo rellenes ahí.
const MIS_DATOS = {
  anio: 2027,
  coches: [],          // ["1234BBB", "Modelo", "De quién es", "Combustible"]
  anteriores: {},      // km de cada mes de otros años, de enero a diciembre: { 2026: [120, 80, ...] }
};

// Columnas que manda la app, en su orden. Las hojas que falten se crean ya con ellas para que las fórmulas no fallen.
const COLUMNAS_APP = {
  "Urbano": "Fecha|Tiempo de espera (min)|Duración (min)|Tipo|Empresa|Parada de salida|Línea|Parada de llegada|Distancia (km)|Hora|Pago|Viaje",
  "Coche": "Fecha|Matrícula|Traza|Conductor|Nº de personas|Punto de salida|Punto de llegada|Distancia (km)|Duración (min)|Viaje",
  "Tren": "Fecha|Compañía|Servicio|Nº Tren|Clase|Nº de Vagón|Nº de Asiento|¿Asiento elegido?|Salida|Salida prevista|Salida real|Llegada|Llegada prevista|Llegada real|Distancia (km)|Traza|Pago|Fecha de compra|Causa del retraso|Indemnización (€)|Viaje|Observaciones|Duración (min)|Retraso (min)",
  "Autobús": "Fecha|Compañía|Ciudad de salida|Salida prevista|Salida real|Ciudad de llegada|Llegada prevista|Llegada real|Distancia (km)|Traza|Pago|Fecha de compra|Causa del retraso|Nº de Asiento|Viaje|Observaciones|Duración (min)|Retraso (min)",
  "Avión": "Fecha|Aerolínea|Nº de Vuelo|Modelo|Matrícula|Aeropuerto de salida|Salida programada|Aeropuerto de llegada|Llegada programada|Nº de Asiento|¿Asiento elegido?|Clase|Precio del billete (€)|¿Maleta incluida?|Precio de la maleta (€)|Fecha de compra|Llegué al aeropuerto|Terminal|Puerta de embarque|Hora de pushback|Hora de despegue|Pista de despegue|Hora de aterrizaje|Pista de aterrizaje|Hora de parking|Distancia (km)|¿Comida?|Turbulencias|Causa del retraso|Viaje|Observaciones|Duración (min)|Retraso (min)|Km que cuentan",
  "Otros": "Fecha|Medio|Traza|Compañía|Origen|Destino|Hora de salida|Llegada prevista|Hora de llegada|Distancia (km)|Pago|Viaje|Observaciones|Duración (min)|Retraso (min)",
  "A pie": "Fecha|Pasos|Distancia (km)|Ciudad|Pisos subidos|Observaciones",
  "Gastos coche": "Fecha|Matrícula|Concepto|Importe total (€)|¿Quién pagó?|¿Entre quiénes?|Litros|Cuentakilómetros|Viaje|Observaciones|A cada uno (€)|Mi parte (€)",
  "Viajes": "Viaje|Desde|Hasta|Destino|País|Con quién|Observaciones",
  "Abonos": "Abono|Desde|Hasta|Precio (€)|Observaciones",
};
const COLOR_HOJA = { "Urbano": "#cf2c1b", "Coche": "#1b57b3", "Tren": "#7b2270", "Autobús": "#0f7a4f", "Avión": "#b07800", "Otros": "#0b7480", "A pie": "#55595f",
  "Gastos coche": "#1b57b3", "Viajes": "#c24a2e", "Abonos": "#55595f" };

// Filas de la tabla de Resumen. «solo» separa el barco del resto de «Otros».
const MEDIOS_RESUMEN = [
  { nombre: "Avión", hoja: "Avión", km: "Km que cuentan", euros: ["Precio del billete (€)", "Precio de la maleta (€)"], color: "#ffc72c" },
  { nombre: "Tren", hoja: "Tren", euros: ["Pago"], color: "#7b2270" },
  { nombre: "Autobús", hoja: "Autobús", euros: ["Pago"], color: "#0f7a4f" },
  { nombre: "Coche", hoja: "Coche", color: "#1b57b3" },
  { nombre: "Urbano", hoja: "Urbano", euros: ["Pago"], color: "#cf2c1b" },
  { nombre: "A pie", hoja: "A pie", sinHoras: true, color: "#6a6e74" },
  { nombre: "Barco", hoja: "Otros", euros: ["Pago"], solo: '"Barco"', color: "#0b7480" },
  { nombre: "Otros", hoja: "Otros", euros: ["Pago"], solo: '"<>Barco"', color: "#e2674a" },
];
const HOJAS_TRAYECTOS = ["Urbano", "Coche", "Tren", "Autobús", "Avión", "Otros"];
// Título de cada resumen. Si ya hay una hoja con ese nombre y otro título, es tuya: se le cambia el nombre, no se borra.
const TITULOS = { "Resumen": "Mis trayectos", "Cuentas": "Cuentas del coche compartido", "Coches": "Coches por matrícula", "Viajes y abonos": "Viajes y abonos", "Rankings": "Rankings del año" };
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const EUR = '#,##0.00 "€"', NUM = "#,##0", DEC = "#,##0.0", DIA = "dd/mm/yyyy";

// Las fórmulas usan «;» y ningún decimal ni matriz de columnas: así valen con cualquier configuración regional.
const ANIO = "Resumen!$B$3";
const DESDE = `DATE(${ANIO};1;1)`, HASTA = `DATE(${ANIO}+1;1;1)`;

function onOpen() {
  SpreadsheetApp.getUi().createMenu("Mis trayectos").addItem("Rehacer los resúmenes", "crearResumenes").addToUi();
}

function crearResumenes() {
  if (typeof prepararColumnas !== "function") throw new Error("Falta Code.gs, o es una versión antigua: pega antes la del repositorio.");
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  // Primero existen todas: una fórmula que apunta a una hoja que aún no está se queda en error.
  Object.keys(TITULOS).forEach((nombre) => {
    const hoja = libro.getSheetByName(nombre);
    if (hoja && hoja.getLastRow() && hoja.getRange(1, 1).getValues()[0][0] !== TITULOS[nombre]) apartar(libro, hoja);
    if (!libro.getSheetByName(nombre)) libro.insertSheet(nombre);
  });
  const titulos = {};
  Object.keys(COLUMNAS_APP).forEach((nombre) => {
    const hoja = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
    titulos[nombre] = prepararColumnas(hoja, COLUMNAS_APP[nombre].split("|").concat(["id", "registrado_en"]));      // de Code.gs
    vestirDatos(hoja, titulos[nombre], COLOR_HOJA[nombre]);
  });

  // Columna entera de una hoja de datos, sin el título: c("Coche", "Viaje") → Coche!$J$2:$J
  const c = (hoja, columna) => { const l = letra(titulos[hoja].indexOf(columna) + 1); return `${citar(hoja)}!$${l}$2:$${l}`; };
  const enAnio = (hoja, columna) => `${c(hoja, columna || "Fecha")};">="&${DESDE};${c(hoja, columna || "Fecha")};"<"&${HASTA}`;
  const ctx = { libro, titulos, c, enAnio };

  const hojas = [hojaResumen(ctx), hojaCuentas(ctx), hojaCoches(ctx), hojaViajes(ctx), hojaRankings(ctx)];
  hojas.forEach((hoja, i) => { libro.setActiveSheet(hoja); libro.moveActiveSheet(i + 1); });
  libro.setActiveSheet(hojas[0]);

  const fallos = buscarErrores(hojas);
  const aviso = fallos.length ? `Hay ${fallos.length} celdas con error: ${fallos.slice(0, 8).join(", ")}` : "Resúmenes listos, sin errores.";
  libro.toast(aviso, "Mis trayectos", 10);
  console.log(aviso);
  return aviso;
}

/* ---------- Hojas ---------- */

function hojaResumen({ libro, c, enAnio }) {
  const previa = libro.getSheetByName("Resumen");
  const anio = (previa && Number(previa.getRange(3, 2).getValues()[0][0])) || MIS_DATOS.anio;
  const hoja = enBlanco(libro, "Resumen", "#131416");
  const condicion = (m) => enAnio(m.hoja) + (m.solo ? `;${c("Otros", "Medio")};${m.solo}` : "");
  const km = (m) => c(m.hoja, m.km || "Distancia (km)");
  const T = 9, n = MEDIOS_RESUMEN.length, total = T + n, G = total + 3, M = G + 9;      // primera fila de cada bloque

  titulo(hoja, "Se calcula solo con lo que manda la app. Cambia el año para ver otro.");
  escribir(hoja, 3, 1, [["Año", anio]]);
  hoja.getRange(3, 1).setFontWeight("bold");
  hoja.getRange(3, 2).setBackground("#fff2cc").setFontWeight("bold").setHorizontalAlignment("left").setNumberFormat("0");

  escribir(hoja, 5, 1, [["Kilómetros", "", "Horas en marcha", "", "Gasto total", "", "Horas esperando", "", "Pasos"]]);
  escribir(hoja, 6, 1, [[`=C${total}`, "", `=D${total}`, "", `=E${total}+E${G}+E${G + 1}`, "", `=SUMIFS(${c("Urbano", "Tiempo de espera (min)")};${enAnio("Urbano")})/60`, "", `=SUMIFS(${c("A pie", "Pasos")};${enAnio("A pie")})`]]);
  [1, 3, 5, 7, 9].forEach((col) => hoja.getRange(6, col, 1, 2).merge());      // para que quepan las cifras grandes
  hoja.getRange(5, 1, 1, 9).setFontColor("#55595f");
  hoja.getRange(6, 1, 1, 9).setFontSize(20).setFontWeight("bold").setHorizontalAlignment("left").setNumberFormat(NUM);
  hoja.getRange(6, 5).setNumberFormat('#,##0 "€"');
  hoja.getRange(6, 7).setNumberFormat(DEC);

  cabecera(hoja, T - 1, 1, ["Medio", "Viajes", "Km", "Horas", "Billetes (€)", "€ cada 100 km", "Sin km"]);
  escribir(hoja, T, 1, MEDIOS_RESUMEN.map((m, i) => {
    const suma = (col, mas) => `SUMIFS(${col};${condicion(m)}${mas || ""})`;
    return [m.nombre, m.sinHoras ? "" : `=COUNTIFS(${condicion(m)})`, "=" + suma(km(m)), m.sinHoras ? "" : `=${suma(c(m.hoja, "Duración (min)"))}/60`,
      m.euros ? "=" + m.euros.map((e) => suma(c(m.hoja, e))).join("+") : "",
      m.euros ? `=IFERROR(E${T + i}/${suma(km(m), `;${c(m.hoja, m.euros[0])};">0"`)}*100;"")` : "",
      m.sinHoras ? "" : `=COUNTIFS(${condicion(m)};${km(m)};"")`];
  }));
  escribir(hoja, total, 1, [["Total"].concat(["B", "C", "D", "E"].map((l) => `=SUM(${l}${T}:${l}${total - 1})`), "", `=SUM(G${T}:G${total - 1})`)]);
  formatos(hoja, T, 2, n + 1, [NUM, NUM, DEC, EUR, EUR, NUM]);
  filaTotal(hoja, total, 7);
  hoja.getRange(T, 1, n, 1).setFontWeight("bold");

  subtitulo(hoja, G - 1, "Otros gastos y avisos");
  const fuera = (v) => `=IFERROR(${v};0)`;
  escribir(hoja, G, 1, [
    ["Abonos", "", "", "", `=SUMIFS(${c("Abonos", "Precio (€)")};${enAnio("Abonos", "Desde")})`],
    ["Gasolina, peajes y coche (tu parte)", "", "", "", `=SUMIFS(${c("Gastos coche", "Mi parte (€)")};${enAnio("Gastos coche")})`],
    ["Lo que te deben", "", "", "", fuera('SUMIF(Cuentas!$E$5:$E$34;">0")')],
    ["Lo que debes", "", "", "", fuera('-SUMIF(Cuentas!$E$5:$E$34;"<0")')],
    ["Trayectos de coche a la espera de la traza", "", "", "", `=COUNTIFS(${enAnio("Coche")};${c("Coche", "Traza")};"?*";${c("Coche", "Distancia (km)")};"")`],
  ]);
  hoja.getRange(G, 5, 4, 1).setNumberFormat(EUR).setFontWeight("bold");
  hoja.getRange(G + 4, 5).setNumberFormat(NUM).setFontWeight("bold");

  const otros = Object.keys(MIS_DATOS.anteriores).sort().reverse();
  subtitulo(hoja, M - 2, "Km de cada mes");
  cabecera(hoja, M - 1, 1, ["Mes", ...MEDIOS_RESUMEN.map((m) => m.nombre), "Total", ...otros.map((a) => "En " + a)]);
  escribir(hoja, M, 1, MESES.map((mes, i) => [mes,
    ...MEDIOS_RESUMEN.map((m) => `=SUMIFS(${km(m)};${c(m.hoja, "Fecha")};">="&DATE(${ANIO};${i + 1};1);${c(m.hoja, "Fecha")};"<"&DATE(${ANIO};${i + 2};1)${m.solo ? `;${c("Otros", "Medio")};${m.solo}` : ""})`),
    `=SUM(B${M + i}:${letra(n + 1)}${M + i})`, ...otros.map((a) => MIS_DATOS.anteriores[a][i] ?? "")]));
  const ancho = n + 2 + otros.length;
  escribir(hoja, M + 12, 1, [["Total", ...Array.from({ length: ancho - 1 }, (_, j) => `=SUM(${letra(j + 2)}${M}:${letra(j + 2)}${M + 11})`)]]);
  formatos(hoja, M, 2, 13, Array(ancho - 1).fill("#,##0;-#,##0;-"));
  filaTotal(hoja, M + 12, ancho);
  hoja.getRange(M, 1, 12, 1).setFontWeight("bold");
  hoja.getRange(M, n + 2, 12, 1).setFontWeight("bold");

  hoja.setColumnWidth(1, 120);
  hoja.setColumnWidths(2, ancho - 1, 88);
  const grafico = (tipo, rangos, fila, columna, opciones) => {
    const g = hoja.newChart().setChartType(tipo).setNumHeaders(1).setPosition(fila, columna, 0, 0);
    rangos.forEach((r) => g.addRange(r));
    Object.keys(opciones).forEach((o) => g.setOption(o, opciones[o]));
    hoja.insertChart(g.build());
  };
  const tam = { width: 640, height: 330, "legend.position": "bottom" };
  grafico(Charts.ChartType.COLUMN, [hoja.getRange(M - 1, 1, 13, n + 1)], 8, 9, { ...tam, title: "Km por mes y medio", isStacked: true, colors: MEDIOS_RESUMEN.map((m) => m.color) });
  if (otros.length) grafico(Charts.ChartType.LINE, [hoja.getRange(M - 1, 1, 13, 1), hoja.getRange(M - 1, n + 2, 13, 1 + otros.length)], M + 15, 1, { ...tam, title: "Km de cada mes, comparado con otros años", colors: ["#e09a00", "#131416", "#9aa0a8"] });
  return hoja;
}

function hojaCuentas({ libro, c }) {
  const hoja = enBlanco(libro, "Cuentas", "#1b57b3"), g = (col) => c("Gastos coche", col), F = 5, filas = 30;
  titulo(hoja, "Sale de los gastos del coche, de todos los años. Los gastos y los Bizum se apuntan en la app.");
  cabecera(hoja, F - 1, 1, ["Persona", "Su parte de lo que pagaste tú", "Tu parte de lo que pagó", "Bizum entre vosotros", "Saldo", "Cómo estáis"]);
  // Todos los nombres que salen en los gastos, menos tú. Si no hay ninguno se queda en blanco, y si falla se ve el error.
  const otros = (col) => `SUMPRODUCT((${g(col)}<>"")*(${g(col)}<>"Yo"))`;
  hoja.getRange(F, 1).setFormula(`=IF(${otros("¿Entre quiénes?")}+${otros("¿Quién pagó?")}=0;"";ARRAYFORMULA(LET(x;TRIM(FLATTEN(IFERROR(SPLIT(${g("¿Entre quiénes?")};","));${g("¿Quién pagó?")}));SORT(UNIQUE(FILTER(x;x<>"";x<>"Yo"))))))`);
  const esta = (quien) => `ISNUMBER(SEARCH(","&${quien}&",";","&SUBSTITUTE(${g("¿Entre quiénes?")};", ";",")&","))`;
  const suma = (signo, paga, recibe) => `SUMPRODUCT((${g("Concepto")}${signo}"Bizum")*(${g("¿Quién pagó?")}=${paga})*${esta(recibe)}*${g("A cada uno (€)")})`;
  escribir(hoja, F, 2, filasDe(filas, (i) => { const p = `$A${F + i}`, si = (v) => `=IF(${p}="";"";${v})`; return [
    si(suma("<>", '"Yo"', p)), si(suma("<>", p, '"Yo"')), si(`${suma("=", '"Yo"', p)}-${suma("=", p, '"Yo"')}`), si(`ROUND(B${F + i}-C${F + i}+D${F + i};2)`),
    si(`IF(E${F + i}>0;${p}&" te debe dinero";IF(E${F + i}<0;"Le debes a "&${p};"En paz"))`)]; }));
  formatos(hoja, F, 2, filas, [EUR, EUR, EUR, `${EUR};[Red]-${EUR};-`]);
  hoja.getRange(F, 1, filas, 1).setFontWeight("bold");
  hoja.getRange(F, 5, filas, 1).setFontWeight("bold");
  hoja.setColumnWidths(1, 5, 130);
  hoja.getRange(F, 6, filas, 1).setHorizontalAlignment("right");
  hoja.setColumnWidth(6, 220);
  return hoja;
}

function hojaCoches({ libro, c, enAnio }) {
  const F = 5, filas = 30, TUYOS = 14, g = (col) => c("Gastos coche", col);
  const previa = libro.getSheetByName("Coches");
  const puestos = previa && previa.getLastRow() >= F && previa.getLastColumn() >= TUYOS
    ? previa.getRange(F, TUYOS, previa.getLastRow() - F + 1, 4).getValues().filter((f) => f[0] !== "") : [];
  const nuevos = MIS_DATOS.coches.filter((x) => !puestos.some((y) => String(y[0]) === x[0])).map((x) => [x[0], x[1] || "", x[2] || "", x[3] || ""]);
  const tuyos = puestos.concat(nuevos);

  const hoja = enBlanco(libro, "Coches", "#1b57b3");
  if (tuyos.length) escribir(hoja, F, TUYOS, tuyos);      // lo primero: es lo único que no se puede volver a calcular
  titulo(hoja, "A la izquierda se calcula solo, con cada matrícula que aparezca en la app. A la derecha escribes tú qué coche es cada una.");
  cabecera(hoja, F - 1, 1, ["Matrícula", "Coche", "De quién", "Viajes", "Km", "Horas", "Km que conduces tú", "Gasto total (€)", "Mi parte (€)", "Litros", "Litros cada 100 km", "Gasolina cada 100 km (€)"], 3);
  cabecera(hoja, F - 1, TUYOS, ["Matrícula", "Coche", "De quién", "Combustible"], 4);
  hoja.getRange(F - 2, TUYOS).setValue("Tus coches").setFontWeight("bold");
  hoja.getRange(F, TUYOS, 40, 4).setBackground("#fff2cc");

  const usadas = `{${c("Coche", "Matrícula")};${g("Matrícula")}}`;
  hoja.getRange(F, 1).setFormula(`=IF(COUNTA(${usadas})=0;"";SORT(UNIQUE(FILTER(${usadas};${usadas}<>""))))`);
  const tabla = `$${letra(TUYOS)}$${F}:$${letra(TUYOS + 3)}$${F + 39}`;
  escribir(hoja, F, 2, filasDe(filas, (i) => {
    const m = `$A${F + i}`, si = (v) => `=IF(${m}="";"";${v})`;
    const suyo = `${g("Matrícula")};${m}`, conLitros = `${suyo};${g("Litros")};">0"`, del = `${c("Coche", "Matrícula")};${m};${enAnio("Coche")}`;
    const min = `MINIFS(${g("Cuentakilómetros")};${conLitros};${g("Cuentakilómetros")};">0")`, max = min.replace("MINIFS", "MAXIFS");
    return [
      si(`IFERROR(VLOOKUP(${m};${tabla};2;FALSE);"Escríbelo a la derecha")`), si(`IFERROR(VLOOKUP(${m};${tabla};3;FALSE)&"";"")`),
      si(`COUNTIFS(${del})`), si(`SUMIFS(${c("Coche", "Distancia (km)")};${del})`), si(`SUMIFS(${c("Coche", "Duración (min)")};${del})/60`),
      si(`SUMIFS(${c("Coche", "Distancia (km)")};${del};${c("Coche", "Conductor")};"Yo")`),
      si(`SUMIFS(${g("Importe total (€)")};${suyo};${g("Concepto")};"<>Bizum";${enAnio("Gastos coche")})`), si(`SUMIFS(${g("Mi parte (€)")};${suyo};${enAnio("Gastos coche")})`),
      si(`SUMIFS(${g("Litros")};${suyo};${enAnio("Gastos coche")})`),
      // Litros echados después del primer repostaje con cuentakilómetros, entre los km hechos desde él.
      si(`IF(${max}>${min};SUMIFS(${g("Litros")};${suyo};${g("Cuentakilómetros")};">"&${min})/(${max}-${min})*100;"")`),
      si(`IFERROR(K${F + i}*SUMIFS(${g("Importe total (€)")};${conLitros})/SUMIFS(${g("Litros")};${suyo});"")`)];
  }));
  formatos(hoja, F, 4, filas, [NUM, NUM, DEC, NUM, EUR, EUR, DEC, DEC, EUR]);
  hoja.getRange(F, 1, filas, 1).setFontWeight("bold");
  hoja.setColumnWidths(1, 12, 96);
  hoja.setColumnWidths(2, 2, 160);
  hoja.setColumnWidth(13, 24);
  hoja.setColumnWidths(TUYOS, 4, 130);
  return hoja;
}

function hojaViajes({ libro, c }) {
  const hoja = enBlanco(libro, "Viajes y abonos", "#c24a2e"), F = 5, filas = 60, A = 8;
  titulo(hoja, "Lo que lleva cada viaje y a cuánto te sale cada trayecto con cada abono.");
  cabecera(hoja, F - 1, 1, ["Viaje", "Primer día", "Último día", "Trayectos", "Km", "Gasto (€)"]);
  cabecera(hoja, F - 1, A, ["Abono", "Desde", "Hasta", "Precio (€)", "Trayectos", "€ por trayecto"]);
  const km = (h) => c(h, h === "Avión" ? "Km que cuentan" : "Distancia (km)");
  const pagos = [["Urbano", "Pago"], ["Tren", "Pago"], ["Autobús", "Pago"], ["Otros", "Pago"], ["Avión", "Precio del billete (€)"], ["Avión", "Precio de la maleta (€)"], ["Gastos coche", "Mi parte (€)"]];
  const dato = (h, col, i) => `INDEX(${c(h, col)};${i + 1})`;
  escribir(hoja, F, 1, filasDe(filas, (i) => {
    const v = `$A${F + i}`, si = (x) => `=IF(${v}="";"";${x})`, por = (f) => HOJAS_TRAYECTOS.map(f);
    const primero = (h) => `MINIFS(${c(h, "Fecha")};${c(h, "Viaje")};${v})`;
    return [`=IFERROR(${dato("Viajes", "Viaje", i)}&"";"")`,
      si(`IF(D${F + i}=0;"";MIN(${por((h) => `IF(${primero(h)}=0;99999;${primero(h)})`).join(";")}))`), si(`IF(D${F + i}=0;"";MAX(${por((h) => primero(h).replace("MINIFS", "MAXIFS")).join(";")}))`),
      si(por((h) => `COUNTIF(${c(h, "Viaje")};${v})`).join("+")), si(por((h) => `SUMIF(${c(h, "Viaje")};${v};${km(h)})`).join("+")),
      si(pagos.map(([h, p]) => `SUMIF(${c(h, "Viaje")};${v};${c(h, p)})`).join("+"))];
  }));
  formatos(hoja, F, 2, filas, [DIA, DIA, NUM, NUM, EUR]);
  escribir(hoja, F, A, filasDe(filas, (i) => {
    const a = `$H${F + i}`, si = (x) => `=IF(${a}="";"";${x})`;
    return [`=IFERROR(${dato("Abonos", "Abono", i)}&"";"")`, si(dato("Abonos", "Desde", i)), si(dato("Abonos", "Hasta", i)), si(dato("Abonos", "Precio (€)", i)),
      si(["Urbano", "Tren", "Autobús", "Otros"].map((h) => `COUNTIFS(${c(h, "Pago")};${a};${c(h, "Fecha")};">="&$I${F + i};${c(h, "Fecha")};"<="&$J${F + i})`).join("+")),
      si(`IFERROR(K${F + i}/L${F + i};"")`)];
  }));
  formatos(hoja, F, A + 1, filas, [DIA, DIA, EUR, NUM, EUR]);
  [1, A].forEach((col) => { hoja.getRange(F, col, filas, 1).setFontWeight("bold"); });
  hoja.setColumnWidths(2, 12, 96);
  hoja.setColumnWidth(1, 200);
  hoja.setColumnWidth(7, 24);
  hoja.setColumnWidth(A, 200);
  return hoja;
}

function hojaRankings({ libro, titulos, c, enAnio }) {
  const hoja = enBlanco(libro, "Rankings", "#131416"), F = 5, filas = 30;
  titulo(hoja, "Del año de Resumen, de más a menos veces.");
  const suma = (h, col) => (cond) => `SUMIFS(${c(h, col)};${cond})`, media = (h, col) => (cond) => `IFERROR(AVERAGEIFS(${c(h, col)};${cond});"")`;
  let columna = 1;
  [
    { hoja: "Urbano", por: "Empresa", titulos: ["Operador", "Veces", "Km", "Min de viaje", "Espera media"], datos: [suma("Urbano", "Distancia (km)"), suma("Urbano", "Duración (min)"), media("Urbano", "Tiempo de espera (min)")], formato: [DEC, NUM, DEC] },
    { hoja: "Urbano", por: "Parada de salida", titulos: ["Parada de salida", "Veces"], datos: [], formato: [] },
    { hoja: "Coche", por: "Conductor", titulos: ["Conductor", "Viajes", "Km"], datos: [suma("Coche", "Distancia (km)")], formato: [DEC] },
    { hoja: "Avión", por: "Aerolínea", titulos: ["Aerolínea", "Vuelos", "Km", "Retraso medio"], datos: [suma("Avión", "Km que cuentan"), media("Avión", "Retraso (min)")], formato: [NUM, DEC] },
    { hoja: "Tren", por: "Servicio", titulos: ["Servicio de tren", "Viajes", "Km", "Retraso medio"], datos: [suma("Tren", "Distancia (km)"), media("Tren", "Retraso (min)")], formato: [NUM, DEC] },
    { hoja: "A pie", por: "Ciudad", titulos: ["Ciudad", "Días", "Pasos", "Pasos al día"], datos: [suma("A pie", "Pasos"), media("A pie", "Pasos")], formato: [NUM, NUM] },
  ].forEach((b) => {
    cabecera(hoja, F - 1, columna, b.titulos);
    const l = (col) => letra(titulos[b.hoja].indexOf(col) + 1), que = l(b.por), fecha = l("Fecha"), fin = letra(titulos[b.hoja].length);
    // La lista y las veces salen de una consulta, para que vayan ordenadas; lo demás, de una fórmula por fila.
    hoja.getRange(F, columna).setFormula(`=IF(COUNTIFS(${enAnio(b.hoja)};${c(b.hoja, b.por)};"?*")=0;"";QUERY(${citar(b.hoja)}!$A$2:$${fin};"select ${que}, count(${que}) where ${que} is not null and ${fecha} >= date '"&${ANIO}&"-01-01' and ${fecha} <= date '"&${ANIO}&"-12-31' group by ${que} order by count(${que}) desc limit ${filas} label count(${que}) ''";0))`);
    if (b.datos.length) {
      escribir(hoja, F, columna + 2, filasDe(filas, (i) => { const v = `$${letra(columna)}${F + i}`; return b.datos.map((d) => `=IF(${v}="";"";${d(`${c(b.hoja, b.por)};${v};${enAnio(b.hoja)}`)})`); }));
      formatos(hoja, F, columna + 2, filas, b.formato);
    }
    hoja.getRange(F, columna, filas, 1).setFontWeight("bold");
    hoja.setColumnWidth(columna, 190);
    hoja.setColumnWidths(columna + 1, b.titulos.length - 1, 84);
    hoja.setColumnWidth(columna + b.titulos.length, 24);
    columna += b.titulos.length + 1;
  });
  return hoja;
}

/* ---------- Ayudas ---------- */

// 1 → A, 27 → AA
function letra(n) {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
const citar = (hoja) => (/^[A-Za-z]+$/.test(hoja) ? hoja : `'${hoja}'`);
const filasDe = (n, f) => Array.from({ length: n }, (_, i) => f(i));

function apartar(libro, hoja) {
  let nombre = hoja.getName() + " (anterior)";
  for (let n = 2; libro.getSheetByName(nombre); n++) nombre = `${hoja.getName()} (anterior ${n})`;
  hoja.setName(nombre);
}

// Hoja de resumen vacía. Se reaprovecha la que haya, para no romper lo que apunte a ella.
function enBlanco(libro, nombre, color) {
  const hoja = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
  hoja.getCharts().forEach((g) => hoja.removeChart(g));
  hoja.clear();
  hoja.setHiddenGridlines(true);
  hoja.setTabColor(color);
  hoja.setFrozenRows(0);
  const faltan = 40 - hoja.getMaxColumns();
  if (faltan > 0) hoja.insertColumnsAfter(hoja.getMaxColumns(), faltan);
  return hoja;
}

// Escribe una tabla que mezcla textos y fórmulas, por tramos de columnas del mismo tipo.
function escribir(hoja, fila, columna, tabla) {
  const formula = (v) => typeof v === "string" && v.charAt(0) === "=";
  const esFormula = (j) => tabla.some((f) => formula(f[j])) && tabla.every((f) => f[j] === "" || formula(f[j]));
  for (let j = 0; j < tabla[0].length;) {
    const tipo = esFormula(j);
    let k = j + 1;
    while (k < tabla[0].length && esFormula(k) === tipo) k++;
    const rango = hoja.getRange(fila, columna + j, tabla.length, k - j), trozo = tabla.map((f) => f.slice(j, k));
    if (tipo) rango.setFormulas(trozo); else rango.setValues(trozo);
    j = k;
  }
}

function titulo(hoja, nota) {
  hoja.getRange(1, 1).setValue(TITULOS[hoja.getName()]).setFontSize(18).setFontWeight("bold");
  hoja.getRange(2, 1).setValue(nota).setFontColor("#55595f");
}
function subtitulo(hoja, fila, texto) {
  hoja.getRange(fila, 1).setValue(texto).setFontSize(13).setFontWeight("bold");
}
// Las columnas de texto van primero; los títulos de las de números, a la derecha como sus cifras.
function cabecera(hoja, fila, columna, textos, deTexto) {
  const izquierda = deTexto || 1;
  if (textos.length > izquierda) hoja.getRange(fila, columna + izquierda, 1, textos.length - izquierda).setHorizontalAlignment("right");
  hoja.getRange(fila, columna, 1, textos.length).setValues([textos]).setBackground("#131416").setFontColor("#ffffff").setFontWeight("bold").setWrap(true).setVerticalAlignment("middle");
}
function filaTotal(hoja, fila, ancho) {
  hoja.getRange(fila, 1, 1, ancho).setFontWeight("bold").setBackground("#eceef1");
}
function formatos(hoja, fila, columna, alto, lista) {
  lista.forEach((f, j) => hoja.getRange(fila, columna + j, alto, 1).setNumberFormat(f));
}

// Títulos de las hojas de datos con su color, y fuera de la vista lo que solo usa el script.
function vestirDatos(hoja, titulos, color) {
  try {
    hoja.setTabColor(color);
    hoja.getRange(1, 1, 1, titulos.length).setBackground(color).setFontColor("#ffffff").setFontWeight("bold").setWrap(true).setVerticalAlignment("middle");
    titulos.forEach((t, i) => {
      if (/\(€\)$|^Pago$/.test(t)) hoja.getRange(2, i + 1, hoja.getMaxRows() - 1, 1).setNumberFormat(EUR);
      if (t === "id" || t === "registrado_en") hoja.hideColumns(i + 1);
    });
    SpreadsheetApp.flush();      // los errores de formato saltan al aplicar los cambios
  } catch (err) {
    console.log("No se ha podido dar formato a " + hoja.getName() + ": " + err);      // una tabla con tipos propios no se deja
  }
}

// Celdas de los resúmenes que Google no ha podido calcular.
function buscarErrores(hojas) {
  SpreadsheetApp.flush();
  const fallos = [];
  hojas.forEach((hoja) => hoja.getDataRange().getDisplayValues().forEach((fila, i) => fila.forEach((v, j) => {
    if (/^#(REF|NAME|VALUE|N\/A|ERROR|DIV\/0|NUM|¡|¿)/.test(v)) fallos.push(`${hoja.getName()}!${letra(j + 1)}${i + 1} (${v})`);
  })));
  return fallos;
}
