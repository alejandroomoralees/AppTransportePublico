"use strict";
// Imitación mínima de Google Sheets para ejecutar Code.gs fuera de Google.
// Reproduce los dos límites que importan: una hoja nueva tiene 26 columnas y 1.000 filas, y salirse da error.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Métodos de aspecto que usan los scripts: solo se apuntan, pero un nombre mal escrito falla.
const ASPECTO = ["setBackground", "setFontColor", "setFontSize", "setFontWeight", "setHorizontalAlignment", "setVerticalAlignment", "setWrap"];

class Hoja {
  constructor(nombre) { this.nombre = nombre; this.celdas = []; this.formatos = {}; this.aspecto = {}; this.anchos = {}; this.columnas = 26; this.filas = 1000; this.graficos = []; }
  getName() { return this.nombre; }
  setName(n) { this.alRenombrar(this.nombre, n); this.nombre = n; }
  getLastRow() { for (let f = this.celdas.length; f > 0; f--) if ((this.celdas[f - 1] || []).some((v) => v !== "" && v !== undefined)) return f; return 0; }
  getLastColumn() { return Math.max(0, ...Array.from(this.celdas, (f) => Array.from(f || []).reduce((u, v, i) => (v !== "" && v !== undefined ? i + 1 : u), 0))); }
  getMaxColumns() { return this.columnas; }
  getMaxRows() { return this.filas; }
  insertColumnsAfter(_, n) { this.columnas += n; }
  insertRowsAfter(_, n) { this.filas += n; }
  setFrozenRows() {}
  setTabColor() {}
  setHiddenGridlines() {}
  setColumnWidth(c, px) { this.anchos[c] = px; }
  setColumnWidths(c, n, px) { for (let i = 0; i < n; i++) this.anchos[c + i] = px; }
  hideColumns() {}
  clear() { this.celdas = []; this.formatos = {}; this.aspecto = {}; }
  getCharts() { return [...this.graficos]; }
  removeChart(g) { this.graficos = this.graficos.filter((x) => x !== g); }
  insertChart(g) { this.graficos.push(g); }
  newChart() {
    const g = { opciones: {}, rangos: [] }, yo = { build: () => g, addRange: (r) => (g.rangos.push(r), yo), setOption: (o, v) => ((g.opciones[o] = v), yo) };
    ["setChartType", "setNumHeaders", "setPosition"].forEach((m) => { yo[m] = () => yo; });
    return yo;
  }
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  appendRow(v) { this.getRange(this.getLastRow() + 1, 1, 1, v.length).setValues([v]); }
  getRange(fila, columna, alto = 1, ancho = 1) {
    if (![fila, columna, alto, ancho].every((n) => n >= 1) || fila + alto - 1 > this.filas || columna + ancho - 1 > this.columnas) throw new Error("Las coordenadas están fuera de la hoja");
    const hoja = this;
    const cadaCelda = (f) => { for (let i = 0; i < alto; i++) for (let j = 0; j < ancho; j++) f(fila + i + "," + (columna + j)); };
    const rango = {
      merge() { hoja.aspecto[fila + "," + columna] = { ...hoja.aspecto[fila + "," + columna], merge: ancho }; return rango; },
      getValues: () => Array.from({ length: alto }, (_, f) => Array.from({ length: ancho }, (_, c) => (hoja.celdas[fila - 1 + f] || [])[columna - 1 + c] ?? "")),
      getDisplayValues: () => rango.getValues().map((f) => f.map(String)),
      setValues(v) {
        if (v.length !== alto || v.some((x) => x.length !== ancho)) throw new Error("El tamaño no coincide");
        v.forEach((x, f) => { const y = (hoja.celdas[fila - 1 + f] = hoja.celdas[fila - 1 + f] || []); x.forEach((d, c) => { y[columna - 1 + c] = d; }); });
        return rango;
      },
      setValue: (v) => rango.setValues([[v]]),
      setFormulas(v) { if (v.flat().some((x) => x !== "" && x[0] !== "=")) throw new Error("No es una fórmula"); return rango.setValues(v); },
      setFormula: (v) => rango.setFormulas([[v]]),
      setNumberFormat(f) { cadaCelda((k) => { hoja.formatos[k] = f; }); return rango; },
    };
    ASPECTO.forEach((m) => { rango[m] = (v) => { cadaCelda((k) => { hoja.aspecto[k] = { ...hoja.aspecto[k], [m]: v }; }); return rango; }; });
    return rango;
  }
}

// Devuelve { hojas, enviar, resumir }: enviar(datos) equivale a un POST a la aplicación web y resumir(), a ejecutar
// crearResumenes. «misDatos» sustituye a lo que cada uno rellena al principio de Resumen.gs.
function crearScript(token, misDatos) {
  const hojas = {}, orden = [], avisos = [];
  let activa = null;
  const libro = {
    getSheetByName: (n) => hojas[n] || null,
    insertSheet: (n) => { if (hojas[n]) throw new Error("Ya existe la hoja " + n); orden.push(n); hojas[n] = new Hoja(n); hojas[n].alRenombrar = (a, b) => { hojas[b] = hojas[a]; delete hojas[a]; orden[orden.indexOf(a)] = b; }; return hojas[n]; },
    setActiveSheet: (h) => { activa = h.nombre; },
    moveActiveSheet: (p) => { orden.splice(orden.indexOf(activa), 1); orden.splice(p - 1, 0, activa); },
    toast: (t) => avisos.push(t),
  };
  const entorno = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => libro, flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => t }) },
    Charts: { ChartType: { COLUMN: "COLUMN", LINE: "LINE" } },
    console: { log() {} },
    Date,
  });
  const leer = (f) => fs.readFileSync(path.join(__dirname, "..", "google-apps-script", f), "utf8");
  vm.runInContext(leer("Code.gs").replace("CAMBIA-ESTE-TEXTO", token), entorno);
  vm.runInContext(leer("Resumen.gs"), entorno);
  if (misDatos) vm.runInContext(`Object.assign(MIS_DATOS, ${JSON.stringify(misDatos)})`, entorno);
  return {
    libro, hojas, orden, avisos, resumir: () => entorno.crearResumenes(), columnas: () => vm.runInContext("JSON.stringify(COLUMNAS_APP)", entorno),
    enviar: (datos) => JSON.parse(entorno.doPost({ postData: { contents: JSON.stringify({ token, ...datos }) } })),
  };
}

module.exports = { crearScript };
