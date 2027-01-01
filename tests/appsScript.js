"use strict";
// Imitación mínima de Google Sheets para ejecutar Code.gs fuera de Google.
// Reproduce los dos límites que importan: una hoja nueva tiene 26 columnas y 1.000 filas, y salirse da error.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Hoja {
  constructor(nombre) { this.nombre = nombre; this.celdas = []; this.formatos = {}; this.columnas = 26; this.filas = 1000; }
  getLastRow() { for (let f = this.celdas.length; f > 0; f--) if ((this.celdas[f - 1] || []).some((v) => v !== "" && v !== undefined)) return f; return 0; }
  getLastColumn() { return Math.max(0, ...this.celdas.map((f) => (f || []).reduce((u, v, i) => (v !== "" && v !== undefined ? i + 1 : u), 0))); }
  getMaxColumns() { return this.columnas; }
  getMaxRows() { return this.filas; }
  insertColumnsAfter(_, n) { this.columnas += n; }
  insertRowsAfter(_, n) { this.filas += n; }
  setFrozenRows() {}
  appendRow(v) { this.getRange(this.getLastRow() + 1, 1, 1, v.length).setValues([v]); }
  getRange(fila, columna, alto = 1, ancho = 1) {
    if (fila < 1 || columna < 1 || fila + alto - 1 > this.filas || columna + ancho - 1 > this.columnas) throw new Error("Las coordenadas están fuera de la hoja");
    const hoja = this;
    const rango = {
      getValues: () => Array.from({ length: alto }, (_, f) => Array.from({ length: ancho }, (_, c) => (hoja.celdas[fila - 1 + f] || [])[columna - 1 + c] ?? "")),
      setValues(v) {
        if (v.length !== alto || v.some((x) => x.length !== ancho)) throw new Error("El tamaño no coincide");
        v.forEach((x, f) => { const y = (hoja.celdas[fila - 1 + f] = hoja.celdas[fila - 1 + f] || []); x.forEach((d, c) => { y[columna - 1 + c] = d; }); });
        return rango;
      },
      setValue: (v) => rango.setValues([[v]]),
      setFontWeight: () => rango,
      setNumberFormat(f) { hoja.formatos[fila + "," + columna] = f; return rango; },
    };
    return rango;
  }
}

// Devuelve { hojas, enviar }: enviar(datos) equivale a un POST a la aplicación web.
function crearScript(token) {
  const hojas = {};
  const libro = { getSheetByName: (n) => hojas[n] || null, insertSheet: (n) => (hojas[n] = new Hoja(n)) };
  const entorno = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => libro, flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) },
    Date,
  });
  const codigo = fs.readFileSync(path.join(__dirname, "..", "google-apps-script", "Code.gs"), "utf8").replace("CAMBIA-ESTE-TEXTO", token);
  vm.runInContext(codigo, entorno);
  return { hojas, enviar: (datos) => JSON.parse(entorno.doPost({ postData: { contents: JSON.stringify({ token, ...datos }) } })) };
}

module.exports = { crearScript };
