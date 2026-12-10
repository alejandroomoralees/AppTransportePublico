/**
 * Recibe los trayectos de la PWA y los añade a la hoja "Trayectos".
 * Se publica como Aplicación web (ver README, sección Google Sheets).
 *
 * Seguridad: la URL de la aplicación web es la "llave". Cualquiera que la tenga
 * podría añadir filas a tu hoja, así que no la compartas ni la subas a GitHub
 * (la app la guarda solo en tu iPhone). Además, se exige un TOKEN compartido.
 */

// Cambia este texto por uno tuyo (largo y aleatorio) y pon EL MISMO en la app.
const TOKEN = "CAMBIA-ESTE-TEXTO";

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
    if (t.accion === "ping") return salida({ ok: true });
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

// Escribe el trayecto en la primera fila libre.
// Si la hoja se ha convertido en una tabla (Formato → Convertir en tabla) y alguna columna
// es de tipo «Texto», Sheets rechaza guardar en ella una fecha: al hacerlo intenta darle
// formato de fecha y falla con «No puedes configurar el formato de número de las celdas de
// una columna con texto». En ese caso se escribe celda a celda y lo que no admita la
// columna se guarda como texto (p. ej. «2026-12-10»), en vez de perder el trayecto.
function escribirFila(hoja, valores) {
  const fila = hoja.getLastRow() + 1;
  try {
    hoja.getRange(fila, 1, 1, valores.length).setValues([valores]);
    SpreadsheetApp.flush();             // los errores de formato saltan al aplicar los cambios
    return;
  } catch (err) {
    if (!esErrorDeFormato(err)) throw err;
  }
  valores.forEach(function (valor, i) {
    const celda = hoja.getRange(fila, i + 1);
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
  return salida({ ok: true, servicio: "trayectos" });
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
