"use strict";

// Formularios de coche, tren, autobús, avión, otros, pasos, gastos, viajes y abonos. Se dibujan a partir de la
// definición de medios.js. El urbano tiene su propio formulario en app.js, que carga antes que este fichero.

/* ---------- Almacenamiento ---------- */

const REGISTROS_KEY = "trayectos.medios.v1";
const LISTAS_KEY = "trayectos.listas.v1";        // { listas, km } de un fichero importado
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
  const f = { hoja, id: "", datos: {}, propuestos: {} }, registros = leerRegistros();
  const proponer = (c, v) => { if (v) { f.datos[c] = v; f.propuestos[c] = true; } };
  if (campoDe(hoja, "Fecha")) f.datos.Fecha = hoja === "A pie" ? diaSinPasos(registros, hoyLocal()) : hoyLocal();
  if (campoDe(hoja, "Viaje") && hoja !== "Viajes") proponer("Viaje", viajeDeFecha(registros, f.datos.Fecha));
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
    pintarDetalles();
    $("guardarTxt").textContent = editando ? "Guardar cambios" : "Guardar trayecto";
    if (kmActual !== null) mostrarKmBoton(kmActual, el.kmTexto.textContent.startsWith("≈"));
    else mostrarKmBoton(el.kmManual.value === "" ? null : parseFloat(el.kmManual.value), false);
  } else {
    const a_medias = leerBorradores();
    ficha = f || a_medias[hoja + "#"] || a_medias[hoja] || fichaNueva(hoja);
    pintarFicha();
    if (MEDIOS[hoja].husos) cargarAeropuertos();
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
  if (c.lista) return caja("stack campo", `<span id="e${id}">${escapeHtml(c.et)}</span><button type="button" data-lista="${i}" aria-labelledby="e${id} v${id}" aria-haspopup="dialog"><span id="v${id}"></span></button>`);
  if (c.op) return caja("row", et + `<div class="opciones" role="group" aria-label="${escapeHtml(c.et)}">${c.op.map((v) => `<button type="button" data-op="${i}" data-v="${v}">${v}</button>`).join("")}</div>`);
  if (c.sel) return caja("stack", et + `<select data-c="${i}"><option value="">Sin indicar</option>${c.sel.map((v) => `<option>${v}</option>`).join("")}</select>`, "label");
  if (c.t === "hora") return caja("row", `<label for="${id}">${escapeHtml(c.et)}</label><span class="con-ahora">${c.ahora ? `<button class="ghost" type="button" data-ahora="${i}" aria-label="${escapeHtml(c.et)}: poner la hora de ahora">Ahora</button>` : ""}<input type="time" id="${id}" data-c="${i}"></span>`);
  if (c.t === "fecha") return caja("row", et + `<input type="date" data-c="${i}">`, "label");
  if (c.t === "numero") {
    const fila = caja("row", et + `<span class="unit"><input type="number" data-c="${i}" inputmode="${c.paso ? "decimal" : "numeric"}" min="0" step="any" placeholder="–">${c.unidad ? `<small>${c.unidad}</small>` : ""}</span>`, "label");
    return !c.partes ? fila : fila + `<div class="row"><span>Mi parte</span><div class="opciones" role="group" aria-label="Mi parte">${[["Todo", 1], ["Mitad", 0.5], ["Nada", 0]].map(([t, v]) => `<button type="button" data-parte="${i}" data-v="${v}">${t}</button>`).join("")}</div></div>`;
  }
  return caja(c.largo ? "stack" : "row", et + `<input type="text" data-c="${i}"${c.ph ? ` placeholder="${escapeHtml(c.ph)}"` : ""} spellcheck="false">`, "label");
}

function pintarFicha() {
  const m = MEDIOS[ficha.hoja];
  const grupo = (s, n) => (s.titulo ? `<p class="cabecera">${s.titulo}</p>` : "") + '<div class="group">' +
    (s.crono ? `<div class="crono-info"><span id="viajeInfo"></span><b id="viajeVa" role="timer" aria-live="off"></b><button class="ghost" id="viajeDeshacer" type="button" hidden>Deshacer</button></div>
      <div class="crono dos" role="group" aria-label="Cronómetro"><button type="button" data-viaje="salgo"><span>Salgo</span><b>–</b></button><button type="button" data-viaje="llego"><span>Llego</span><b>–</b></button></div>` : "") +
    s.campos.map((c) => htmlCampo(ficha.hoja, c)).join("") +
    (s.campos.includes("Distancia (km)") ? '<div class="nota" data-nota="km" hidden></div>' : "") +
    (s.calculo || s.crono ? '<div class="nota" data-nota="calculo" role="status" hidden></div>' : "") +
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
    const campo = caja.querySelector("[data-c]");
    if (campo && campo !== document.activeElement && campo.value !== String(v)) campo.value = v;
    caja.querySelectorAll("[data-op]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
    const boton = caja.querySelector("[data-lista]");
    if (boton) {
      boton.classList.toggle("vacio", v === "");
      const a = c.lista === "aeropuertos" && aeropuertos && aeropuertos.aeropuertos[v];
      boton.firstElementChild.textContent = v === "" ? "Elegir o escribir" : a ? `${v} · ${a[0]}` : v;
    }
  });
  fm.form.querySelectorAll("[data-parte]").forEach((b) => {
    const c = m.campos[b.dataset.parte], total = Number(datos[c.partes]), mia = datos[c.c];
    b.disabled = !total;
    b.setAttribute("aria-pressed", String(!!total && !vacio(mia) && Math.abs(Number(mia) - total * Number(b.dataset.v)) < 0.006));
  });
  const fechaPasos = hoja === "A pie" && fm.form.querySelector('input[type="date"]');
  if (fechaPasos) { fechaPasos.disabled = !!ficha.id; fechaPasos.max = hoyLocal(); }

  const nota = por("calculo");
  if (nota) {
    const dudas = revisar(hoja, calc);
    nota.textContent = dudas || [calc.min !== null && horasMin(calc.min), calc.retraso !== null && textoRetraso(calc.retraso), calc.kmh && `${calc.kmh} km/h de media`].filter(Boolean).join(" · ");
    nota.hidden = !nota.textContent;
    nota.classList.toggle("warn", !!dudas);
  }
  const notaKm = por("km");
  if (notaKm) {
    notaKm.textContent = ficha.propuestos["Distancia (km)"] === "contrario" ? "Son los km del trayecto contrario. Cámbialos si no miden lo mismo."
      : ficha.propuestos["Distancia (km)"] ? "Son los km que ya tenías de este trayecto."
      : m.husos && calc.recta ? `Si dejas la distancia vacía cuentan los ${numeroEs(calc.km, 0)} km en línea recta.` : "";
    notaKm.hidden = !notaKm.textContent;
  }
  fm.form.querySelectorAll("[data-plegado]").forEach((d) => {
    const dentro = m.secciones[d.dataset.plegado].dentro.map((c) => campoDe(hoja, c)).filter((c) => !c.c.startsWith("_") && visible(c) && !vacio(datos[c.c]));
    d.querySelector("summary small").textContent = dentro.map((c) => (c.op || c.t === "numero" ? `${c.et.replace(/[¿?]/g, "").toLowerCase()}: ${datos[c.c]}` : c.largo ? "con nota" : datos[c.c])).join(" · ");
  });
  const estado = $("fichaEstado"), a_medias = conContenido(ficha);
  estado.hidden = !ficha.id && !a_medias;
  estado.firstElementChild.textContent = ficha.id ? "Estás corrigiendo uno guardado" : "Sin guardar todavía";
  $("fichaVaciar").textContent = ficha.id ? "Cancelar" : "Vaciar";
  mostrarKmBoton(m.ficha || calc.km === null ? null : calc.km, calc.recta);
  pintarViaje();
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
  if (nombre === m.de || nombre === m.a) proponerKm();
  if (nombre === "Distancia (km)" && vacio(valor)) proponerKm();
  if (nombre === "Fecha" && campoDe(hoja, "Viaje") && (vacio(datos.Viaje) || propuestos.Viaje)) {
    datos.Viaje = viajeDeFecha(leerRegistros(), valor);
    propuestos.Viaje = true;
  }
  if (nombre.startsWith("_cuenta")) {
    const km = Number(datos._cuentaLlegada) - Number(datos._cuentaSalida);
    if (!vacio(datos._cuentaSalida) && !vacio(datos._cuentaLlegada) && km > 0) {
      datos["Distancia (km)"] = String(Math.round(km * 10) / 10);
      datos["¿Km estimados?"] = "No";
      delete propuestos["Distancia (km)"]; delete propuestos["¿Km estimados?"];
    }
  }
  guardarBorrador();
  refrescar();
}

function proponerKm() {
  const { hoja, datos, propuestos } = ficha, m = MEDIOS[hoja];
  if (m.husos || !(vacio(datos["Distancia (km)"]) || propuestos["Distancia (km)"])) return;
  const k = kmConocidos(leerRegistros(), leerListas().km, hoja, datos[m.de], datos[m.a]);
  ["Distancia (km)", "¿Km estimados?"].forEach((c) => { datos[c] = ""; delete propuestos[c]; });
  if (!k) return;
  datos["Distancia (km)"] = String(k.km); propuestos["Distancia (km)"] = k.contrario ? "contrario" : true;
  if (k.ojo) { datos["¿Km estimados?"] = k.ojo; propuestos["¿Km estimados?"] = true; }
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
  if (d.lista) return abrirElegir(campoN(d.lista));
  if (d.op) return poner(campoN(d.op).c, b.getAttribute("aria-pressed") === "true" ? "" : d.v);
  if (d.parte) return poner(campoN(d.parte).c, String(Math.round(Number(datos[campoN(d.parte).partes]) * d.v * 100) / 100));
  if (d.ahora) {
    const c = campoN(d.ahora);
    return poner(c.c, horaEn(Date.now(), m.husos ? husoDe(aeropuertos, datos[m[c.ahora]]) : ""));
  }
  if (d.otravez) {
    const r = fm.repetir[d.otravez];
    Object.entries(r.datos).forEach(([c, v]) => { if (vacio(datos[c]) || c === m.de || c === m.a) datos[c] = String(v); });
    proponerKm();
    guardarBorrador();
    return refrescar();
  }
  if (d.viaje === "salgo") { datos._salgo = Date.now(); return poner("Hora de salida", horaEn(datos._salgo)); }
  if (d.viaje === "llego") { datos._llego = Date.now(); return poner("Duración (min)", String(minutosEntre("", datos["Hora de salida"], horaEn(datos._llego)) ?? "")); }
  if (b.id === "viajeDeshacer") {
    if (datos._llego) { delete datos._llego; return poner("Duración (min)", ""); }
    delete datos._salgo;
    return poner("Hora de salida", "");
  }
  if (b.id === "fichaVaciar") { cerrarFicha(); return pintarMedios(); }
  if (b.id === "copiarAtajo") return copiarAtajo();
});

// Descarta lo que hay en pantalla. Si se corregía uno guardado, vuelve lo que estuviera a medias.
function cerrarFicha() {
  quitarBorrador(ficha);
  ficha = leerBorradores()[ficha.hoja] || fichaNueva(ficha.hoja);
  pintarFicha();
}

/* ---------- Cronómetro del coche ---------- */

function pintarViaje() {
  const info = $("viajeInfo");
  if (!info || !ficha) return;
  const { _salgo: salgo, _llego: llego } = ficha.datos;
  const botones = fm.form.querySelectorAll("[data-viaje]");
  const s = salgo && !llego ? Math.max(0, Math.floor((Date.now() - salgo) / 1000)) : 0;
  info.textContent = llego ? "Duración rellenada" : salgo ? "De camino" : "Marca la salida y la llegada";
  $("viajeVa").textContent = salgo && !llego ? [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n, i) => (i ? String(n).padStart(2, "0") : n)).join(":") : "";
  $("viajeDeshacer").hidden = !salgo;
  botones[0].disabled = !!salgo; botones[1].disabled = !salgo || !!llego;
  botones[0].classList.toggle("siguiente", !salgo); botones[1].classList.toggle("siguiente", !!salgo && !llego);
  botones[0].querySelector("b").textContent = salgo ? horaEn(salgo) : "–";
  botones[1].querySelector("b").textContent = llego ? horaEn(llego) : "–";
}
setInterval(() => { if (!document.hidden && ficha && ficha.datos._salgo && !ficha.datos._llego) pintarViaje(); }, 1000);

/* ---------- Hoja para elegir o escribir ---------- */

const eg = { dlg: $("elegir"), titulo: $("elegirTitulo"), buscar: $("elegirBuscar"), lista: $("elegirLista"), campo: null, opciones: [] };
const MAX_OPCIONES = 60;

function abrirElegir(c) {
  eg.campo = c;
  const registros = leerRegistros();
  if (c.lista === "aeropuertos") {
    const usados = opcionesDe("aeropuertos", registros, leerListas().listas, []), todos = aeropuertos ? aeropuertos.aeropuertos : {};
    const resto = Object.keys(todos).filter((k) => !usados.includes(k)).sort((x, y) => (todos[y][1] === "ES") - (todos[x][1] === "ES"));
    eg.opciones = [...usados, ...resto].map((k) => [k, todos[k] ? `${k} · ${todos[k][0]}` : k]);
  } else eg.opciones = opcionesDe(c.lista, registros, leerListas().listas, leer()).map((v) => [v, v]);
  eg.titulo.textContent = c.et;
  eg.buscar.value = "";
  eg.buscar.placeholder = c.lista === "aeropuertos" ? "Ciudad o código" : eg.opciones.length ? "Buscar o escribir uno nuevo" : "Escribe uno nuevo";
  eg.buscar.setAttribute("aria-label", eg.buscar.placeholder);
  pintarElegir();
  eg.dlg.showModal();
  eg.lista.scrollTop = 0;
  if (eg.opciones.length) eg.titulo.focus({ preventScroll: true }); else eg.buscar.focus();
}

function pintarElegir() {
  const consulta = eg.buscar.value.trim(), actual = ficha.datos[eg.campo.c] ?? "";
  const textos = eg.opciones.map(([, t]) => t), hallados = buscar(textos, consulta, eg.campo.lista === "aeropuertos");
  // Entre casi 8.000 aeropuertos, primero los que tienen una palabra que empieza así.
  if (consulta) {
    const orden = (i) => ((" " + normalizar(textos[i]).replace(/[(·]/g, " ")).includes(" " + normalizar(consulta)) ? 0 : 1);
    hallados.sort((x, y) => orden(x) - orden(y));
  }
  const fila = (v, texto, clase) => `<button type="button" class="opcion${clase || ""}" data-valor="${escapeHtml(v)}"${v === actual && v ? ' aria-current="true"' : ""}><span class="txt">${escapeHtml(texto)}</span></button>`;
  const codigo = consulta.toUpperCase();
  let nuevo = "";
  if (eg.campo.lista === "aeropuertos") { if (/^[A-Z]{3}$/.test(codigo) && !eg.opciones.some(([v]) => v === codigo)) nuevo = fila(codigo, `Usar «${codigo}»`, " nueva"); }
  else if (consulta && !eg.opciones.some(([v]) => normalizar(v) === normalizar(consulta))) nuevo = fila(consulta, `Añadir «${consulta}»`, " nueva");
  eg.lista.innerHTML = (actual && !consulta ? fila("", "Dejar sin indicar") : "") + hallados.slice(0, MAX_OPCIONES).map((i) => fila(...eg.opciones[i])).join("") + nuevo +
    (hallados.length > MAX_OPCIONES ? '<div class="hint">Escribe para ver más.</div>' : !hallados.length && !nuevo ? `<div class="hint">${consulta ? "No hay resultados." : "Aún no hay ninguno. Escríbelo arriba y quedará en la lista."}</div>` : "");
}
const elegirValor = (v) => { eg.dlg.close(); poner(eg.campo.c, v); };
eg.lista.addEventListener("click", (ev) => { const b = ev.target.closest("[data-valor]"); if (b) elegirValor(b.dataset.valor); });
eg.buscar.addEventListener("input", () => { pintarElegir(); eg.lista.scrollTop = 0; });
eg.buscar.addEventListener("keydown", (ev) => {
  if (ev.key !== "Enter") return;
  ev.preventDefault();
  const primero = eg.buscar.value.trim() && eg.lista.querySelector("[data-valor]");
  if (primero) elegirValor(primero.dataset.valor);
});
$("elegirCerrar").addEventListener("click", () => eg.dlg.close());
eg.dlg.addEventListener("click", (ev) => { if (ev.target === eg.dlg) eg.dlg.close(); });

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
  if (hoja === "Viajes") aplicarViaje(datos);

  ficha = leerBorradores()[hoja] || fichaNueva(hoja);
  pintarFicha();
  pintarMedios();
  render();
  sincronizar();
  avisar((id ? "Corregido" : "Guardado") + (falta.length ? " · falta " + falta.slice(0, 2).join(" y ") : calc.km && !m.ficha ? ` · ${textoKm(calc.km)} km` : ""));
  window.scrollTo({ top: 0, behavior: "smooth" });
});

// Si el viaje se apunta después, se ofrece ponerlo en lo que ya estaba guardado esos días.
function aplicarViaje({ Viaje: nombre, Desde: desde, Hasta: hasta }) {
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

/* ---------- Atajo de los pasos ---------- */

async function copiarAtajo() {
  const { url, token } = cfgLeer();
  if (!url || !token) return avisar("Configura antes Google Sheets");
  try { await navigator.clipboard.writeText(textoAtajo(token)); avisar("Texto copiado: pégalo en el atajo"); }
  catch { avisar("No se ha podido copiar"); }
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
  const { listas = {}, km = [] } = leerListas();
  descargar(JSON.stringify({ app: "mis-trayectos", fecha: hoyLocal(), urbanos: leer(), registros: leerRegistros(), listas, km }), `mis-trayectos-${hoyLocal()}.json`, "application/json");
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
  localStorage.setItem(LISTAS_KEY, JSON.stringify({ listas, km }));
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
document.addEventListener("visibilitychange", () => { if (!document.hidden) actualizarFicha(); });

arrancar();
{
  // Se vuelve a lo que estaba a medias, si es de las últimas horas.
  const [ultimo] = Object.values(leerBorradores()).filter((b) => Date.now() - b.cuando < 24 * 3600000).sort((a, b) => b.cuando - a.cuando);
  cambiarModo(ultimo && MEDIOS[ultimo.hoja] ? ultimo.hoja : "Urbano", ultimo);
}
