"use strict";

/* ---------- Configuración ---------- */

// Opciones de ciudad/operador por tipo de transporte.
// "data" apunta al JSON generado con scripts/build_gtfs.py, build_renfe.py o build_metro_gtfs.py.
// "zona" es la ciudad de ZONAS (logica.js) en la que se ofrece.
// Sin "data" => de momento el trayecto se registra sin línea/paradas y con km manuales.
const CIUDADES = {
  "Autobús": [
    { nombre: "Autobús de Cádiz", zona: "Cádiz", data: "data/urbano-cadiz.json" },   // urbano de Cádiz capital (líneas 1, 2, 3, 5 y 7; km aprox.)
    { nombre: "Consorcio Bahía de Cádiz", zona: "Cádiz", data: "data/bahia-cadiz.json" },
    { nombre: "TUSSAM Sevilla", zona: "Sevilla", data: "data/tussam-sevilla.json" },
    { nombre: "Interurbanos de Madrid", zona: "Madrid", data: "data/interurbanos-madrid.json" },
    { nombre: "Autobuses urbanos de Madrid", zona: "Madrid", data: "data/urbano-madrid.json" },
    { nombre: "EMT Madrid", zona: "Madrid", data: "data/emt-madrid.json" },
    { nombre: "TMB Barcelona", zona: "Barcelona", data: "data/tmb-barcelona-bus.json" },
    { nombre: "Otro", otro: true },
  ],
  "Tranvía": [
    { nombre: "Trambahía", zona: "Cádiz", data: "data/trambahia.json" },
    { nombre: "Metrocentro Sevilla (T1)", zona: "Sevilla", data: "data/metrocentro-sevilla.json" },
    { nombre: "Metro Ligero de Madrid", zona: "Madrid", data: "data/metro-ligero-madrid.json" },
    { nombre: "Metropolitano de Granada", zona: "Granada", data: "data/metro-granada.json" },
    { nombre: "Otro", otro: true },
  ],
  "Metro": [
    { nombre: "Metro de Madrid", zona: "Madrid", data: "data/madrid-metro.json" },   // líneas 1–12 y R
    { nombre: "TMB Barcelona", zona: "Barcelona", data: "data/tmb-barcelona-metro.json" },
  ],
  "Tren": [
    { nombre: "Cercanías de Cádiz", zona: "Cádiz", data: "data/cercanias-cadiz.json" },
    { nombre: "Cercanías de Madrid", zona: "Madrid", data: "data/cercanias-madrid.json" },
    { nombre: "Rodalies de Catalunya", zona: "Barcelona", data: "data/rodalies-catalunya.json" },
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
  wrapOrigenMano: $("wrapOrigenMano"), origenMano: $("origenMano"), wrapDestinoMano: $("wrapDestinoMano"), destinoMano: $("destinoMano"),
  wrapKmOjo: $("wrapKmOjo"), hora: $("hora"),
  resultado: $("resultado"), kmTexto: $("kmTexto"), kmNota: $("kmNota"), kmRuta: $("kmRuta"),
  guardarKm: $("guardarKm"),
  error: $("error"), form: $("form"), historial: $("historial"),
};

const cache = {};          // url -> promesa con los datos GTFS
let datos = null;          // datos del operador seleccionado
let kmActual = null;       // km calculados del trayecto en pantalla
let editando = null;       // trayecto guardado que se está corrigiendo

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
  pintarCampo(sel);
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

const textoKm = (km) => km.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

let timerAviso = null;
function avisar(txt) {
  const aviso = $("aviso");
  aviso.textContent = txt;
  aviso.classList.add("visible");
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => aviso.classList.remove("visible"), 3500);
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function insignia(codigo, color, colorTexto) {
  const { fondo, texto } = coloresInsignia(color, colorTexto);
  return `<span class="badge" style="background:${fondo};color:${texto}">${escapeHtml(codigo)}</span>`;
}

/* ---------- Carga de datos GTFS ---------- */

// Se guarda la promesa: si se pide dos veces seguidas, solo se descarga una.
function cargarDatos(url) {
  return (cache[url] = cache[url] || fetch(url).then((r) => {
    if (!r.ok) throw new Error("No se pudieron cargar las líneas (" + r.status + ")");
    return r.json();
  }).catch((e) => { delete cache[url]; throw e; }));
}

/* ---------- Cascada de desplegables ---------- */

// Paradas y km escritos a mano, para lo que no tiene datos.
function mostrarManual(si) {
  [el.wrapKmManual, el.wrapKmOjo, el.wrapOrigenMano, el.wrapDestinoMano].forEach((w) => { w.hidden = !si; });
  if (si) return;
  [el.kmManual, el.origenMano, el.destinoMano].forEach((i) => { i.value = ""; });
  ponerOpcion("kmOjo", "");
}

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
  mostrarManual(false);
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
  const opciones = operadoresDe(el.tipo.value);
  fillSelect(el.ciudad, opciones.map((c) => [c.nombre, c.nombre]), "Selecciona…");
  // Si en la ciudad elegida solo hay un operador de ese tipo, queda ya puesto.
  const propios = opciones.filter((c) => !c.otro);
  const unico = propios.length === 1 ? propios[0] : opciones.length === 1 ? opciones[0] : null;
  if (unico) { el.ciudad.value = unico.nombre; el.ciudad.dispatchEvent(new Event("change")); }
});

let cargaActual = 0;        // cada cambio de operador invalida las cargas anteriores aún en curso
let cargando = false;       // las líneas del operador elegido aún no han llegado

async function elegirOperador() {
  resetDesde(2);
  datos = null;                                   // nunca reutilizar las líneas del operador anterior
  const carga = ++cargaActual;
  cargando = false;
  const cfg = (CIUDADES[el.tipo.value] || []).find((c) => c.nombre === el.ciudad.value);
  if (!cfg) return;

  el.wrapOtro.hidden = !cfg.otro;
  recordarPago();

  if (!cfg.data) {
    // Sin datos aún: paradas y km a mano.
    mostrarManual(true);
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
    mostrarError(e.message + ". Puedes guardar el trayecto con paradas y km a mano.");
    mostrarManual(true);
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
}
el.ciudad.addEventListener("change", elegirOperador);

el.linea.addEventListener("change", () => {
  resetDesde(3);
  const manual = el.linea.value === OTRA;          // línea sin datos: paradas y km a mano
  el.wrapSentido.hidden = el.wrapOrigen.hidden = el.wrapDestino.hidden = manual;
  mostrarManual(manual);
  el.wrapLineaOtra.hidden = !manual;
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

/* ---------- Hoja de selección con buscador ---------- */

// Línea, sentido y paradas se eligen en una hoja con buscador. Los <select> siguen guardando el valor
// (ocultos) y todo lo demás trabaja con ellos.
const CAMPOS = ["linea", "sentido", "origen", "destino"];
const hoja = { dlg: $("hoja"), titulo: $("hojaTitulo"), buscar: $("hojaBuscar"), lista: $("hojaLista"), sel: null, movida: false };
let posicion = null;         // { lat, lon, cuando }: solo en memoria, para señalar la parada más cercana

function pintarCampo(sel) {
  const boton = document.querySelector(`[data-hoja="${sel.id}"]`);
  if (!boton) return;
  const ruta = sel === el.linea && datos && datos.routes[sel.value];
  boton.disabled = sel.disabled;
  boton.classList.toggle("vacio", !sel.value);
  boton.firstElementChild.innerHTML = ruta
    ? insignia(ruta.code, ruta.color, ruta.textColor) + escapeHtml(ruta.name)
    : escapeHtml(sel.selectedOptions[0] ? sel.selectedOptions[0].text : "—");
}

function pintarHoja() {
  const sel = hoja.sel, consulta = hoja.buscar.value;
  const deParadas = sel === el.origen || sel === el.destino;
  const opciones = [...sel.options].filter((o) => o.value !== "" && o.value !== OTRA);
  const hallados = buscar(opciones.map((o) => o.text), consulta, sel === el.linea);
  const actual = (valor) => (valor === sel.value ? ' aria-current="true"' : "");
  hoja.lista.classList.toggle("buscando", !!consulta.trim());

  let html;
  if (deParadas) {
    const lista = listaActual();
    const reciente = posicion && Date.now() - posicion.cuando < 120000;
    const cerca = reciente ? paradaCercana(datos, lista, posicion.lat, posicion.lon) : null;
    const origen = sel === el.destino && el.origen.value !== "" ? Number(el.origen.value) : null;
    hoja.lista.style.setProperty("--linea", coloresInsignia(datos.routes[el.linea.value].color).fondo);
    html = hallados.map((i) => {
      // Al elegir destino se ven los km desde el origen y se apagan las paradas a las que no se llega.
      const km = origen === null ? null : calcularKm(datos, lista, origen, i);
      let nota = "";
      if (cerca && cerca.i === i && cerca.metros < 1500) nota = `<small class="cerca">a ${Math.max(10, Math.round(cerca.metros / 10) * 10)} m de ti</small>`;
      if (km !== null) nota += `<small>${km.toFixed(1).replace(".", ",")} km</small>`;
      else if (i === origen) nota += "<small>origen</small>";
      return `<button type="button" class="opcion parada" data-valor="${i}"${actual(String(i))}${origen !== null && km === null ? " disabled" : ""}>` +
        `<i></i><span class="txt">${escapeHtml(opciones[i].text)}</span>${nota}</button>`;
    }).join("");
  } else {
    html = hallados.map((i) => {
      const o = opciones[i], ruta = sel === el.linea && datos.routes[o.value];
      return `<button type="button" class="opcion" data-valor="${escapeHtml(o.value)}"${actual(o.value)}>` +
        (ruta ? insignia(ruta.code, ruta.color, ruta.textColor) : "") + `<span class="txt">${escapeHtml(ruta ? ruta.name : o.text)}</span></button>`;
    }).join("");
  }
  if (!hallados.length) html = '<div class="hint">No hay resultados.</div>';
  if (sel === el.linea) html += `<button type="button" class="opcion" data-valor="${OTRA}"${actual(OTRA)}><span class="txt">Otra línea (km a mano)</span></button>`;
  hoja.lista.innerHTML = html;
}

// Deja a la vista lo ya elegido o, si no, la parada más cercana (origen) o la de origen (destino).
function centrarHoja() {
  const fila = hoja.lista.querySelector('[aria-current="true"]')
    || (hoja.sel === el.destino && hoja.lista.querySelector(`[data-valor="${el.origen.value}"]`))
    || (hoja.sel === el.origen && hoja.lista.querySelector(".cerca") && hoja.lista.querySelector(".cerca").parentElement);
  hoja.lista.scrollTop = fila ? fila.offsetTop - hoja.lista.offsetTop - hoja.lista.clientHeight / 3 : 0;
}

function abrirHoja(sel) {
  hoja.sel = sel;
  hoja.movida = false;
  hoja.titulo.textContent = $("t-" + sel.id).textContent;
  hoja.buscar.value = "";
  hoja.buscar.placeholder = sel === el.linea ? "Número o nombre" : "Buscar";
  hoja.buscar.setAttribute("aria-label", "Buscar en " + hoja.titulo.textContent.toLowerCase());
  hoja.buscar.hidden = sel.options.length < 10;
  pintarHoja();
  if (!hoja.dlg.open) hoja.dlg.showModal();
  hoja.titulo.focus({ preventScroll: true });
  centrarHoja();
  if (posicion && (sel === el.origen || sel === el.destino)) {
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      posicion = { lat: coords.latitude, lon: coords.longitude, cuando: Date.now() };
      if (!hoja.dlg.open || hoja.sel !== sel) return;
      const y = hoja.lista.scrollTop;
      pintarHoja();
      if (hoja.movida) hoja.lista.scrollTop = y; else centrarHoja();
    }, () => {}, { timeout: 8000, maximumAge: 30000 });
  }
}

hoja.lista.addEventListener("click", (ev) => {
  const fila = ev.target.closest("[data-valor]");
  if (!fila || fila.disabled) return;
  hoja.sel.value = fila.dataset.valor;
  hoja.sel.dispatchEvent(new Event("change"));
  // Si falta algo por elegir después de este campo, se sigue en la misma hoja.
  const falta = CAMPOS.slice(CAMPOS.indexOf(hoja.sel.id) + 1).map((id) => el[id]).find((s) => !s.value && !s.disabled);
  if (falta) abrirHoja(falta); else hoja.dlg.close();
});
hoja.buscar.addEventListener("input", () => {
  hoja.movida = true;
  pintarHoja();
  if (hoja.buscar.value.trim()) hoja.lista.scrollTop = 0; else centrarHoja();
});
["touchmove", "wheel"].forEach((t) => hoja.lista.addEventListener(t, () => { hoja.movida = true; }, { passive: true }));
$("hojaCerrar").addEventListener("click", () => hoja.dlg.close());
hoja.dlg.addEventListener("click", (ev) => { if (ev.target === hoja.dlg) hoja.dlg.close(); });     // toque fuera de la hoja
document.querySelectorAll("[data-hoja]").forEach((b) => b.addEventListener("click", () => abrirHoja(el[b.dataset.hoja])));
CAMPOS.forEach((id) => el[id].addEventListener("change", () => pintarCampo(el[id])));

/* ---------- Ciudad: por ubicación o a mano ---------- */

const ZONA_KEY = "trayectos.zona.v1";      // última ciudad usada y si se negó el permiso de ubicación
const zonaUi = { sel: $("zona"), boton: $("ubicar"), msg: $("zonaMsg") };
const zonaLeer = () => { try { return JSON.parse(localStorage.getItem(ZONA_KEY)) || {}; } catch { return {}; } };
const zonaGuardar = (cambios) => localStorage.setItem(ZONA_KEY, JSON.stringify({ ...zonaLeer(), ...cambios }));
let zonaAMano = false;       // elegida en el desplegable: la ubicación automática ya no la cambia

// Operadores de un tipo en la ciudad elegida; «Otro» está siempre. Sin ciudad, todos.
function operadoresDe(tipo) {
  const zona = zonaUi.sel.value;
  return (CIUDADES[tipo] || []).filter((c) => !zona || c.otro || c.zona === zona);
}

// Muestra solo los transportes de la ciudad. Lo ya rellenado se conserva si sigue siendo válido.
function aplicarZona(zona) {
  zonaUi.sel.value = zona;
  zonaGuardar({ zona });
  el.tipoOpciones.querySelectorAll("[data-tipo]").forEach((b) => {
    b.hidden = b.dataset.tipo !== "Otro" && !operadoresDe(b.dataset.tipo).some((c) => !c.otro);
  });
  pintarHabituales();
  if (!el.tipo.value) return;
  const opciones = operadoresDe(el.tipo.value);
  if (el.ciudad.value && opciones.some((c) => c.nombre === el.ciudad.value)) {
    const elegido = el.ciudad.value;
    fillSelect(el.ciudad, opciones.map((c) => [c.nombre, c.nombre]), "Selecciona…");
    el.ciudad.value = elegido;
    return;
  }
  if (el.tipoOpciones.querySelector(`[data-tipo="${el.tipo.value}"]`).hidden) el.tipo.value = "";
  el.tipo.dispatchEvent(new Event("change"));
}

function ubicar(pedidaPorUsuario) {
  const decir = (txt) => { zonaUi.msg.textContent = txt; zonaUi.msg.hidden = !txt; };
  if (!navigator.geolocation) {
    if (pedidaPorUsuario) decir("Este dispositivo no permite usar la ubicación. Elige la ciudad en la lista.");
    return;
  }
  decir("Buscando tu ciudad…");
  zonaUi.boton.disabled = true;
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    zonaUi.boton.disabled = false;
    zonaGuardar({ denegada: false });
    posicion = { lat: coords.latitude, lon: coords.longitude, cuando: Date.now() };
    // Si mientras tanto se eligió ciudad a mano o se empezó el formulario, no se toca nada.
    if (!pedidaPorUsuario && (zonaAMano || el.tipo.value)) return decir("");
    const zona = zonaCercana(coords.latitude, coords.longitude);
    if (pedidaPorUsuario) zonaAMano = false;
    aplicarZona(zona);
    decir(zona ? "" : "No hay operadores con datos cerca de ti: se muestran todos.");
  }, (e) => {
    zonaUi.boton.disabled = false;
    if (e.code === 1) zonaGuardar({ denegada: true });
    if (!pedidaPorUsuario && zonaAMano) return decir("");
    decir(e.code === 1
      ? "Sin permiso de ubicación. Elige la ciudad en la lista."
      : "No se ha podido obtener la ubicación. Elige la ciudad en la lista.");
  }, { timeout: 10000, maximumAge: 300000 });         // basta una posición aproximada y reciente
}

zonaUi.sel.addEventListener("change", () => {
  zonaAMano = true;
  zonaUi.msg.hidden = true;
  aplicarZona(zonaUi.sel.value);
});
zonaUi.boton.addEventListener("click", () => ubicar(true));

/* ---------- Trayectos habituales ---------- */

let repetibles = [];

function pintarHabituales() {
  const disponible = (t) => operadoresDe(t.tipo).some((c) => c.nombre === t.ciudad && c.data);
  repetibles = habituales(leer().filter(disponible), 6);
  $("habitualesCaja").hidden = !repetibles.length;
  $("habituales").innerHTML = repetibles.map((t, i) => `<button type="button" class="habitual" data-repetir="${i}">` +
    `${insignia(t.lineaCodigo, t.color, t.colorTexto)}<span><span>${escapeHtml(t.origen)}</span><span>→ ${escapeHtml(t.destino)}</span></span></button>`).join("");
}

// Rellena transporte, línea, sentido y paradas como en un trayecto anterior.
async function repetir(t) {
  const poner = (sel, valor) => { sel.value = valor; sel.dispatchEvent(new Event("change")); };
  poner(el.tipo, t.tipo);
  el.ciudad.value = t.ciudad;
  await elegirOperador();
  if (!datos || el.tipo.value !== t.tipo || el.ciudad.value !== t.ciudad || el.linea.value) return;    // se cambió algo mientras cargaba
  const sitio = localizarTrayecto(datos, t);
  if (!sitio) return mostrarError("Ese trayecto ya no aparece en los datos actuales de la línea. Elígelo a mano.");
  CAMPOS.forEach((id) => poner(el[id], sitio[id]));
}

$("habituales").addEventListener("click", (ev) => {
  const boton = ev.target.closest("[data-repetir]");
  if (boton) repetir(repetibles[boton.dataset.repetir]);
});

/* ---------- Cronómetro ---------- */

const CRONO_KEY = "trayectos.crono.v1";    // se guarda para que siga aunque iOS cierre la app
const PASOS = ["espero", "subo", "bajo"];
const crono = { info: $("cronoInfo"), va: $("cronoVa"), deshacer: $("cronoDeshacer") };
const cronoLeer = () => { try { return JSON.parse(localStorage.getItem(CRONO_KEY)) || {}; } catch { return {}; } };

function cronoGuardar(marcas) {
  localStorage.setItem(CRONO_KEY, JSON.stringify(marcas));
  pintarCrono();
}

function rellenarMinutos() {
  if (editando) return;        // al corregir un trayecto guardado, el cronómetro es de otro
  const hora = horaCronometro(cronoLeer());
  if (hora) el.hora.value = hora;
  const { espera, trayecto } = minutosCronometro(cronoLeer());
  if (espera !== null) el.espera.value = espera;
  if (trayecto !== null) el.trayecto.value = trayecto;
}

function pintarCrono() {
  const m = cronoLeer();
  const ultimo = PASOS.reduce((u, p, i) => (m[p] ? i : u), -1);
  PASOS.forEach((paso, i) => {
    const boton = document.querySelector(`[data-paso="${paso}"]`);
    // Se marcan en orden. La espera se puede saltar: si se sube directamente, se escribe a mano.
    boton.disabled = i <= ultimo || (paso === "bajo" && !m.subo);
    boton.classList.toggle("siguiente", i === ultimo + 1);
    boton.querySelector("b").textContent = m[paso]
      ? new Date(m[paso]).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "–";
  });
  const van = (desde) => {
    const s = Math.max(0, Math.floor((Date.now() - desde) / 1000));
    const h = Math.floor(s / 3600), dos = (n) => String(n).padStart(2, "0");
    return (h ? h + ":" + dos(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ":" + dos(s % 60);
  };
  crono.info.textContent = m.bajo ? "Minutos rellenados" : m.subo ? "En trayecto" : m.espero ? "Esperando" : "Marca cada momento";
  crono.va.textContent = m.bajo ? "" : m.subo ? van(m.subo) : m.espero ? van(m.espero) : "";
  crono.deshacer.hidden = ultimo < 0;
}

document.querySelectorAll("[data-paso]").forEach((boton) => boton.addEventListener("click", () => {
  cronoGuardar({ ...cronoLeer(), [boton.dataset.paso]: Date.now() });
  rellenarMinutos();
}));

// Quita la última marca y los minutos que salían de ella.
crono.deshacer.addEventListener("click", () => {
  const m = cronoLeer();
  const ultimo = PASOS.filter((p) => m[p]).pop();
  if (!editando) {
    if (ultimo === "bajo") el.trayecto.value = "";
    if (ultimo === "subo" && m.espero) el.espera.value = "";
    if (ultimo === "espero" || !m.espero) el.hora.value = "";
  }
  delete m[ultimo];
  cronoGuardar(m);
  rellenarMinutos();
});

setInterval(() => { const m = cronoLeer(); if (!document.hidden && (m.espero || m.subo) && !m.bajo) pintarCrono(); }, 1000);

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

/* ---------- Motivo, pago y demás datos ---------- */

const OCUPACION = { 1: "vacío", 2: "normal", 3: "lleno" };
const det = {
  motivo: $("motivo"), viaje: $("viaje"), pago: $("pago"), abono: $("abono"), precio: $("precio"), obs: $("obs"),
  transbordoLinea: $("transbordoLinea"),
};
MOTIVOS.forEach((m) => det.motivo.append(new Option(m, m)));
PAGOS.forEach((p) => det.pago.append(new Option(p, p)));

// Respuestas con botones. Ninguno marcado = "": no se sabe.
const botonesDe = (campo) => [...document.querySelectorAll(`[data-opciones="${campo}"] button`)];
const leerOpcion = (campo) => { const b = botonesDe(campo).find((x) => x.getAttribute("aria-pressed") === "true"); return b ? b.dataset.v : ""; };
function ponerOpcion(campo, valor) {
  botonesDe(campo).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === String(valor ?? ""))));
}
document.querySelectorAll("[data-opciones]").forEach((caja) => {
  ponerOpcion(caja.dataset.opciones, "");
  caja.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    ponerOpcion(caja.dataset.opciones, b.getAttribute("aria-pressed") === "true" ? "" : b.dataset.v);
    pintarDetalles();
  });
});

// Muestra solo lo que toca y resume en la cabecera lo ya puesto, para verlo sin desplegar.
function pintarDetalles() {
  $("wrapTransbordoLinea").hidden = leerOpcion("transbordo") !== "Sí";
  $("wrapAbono").hidden = det.pago.value !== "Abono";
  $("wrapPrecio").hidden = det.pago.value !== "Billete";
  const sentado = leerOpcion("sentado"), ocupacion = leerOpcion("ocupacion");
  $("masResumen").textContent = [
    det.viaje.value.trim(),
    sentado && (sentado === "Sí" ? "sentado" : "de pie"),
    ocupacion && OCUPACION[ocupacion],
    leerOpcion("transbordo") === "Sí" && "transbordo",
    det.pago.value === "Abono" && det.abono.value.trim() ? det.abono.value.trim() : det.pago.value,
    det.obs.value.trim() && "con nota",
  ].filter(Boolean).join(" · ");
}
Object.values(det).forEach((c) => ["input", "change"].forEach((ev) => c.addEventListener(ev, pintarDetalles)));

// Solo se guarda lo que se ve: un precio escrito antes de cambiar a «Abono» no cuenta.
function leerDetalles() {
  const pago = det.pago.value, transbordo = leerOpcion("transbordo");
  const precio = pago === "Billete" ? parseFloat(det.precio.value) : NaN;
  const ocupacion = leerOpcion("ocupacion");
  return {
    hora: el.hora.value, primero: leerOpcion("primero"), sentado: leerOpcion("sentado"),
    ocupacion: ocupacion ? Number(ocupacion) : null,
    transbordo, transbordoLinea: transbordo === "Sí" ? det.transbordoLinea.value.trim() : "",
    motivo: det.motivo.value, viaje: det.viaje.value.trim(),
    pago, abono: pago === "Abono" ? det.abono.value.trim() : "", precio: isNaN(precio) ? null : precio,
    obs: det.obs.value.trim(),
  };
}

function ponerDetalles(t) {
  el.hora.value = t.hora || "";
  ["primero", "sentado", "ocupacion", "transbordo"].forEach((c) => ponerOpcion(c, t[c]));
  Object.keys(det).forEach((c) => { det[c].value = t[c] ?? ""; });
  pagoPropuesto = false;
  viajePropuesto = false;
  proponerViaje();
  pintarDetalles();
}

// Si en esa fecha hay un viaje apuntado, se pone solo.
let viajePropuesto = false;
function proponerViaje() {
  if (editando || (det.viaje.value && !viajePropuesto)) return;
  det.viaje.value = viajeDeFecha(leerRegistros(), el.fecha.value);
  viajePropuesto = true;
}
det.viaje.addEventListener("input", () => { viajePropuesto = false; });
el.fecha.addEventListener("change", () => { proponerViaje(); pintarDetalles(); });

// Propone el pago de la última vez con ese operador: con un abono es siempre el mismo.
let pagoPropuesto = false;   // lo puso la app, no el usuario: se puede cambiar al elegir otro operador
function recordarPago() {
  if (editando || (det.pago.value && !pagoPropuesto)) return;
  const previo = leer().filter((t) => t.pago && t.tipo === el.tipo.value && t.ciudad === el.ciudad.value).pop();
  det.pago.value = previo ? previo.pago : "";
  det.abono.value = previo ? previo.abono || "" : "";
  pagoPropuesto = true;
  pintarDetalles();
}
det.pago.addEventListener("change", () => { pagoPropuesto = false; });

// Viajes y abonos ya usados, para no escribirlos de dos formas.
function pintarSugerencias(lista, registros) {
  ["viajes", "abonos"].forEach((id) => $(id).replaceChildren(...opcionesDe(id, registros, leerListas().listas, lista).map((v) => new Option(v, v))));
}

/* ---------- Almacenamiento ---------- */

const leer = () => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch { return []; } };
const escribir = (v) => localStorage.setItem(STORAGE_KEY, JSON.stringify(v));
const entero = (campo) => (campo.value === "" || isNaN(campo.valueAsNumber) ? null : Math.round(campo.valueAsNumber));   // null: no se sabe

// Deja el formulario listo para otro trayecto; conserva la fecha.
function limpiarFormulario() {
  el.tipo.value = ""; actualizarTipoVisual(); resetDesde(1);
  el.espera.value = ""; el.trayecto.value = "";
  ponerDetalles({});
}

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
  const corregido = editando;
  const colores = ruta && coloresInsignia(ruta.color, ruta.textColor);
  const registro = {
    id: corregido ? corregido.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    // Lo que nunca se subió (anterior a la sincronización) sigue sin subirse aunque se corrija.
    sync: corregido && corregido.sync === "no" ? "no" : false,
    version: Date.now(),                 // cambia en cada corrección: ver marcarSincronizado
    fecha: el.fecha.value,
    tipo: el.tipo.value,
    ciudad: cfg && cfg.otro ? el.ciudad.value + ": " + el.otroTexto.value.trim() : el.ciudad.value,
    lineaCodigo: ruta ? ruta.code : (esOtra ? el.lineaOtra.value.trim() : ""),
    lineaNombre: ruta ? ruta.name : "",
    color: ruta ? colores.fondo : "",
    colorTexto: ruta ? colores.texto : "",
    manual: !ruta,
    origen: ruta ? nombreParada(el.origen) : el.origenMano.value.trim(),
    destino: ruta ? nombreParada(el.destino) : el.destinoMano.value.trim(),
    km: km === null ? null : Math.round(km * 10) / 10,
    aprox: !!(ruta && (datos.aprox || datos.routes[el.linea.value].dirs[el.sentido.value].aprox)),
    kmOjo: ruta ? "" : leerOpcion("kmOjo"),
    espera: entero(el.espera),
    trayecto: entero(el.trayecto),
    ...leerDetalles(),
  };

  const lista = leer();
  const donde = corregido ? lista.findIndex((t) => String(t.id) === String(corregido.id)) : -1;
  if (donde === -1) lista.push(registro); else lista[donde] = registro;
  escribir(lista);

  if (corregido) terminarEdicion();
  else {
    limpiarFormulario();
    // Terminado, vuelve a cero. Si sigue en marcha es de otro trayecto: se deja correr.
    if (cronoLeer().bajo) cronoGuardar({}); else rellenarMinutos();
  }
  render();
  sincronizar();
  avisar((corregido ? "Corregido" : "Guardado") + (registro.lineaCodigo ? " · línea " + registro.lineaCodigo : "") + (registro.km === null ? "" : " · " + textoKm(registro.km) + " km"));
  window.scrollTo({ top: 0, behavior: "smooth" });
});

/* ---------- Corregir un trayecto guardado ---------- */

let zonaAntes = "";          // ciudad que estaba elegida, para dejarla como estaba al terminar

async function editar(t) {
  if (modo !== "Urbano") cambiarModo("Urbano");
  if (editando) terminarEdicion(); else limpiarFormulario();
  editando = t;
  zonaAntes = zonaUi.sel.value;
  $("edicion").hidden = false;
  $("guardarTxt").textContent = "Guardar cambios";
  el.fecha.value = t.fecha;
  el.espera.value = t.espera ?? "";
  el.trayecto.value = t.trayecto ?? "";
  ponerDetalles(t);
  window.scrollTo({ top: 0, behavior: "smooth" });

  const esOtro = t.ciudad === "Otro" || t.ciudad.startsWith("Otro: ");
  const operador = esOtro ? "Otro" : t.ciudad;
  if (!operadoresDe(t.tipo).some((c) => c.nombre === operador)) zonaUi.sel.value = "";    // es de otra ciudad
  if (!esOtro && !t.manual && t.lineaCodigo && t.origen) return repetir(t);

  // Escrito a mano, o de antes de que ese operador tuviera datos.
  el.tipo.value = t.tipo;
  el.tipo.dispatchEvent(new Event("change"));
  el.ciudad.value = operador;
  await elegirOperador();
  if (editando !== t) return;                     // se canceló mientras cargaba
  if (esOtro) el.otroTexto.value = t.ciudad.replace(/^Otro(: )?/, "");
  if (datos) {
    el.linea.value = OTRA;
    el.linea.dispatchEvent(new Event("change"));
    el.lineaOtra.value = t.lineaCodigo || "";
  }
  el.origenMano.value = t.origen || "";
  el.destinoMano.value = t.destino || "";
  el.kmManual.value = t.km ?? "";
  ponerOpcion("kmOjo", t.kmOjo);
  mostrarKmBoton(t.km ?? null);
}

function terminarEdicion() {
  editando = null;
  $("edicion").hidden = true;
  $("guardarTxt").textContent = "Guardar trayecto";
  limpiarFormulario();
  zonaUi.sel.value = zonaAntes;
  el.fecha.value = hoyLocal();
  rellenarMinutos();                              // si había un trayecto en marcha, se recupera
}
$("cancelarEdicion").addEventListener("click", terminarEdicion);

/* ---------- Sincronización con Google Sheets ---------- */

const VERSION_SCRIPT = 2;    // la que necesita la app; la da Code.gs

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
// Los de 2027 que ya se subieron a la hoja antigua («Trayectos») se mandan también a la de «Urbano».
function migrar() {
  const lista = leer();
  let cambio = false;
  lista.forEach((t) => {
    if (t.sync === undefined) { t.sync = "no"; cambio = true; }
    if (t.sync === true && !t.hoja && t.fecha >= "2027-01-01") { t.sync = false; cambio = true; }
  });
  if (cambio) escribir(lista);
}

function textoError(e) {
  const m = String((e && e.message) || e);
  if (m === "token") return "Token incorrecto.";
  if (m === "respuesta") return "Google no devolvió lo esperado: revisa la URL y que el acceso sea «Cualquier persona».";
  if (m === "script") return "Falta actualizar el script de Google (ver README). Los trayectos están a salvo en el iPhone y se enviarán después.";
  if (m === "datos") return "Faltan datos en el trayecto.";
  if (e && (e.name === "AbortError" || e.name === "TypeError")) return "Sin conexión con Google; se reintentará solo.";
  // Apps Script puede devolver e.toString(), que ya empieza por "Error:".
  return /^error:\s*/i.test(m) ? m : "Error: " + m;
}

// Errores que no dependen del trayecto concreto (red, token, URL mal puesta).
function errorGeneral(e) {
  const m = String((e && e.message) || e);
  return m === "token" || m === "respuesta" || m === "script" || (e && (e.name === "AbortError" || e.name === "TypeError"));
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

function marcarSincronizado({ x: enviado, hoja, leer: releer, escribir: guardarLista }) {
  const lista = releer();                                // se relee: puede haber cambiado durante la espera
  const t = lista.find((y) => String(y.id) === String(enviado.id));
  // Si se corrigió mientras se enviaba, sigue pendiente para mandar la corrección.
  if (t && t.version === enviado.version) { t.sync = true; t.hoja = hoja; guardarLista(lista); }
}

// Todo lo que falta por enviar, con sus columnas: los trayectos urbanos y el resto de medios.
function pendientesDeEnviar() {
  return [
    ...leer().filter((x) => x.sync === false).map((x) => ({ x, hoja: "Urbano", campos: camposUrbano(x), leer, escribir })),
    ...leerRegistros().filter((x) => x.sync === false).map((x) => ({ x, hoja: x.hoja, campos: camposRegistro(x), leer: leerRegistros, escribir: escribirRegistros })),
  ];
}

// Con el script antiguo los datos nuevos se perderían sin avisar: se espera a que esté actualizado.
async function comprobarScript(cfg) {
  if (cfg.script >= VERSION_SCRIPT) return;
  const { version } = await llamar(cfg, { accion: "ping" });
  if (!(version >= VERSION_SCRIPT)) throw new Error("script");
  const actual = cfgLeer();
  if (actual.url === cfg.url && actual.token === cfg.token) cfgGuardar({ ...actual, script: version });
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
    const pendientes = pendientesDeEnviar();
    if (pendientes.length) await comprobarScript(cfg);
    for (const p of pendientes) {
      try {
        await llamar(cfg, { accion: "guardar", hoja: p.hoja, id: String(p.x.id), campos: p.campos });
        marcarSincronizado(p);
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

function pintarEstado() {
  if (!configurado() && !ui.ajustes.dataset.abiertoAuto) {
    ui.ajustes.open = true;
    ui.ajustes.dataset.abiertoAuto = "1";   // solo lo forzamos una vez; si el usuario lo cierra, se respeta
  }
  const pend = [...leer(), ...leerRegistros()].filter((t) => t.sync === false).length;
  let txt, cls = "";
  if (!configurado()) {
    txt = pend ? `Sin configurar · ${pend} sin enviar` : "Sin configurar: los trayectos solo se guardan en este iPhone.";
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
  try { await comprobarScript(cfg); ui.msg.textContent = "Conexión correcta ✓"; ui.msg.className = "ok"; sincronizar(); }
  catch (e) { ui.msg.textContent = textoError(e); ui.msg.className = "warn"; }
});

window.addEventListener("online", sincronizar);
document.addEventListener("visibilitychange", () => { if (!document.hidden) sincronizar(); });

/* ---------- Historial y resumen ---------- */

const ICONOS_TIPO = {
  "Autobús": "icons/transport/bus.svg", "Tranvía": "icons/transport/tram.svg",
  "Metro": "icons/transport/metro.svg", "Cercanías": "icons/transport/train.svg",
  ...Object.fromEntries(Object.entries(MEDIOS).map(([hoja, m]) => [NOMBRE_RESUMEN[hoja] || hoja, ICONO_MEDIO(m.icono)])),
};
// En el formulario urbano las Cercanías se guardan como «Tren»; aquí se separan de la larga distancia.
const nombreUrbano = (tipo) => (tipo === "Tren" ? "Cercanías" : tipo);
const SVG_OTRO = '<svg viewBox="0 0 30 30"><circle cx="7" cy="15" r="2.6"/><circle cx="15" cy="15" r="2.6"/><circle cx="23" cy="15" r="2.6"/></svg>';

const iconoTipo = (tipo) => (ICONOS_TIPO[tipo]
  ? `<img class="trip-icon" src="${ICONOS_TIPO[tipo]}" alt="" aria-hidden="true">`
  : `<span class="trip-icon trip-icon-otro" aria-hidden="true">${SVG_OTRO}</span>`);

let anioElegido = null;      // «2026», "" (todo) o null: el año actual, o el último con trayectos
let periodoElegido = null;   // barra seleccionada del gráfico
const RECIENTES = 10;
let verTodos = false;

const plural = (n) => n + (n === 1 ? " trayecto" : " trayectos");

function pintarResumen() {
  const urbanos = leer(), registros = leerRegistros();
  const lista = [...urbanos.map((t) => ({ ...t, tipo: nombreUrbano(t.tipo) })), ...registros.filter((r) => TRAYECTOS.includes(r.hoja)).map(comoTrayecto)];
  const anios = [...new Set([...lista.map((t) => t.fecha), ...registros.map(fechaDe)].map((f) => f.slice(0, 4)))].sort().reverse();
  const actual = hoyLocal().slice(0, 4);
  if (anioElegido && !anios.includes(anioElegido)) anioElegido = null;
  const anio = anioElegido !== null ? anioElegido : anios.includes(actual) ? actual : anios[0] || "";
  $("anios").hidden = !anios.length;
  $("anios").innerHTML = [...anios, ""].map((a) =>
    `<button type="button" data-anio="${a}" aria-pressed="${a === anio}">${a || "Todo"}</button>`).join("");

  const r = resumen(lista, anio);
  $("sViajes").textContent = r.viajes.toLocaleString("es-ES");
  $("sKm").textContent = textoKm(r.km);
  $("sTrayecto").textContent = duracion(r.trayecto);
  $("sEspera").textContent = duracion(r.espera);
  const { gasto, pasos } = extras(registros, urbanos, anio);
  $("cajaGasto").hidden = $("cajaPasos").hidden = !gasto && !pasos;
  $("sGasto").textContent = euros(gasto);
  $("sPasos").textContent = pasos.toLocaleString("es-ES");
  $("resumenDetalle").hidden = !r.viajes;
  if (!r.viajes) return;

  // De partida, el mes (o año) en curso; si no tiene trayectos, el último que los tenga.
  const conViajes = r.periodos.filter((p) => p.viajes);
  const elegido = r.periodos.find((p) => p.clave === periodoElegido)
    || conViajes.find((p) => hoyLocal().startsWith(p.clave)) || conViajes[conViajes.length - 1];
  const mes = (clave, forma) => new Date(clave + "-01T00:00:00").toLocaleDateString("es-ES", { month: forma });
  const nombre = (clave) => (anio ? mes(clave, "long") : clave);
  const tope = Math.max(...r.periodos.map((p) => p.viajes));
  $("graficoTitulo").textContent = anio ? "Trayectos por mes" : "Trayectos por año";
  $("grafico").innerHTML = r.periodos.map((p) =>
    `<button type="button" data-periodo="${p.clave}" aria-pressed="${p === elegido}" aria-label="${nombre(p.clave)}: ${plural(p.viajes)}">` +
    `<span>${p.viajes && (p === elegido || p.viajes === tope) ? p.viajes : ""}${p.viajes ? `<i style="height:${Math.max(3, (p.viajes / tope) * 95)}px"></i>` : ""}</span>` +
    `${anio ? mes(p.clave, "narrow") : p.clave}</button>`).join("");
  const titulo = nombre(elegido.clave);
  $("graficoDetalle").textContent = `${titulo[0].toUpperCase() + titulo.slice(1)}: ${plural(elegido.viajes)}` +
    (elegido.viajes ? ` · ${textoKm(elegido.km)} km · ${duracion(elegido.trayecto)} en trayecto · ${duracion(elegido.espera)} esperando` : "");

  $("porTipo").innerHTML = r.tipos.map((t) => `<div class="reparto">${iconoTipo(t.tipo)}
    <p><span>${escapeHtml(t.tipo)}</span><small>${[t.km && textoKm(t.km) + " km", t.trayecto && duracion(t.trayecto)].filter(Boolean).join(" · ")}</small><span class="barra" style="width:${(t.viajes / r.tipos[0].viajes) * 100}%"></span></p>
    <b>${t.viajes}</b></div>`).join("");
  $("porLineaCaja").hidden = !r.lineas.length;
  $("porLinea").innerHTML = r.lineas.slice(0, 5).map((l) => `<div class="reparto">${insignia(l.codigo, l.color, l.colorTexto)}
    <p><span>${escapeHtml(l.nombre || l.operador)}</span><small>${textoKm(l.km)} km${l.esperaMedia === null ? "" : ` · espera media ${String(l.esperaMedia).replace(".", ",")} min`}</small></p>
    <b>${l.viajes}</b></div>`).join("");
}

$("anios").addEventListener("click", (ev) => {
  const boton = ev.target.closest("[data-anio]");
  if (!boton) return;
  anioElegido = boton.dataset.anio;
  periodoElegido = null;
  pintarResumen();
  $("anios").querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
});
$("grafico").addEventListener("click", (ev) => {
  const boton = ev.target.closest("[data-periodo]");
  if (!boton) return;
  periodoElegido = boton.dataset.periodo;
  pintarResumen();
  $("grafico").querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
});

let filtroHistorial = "todo";      // «modo»: solo el medio que está elegido arriba

function filaHistorial({ icono, titulo, fecha, ruta, detalle, sync, editar: accion, id }) {
  const marca = sync === true ? ' · <span class="ok">✓ en Sheets</span>' : sync === false ? ' · <span class="warn">pendiente</span>' : "";
  return `<div class="trip">
      ${icono}
      <div class="trip-body">
        <div class="trip-head"><span class="trip-title">${titulo}</span><span class="trip-date">${fecha}</span></div>
        ${ruta ? `<div class="trip-sub">${ruta}</div>` : ""}
        <div class="trip-foot">
          <span class="trip-sub">${detalle}${marca}</span>
          <span class="trip-acciones">
            <button class="trip-del trip-edit" data-${accion}="${escapeHtml(id)}" type="button" aria-label="Corregir">Editar</button>
            <button class="trip-del" data-del="${escapeHtml(id)}" type="button" aria-label="Eliminar">Eliminar</button>
          </span>
        </div>
      </div>
    </div>`;
}

const fechaLarga = (f) => new Date(f + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

function filaUrbana(t) {
  const min = (n) => (n === null || n === undefined ? "sin apuntar" : n + " min");
  const km = t.km === null ? "km sin indicar" : (t.aprox ? "≈ " : "") + t.km.toFixed(1).replace(".", ",") + " km";
  return filaHistorial({
    icono: iconoTipo(nombreUrbano(t.tipo)), id: t.id, sync: t.sync, editar: "editar",
    titulo: (t.lineaCodigo ? insignia(t.lineaCodigo, t.color, t.colorTexto) : "") + escapeHtml(t.ciudad),
    fecha: fechaLarga(t.fecha) + (t.hora ? ", " + escapeHtml(t.hora) : ""),
    ruta: t.origen ? `${escapeHtml(t.origen)} → ${escapeHtml(t.destino)}` : escapeHtml(nombreUrbano(t.tipo)),
    detalle: `${km} · espera ${min(t.espera)} · trayecto ${min(t.trayecto)}${t.motivo ? " · " + escapeHtml(t.motivo) : ""}`,
  });
}

function filaRegistro(r, registros, urbanos) {
  const t = describir(r, r.hoja === "Abonos" ? usosAbono(r, registros, urbanos) : 0), falta = queFalta(r.hoja, r.datos);
  const hora = r.datos["Hora de salida"] || r.datos["Salida real"] || r.datos["Salida prevista"] || r.datos["Hora de pushback"] || r.datos["Salida programada"];
  return filaHistorial({
    icono: `<img class="trip-icon" src="${ICONO_MEDIO(MEDIOS[r.hoja].icono)}" alt="" aria-hidden="true">`, id: r.id, sync: r.sync, editar: "registro",
    titulo: escapeHtml(t.titulo), fecha: fechaLarga(fechaDe(r)) + (hora ? ", " + hora : ""), ruta: escapeHtml(t.ruta || ""),
    detalle: escapeHtml(t.detalle.join(" · ")) + (falta.length ? `${t.detalle.length ? " · " : ""}<span class="warn">falta ${escapeHtml(falta.join(", "))}</span>` : ""),
  });
}

function render() {
  const urbanos = leer(), registros = leerRegistros();
  pintarEstado();
  pintarResumen();
  pintarHabituales();
  pintarSugerencias(urbanos, registros);
  pintarCompletar();

  const nombre = modo === "Urbano" ? "Urbano" : MEDIOS[modo].nombre;
  const ver = filtroHistorial === "modo" ? modo : "";
  $("filtro").hidden = !registros.length;
  $("filtro").innerHTML = [["todo", "Trayectos"], ["modo", "Solo " + nombre.toLowerCase()]].map(([v, t]) => `<button type="button" data-filtro="${v}" aria-pressed="${v === filtroHistorial}">${t}</button>`).join("");

  // En «Trayectos» no salen los pasos, viajes, abonos ni gastos: cada uno tiene su lista al elegirlo arriba.
  const filas = [
    ...(ver && ver !== "Urbano" ? [] : urbanos.map((t) => ({ fecha: t.fecha, id: String(t.id), pinta: () => filaUrbana(t) }))),
    ...registros.filter((r) => (ver ? r.hoja === ver : TRAYECTOS.includes(r.hoja))).map((r) => ({ fecha: fechaDe(r), id: String(r.id), pinta: () => filaRegistro(r, registros, urbanos) })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id));
  if (!filas.length) {
    el.historial.innerHTML = '<div class="hint">Aún no hay nada guardado.</div>';
    return;
  }
  el.historial.innerHTML = (verTodos ? filas : filas.slice(0, RECIENTES)).map((f) => f.pinta()).join("") + (filas.length > RECIENTES && !verTodos
    ? `<button class="row-button" id="verTodos" type="button">Ver los ${filas.length}</button>` : "");
}

$("filtro").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-filtro]");
  if (b) { filtroHistorial = b.dataset.filtro; render(); }
});

el.historial.addEventListener("click", (ev) => {
  if (ev.target.closest("#verTodos")) { verTodos = true; return render(); }
  const corregir = ev.target.closest("[data-editar]");
  if (corregir) return editar(leer().find((t) => String(t.id) === corregir.dataset.editar));
  const registro = ev.target.closest("[data-registro]");
  if (registro) return editarRegistro(leerRegistros().find((r) => String(r.id) === registro.dataset.registro));
  const boton = ev.target.closest("[data-del]");
  const id = boton && boton.dataset.del;
  if (!id || !confirm("¿Eliminarlo de la app? En la hoja de Google no se borra.")) return;
  if (editando && String(editando.id) === id) terminarEdicion();
  escribir(leer().filter((t) => String(t.id) !== id));
  escribirRegistros(leerRegistros().filter((r) => String(r.id) !== id));
  if (ficha && ficha.id === id) cerrarFicha(); else olvidarCorreccion(id);
  pintarMedios();
  render();
});

$("borrarTodo").addEventListener("click", () => {
  if (!(leer().length + leerRegistros().length) || !confirm("¿Borrar TODO lo guardado en la app? No se puede deshacer.")) return;
  if (editando) terminarEdicion();
  escribir([]); escribirRegistros([]);
  localStorage.removeItem(BORRADOR_KEY);
  cambiarModo("Urbano");
});

$("exportar").addEventListener("click", () => {
  const csv = modo === "Urbano" ? leer().length && aCsv(leer()) : leerRegistros().some((r) => r.hoja === modo) && aCsvRegistros(modo, leerRegistros());
  if (!csv) return alert("No hay nada que exportar.");
  descargar("\ufeff" + csv, modo === "Urbano" ? "trayectos.csv" : `${normalizar(modo).replace(/ /g, "-")}.csv`, "text/csv;charset=utf-8");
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
  if (!editando && hoy !== fechaPorDefecto && el.fecha.value === fechaPorDefecto) el.fecha.value = hoy;
  fechaPorDefecto = hoy;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { actualizarFecha(); pintarCrono(); } });
window.addEventListener("pageshow", actualizarFecha);
// La llama formularios.js, que carga después y es quien termina de preparar la pantalla.
function arrancar() {
  migrar();
  pintarCrono();
  rellenarMinutos();
  Object.keys(ZONAS).forEach((z) => zonaUi.sel.append(new Option(z, z)));
  aplicarZona(ZONAS[zonaLeer().zona] ? zonaLeer().zona : "");
  if (!zonaLeer().denegada) ubicar(false);      // con el permiso denegado no se insiste: queda el botón
  { const c = cfgLeer(); ui.url.value = c.url || ""; ui.token.value = c.token || ""; }
  proponerViaje();
  sincronizar();
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
