"use strict";

/* ---------- Configuración ---------- */

// Opciones de ciudad/operador por tipo de transporte.
// "data" apunta al JSON generado con scripts/build_gtfs.py, build_renfe.py o build_metro_gtfs.py.
// Sin "data" => de momento el trayecto se registra sin línea/paradas y con km manuales.
const CIUDADES = {
  "Autobús": [
    { nombre: "Autobús de Cádiz", data: "data/urbano-cadiz.json" },   // urbano de Cádiz capital (líneas 1, 2, 3, 5 y 7; km aprox.)
    { nombre: "Consorcio Bahía de Cádiz", data: "data/bahia-cadiz.json" },
    { nombre: "TUSSAM Sevilla", data: "data/tussam-sevilla.json" },
    { nombre: "Interurbanos de Madrid", data: "data/interurbanos-madrid.json" },
    { nombre: "Autobuses urbanos de Madrid", data: "data/urbano-madrid.json" },
    { nombre: "EMT Madrid", data: "data/emt-madrid.json" },
    { nombre: "TMB Barcelona", data: "data/tmb-barcelona-bus.json" },
    { nombre: "Otro", otro: true },
  ],
  "Tranvía": [
    { nombre: "Trambahía", data: "data/trambahia.json" },
    { nombre: "Metrocentro Sevilla (T1)", data: "data/metrocentro-sevilla.json" },
    { nombre: "Metro Ligero de Madrid", data: "data/metro-ligero-madrid.json" },
    { nombre: "Metropolitano de Granada", data: "data/metro-granada.json" },
    { nombre: "Otro", otro: true },
  ],
  "Metro": [
    { nombre: "Metro de Madrid", data: "data/madrid-metro.json" },   // líneas 1–12 y R
    { nombre: "TMB Barcelona", data: "data/tmb-barcelona-metro.json" },
  ],
  "Tren": [
    { nombre: "Cercanías de Cádiz", data: "data/cercanias-cadiz.json" },
    { nombre: "Cercanías de Madrid", data: "data/cercanias-madrid.json" },
    { nombre: "Rodalies de Catalunya", data: "data/rodalies-catalunya.json" },
    { nombre: "Otro", otro: true },
  ],
  "Otro": [
    { nombre: "Otro", otro: true },
  ],
};

const STORAGE_KEY = "trayectos.v1";
const OTRA = "__otra__";     // opción «Otra línea (km a mano)» de los desplegables de línea

/* ---------- Utilidades ---------- */

const $ = (id) => document.getElementById(id);
const el = {
  fecha: $("fecha"), tipo: $("tipo"), tipoOpciones: $("tipoOpciones"), ciudad: $("ciudad"), linea: $("linea"),
  sentido: $("sentido"), origen: $("origen"), destino: $("destino"), espera: $("espera"), trayecto: $("trayecto"),
  otroTexto: $("otroTexto"), kmManual: $("kmManual"),
  wrapOtro: $("wrapOtro"), wrapLinea: $("wrapLinea"), wrapSentido: $("wrapSentido"), wrapOrigen: $("wrapOrigen"),
  wrapDestino: $("wrapDestino"), wrapKmManual: $("wrapKmManual"),
  wrapLineaOtra: $("wrapLineaOtra"), lineaOtra: $("lineaOtra"),
  resultado: $("resultado"), kmTexto: $("kmTexto"), kmNota: $("kmNota"), kmRuta: $("kmRuta"),
  guardarKm: $("guardarKm"),
  error: $("error"), form: $("form"), historial: $("historial"),
};

const cache = {};          // url -> datos GTFS
let datos = null;          // datos del operador seleccionado
let kmActual = null;       // km calculados del trayecto en pantalla

function hoyLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function fillSelect(sel, items, placeholder) {
  sel.innerHTML = "";
  sel.append(new Option(placeholder, ""));
  items.forEach(([value, label]) => sel.append(new Option(label, value)));
  sel.disabled = items.length === 0;
}

function mostrarError(msg) {
  el.error.textContent = msg || "";
  el.error.hidden = !msg;
  if (!msg) return;
  // El botón de guardar flota abajo: si el aviso queda fuera de la vista, se lleva a ella.
  const r = el.error.getBoundingClientRect();
  if (r.top < 0 || r.bottom > window.innerHeight - 90) el.error.scrollIntoView({ block: "center", behavior: "smooth" });
}

// Km del trayecto en pantalla, junto al botón flotante de guardar.
function mostrarKmBoton(km, aprox) {
  el.guardarKm.hidden = km === null || isNaN(km);
  el.guardarKm.textContent = el.guardarKm.hidden ? "" : (aprox ? "≈ " : "") + km.toFixed(1).replace(".", ",") + " km";
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function insignia(codigo, color, colorTexto) {
  const { fondo, texto } = coloresInsignia(color, colorTexto);
  return `<span class="badge" style="background:${fondo};color:${texto}">${escapeHtml(codigo)}</span>`;
}

/* ---------- Carga de datos GTFS ---------- */

async function cargarDatos(url) {
  if (cache[url]) return cache[url];
  const r = await fetch(url);
  if (!r.ok) throw new Error("No se pudieron cargar las líneas (" + r.status + ")");
  return (cache[url] = await r.json());
}

/* ---------- Cascada de desplegables ---------- */

function resetDesde(nivel) {
  // niveles: 1 ciudad, 2 línea, 3 sentido, 4 paradas
  if (nivel <= 1) {
    fillSelect(el.ciudad, [], "Selecciona el tipo primero");
    el.wrapOtro.hidden = true; el.otroTexto.value = "";
    datos = null;
    cargaActual++;           // descarta cualquier carga de líneas que siga en curso
    cargando = false;
    // «Otro» y «Otra línea» los ocultan: al empezar de nuevo se vuelve al formulario completo.
    el.wrapLinea.hidden = el.wrapSentido.hidden = el.wrapOrigen.hidden = el.wrapDestino.hidden = false;
  }
  if (nivel <= 2) fillSelect(el.linea, [], "—");
  if (nivel <= 3) fillSelect(el.sentido, [], "—");
  if (nivel <= 4) { fillSelect(el.origen, [], "—"); fillSelect(el.destino, [], "—"); }
  el.wrapKmManual.hidden = true; el.kmManual.value = "";
  el.wrapLineaOtra.hidden = true; el.lineaOtra.value = "";
  kmActual = null; el.resultado.hidden = true; mostrarKmBoton(null);
  mostrarError("");
}

function actualizarTipoVisual() {
  el.tipoOpciones.querySelectorAll("[data-tipo]").forEach((boton) => {
    boton.setAttribute("aria-pressed", String(boton.dataset.tipo === el.tipo.value));
  });
}

el.tipoOpciones.addEventListener("click", (ev) => {
  const boton = ev.target.closest("button[data-tipo]");
  if (!boton) return;
  el.tipo.value = boton.dataset.tipo;
  el.tipo.dispatchEvent(new Event("change", { bubbles: true }));
});

el.tipo.addEventListener("change", () => {
  actualizarTipoVisual();
  resetDesde(1);
  const opciones = CIUDADES[el.tipo.value] || [];
  fillSelect(el.ciudad, opciones.map((c) => [c.nombre, c.nombre]), "Selecciona…");
});

let cargaActual = 0;        // cada cambio de operador invalida las cargas anteriores aún en curso
let cargando = false;       // las líneas del operador elegido aún no han llegado

el.ciudad.addEventListener("change", async () => {
  resetDesde(2);
  datos = null;                                   // nunca reutilizar las líneas del operador anterior
  const carga = ++cargaActual;
  cargando = false;
  const cfg = (CIUDADES[el.tipo.value] || []).find((c) => c.nombre === el.ciudad.value);
  if (!cfg) return;

  el.wrapOtro.hidden = !cfg.otro;

  if (!cfg.data) {
    // Sin datos aún: registro manual (solo km a mano).
    el.wrapKmManual.hidden = false;
    el.wrapLinea.hidden = el.wrapSentido.hidden = el.wrapOrigen.hidden = el.wrapDestino.hidden = true;
    return;
  }
  el.wrapLinea.hidden = el.wrapSentido.hidden = el.wrapOrigen.hidden = el.wrapDestino.hidden = false;

  cargando = true;
  fillSelect(el.linea, [], "Cargando líneas…");
  let cargados;
  try {
    cargados = await cargarDatos(cfg.data);
  } catch (e) {
    if (carga !== cargaActual) return;            // el usuario ya eligió otro operador
    cargando = false;
    fillSelect(el.linea, [], "—");
    mostrarError(e.message + ". Puedes guardar el trayecto con km manuales.");
    el.wrapKmManual.hidden = false;
    return;
  }
  if (carga !== cargaActual) return;              // llegó tarde: ya se eligió otro operador
  cargando = false;
  datos = cargados;

  const lineas = Object.entries(datos.routes)
    .map(([id, r]) => [id, r.code + " · " + r.name])
    .sort((a, b) => a[1].localeCompare(b[1], "es", { numeric: true }));
  fillSelect(el.linea, lineas, "Selecciona la línea…");
  el.linea.append(new Option("Otra línea (km a mano)", OTRA));
});

el.linea.addEventListener("change", () => {
  resetDesde(3);
  const manual = el.linea.value === OTRA;          // línea sin datos: solo km a mano
  el.wrapSentido.hidden = el.wrapOrigen.hidden = el.wrapDestino.hidden = manual;
  el.wrapKmManual.hidden = el.wrapLineaOtra.hidden = !manual;
  if (!datos || !el.linea.value || manual) return;
  const ruta = datos.routes[el.linea.value];

  const sentidos = etiquetasSentidos(datos, ruta);
  fillSelect(el.sentido, sentidos, "Selecciona el sentido…");
  if (sentidos.length === 1) { el.sentido.value = sentidos[0][0]; el.sentido.dispatchEvent(new Event("change")); }
});

el.sentido.addEventListener("change", () => {
  resetDesde(4);
  if (!datos || !el.linea.value || el.sentido.value === "") return;
  // El valor de cada opción es la posición en la lista: la línea puede pasar dos veces por una parada.
  const paradas = etiquetasParadas(datos, listaActual()).map((nombre, i) => [i, nombre]);
  fillSelect(el.origen, paradas, "Parada de origen…");
  fillSelect(el.destino, paradas, "Parada de destino…");
});

/* ---------- Cálculo de km ---------- */

// Paradas del sentido elegido: [[id_parada, metros], ...]
const listaActual = () => datos.routes[el.linea.value].dirs[el.sentido.value].stops;
const nombreParada = (sel) => datos.stops[listaActual()[sel.value][0]][0];

function actualizarKm() {
  kmActual = null;
  el.resultado.hidden = true;
  mostrarKmBoton(null);
  mostrarError("");
  if (!datos || !el.linea.value || el.sentido.value === "" || !el.origen.value || !el.destino.value) return;

  const km = calcularKm(datos, listaActual(), Number(el.origen.value), Number(el.destino.value));
  if (km === null) {
    mostrarError(el.origen.value === el.destino.value
      ? "El origen y el destino son la misma parada."
      : "En este sentido el destino queda antes que el origen. Cambia el sentido o intercambia las paradas.");
    return;
  }
  kmActual = km;
  const aprox = datos.aprox || !!datos.routes[el.linea.value].dirs[el.sentido.value].aprox;
  el.kmTexto.textContent = (aprox ? "≈ " : "") + km.toFixed(1).replace(".", ",") + " km";
  el.kmNota.textContent = aprox
    ? "Aproximado: suma de distancias entre paradas"
    : "Siguiendo el trazado de la línea";
  const ruta = datos.routes[el.linea.value];
  el.kmRuta.style.setProperty("--linea", coloresInsignia(ruta.color).fondo);
  el.kmRuta.innerHTML = insignia(ruta.code, ruta.color, ruta.textColor) +
    `<ol><li>${escapeHtml(nombreParada(el.origen))}</li><li>${escapeHtml(nombreParada(el.destino))}</li></ol>`;
  el.resultado.hidden = false;
  mostrarKmBoton(km, aprox);
}
el.origen.addEventListener("change", actualizarKm);
el.kmManual.addEventListener("input", () => mostrarKmBoton(el.kmManual.value === "" ? null : parseFloat(el.kmManual.value), false));
el.destino.addEventListener("change", actualizarKm);

/* ---------- Almacenamiento ---------- */

const leer = () => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch { return []; } };
const escribir = (v) => localStorage.setItem(STORAGE_KEY, JSON.stringify(v));

el.form.addEventListener("submit", (ev) => {
  ev.preventDefault();
  mostrarError("");
  if (!el.tipo.value) return mostrarError("Selecciona el tipo de transporte.");
  if (cargando) return mostrarError("Las líneas aún se están cargando. Espera un momento y vuelve a guardar.");

  const cfg = (CIUDADES[el.tipo.value] || []).find((c) => c.nombre === el.ciudad.value);
  let km = kmActual;

  const esOtra = el.linea.value === OTRA;
  if (cfg && cfg.data && datos && !esOtra) {
    if (!el.linea.value || el.sentido.value === "" || !el.origen.value || !el.destino.value)
      return mostrarError("Elige línea, sentido, origen y destino.");
    if (km === null) return mostrarError("No se ha podido calcular la distancia con esas paradas.");
  } else {
    km = el.kmManual.value === "" ? null : parseFloat(el.kmManual.value);
  }
  if (cfg && cfg.otro && !el.otroTexto.value.trim()) return mostrarError("Indica qué transporte es.");
  if (esOtra && !el.lineaOtra.value.trim()) return mostrarError("Indica qué línea es.");

  const ruta = datos && el.linea.value && !esOtra ? datos.routes[el.linea.value] : null;
  const colores = ruta && coloresInsignia(ruta.color, ruta.textColor);
  const registro = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    sync: false,
    fecha: el.fecha.value,
    tipo: el.tipo.value,
    ciudad: cfg && cfg.otro ? el.ciudad.value + ": " + el.otroTexto.value.trim() : el.ciudad.value,
    lineaCodigo: ruta ? ruta.code : (esOtra ? el.lineaOtra.value.trim() : ""),
    lineaNombre: ruta ? ruta.name : "",
    color: ruta ? colores.fondo : "",
    colorTexto: ruta ? colores.texto : "",
    origen: ruta ? nombreParada(el.origen) : "",
    destino: ruta ? nombreParada(el.destino) : "",
    km: km === null ? null : Math.round(km * 10) / 10,
    aprox: !!(ruta && (datos.aprox || datos.routes[el.linea.value].dirs[el.sentido.value].aprox)),
    espera: parseInt(el.espera.value, 10) || 0,
    trayecto: parseInt(el.trayecto.value, 10) || 0,
  };

  const lista = leer();
  lista.push(registro);
  escribir(lista);

  // Limpia lo específico del trayecto; conserva la fecha.
  el.tipo.value = ""; actualizarTipoVisual(); resetDesde(1);
  el.espera.value = ""; el.trayecto.value = "";
  render();
  sincronizar();
  window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
});

/* ---------- Sincronización con Google Sheets ---------- */

const CFG_KEY = "trayectos.sheets.v1";
const ui = {
  estado: $("syncEstado"), sync: $("sincronizarAhora"), url: $("sheetUrl"),
  token: $("sheetToken"), probar: $("probarConexion"), msg: $("cfgMsg"), ajustes: $("ajustes"),
};
let sincronizando = false;
let ultimoError = "";

const cfgLeer = () => { try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; } };
const cfgGuardar = (c) => localStorage.setItem(CFG_KEY, JSON.stringify(c));
const configurado = () => { const c = cfgLeer(); return !!(c.url && c.token); };

// Los trayectos guardados antes de existir la sincronización NO se suben:
// se marcan con sync = "no" y no vuelven a considerarse.
function migrar() {
  const lista = leer();
  let cambio = false;
  lista.forEach((t) => { if (t.sync === undefined) { t.sync = "no"; cambio = true; } });
  if (cambio) escribir(lista);
}

function textoError(e) {
  const m = String((e && e.message) || e);
  if (m === "token") return "Token incorrecto.";
  if (m === "respuesta") return "Google no devolvió lo esperado: revisa la URL y que el acceso sea «Cualquier persona».";
  if (m === "datos") return "Faltan datos en el trayecto.";
  if (e && (e.name === "AbortError" || e.name === "TypeError")) return "Sin conexión con Google; se reintentará solo.";
  // Apps Script puede devolver e.toString(), que ya empieza por "Error:".
  return /^error:\s*/i.test(m) ? m : "Error: " + m;
}

// Errores que no dependen del trayecto concreto (red, token, URL mal puesta).
function errorGeneral(e) {
  const m = String((e && e.message) || e);
  return m === "token" || m === "respuesta" || (e && (e.name === "AbortError" || e.name === "TypeError"));
}

// Envío como texto plano (petición simple): evita el preflight CORS, que Apps Script no admite.
async function llamar(cfg, payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(cfg.url, { method: "POST", body: JSON.stringify({ ...payload, token: cfg.token }), signal: ctrl.signal });
    let data;
    try { data = await res.json(); } catch { throw new Error("respuesta"); }
    if (!data || data.ok !== true) throw new Error((data && data.error) || "respuesta");
    return data;
  } finally { clearTimeout(timer); }
}

function marcarSincronizado(id) {
  const lista = leer();                                  // se relee: puede haber cambiado durante la espera
  const t = lista.find((x) => String(x.id) === String(id));
  if (t) { t.sync = true; escribir(lista); }
}

let repetirSync = false;     // alguien pidió sincronizar mientras ya se estaba haciendo

async function sincronizar() {
  if (sincronizando) { repetirSync = true; return; }
  if (!configurado()) { render(); return; }
  sincronizando = true;
  repetirSync = false;
  ultimoError = "";
  pintarEstado();
  try {
    const cfg = cfgLeer();
    const pendientes = leer().filter((t) => t.sync === false);
    for (const t of pendientes) {
      try {
        await llamar(cfg, { id: String(t.id), fecha: t.fecha, tipo: t.tipo, ciudad: t.ciudad,
          lineaCodigo: t.lineaCodigo, lineaNombre: t.lineaNombre, origen: t.origen, destino: t.destino,
          km: t.km, espera: t.espera, trayecto: t.trayecto });
        marcarSincronizado(t.id);
      } catch (e) {
        // Fallos de conexión o de configuración afectan a todos: se para y se reintenta luego.
        // Si Google rechaza solo este trayecto, se sigue con los demás para no bloquear la cola.
        if (errorGeneral(e)) throw e;
        ultimoError = textoError(e);
      }
    }
  } catch (e) {
    ultimoError = textoError(e);
  } finally {
    sincronizando = false;
    render();
  }
  // Si la configuración cambió (o llegó otro trayecto) durante el envío, se repite una vez
  // con los datos actuales, para no dejar en pantalla un error que ya no aplica.
  if (repetirSync) sincronizar();
}

function pintarEstado(lista) {
  const l = lista || leer();
  if (!configurado() && !ui.ajustes.dataset.abiertoAuto) {
    ui.ajustes.open = true;
    ui.ajustes.dataset.abiertoAuto = "1";   // solo lo forzamos una vez; si el usuario lo cierra, se respeta
  }
  const pend = l.filter((t) => t.sync === false).length;
  let txt, cls = "";
  if (!configurado()) {
    txt = pend ? `Sin configurar · ${pend} trayecto(s) esperando` : "Sin configurar: los trayectos solo se guardan en este iPhone.";
  } else if (sincronizando) {
    txt = "Sincronizando…";
  } else if (ultimoError) {
    txt = ultimoError + (pend ? ` (${pend} pendiente${pend > 1 ? "s" : ""})` : ""); cls = "warn";
  } else if (pend) {
    txt = `${pend} pendiente${pend > 1 ? "s" : ""} de enviar`; cls = "warn";
  } else {
    txt = "Todo sincronizado ✓"; cls = "ok";
  }
  ui.estado.textContent = txt;
  ui.estado.className = cls;
}

// Se guarda en cada pulsación, pero solo se sincroniza al terminar de escribir
// (1 s sin teclear, o al salir del campo): así no se envían trayectos con un token a medias.
let timerAjustes = null;
function guardarAjustes(ev) {
  const url = ui.url.value.trim(), token = ui.token.value.trim();
  cfgGuardar({ url, token });
  ui.msg.textContent = url && !url.startsWith("https://script.google.com/")
    ? "La URL debería empezar por https://script.google.com/" : "";
  ui.msg.className = "warn";
  clearTimeout(timerAjustes);
  if (ev.type === "change") sincronizar();
  else timerAjustes = setTimeout(sincronizar, 1000);
}
["input", "change"].forEach((ev) => {
  ui.url.addEventListener(ev, guardarAjustes);
  ui.token.addEventListener(ev, guardarAjustes);
});
ui.sync.addEventListener("click", sincronizar);

ui.probar.addEventListener("click", async () => {
  const cfg = { url: ui.url.value.trim(), token: ui.token.value.trim() };
  if (!cfg.url || !cfg.token) { ui.msg.textContent = "Rellena la URL y el token."; ui.msg.className = "warn"; return; }
  cfgGuardar(cfg);
  ui.msg.textContent = "Probando…"; ui.msg.className = "";
  try { await llamar(cfg, { accion: "ping" }); ui.msg.textContent = "Conexión correcta ✓"; ui.msg.className = "ok"; sincronizar(); }
  catch (e) { ui.msg.textContent = textoError(e); ui.msg.className = "warn"; }
});

window.addEventListener("online", sincronizar);
document.addEventListener("visibilitychange", () => { if (!document.hidden) sincronizar(); });

/* ---------- Historial y resumen ---------- */

function render() {
  const lista = leer().sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.id).localeCompare(String(a.id)));
  pintarEstado(lista);

  const km = lista.reduce((s, t) => s + (t.km || 0), 0);
  const espera = lista.reduce((s, t) => s + t.espera, 0);
  $("sViajes").textContent = lista.length;
  $("sKm").textContent = km.toFixed(1).replace(".", ",");
  $("sEspera").textContent = espera;

  if (!lista.length) {
    el.historial.innerHTML = '<div class="hint">Aún no hay trayectos guardados.</div>';
    return;
  }
  el.historial.innerHTML = lista.map((t) => {
    const fecha = new Date(t.fecha + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
    const badge = t.lineaCodigo ? insignia(t.lineaCodigo, t.color, t.colorTexto) : "";
    const ruta = t.origen ? `${escapeHtml(t.origen)} → ${escapeHtml(t.destino)}` : escapeHtml(t.tipo);
    const kmTxt = t.km === null ? "km sin indicar" : (t.aprox ? "≈ " : "") + t.km.toFixed(1).replace(".", ",") + " km";
    const marca = t.sync === true ? ' · <span class="ok">✓ en Sheets</span>'
                : t.sync === false ? ' · <span class="warn">pendiente</span>' : "";
    const icono = ICONOS_TIPO[t.tipo]
      ? `<img class="trip-icon" src="${ICONOS_TIPO[t.tipo]}" alt="" aria-hidden="true">`
      : `<span class="trip-icon trip-icon-otro" aria-hidden="true">${SVG_OTRO}</span>`;
    return `<div class="trip">
      ${icono}
      <div class="trip-body">
        <div class="trip-head"><span class="trip-title">${badge}${escapeHtml(t.ciudad)}</span><span class="trip-date">${fecha}</span></div>
        <div class="trip-sub">${ruta}</div>
        <div class="trip-foot">
          <span class="trip-sub">${kmTxt} · espera ${t.espera} min · trayecto ${t.trayecto} min${marca}</span>
          <button class="trip-del" data-del="${escapeHtml(t.id)}" type="button" aria-label="Eliminar este trayecto">Eliminar</button>
        </div>
      </div>
    </div>`;
  }).join("");
}

const ICONOS_TIPO = {
  "Autobús": "icons/transport/bus.svg", "Tranvía": "icons/transport/tram.svg",
  "Metro": "icons/transport/metro.svg", "Tren": "icons/transport/train.svg",
};
const SVG_OTRO = '<svg viewBox="0 0 30 30"><circle cx="7" cy="15" r="2.6"/><circle cx="15" cy="15" r="2.6"/><circle cx="23" cy="15" r="2.6"/></svg>';

el.historial.addEventListener("click", (ev) => {
  const boton = ev.target.closest("[data-del]");
  const id = boton && boton.dataset.del;
  if (!id) return;
  if (confirm("¿Eliminar este trayecto?")) {
    escribir(leer().filter((t) => String(t.id) !== id));
    render();
  }
});

$("borrarTodo").addEventListener("click", () => {
  if (leer().length && confirm("¿Borrar TODOS los trayectos? No se puede deshacer.")) {
    escribir([]); render();
  }
});

$("exportar").addEventListener("click", () => {
  const lista = leer();
  if (!lista.length) return alert("No hay trayectos que exportar.");
  const blob = new Blob(["\ufeff" + aCsv(lista)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "trayectos.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

/* ---------- Interfaz ---------- */

// Barra de navegación al estilo iOS: el título grande se recoge en la barra al desplazarse.
{
  const barra = $("navbar"), titulo = $("titulo");
  if (barra && titulo && "IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => barra.classList.toggle("compacta", !e.isIntersecting),
      { rootMargin: "-44px 0px 0px 0px" }).observe(titulo);
  }
}
// En iOS Safari, :active solo se aplica si hay algún manejador de toque.
document.addEventListener("touchstart", () => {}, { passive: true });

/* ---------- Arranque ---------- */

// La app puede quedarse abierta en segundo plano varios días: al volver, si la fecha
// sigue siendo la que pusimos por defecto (no la cambió el usuario), se pasa a hoy.
let fechaPorDefecto = hoyLocal();
el.fecha.value = fechaPorDefecto;
function actualizarFecha() {
  const hoy = hoyLocal();
  if (hoy !== fechaPorDefecto && el.fecha.value === fechaPorDefecto) el.fecha.value = hoy;
  fechaPorDefecto = hoy;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) actualizarFecha(); });
window.addEventListener("pageshow", actualizarFecha);
migrar();
{ const c = cfgLeer(); ui.url.value = c.url || ""; ui.token.value = c.token || ""; }
render();
sincronizar();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
