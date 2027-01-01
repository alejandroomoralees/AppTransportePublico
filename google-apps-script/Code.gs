/**
 * Recibe los trayectos de la PWA y los guarda en una hoja por medio de transporte ("Urbano"...).
 * Se publica como Aplicación web (ver README, sección Google Sheets).
 *
 * Las columnas las manda la app, así que no hay que tocar este script cuando se añadan más.
 *
 * Seguridad: la URL de la aplicación web es la "llave". Cualquiera que la tenga
 * podría añadir filas a tu hoja, así que no la compartas ni la subas a GitHub
 * (la app la guarda solo en tu iPhone). Además, se exige un TOKEN compartido.
 */

// Cambia este texto por uno tuyo (largo y aleatorio) y pon EL MISMO en la app.
const TOKEN = "CAMBIA-ESTE-TEXTO";

// La app comprueba este número: si es menor del que necesita, espera a que se actualice el script.
const VERSION = 2;

// Hojas en las que puede escribir la app.
const HOJAS = ["Urbano", "Coche", "Tren", "Autobús", "Avión", "Otros", "A pie", "Viajes", "Abonos", "Gastos coche"];
const FORMATOS = { fecha: "dd/mm/yyyy", hora: "hh:mm", momento: "dd/mm/yyyy hh:mm" };

// Hoja de la primera versión de la app. Se conserva tal cual, con los trayectos de 2026.
const HOJA = "Trayectos";
const CABECERA = [
  "id", "fecha", "anio", "mes", "dia_semana",
  "tipo", "ciudad", "linea", "linea_nombre",
  "origen", "destino", "km", "espera_min", "trayecto_min",
  "registrado_en"
];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const t = JSON.parse(e.postData.contents);

    if (t.token !== TOKEN) return salida({ ok: false, error: "token" });
    if (t.accion === "ping") return salida({ ok: true, version: VERSION });
    if (t.accion === "guardar") return guardar(t);

    // A partir de aquí, el formato de la primera versión de la app.
    if (!t.id || !t.fecha) return salida({ ok: false, error: "datos" });

    const hoja = obtenerHoja();

    // Idempotencia: si el id ya existe, no se duplica (reintentos seguros).
    const ids = hoja.getLastRow() > 1
      ? hoja.getRange(2, 1, hoja.getLastRow() - 1, 1).getValues().flat().map(String)
      : [];
    if (ids.indexOf(String(t.id)) !== -1) return salida({ ok: true, duplicado: true });

    const [anio, mes, dia] = String(t.fecha).split("-").map(Number);
    const f = new Date(anio, mes - 1, dia);

    escribirFila(hoja, [
      String(t.id),
      f,                       // fecha real (Sheets la reconoce como fecha)
      anio,
      mes,
      DIAS[f.getDay()],
      t.tipo || "",
      t.ciudad || "",
      t.lineaCodigo || "",
      t.lineaNombre || "",
      t.origen || "",
      t.destino || "",
      t.km === null || t.km === undefined || t.km === "" ? "" : Number(t.km),
      Number(t.espera) || 0,
      Number(t.trayecto) || 0,
      new Date()
    ]);

    return salida({ ok: true });
  } catch (err) {
    return salida({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

// Guarda un registro en su hoja: { hoja, id, campos: [[columna, valor, tipo], ...] }.
// Si el id ya está, actualiza su fila (corrección o reintento); si no, añade una nueva.
// Las columnas se buscan por su nombre: se pueden mover, y las que añadas tú no se tocan.
function guardar(t) {
  if (!t.id || HOJAS.indexOf(t.hoja) === -1 || !Array.isArray(t.campos) || !t.campos.length) {
    return salida({ ok: false, error: "datos" });
  }
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = libro.getSheetByName(t.hoja) || libro.insertSheet(t.hoja);
  const campos = t.campos.concat([["id", String(t.id), "texto"]]);
  const columnas = prepararColumnas(hoja, campos.map(function (c) { return c[0]; }).concat(["registrado_en"]));

  const colId = columnas.indexOf("id") + 1;
  const filas = hoja.getLastRow() - 1;
  const ids = filas > 0 ? hoja.getRange(2, colId, filas, 1).getValues().flat().map(String) : [];
  const donde = ids.indexOf(String(t.id));
  const nueva = donde === -1;
  if (nueva) campos.push(["registrado_en", new Date(), "momento"]);

  escribirCampos(hoja, nueva ? Math.max(filas, 0) + 2 : donde + 2, campos.map(function (c) {
    return { columna: columnas.indexOf(c[0]) + 1, valor: convertir(c[1], c[2]), formato: FORMATOS[c[2]] };
  }));
  return salida({ ok: true, version: VERSION, nueva: nueva });
}

// Devuelve los títulos de la primera fila, añadiendo al final los que falten.
function prepararColumnas(hoja, necesarias) {
  const ancho = hoja.getLastColumn();
  const titulos = ancho ? hoja.getRange(1, 1, 1, ancho).getValues()[0].map(function (v) { return String(v).trim(); }) : [];
  const faltan = necesarias.filter(function (c) { return titulos.indexOf(c) === -1; });
  const sobran = titulos.length + faltan.length - hoja.getMaxColumns();
  if (sobran > 0) hoja.insertColumnsAfter(hoja.getMaxColumns(), sobran);      // una hoja nueva trae 26
  if (faltan.length) {
    hoja.getRange(1, titulos.length + 1, 1, faltan.length).setValues([faltan]).setFontWeight("bold");
    if (!ancho) hoja.setFrozenRows(1);
  }
  return titulos.concat(faltan);
}

// Pasa cada valor al tipo que entiende Sheets. "" es «no se sabe» y deja la celda vacía.
function convertir(valor, tipo) {
  if (valor === null || valor === undefined || valor === "") return "";
  if (tipo === "momento") return valor;
  if (tipo === "numero") return Number(valor);
  if (tipo === "fecha") {
    const p = String(valor).split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  if (tipo === "hora") {                      // las horas son una fracción del día
    const h = String(valor).split(":").map(Number);
    return (h[0] * 60 + h[1]) / 1440;
  }
  const texto = String(valor);
  return texto.charAt(0) === "=" ? "'" + texto : texto;      // que un texto nunca acabe siendo una fórmula
}

// Escribe de una vez cada tramo de columnas seguidas. Ver escribirFila para el caso de las tablas.
function escribirCampos(hoja, fila, celdas) {
  celdas.sort(function (a, b) { return a.columna - b.columna; });
  for (let i = 0; i < celdas.length;) {
    let j = i + 1;
    while (j < celdas.length && celdas[j].columna === celdas[j - 1].columna + 1) j++;
    const tramo = celdas.slice(i, j);
    escribirTramo(hoja, fila, tramo[0].columna, tramo.map(function (c) { return c.valor; }));
    i = j;
  }
  celdas.forEach(function (c) {
    if (!c.formato || c.valor === "") return;
    try {
      hoja.getRange(fila, c.columna).setNumberFormat(c.formato);
      SpreadsheetApp.flush();
    } catch (err) {
      if (!esErrorDeFormato(err)) throw err;  // columna de tabla con tipo propio: se queda con el suyo
    }
  });
}

// Escribe el trayecto en la primera fila libre.
// Si la hoja se ha convertido en una tabla (Formato → Convertir en tabla) y alguna columna
// es de tipo «Texto», Sheets rechaza guardar en ella una fecha: al hacerlo intenta darle
// formato de fecha y falla con «No puedes configurar el formato de número de las celdas de
// una columna con texto». En ese caso se escribe celda a celda y lo que no admita la
// columna se guarda como texto (p. ej. «2026-12-10»), en vez de perder el trayecto.
function escribirFila(hoja, valores) {
  escribirTramo(hoja, hoja.getLastRow() + 1, 1, valores);
}

function escribirTramo(hoja, fila, columna, valores) {
  if (fila > hoja.getMaxRows()) hoja.insertRowsAfter(hoja.getMaxRows(), 200);
  try {
    hoja.getRange(fila, columna, 1, valores.length).setValues([valores]);
    SpreadsheetApp.flush();             // los errores de formato saltan al aplicar los cambios
    return;
  } catch (err) {
    if (!esErrorDeFormato(err)) throw err;
  }
  valores.forEach(function (valor, i) {
    const celda = hoja.getRange(fila, columna + i);
    try {
      celda.setValue(valor);
      SpreadsheetApp.flush();
    } catch (err) {
      if (!esErrorDeFormato(err)) throw err;
      celda.setValue("'" + comoTexto(valor));   // el apóstrofo obliga a guardarlo como texto
      SpreadsheetApp.flush();
    }
  });
}

function esErrorDeFormato(err) {
  return /formato de n[uú]mero|number format/i.test(String(err && err.message || err));
}

function comoTexto(valor) {
  if (!(valor instanceof Date)) return String(valor);
  const zona = Session.getScriptTimeZone();
  const conHora = valor.getHours() || valor.getMinutes() || valor.getSeconds();
  return Utilities.formatDate(valor, zona, conHora ? "yyyy-MM-dd HH:mm" : "yyyy-MM-dd");
}

// Permite comprobar en el navegador que el despliegue está vivo.
function doGet() {
  return salida({ ok: true, servicio: "trayectos", version: VERSION });
}

function obtenerHoja() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = libro.getSheetByName(HOJA);
  if (!hoja) {
    hoja = libro.insertSheet(HOJA);
    hoja.appendRow(CABECERA);
    hoja.setFrozenRows(1);
    hoja.getRange(1, 1, 1, CABECERA.length).setFontWeight("bold");
  }
  return hoja;
}

function salida(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
