"use strict";

// Formularios de coche, tren, autobús, avión, otros, pasos, gastos, viajes y abonos. Se dibujan a partir de la
// definición de medios.js. El urbano tiene su propio formulario en app.js, que carga antes que este fichero.

/* ---------- Almacenamiento ---------- */

const REGISTROS_KEY = "trayectos.medios.v1";
const LISTAS_KEY = "trayectos.listas.v1";        // { listas, km, coches } de un fichero importado y los sitios aprendidos
const BORRADOR_KEY = "trayectos.borrador.v1";    // lo escrito y sin guardar: un viaje largo se rellena a lo largo de horas

const leerJson = (clave, defecto) => { try { return JSON.parse(localStorage.getItem(clave)) || defecto; } catch { return defecto; } };
const leerRegistros = () => leerJson(REGISTROS_KEY, []);
const escribirRegistros = (v) => localStorage.setItem(REGISTROS_KEY, JSON.stringify(v));
const leerListas = () => leerJson(LISTAS_KEY, {});
const leerBorradores = () => leerJson(BORRADOR_KEY, {});

let aeropuertos = null;      // data/aeropuertos.json, solo cuando hace falta

/* ---------- Estado ---------- */

let modo = "Urbano";
let ficha = null;            // lo que hay en pantalla: { hoja, id, datos, propuestos }. id solo al corregir uno guardado
const fm = { form: $("formMedio"), medios: $("medios"), completar: $("completar"), guardar: $("guardar") };

const claveBorrador = (f) => f.hoja + (f.id ? "#" : "");       // corregir uno guardado no pisa lo que estuviera a medias
const conContenido = (f) => Object.entries(f.datos).some(([c, v]) => c !== "Fecha" && !vacio(v) && !f.propuestos[c]);

function guardarBorrador() {
  const todos = leerBorradores(), clave = claveBorrador(ficha);
  if (conContenido(ficha) || ficha.id) todos[clave] = { ...ficha, cuando: Date.now() }; else delete todos[clave];
  localStorage.setItem(BORRADOR_KEY, JSON.stringify(todos));
}
function quitarBorrador(f) {
  const todos = leerBorradores();
  delete todos[claveBorrador(f)];
  localStorage.setItem(BORRADOR_KEY, JSON.stringify(todos));
}

// Al eliminar un registro, lo que se estuviera corrigiendo de él tampoco vale.
function olvidarCorreccion(id) {
  const todos = leerBorradores();
  localStorage.setItem(BORRADOR_KEY, JSON.stringify(Object.fromEntries(Object.entries(todos).filter(([, b]) => b.id !== id))));
}

// Ficha en blanco, con lo que la app puede saber por sí sola.
function fichaNueva(hoja) {
  const f = { hoja, id: "", datos: {}, propuestos: {} }, registros = leerRegistros(), m = MEDIOS[hoja];
  const proponer = (c, v) => { if (v) { f.datos[c] = v; f.propuestos[c] = true; } };
  if (campoDe(hoja, "Fecha")) f.datos.Fecha = hoja === "A pie" ? diaSinPasos(registros, hoyLocal()) : hoyLocal();
  if (campoDe(hoja, "Viaje") && hoja !== "Viajes") proponer("Viaje", viajeDeFecha(registros, leer(), f.datos.Fecha));
  if (m.codigo && m.codigo({})) proponer("Traza", siguienteTraza(registros, m.codigo({})));
  if (hoja === "Gastos coche") { proponer("¿Quién pagó?", YO); proponer("¿Entre quiénes?", YO); }
  if (hoja === "A pie") {
    const ultimo = registros.filter((r) => r.hoja === hoja && r.datos.Ciudad).sort((a, b) => fechaDe(a).localeCompare(fechaDe(b))).pop();
    proponer("Ciudad", ultimo && ultimo.datos.Ciudad);
  }
  return f;
}

/* ---------- Selector de medio ---------- */

function pintarMedios() {
  const a_medias = leerBorradores();
  fm.medios.innerHTML = [["Urbano", { nombre: "Urbano", icono: "urbano" }], ...Object.entries(MEDIOS)].map(([hoja, m]) =>
    `<button type="button" class="transport-option" data-medio="${hoja}" aria-pressed="${hoja === modo}">` +
    `<img src="${ICONO_MEDIO(m.icono)}" alt="" aria-hidden="true"><span class="transport-name">${m.nombre}</span>` +
    (a_medias[hoja] && hoja !== modo ? '<span class="punto" role="img" aria-label="a medias"></span>' : "") + "</button>").join("");
}

function cambiarModo(hoja, f) {
  if (editando && hoja !== "Urbano") terminarEdicion();
  modo = hoja;
  el.form.hidden = hoja !== "Urbano";
  fm.form.hidden = hoja === "Urbano";
  fm.guardar.setAttribute("form", hoja === "Urbano" ? "form" : "formMedio");
  $("exportar").textContent = "Exportar CSV de " + (hoja === "Urbano" ? "Urbano" : MEDIOS[hoja].nombre);
  filtroHistorial = hoja !== "Urbano" && MEDIOS[hoja].ficha ? "modo" : "todo";
  mostrarError("");
  if (hoja === "Urbano") {
    ficha = null;
    proponerViaje();
    $("guardarTxt").textContent = editando ? "Guardar cambios" : "Guardar trayecto";
    if (kmActual !== null) mostrarKmBoton(kmActual, el.kmTexto.textContent.startsWith("≈"));
    else mostrarKmBoton(el.kmManual.value === "" ? null : parseFloat(el.kmManual.value), false);
  } else {
    const a_medias = leerBorradores();
    ficha = f || a_medias[hoja + "#"] || a_medias[hoja] || fichaNueva(hoja);
    pintarFicha();
    if (MEDIOS[hoja].husos) cargarAeropuertos();
    detectarSalida();
  }
  pintarMedios();
  const elegido = fm.medios.querySelector('[aria-pressed="true"]');
  fm.medios.scrollLeft = elegido.offsetLeft - fm.medios.clientWidth / 2 + elegido.offsetWidth / 2;
  render();
}
fm.medios.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-medio]");
  if (b && b.dataset.medio !== modo) cambiarModo(b.dataset.medio);
});

function cargarAeropuertos() {
  if (aeropuertos) return;
  cargarDatos("data/aeropuertos.json").then((d) => { aeropuertos = d; if (ficha) refrescar(); })
    .catch(() => avisar("Sin la lista de aeropuertos: escribe el código de tres letras"));
}

/* ---------- Dibujo del formulario ---------- */

function htmlCampo(hoja, nombre) {
  const campos = MEDIOS[hoja].campos, i = campos.findIndex((c) => c.c === nombre), c = campos[i], id = "c-" + i;
  const caja = (clase, dentro, etiqueta) => `<${etiqueta || "div"} class="${clase}" data-campo="${i}">${dentro}</${etiqueta || "div"}>`;
  const et = `<span>${escapeHtml(c.et)}</span>`;
  const quien = `aria-label="${escapeHtml(c.et)}"`;
  if (c.rapidas) return caja("stack", `${et}<div class="rapidas" role="group" ${quien} data-rapidas="${i}"></div>`);
  if (c.t === "pago") return caja("stack campo", `<span id="e${id}">${escapeHtml(c.et)}</span><button type="button" data-pago="${i}" aria-labelledby="e${id} v${id}" aria-haspopup="dialog"><span id="v${id}"></span></button>`);
  if (c.traza) return caja("row", `<label for="${id}">${escapeHtml(c.et)}</label><span class="con-ahora"><input type="text" id="${id}" class="codigo" data-c="${i}" placeholder="–" autocapitalize="characters" autocorrect="off" spellcheck="false"><button class="ghost" type="button" data-copiar="${i}" aria-label="Copiar el nombre de la traza">Copiar</button></span>`);
  if (c.aqui) return `<div class="zona-row" data-campo="${i}"><div class="stack campo"><span id="e${id}">${escapeHtml(c.et)}</span><button type="button" data-lista="${i}" aria-labelledby="e${id} v${id}" aria-haspopup="dialog"><span id="v${id}"></span></button></div><button class="ghost" type="button" data-aqui="${i}" aria-label="${escapeHtml(c.et)}: poner el sitio donde estoy">Aquí</button></div>`;
  if (c.lista) return caja("stack campo", `<span id="e${id}">${escapeHtml(c.et)}</span><button type="button" data-lista="${i}" aria-labelledby="e${id} v${id}" aria-haspopup="dialog"><span id="v${id}"></span></button>`);
  if (c.op) return caja("row", et + `<div class="opciones" role="group" aria-label="${escapeHtml(c.et)}">${c.op.map((v) => `<button type="button" data-op="${i}" data-v="${v}">${v}</button>`).join("")}</div>`);
  if (c.sel) return caja("stack", et + `<select data-c="${i}"><option value="">Sin indicar</option>${c.sel.map((v) => `<option>${v}</option>`).join("")}</select>`, "label");
  if (c.t === "hora") return caja("row", `<label for="${id}">${escapeHtml(c.et)}</label><span class="con-ahora">${c.ahora ? `<button class="ghost" type="button" data-ahora="${i}" aria-label="${escapeHtml(c.et)}: poner la hora de ahora">Ahora</button>` : ""}<input type="time" id="${id}" data-c="${i}"></span>`);
  if (c.t === "fecha") return caja("row", et + `<input type="date" data-c="${i}">`, "label");
  if (c.t === "numero") {
    return caja("row", et + `<span class="unit"><input type="number" data-c="${i}" inputmode="${c.paso ? "decimal" : "numeric"}" min="0" step="any" placeholder="–">${c.unidad ? `<small>${c.unidad}</small>` : ""}</span>`, "label");
  }
  return caja(c.largo ? "stack" : "row", et + `<input type="text" data-c="${i}"${c.ph ? ` placeholder="${escapeHtml(c.ph)}"` : ""} spellcheck="false">`, "label");
}

function pintarFicha() {
  const m = MEDIOS[ficha.hoja];
  const grupo = (s, n) => (s.titulo ? `<p class="cabecera">${s.titulo}</p>` : "") + '<div class="group">' +
    s.campos.map((c) => htmlCampo(ficha.hoja, c)).join("") +
    (s.campos.includes("Distancia (km)") ? '<div class="nota" data-nota="km" hidden></div>' : "") +
    (s.campos.some((c) => campoDe(ficha.hoja, c).aqui) ? '<div class="nota" data-nota="sitio" role="status" hidden></div>' : "") +
    (s.calculo || s.reparto ? '<div class="nota" data-nota="calculo" role="status" hidden></div>' : "") +
    (s.nota ? `<div class="nota">${s.nota}</div>` : "") +
    (s.plegado ? `<details data-plegado="${n}"><summary><span>${s.plegado}<small></small></span></summary>${s.dentro.map((c) => htmlCampo(ficha.hoja, c)).join("")}${s.dentro.includes("Distancia (km)") ? '<div class="nota" data-nota="km" hidden></div>' : ""}</details>` : "") + "</div>";

  const repetir = ficha.id || !m.de ? [] : rutasRepetibles(leerRegistros(), ficha.hoja, 6);
  fm.form.innerHTML = `<div class="group sync-line" id="fichaEstado" hidden><span></span><button class="ghost" id="fichaVaciar" type="button"></button></div>` +
    (m.nota ? `<p class="cabecera">${m.nota}</p>` : "") +
    (repetir.length ? `<div class="habituales" role="group" aria-label="Repetir un trayecto">${repetir.map((r, i) =>
      `<button type="button" class="habitual" data-otravez="${i}"><span><span>${escapeHtml(r.de)}</span><span>→ ${escapeHtml(r.a)}</span></span>${r.vuelta ? '<small class="cerca">vuelta</small>' : ""}</button>`).join("")}</div>` : "") +
    m.secciones.map(grupo).join("") + '<div class="error" id="errorFicha" role="alert" hidden></div>' + (ficha.hoja === "A pie" ? $("ayudaAtajo").innerHTML : "");
  fm.repetir = repetir;
  $("guardarTxt").textContent = ficha.id ? "Guardar cambios" : "Guardar " + m.que;
  refrescar();
}

// Pone al día lo que depende de los datos, sin volver a dibujar: así no se pierde el cursor.
function refrescar() {
  const { hoja, datos } = ficha, m = MEDIOS[hoja], calc = calcular(hoja, datos, aeropuertos);
  const visible = (c) => !c.si || c.si(datos, calc);
  const por = (nombre) => fm.form.querySelector(`[data-nota="${nombre}"]`);
  m.campos.forEach((c, i) => {
    const caja = fm.form.querySelector(`[data-campo="${i}"]`);
    if (!caja) return;
    caja.hidden = !visible(c);
    const v = datos[c.c] ?? "";
    if (c.etAjuste) caja.firstElementChild.textContent = datos.Concepto === AJUSTE ? c.etAjuste : c.et;
    if (c.rapidas) return pintarRapidas(caja.querySelector("[data-rapidas]"), c, i);
    const campo = caja.querySelector("[data-c]");
    if (campo && campo !== document.activeElement && campo.value !== String(v)) campo.value = v;
    caja.querySelectorAll("[data-op]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
    const boton = caja.querySelector("[data-lista], [data-pago]");
    if (boton) {
      boton.classList.toggle("vacio", v === "");
      const a = c.lista === "aeropuertos" && aeropuertos && aeropuertos.aeropuertos[v];
      boton.firstElementChild.textContent = c.t === "pago" ? textoPago(v) || "Precio o abono" : v === "" ? (c.lista === "viajes" ? "Ninguno" : "Elegir o escribir") : a ? `${v} · ${a[0]}` : v;
    }
    const copiar = caja.querySelector("[data-copiar]");
    if (copiar) copiar.hidden = v === "";
  });
  const fechaPasos = hoja === "A pie" && fm.form.querySelector('input[type="date"]');
  if (fechaPasos) { fechaPasos.disabled = !!ficha.id; fechaPasos.max = hoyLocal(); }

  const nota = por("calculo");
  if (nota) {
    const dudas = revisar(hoja, calc);
    nota.textContent = hoja === "Gastos coche" ? textoReparto(datos) : dudas || [calc.min !== null && horasMin(calc.min), calc.retraso !== null && textoRetraso(calc.retraso), calc.kmh && `${calc.kmh} km/h de media`].filter(Boolean).join(" · ");
    nota.hidden = !nota.textContent;
    nota.classList.toggle("warn", !!dudas);
  }
  const notaSitio = por("sitio");
  if (notaSitio) {
    notaSitio.textContent = { gps: "La salida es por tu ubicación. Cámbiala si no es esa.", coche: "La salida es donde acabó el último viaje de este coche." }[ficha.propuestos[m.de]] || "";
    notaSitio.hidden = !notaSitio.textContent;
  }
  const notaKm = por("km");
  if (notaKm) {
    notaKm.textContent = ficha.propuestos["Distancia (km)"] === "contrario" ? "Son los km del trayecto contrario. Cámbialos si no miden lo mismo."
      : ficha.propuestos["Distancia (km)"] ? "Son los km que ya tenías de este trayecto."
      : m.husos && calc.recta ? `Si dejas la distancia vacía cuentan los ${numeroEs(calc.km, 0)} km en línea recta.` : "";
    notaKm.hidden = !notaKm.textContent;
  }
  fm.form.querySelectorAll("[data-plegado]").forEach((d) => {
    const dentro = m.secciones[d.dataset.plegado].dentro.map((c) => campoDe(hoja, c)).filter((c) => visible(c) && !vacio(datos[c.c]));
    d.querySelector("summary small").textContent = dentro.map((c) => (c.op || c.t === "numero" ? `${c.et.replace(/[¿?]/g, "").toLowerCase()}: ${datos[c.c]}` : c.largo ? "con nota" : datos[c.c])).join(" · ");
  });
  const estado = $("fichaEstado"), a_medias = conContenido(ficha);
  estado.hidden = !ficha.id && !a_medias;
  estado.firstElementChild.textContent = ficha.id ? "Estás corrigiendo uno guardado" : "Sin guardar todavía";
  $("fichaVaciar").textContent = ficha.id ? "Cancelar" : "Vaciar";
  mostrarKmBoton(m.ficha || calc.km === null ? null : calc.km, calc.recta);
}

// Los más usados como botones y, al final, uno para elegir otro. Con «varios» se pueden marcar todos los que hagan falta.
function pintarRapidas(caja, c, i) {
  const v = ficha.datos[c.c] ?? "", elegidos = c.varios ? separar(v) : [v].filter(Boolean);
  const todas = opcionesDe(c.lista, leerRegistros(), leerListas().listas);
  const visibles = [...new Set([...elegidos.filter((x) => !todas.slice(0, c.rapidas).includes(x)), ...todas.slice(0, c.rapidas)])];
  const modelos = (c.lista === "matriculas" && leerListas().coches) || {};
  const html = visibles.map((x) => `<button type="button" data-rapida="${i}" data-v="${escapeHtml(x)}">${escapeHtml(x)}${modelos[x] ? `<small>${escapeHtml(modelos[x])}</small>` : ""}</button>`).join("") +
    `<button type="button" class="otra" data-lista="${i}" aria-haspopup="dialog">${visibles.length ? c.otra : c.lista === "matriculas" ? "Escribir la matrícula" : c.otra}</button>`;
  if (caja.dataset.html !== html) { caja.innerHTML = html; caja.dataset.html = html; }       // si no ha cambiado, no se pierde el foco
  caja.querySelectorAll("[data-rapida]").forEach((b) => b.setAttribute("aria-pressed", String(elegidos.includes(b.dataset.v))));
}

// «12,08 € cada uno. Te deben 24,15 €.» Lo que cambia en las cuentas al guardar este gasto.
function textoReparto(d) {
  const { personas, cada } = reparto(d), paga = d["¿Quién pagó?"], total = Number(d["Importe total (€)"]) || 0, redondo = (n) => euros(Math.round(n * 100) / 100);
  if (!total || !paga || !personas.length) return "";
  if (d.Concepto === AJUSTE) return `${paga === YO ? "Le das" : paga + " te da"} ${redondo(total)}${paga === YO ? " a " + personas.join(", ") : ""}. Salda cuentas y no cuenta como gasto.`;
  const otros = personas.filter((p) => p !== paga);
  return (personas.length > 1 ? `A ${redondo(cada)} cada uno. ` : "") + (paga === YO
    ? (otros.length === 1 ? `${otros[0]} te debe ${redondo(cada)}.` : otros.length ? `Te deben ${redondo(cada * otros.length)} entre ${otros.join(", ")}.` : "Lo pagas tú entero.")
    : personas.includes(YO) ? `Le debes ${redondo(cada)} a ${paga}.` : "No cambia tus cuentas.");
}

// Avisa de lo que casi seguro es un error al escribir. "" si todo encaja.
function revisar(hoja, calc) {
  if (calc.kmh && calc.kmh > MEDIOS[hoja].kmh) return `Sale una media de ${numeroEs(calc.kmh, 0)} km/h. Revisa las horas o los km.`;
  if (calc.min !== null && calc.min > 960) return `Sale una duración de ${horasMin(calc.min)}. Revisa las horas.`;
  return "";
}

/* ---------- Cambios ---------- */

function poner(nombre, valor) {
  const { hoja, datos, propuestos } = ficha, m = MEDIOS[hoja];
  datos[nombre] = valor;
  delete propuestos[nombre];
  if (nombre === "Matrícula") proponerDelCoche();
  if (m.codigo && ["Matrícula", "Medio"].includes(nombre)) proponerTraza();
  if (nombre === m.de || nombre === m.a || nombre === "Traza") proponerKm();
  if (nombre === "Fecha" && campoDe(hoja, "Viaje") && (vacio(datos.Viaje) || propuestos.Viaje)) {
    datos.Viaje = viajeDeFecha(leerRegistros(), leer(), valor);
    propuestos.Viaje = true;
  }
  guardarBorrador();
  refrescar();
}

// Los km de la última vez. En coche, si hay traza, no: los buenos son los suyos.
function proponerKm() {
  const { hoja, datos, propuestos } = ficha, m = MEDIOS[hoja], c = "Distancia (km)";
  if (m.husos || !(vacio(datos[c]) || propuestos[c])) return;
  const k = hoja === "Coche" && datos.Traza ? null : kmConocidos(leerRegistros(), leerListas().km, hoja, datos[m.de], datos[m.a]);
  datos[c] = k ? String(k.km) : "";
  if (k) propuestos[c] = k.contrario ? "contrario" : true; else delete propuestos[c];
}

// Nombre para la traza de OsmAnd. Si se corrige la matrícula, cambia con ella.
function proponerTraza() {
  const { hoja, datos, propuestos } = ficha, prefijo = MEDIOS[hoja].codigo(datos);
  if (datos.Traza && prefijo && datos.Traza.startsWith(prefijo + "#")) return;
  datos.Traza = prefijo ? siguienteTraza(leerRegistros(), prefijo) : "";
  propuestos.Traza = true;
}

// Con la matrícula se sabe quién suele llevarlo, dónde se quedó y, en los gastos, entre quiénes se reparte.
function proponerDelCoche() {
  const { hoja, datos, propuestos } = ficha, registros = leerRegistros();
  const proponer = (c, v, porque) => { if (v && (vacio(datos[c]) || propuestos[c])) { datos[c] = v; propuestos[c] = porque || true; } };
  if (hoja === "Gastos coche") return proponer("¿Entre quiénes?", ultimoDe(registros, hoja, datos["Matrícula"], "¿Entre quiénes?"));
  proponer("Conductor", ultimoDe(registros, hoja, datos["Matrícula"], "Conductor"));
  // La ubicación manda. Y si el sitio donde acabó es uno que la app reconoce, es que ya no está ahí.
  const ultimo = ultimoDe(registros, hoja, datos["Matrícula"], "Punto de llegada");
  if (propuestos["Punto de salida"] !== "gps" && !(posicionReciente() && (leerListas().sitios || {})[ultimo])) proponer("Punto de salida", ultimo, "coche");
}

const campoN = (n) => MEDIOS[ficha.hoja].campos[n];

["input", "change"].forEach((t) => fm.form.addEventListener(t, (ev) => {
  const n = ev.target.dataset.c;
  if (n !== undefined && (ficha.datos[campoN(n).c] ?? "") !== ev.target.value) poner(campoN(n).c, ev.target.value);
}));

fm.form.addEventListener("click", (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  const d = b.dataset, { datos } = ficha, m = MEDIOS[ficha.hoja];
  if (d.lista) return abrirLista(campoN(d.lista));
  if (d.pago) { const c = campoN(d.pago); return abrirPago({ valor: datos[c.c], fecha: datos.Fecha, precios: [], elegir: (v) => poner(c.c, v) }); }
  if (d.rapida) return elegirRapida(campoN(d.rapida), d.v);
  if (d.aqui) return ponerAqui(campoN(d.aqui));
  if (d.copiar) return copiar(datos[campoN(d.copiar).c], "Copiado: ponle este nombre a la traza");
  if (d.op) return poner(campoN(d.op).c, b.getAttribute("aria-pressed") === "true" ? "" : d.v);
  if (d.ahora) {
    const c = campoN(d.ahora);
    return poner(c.c, horaEn(Date.now(), m.husos ? husoDe(aeropuertos, datos[m[c.ahora]]) : ""));
  }
  if (d.otravez) {
    const r = fm.repetir[d.otravez];
    Object.entries(r.datos).forEach(([c, v]) => { if (vacio(datos[c]) || c === m.de || c === m.a) datos[c] = String(v); });
    if (m.codigo) proponerTraza();
    proponerKm();
    guardarBorrador();
    return refrescar();
  }
  if (b.id === "fichaVaciar") { cerrarFicha(); detectarSalida(); return pintarMedios(); }
  if (b.id === "copiarAtajo") return copiarAtajo();
});

// Descarta lo que hay en pantalla. Si se corregía uno guardado, vuelve lo que estuviera a medias.
function cerrarFicha() {
  quitarBorrador(ficha);
  ficha = leerBorradores()[ficha.hoja] || fichaNueva(ficha.hoja);
  pintarFicha();
}

function elegirRapida(c, v) {
  const actual = ficha.datos[c.c] ?? "";
  if (!c.varios) return poner(c.c, actual === v ? "" : v);
  const ya = separar(actual);
  // El «Yo» que puso la app cuenta como elegido: tocar a otro lo añade.
  poner(c.c, (ya.includes(v) ? ya.filter((x) => x !== v) : [...ya, v]).join(", "));
}

/* ---------- Ubicación ---------- */

const POSICION_VALE = 2 * 60000;
const posicionReciente = () => (posicion && Date.now() - posicion.cuando < POSICION_VALE ? posicion : null);

// Devuelve { lat, lon, precision } o null. «posicion» es la misma que usa el formulario urbano.
function pedirPosicion() {
  return new Promise((listo) => {
    if (!navigator.geolocation) return listo(null);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      zonaGuardar({ denegada: false });
      posicion = { lat: coords.latitude, lon: coords.longitude, precision: coords.accuracy, cuando: Date.now() };
      listo(posicion);
    }, (e) => { if (e.code === 1) zonaGuardar({ denegada: true }); listo(null); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 });
  });
}

// Con la ficha en blanco, la salida es el sitio conocido en el que se está. Con algo ya escrito no se toca: al volver
// a la app puede que ya se haya llegado.
async function detectarSalida() {
  const f = ficha, de = f && MEDIOS[f.hoja].de;
  if (!f || f.id || !de || !campoDe(f.hoja, de).aqui || conContenido(f) || zonaLeer().denegada) return;
  const p = await pedirPosicion();
  const sitio = p ? sitioCercano(leerListas().sitios, p.lat, p.lon) : "", antes = f.propuestos[de];
  if (ficha !== f || !(vacio(f.datos[de]) || antes === "coche" || (antes === "gps" && !conContenido(f)))) return;
  if (sitio) { f.datos[de] = sitio; f.propuestos[de] = "gps"; }
  else if (antes === "gps") { f.datos[de] = ""; delete f.propuestos[de]; }
  proponerKm();
  refrescar();
}

// «Aquí»: pone el sitio en el que se está. Si es nuevo se le da nombre una vez y queda aprendido.
async function ponerAqui(c) {
  const f = ficha;
  avisar("Buscando dónde estás…");
  const p = await pedirPosicion();
  if (ficha !== f) return;
  if (!p) return avisar("No se ha podido obtener la ubicación");
  const { sitios = {} } = leerListas(), sitio = sitioCercano(sitios, p.lat, p.lon);
  if (sitio) { avisar("Estás en " + sitio); return poner(c.c, sitio); }
  if (p.precision > 500) return avisar("La ubicación es poco precisa. Elígelo a mano");
  abrirLista(c, "¿Qué sitio es este?", (v) => {
    localStorage.setItem(LISTAS_KEY, JSON.stringify({ ...leerListas(), sitios: conSitio(sitios, v, p.lat, p.lon) }));
    avisar("Aprendido: la próxima vez saldrá solo");
  });
}

/* ---------- Hoja para elegir o escribir ---------- */

const eg = { dlg: $("elegir"), titulo: $("elegirTitulo"), buscar: $("elegirBuscar"), lista: $("elegirLista"), filas: [] };
const MAX_OPCIONES = 60;
let op = null;               // lo que se está eligiendo: ver abrirElegir

// opciones: [[valor, texto, detalle]]. nuevo(consulta) devuelve [valor, texto] para algo que no está, o null; con «antes» va
// delante de lo encontrado. elegir(valor) recibe lo elegido.
function abrirElegir(o) {
  op = { porCodigo: false, antes: false, nuevo: () => null, ninguno: "Dejar sin indicar", vacia: "Aún no hay ninguno. Escríbelo arriba y quedará en la lista.", pie: "", teclado: "text", mayusculas: "sentences", ...o };
  eg.titulo.textContent = o.titulo;
  eg.buscar.value = "";
  eg.buscar.placeholder = o.marcador;
  eg.buscar.inputMode = op.teclado;
  eg.buscar.autocapitalize = op.mayusculas;
  eg.buscar.setAttribute("aria-label", o.marcador);
  pintarElegir();
  eg.dlg.showModal();
  eg.lista.scrollTop = 0;
  if (op.opciones.length) eg.titulo.focus({ preventScroll: true }); else eg.buscar.focus();
}

function pintarElegir() {
  const consulta = eg.buscar.value.trim();
  const textos = op.opciones.map(([, t]) => t), hallados = buscar(textos, consulta, op.porCodigo);
  // Entre casi 8.000 aeropuertos, primero los que tienen una palabra que empieza así.
  if (consulta) {
    const orden = (i) => ((" " + normalizar(textos[i]).replace(/[(·]/g, " ")).includes(" " + normalizar(consulta)) ? 0 : 1);
    hallados.sort((x, y) => orden(x) - orden(y));
  }
  const nuevo = consulta ? op.nuevo(consulta) : null, encontrados = hallados.slice(0, MAX_OPCIONES).map((i) => op.opciones[i]);
  const propio = nuevo ? [[...nuevo, "", " nueva"]] : [];
  eg.filas = [...(!vacio(op.valor) && !consulta ? [["", op.ninguno]] : []), ...(op.antes ? [...propio, ...encontrados] : [...encontrados, ...propio])];
  eg.lista.innerHTML = eg.filas.map(([v, texto, detalle, clase], i) =>
    `<button type="button" class="opcion${clase || ""}" data-fila="${i}"${v === op.valor && !vacio(v) ? ' aria-current="true"' : ""}><span class="txt">${escapeHtml(texto)}${detalle ? `<small>${escapeHtml(detalle)}</small>` : ""}</span></button>`).join("") +
    (hallados.length > MAX_OPCIONES ? '<div class="hint">Escribe para ver más.</div>' : !hallados.length && !nuevo ? `<div class="hint">${consulta ? "No hay resultados." : op.vacia}</div>` : "") + op.pie;
}
const elegirFila = (i) => { const [v] = eg.filas[i]; eg.dlg.close(); op.elegir(v); };
eg.lista.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-fila]"), ir = ev.target.closest("[data-ir]");
  if (b) elegirFila(Number(b.dataset.fila));
  if (ir) { eg.dlg.close(); cambiarModo(ir.dataset.ir); window.scrollTo({ top: 0 }); }
});
eg.buscar.addEventListener("input", () => { pintarElegir(); eg.lista.scrollTop = 0; });
eg.buscar.addEventListener("keydown", (ev) => {
  if (ev.key !== "Enter") return;
  ev.preventDefault();
  if (eg.buscar.value.trim() && eg.filas.length) elegirFila(0);
});
$("elegirCerrar").addEventListener("click", () => eg.dlg.close());
eg.dlg.addEventListener("click", (ev) => { if (ev.target === eg.dlg) eg.dlg.close(); });

const noEsta = (opciones, v) => !opciones.some(([x]) => normalizar(String(x)) === normalizar(v));

// Hoja de un campo del formulario. «alElegir» se llama además de ponerlo.
function abrirLista(c, titulo, alElegir) {
  const registros = leerRegistros(), propias = leerListas();
  const elegir = (v) => {
    if (c.varios) return v && !separar(ficha.datos[c.c]).includes(v) && poner(c.c, [...separar(ficha.datos[c.c]), v].join(", "));
    poner(c.c, v);
    if (v && alElegir) alElegir(v);
  };
  if (c.lista === "viajes") return abrirViaje(ficha.datos[c.c] ?? "", elegir);
  if (c.lista === "aeropuertos") {
    const usados = opcionesDe("aeropuertos", registros, propias.listas), todos = aeropuertos ? aeropuertos.aeropuertos : {};
    const resto = Object.keys(todos).filter((k) => !usados.includes(k)).sort((x, y) => (todos[y][1] === "ES") - (todos[x][1] === "ES"));
    const opciones = [...usados, ...resto].map((k) => [k, todos[k] ? `${k} · ${todos[k][0]}` : k]);
    return abrirElegir({ titulo: c.et, marcador: "Ciudad o código", valor: ficha.datos[c.c], opciones, porCodigo: true, elegir,
      nuevo: (q) => { const k = q.toUpperCase(); return /^[A-Z]{3}$/.test(k) && !opciones.some(([v]) => v === k) ? [k, `Usar «${k}»`] : null; } });
  }
  const matriculas = c.lista === "matriculas", modelos = (matriculas && propias.coches) || {};
  const opciones = opcionesDe(c.lista, registros, propias.listas).map((v) => [v, v, modelos[v]]);
  abrirElegir({ titulo: titulo || c.et.replace(/ se reparte/, ""), marcador: matriculas ? "Matrícula" : opciones.length ? "Buscar o escribir uno nuevo" : "Escribe uno nuevo",
    valor: c.varios ? "" : ficha.datos[c.c], opciones, elegir, mayusculas: matriculas ? "characters" : "sentences",
    nuevo: (q) => {
      const v = matriculas ? normalizarMatricula(q) : c.varios || c.lista === "personas" ? q.replace(/,/g, " ").trim() : q;       // la coma separa personas
      return v && noEsta(opciones, v) ? [v, `Añadir «${v}»`] : null;
    } });
}

// Viajes ya creados y, al escribir uno que no está, crearlo.
function abrirViaje(valor, elegir) {
  const registros = leerRegistros(), urbanos = leer();
  const opciones = viajesPor(registros, urbanos).map((v) => { const s = sumaViaje(v, registros, urbanos); return [v, v, s.trayectos ? plural(s.trayectos) + (s.km ? ` · ${numeroEs(s.km)} km` : "") : ""]; });
  abrirElegir({ titulo: "Viaje", marcador: opciones.length ? "Buscar o crear un viaje" : "Nombre del viaje", valor, opciones, elegir, ninguno: "Ninguno",
    vacia: "Un viaje junta varios trayectos. Escribe su nombre arriba para crearlo.", nuevo: (q) => (noEsta(opciones, q) ? [q, `Crear «${q}»`] : null) });
}

// Una sola casilla: el precio del billete o uno de los abonos registrados.
function abrirPago({ valor, fecha, precios, elegir }) {
  const abonos = abonosPara(leerRegistros(), fecha);
  const cuando = (a) => (a.vale ? "Hasta el " + diaCorto(a.hasta) : fecha < a.desde ? "Empieza el " + diaCorto(a.desde) : "Caducó el " + diaCorto(a.hasta));
  const ultimos = [...new Set(precios.filter((p) => typeof p === "number" && p > 0).reverse())].slice(0, 4);
  abrirElegir({ titulo: "Pago", marcador: "Precio del billete", valor, elegir, antes: true, teclado: "decimal",
    opciones: [...abonos.map((a) => [a.nombre, a.nombre, cuando(a)]), ...ultimos.map((p) => [p, euros(p), "Billete"]), [0, "Gratis"]],
    nuevo: (q) => { const p = leerPago(q); return typeof p === "number" ? [p, p ? "Billete de " + euros(p) : "Gratis"] : null; },
    pie: abonos.length ? "" : '<div class="hint">Para pagar con un abono, regístralo antes.</div><button type="button" class="row-button" data-ir="Abonos">Registrar un abono</button>' });
}

/* ---------- Guardar ---------- */

function errorFicha(txt) {
  const e = $("errorFicha");
  e.textContent = txt; e.hidden = !txt;
  if (txt) e.scrollIntoView({ block: "center", behavior: "smooth" });
}

fm.form.addEventListener("submit", (ev) => {
  ev.preventDefault();
  errorFicha("");
  const { hoja, id } = ficha, m = MEDIOS[hoja];
  let datos = limpiar(hoja, ficha.datos, calcular(hoja, ficha.datos, aeropuertos));
  const faltan = m.exige.filter((c) => vacio(datos[c])).map((c) => campoDe(hoja, c).et.toLowerCase());
  if (campoDe(hoja, "Fecha") && !datos.Fecha) faltan.unshift("fecha");
  if (faltan.length) return errorFicha("Para guardar falta: " + faltan.join(", ") + ".");
  if (hoja === "A pie" && ["Pasos", "Distancia (km)", "Ciudad", "Pisos subidos"].every((c) => vacio(datos[c]))) return errorFicha("Pon al menos los pasos o la ciudad.");
  if (datos.Desde && datos.Hasta && datos.Hasta < datos.Desde) return errorFicha("La fecha de fin es anterior a la de inicio.");
  const calc = calcular(hoja, datos, aeropuertos), dudas = revisar(hoja, calc);
  if (dudas && !confirm(dudas + " ¿Guardarlo así?")) return;

  const lista = leerRegistros();
  if (ficha.propuestos.Traza && !id && datos.Traza) datos.Traza = siguienteTraza(lista, datos.Traza.split("#")[0]);        // por si ya se usó
  const repetida = datos.Traza && lista.find((r) => r.datos.Traza === datos.Traza && String(r.id) !== String(id));
  if (repetida) return errorFicha(`La traza ${datos.Traza} ya es de otro trayecto, el del ${diaCorto(fechaDe(repetida))}. Ponle otro número.`);
  const nuevoId = id || (hoja === "A pie" ? idPasos(datos.Fecha) : Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  const donde = lista.findIndex((r) => String(r.id) === String(nuevoId));
  if (donde !== -1 && !id) {                      // ese día ya tenía pasos: lo nuevo se añade a lo que había
    datos = { ...lista[donde].datos, ...Object.fromEntries(Object.entries(datos).filter(([, v]) => v !== "")) };
  }
  const registro = { id: nuevoId, hoja, sync: false, version: Date.now(), datos, calc };
  if (donde === -1) lista.push(registro); else lista[donde] = registro;
  escribirRegistros(lista);
  quitarBorrador(ficha);
  const falta = queFalta(hoja, datos);
  if (hoja === "Viajes") aplicarViaje(datos); else asegurarViaje(datos.Viaje);

  ficha = leerBorradores()[hoja] || fichaNueva(hoja);
  pintarFicha();
  detectarSalida();
  pintarMedios();
  render();
  sincronizar();
  avisar((id ? "Corregido" : "Guardado") + (datos.Traza ? " · " + datos.Traza : "") + (falta.length ? " · falta " + falta.slice(0, 2).join(" y ") : calc.km && !m.ficha ? ` · ${textoKm(calc.km)} km` : ""));
  window.scrollTo({ top: 0, behavior: "smooth" });
});

// Un viaje creado al vuelo, desde un trayecto, tiene también su ficha: la hoja Viajes los necesita todos.
function asegurarViaje(nombre) {
  const registros = leerRegistros();
  if (!nombre || registros.some((r) => r.hoja === "Viajes" && r.datos.Viaje === nombre)) return;
  const datos = limpiar("Viajes", { Viaje: nombre });
  escribirRegistros([...registros, { id: Date.now().toString(36) + "v" + Math.random().toString(36).slice(2, 5), hoja: "Viajes", sync: false, version: Date.now(), datos, calc: calcular("Viajes", datos) }]);
}

// Si el viaje se apunta después, se ofrece ponerlo en lo que ya estaba guardado esos días.
function aplicarViaje({ Viaje: nombre, Desde: desde, Hasta: hasta }) {
  if (!desde || !hasta) return;
  const dentro = (f) => f >= desde && f <= hasta;
  const urbanos = leer(), registros = leerRegistros();
  const a = urbanos.filter((t) => !t.viaje && dentro(t.fecha)), b = registros.filter((r) => campoDe(r.hoja, "Viaje") && r.hoja !== "Viajes" && !r.datos.Viaje && dentro(fechaDe(r)));
  const n = a.length + b.length;
  if (!n || !confirm(`Tienes ${n === 1 ? "1 anotación" : n + " anotaciones"} entre esas fechas sin viaje. ¿Ponerles «${nombre}»?`)) return;
  const tocar = (x) => { x.version = Date.now(); if (x.sync !== "no") x.sync = false; };
  a.forEach((t) => { t.viaje = nombre; tocar(t); });
  b.forEach((r) => { r.datos.Viaje = nombre; tocar(r); });
  escribir(urbanos); escribirRegistros(registros);
}

async function editarRegistro(r) {
  if (MEDIOS[r.hoja].husos && !aeropuertos) { try { aeropuertos = await cargarDatos("data/aeropuertos.json"); } catch { /* se avisa al abrir */ } }
  cambiarModo(r.hoja, { hoja: r.hoja, id: r.id, datos: { ...r.datos }, propuestos: {} });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- Por completar ---------- */

// Viajes de los últimos días a los que les falta algo: un billete guardado antes de viajar, por ejemplo.
function pintarCompletar() {
  const hoy = hoyLocal(), limite = new Date(Date.parse(hoy) - 14 * 86400000).toISOString().slice(0, 10);
  const abiertos = leerRegistros().filter((r) => !MEDIOS[r.hoja].ficha && r.datos.Fecha <= hoy && queFalta(r.hoja, r.datos).length && !(ficha && ficha.id === r.id) &&
    (modo === "Urbano" ? r.datos.Fecha === hoy : r.hoja === modo && r.datos.Fecha >= limite)).sort((a, b) => b.datos.Fecha.localeCompare(a.datos.Fecha)).slice(0, 3);
  fm.completar.hidden = !abiertos.length;
  fm.completar.innerHTML = '<p class="cabecera">Por completar</p><div class="group">' + abiertos.map((r) => {
    const t = describir(r, 0), falta = queFalta(r.hoja, r.datos);
    return `<button type="button" class="row-button completar" data-completar="${escapeHtml(r.id)}"><span>${escapeHtml(t.ruta || t.titulo)}</span><small>${r.datos.Fecha === hoy ? "Hoy" : diaCorto(r.datos.Fecha)} · falta ${escapeHtml(falta.slice(0, 3).join(", "))}${falta.length > 3 ? "…" : ""}</small></button>`;
  }).join("") + "</div>";
}
fm.completar.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-completar]");
  if (b) editarRegistro(leerRegistros().find((r) => String(r.id) === b.dataset.completar));
});

/* ---------- Cuentas del coche compartido ---------- */

function pintarCuentas(registros) {
  const caja = $("cuentas"), debe = saldos(registros), coches = cuentasCoches(registros);
  caja.hidden = modo !== "Gastos coche" || (!debe.length && !coches.length);
  if (caja.hidden) return;
  caja.innerHTML = "<h2>Cuentas</h2>" +
    (debe.length ? '<div class="group">' + debe.map(([p, n], i) => `<div class="row"><span>${n > 0 ? `${escapeHtml(p)} te debe` : `Le debes a ${escapeHtml(p)}`}</span><b class="${n > 0 ? "ok" : "warn"}">${euros(Math.abs(n))}</b><button class="ghost" type="button" data-saldar="${i}">Saldar</button></div>`).join("") + "</div>" : "") +
    (coches.length ? '<p class="cabecera">Lo que cuesta cada coche</p><div class="group">' + coches.map((c) => `<div class="row"><span>${escapeHtml(c.matricula)}<small>${c.consumo === null ? "El consumo sale con dos repostajes con cuentakilómetros" : `${numeroEs(c.consumo)} l y ${euros(Math.round(c.cada100 * 100) / 100)} de gasolina cada 100 km`}</small></span><span class="importes"><b>${euros(Math.round(c.total * 100) / 100)}</b><small>${euros(Math.round(c.mia * 100) / 100)} tuyos</small></span></div>`).join("") + "</div>" : "");
}

// Deja preparado el Bizum que pone la cuenta a cero. Lo guarda el usuario.
$("cuentas").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-saldar]");
  if (!b) return;
  const [persona, n] = saldos(leerRegistros())[b.dataset.saldar];
  ficha = { hoja: "Gastos coche", id: "", propuestos: {}, datos: { Fecha: hoyLocal(), Concepto: AJUSTE, "Importe total (€)": String(Math.abs(n)), "¿Quién pagó?": n > 0 ? persona : YO, "¿Entre quiénes?": n > 0 ? YO : persona } };
  guardarBorrador();
  pintarFicha();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

/* ---------- Atajo de los pasos ---------- */

async function copiar(texto, aviso) {
  try { await navigator.clipboard.writeText(texto); avisar(aviso); } catch { avisar("No se ha podido copiar"); }
}

function copiarAtajo() {
  const { url, token } = cfgLeer();
  if (!url || !token) return avisar("Configura antes Google Sheets");
  copiar(textoAtajo(token), "Texto copiado: pégalo en el atajo");
}

/* ---------- Copia de seguridad ---------- */

function descargar(contenido, nombre, tipo) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Sin la URL ni el token de Google: el fichero puede acabar en cualquier sitio.
$("copiaGuardar").addEventListener("click", () => {
  const { listas = {}, km = [], coches = {}, sitios = {} } = leerListas();
  descargar(JSON.stringify({ app: "mis-trayectos", fecha: hoyLocal(), urbanos: leer(), registros: leerRegistros(), listas, km, coches, sitios }), `mis-trayectos-${hoyLocal()}.json`, "application/json");
});
$("copiaRestaurar").addEventListener("click", () => $("copiaFichero").click());
$("copiaFichero").addEventListener("change", async (ev) => {
  const fichero = ev.target.files[0];
  ev.target.value = "";
  if (!fichero) return;
  const copia = leerCopia(await fichero.text());
  if (!copia) return alert("Ese fichero no es una copia de esta app.");
  const antes = leer().length + leerRegistros().length, previas = leerListas();
  escribir(unir(leer(), copia.urbanos));
  escribirRegistros(unir(leerRegistros(), copia.registros));
  const listas = { ...previas.listas };
  Object.entries(copia.listas).forEach(([k, v]) => { listas[k] = [...new Set([...v, ...(listas[k] || [])])]; });
  const km = [...copia.km, ...(previas.km || []).filter((p) => !copia.km.some((q) => q[0] === p[0] && q[1] === p[1] && q[2] === p[2]))];
  // Lo aprendido en este móvil manda sobre lo del fichero.
  localStorage.setItem(LISTAS_KEY, JSON.stringify({ listas, km, coches: { ...previas.coches, ...copia.coches }, sitios: { ...copia.sitios, ...previas.sitios } }));
  const nuevos = leer().length + leerRegistros().length - antes, sitios = Object.values(copia.listas).reduce((s, v) => s + v.length, 0);
  migrar();
  if (ficha) pintarFicha();
  render();
  sincronizar();
  alert(`Hecho: ${nuevos} anotaciones nuevas` + (sitios ? `, ${sitios} nombres en tus listas` : "") + (copia.km.length ? ` y los km de ${copia.km.length} trayectos` : "") + ".");
});

/* ---------- Arranque ---------- */

// Si la app se queda abierta de un día para otro, una ficha sin empezar pasa a hoy.
function actualizarFicha() {
  if (ficha && !ficha.id && !conContenido(ficha) && ficha.hoja !== "A pie" && ficha.datos.Fecha && ficha.datos.Fecha !== hoyLocal()) { ficha = fichaNueva(ficha.hoja); pintarFicha(); }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { actualizarFicha(); detectarSalida(); } });

arrancar();
{
  // Se vuelve a lo que estaba a medias, si es de las últimas horas.
  const [ultimo] = Object.values(leerBorradores()).filter((b) => Date.now() - b.cuando < 24 * 3600000).sort((a, b) => b.cuando - a.cuando);
  cambiarModo(ultimo && MEDIOS[ultimo.hoja] ? ultimo.hoja : "Urbano", ultimo);
}
