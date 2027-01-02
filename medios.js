"use strict";

// Los medios que no son urbanos (coche, tren, autobús, avión...) y las fichas (viajes, abonos, gastos y pasos).
// Aquí está lo que no toca la pantalla: qué campos tiene cada uno y sus cálculos. formularios.js lo dibuja y los
// tests (tests/medios.test.js) lo cargan con require.
//
// Un registro es { id, hoja, sync, version, datos, calc }. «datos» usa como claves los nombres de las columnas de
// la plantilla. "" es «no se sabe».

/* ---------- Listas ---------- */

const YO = "Yo";                 // así se llama el dueño de la app entre las personas
const AJUSTE = "Bizum";          // concepto de los pagos entre personas: salda cuentas, pero no es un gasto
const CAUSAS = ["Avería", "Tráfico", "Obras", "Meteorología", "Salió tarde", "Cruce con otro tren", "Huelga", "No lo sé"];
const SI_NO = ["Sí", "No"];

// Lo que se propone de partida. Tus matrículas, personas y sitios no están aquí porque este código es público:
// la app los aprende de lo que vas guardando, o de un fichero con tus listas (Copia de seguridad → Restaurar).
const LISTAS_BASE = {
  companiasTren: ["Renfe", "Iryo", "Ouigo"],
  servicios: ["AVLO", "AVE", "Alvia", "Iryo", "Ouigo", "Media Distancia", "Intercity", "Regional", "Nocturno"],
  estaciones: ["Cádiz", "Cádiz - Estadio", "Jerez de la Frontera", "Sevilla Santa Justa", "Sevilla San Bernardo", "Córdoba", "Madrid Atocha",
    "Madrid Chamartín", "Barcelona Sants", "Valencia Joaquín Sorolla", "Alicante", "Málaga María Zambrano", "Granada"],
  companiasBus: ["ALSA", "Socibus", "Avanza", "Comes", "FlixBus"],
  ciudadesBus: ["Cádiz", "Sevilla (Plaza de Armas)", "Sevilla (Prado San Sebastián)", "Madrid", "Granada", "Córdoba", "Málaga", "Valencia", "Alicante", "Barcelona"],
  aerolineas: ["Ryanair", "Vueling", "Iberia", "Air Europa", "Wizz Air", "Finnair", "Norwegian", "easyJet", "Binter", "Volotea"],
  personas: [YO],
  aeropuertos: [], matriculas: [], lugares: [], ciudades: [], viajes: [], abonos: [], paises: [],
};

/* ---------- Campos ---------- */

// c: columna de la hoja · t: tipo de dato · et: etiqueta en la app
// op: botones · sel: desplegable · lista: elegir o escribir uno nuevo · rapidas: los más usados, como botones · varios: se
// pueden elegir varios · aqui: se puede poner por la ubicación · si: cuándo se muestra · ahora: botón «Ahora»
// El tipo «pago» es una sola casilla: un número es el precio del billete y un texto, el nombre de un abono.
const campo = (c, t, et, mas) => ({ c, t, et, ...mas });
const haRetrasado = (c) => (d, x) => x.retraso > 0 || !vacio(d[c]);
const noEsAjuste = (d) => d.Concepto !== AJUSTE;

const C = {
  fecha: campo("Fecha", "fecha", "Fecha"),
  matricula: campo("Matrícula", "texto", "Matrícula", { lista: "matriculas", rapidas: 5, otra: "Otra" }),
  traza: campo("Traza", "texto", "Traza OsmAnd", { traza: true }),
  km: campo("Distancia (km)", "numero", "Distancia", { unidad: "km", paso: "0.1" }),
  pago: campo("Pago", "pago", "Pago"),
  compra: campo("Fecha de compra", "fecha", "Comprado el", { si: (d) => Number(d.Pago) > 0 || !vacio(d["Fecha de compra"]) }),
  causa: campo("Causa del retraso", "texto", "Causa del retraso", { sel: CAUSAS, si: haRetrasado("Causa del retraso") }),
  elegido: campo("¿Asiento elegido?", "texto", "¿Asiento elegido?", { op: SI_NO }),
  viaje: campo("Viaje", "texto", "Viaje", { lista: "viajes" }),
  obs: campo("Observaciones", "texto", "Observaciones", { largo: true }),
};

// Cada medio: «campos» va en el orden de las columnas de la plantilla y «secciones», en el orden de la pantalla.
// falta: [columna, cómo se dice] de lo imprescindible, igual que la columna «Falta» de la plantilla.
// exige: sin esto no se guarda. de/a: origen y destino. sale/llega: horas de las que sale la duración.
// codigo: con qué empieza el nombre de la traza («1234», «TREN»…); null si aún no se puede saber.
const MEDIOS = {
  "Coche": {
    nombre: "Coche", icono: "coche", que: "trayecto", de: "Punto de salida", a: "Punto de llegada", kmh: 140,
    codigo: (d) => prefijoMatricula(d["Matrícula"]),
    campos: [
      C.fecha, C.matricula, C.traza,
      campo("Conductor", "texto", "¿Quién conduce?", { lista: "personas", rapidas: 5, otra: "Otra persona" }),
      campo("Nº de personas", "numero", "Personas, contándote", {}),
      campo("Punto de salida", "texto", "Salida", { lista: "lugares", aqui: true }),
      campo("Punto de llegada", "texto", "Llegada", { lista: "lugares", aqui: true }),
      C.km,
      campo("Duración (min)", "numero", "Duración", { unidad: "min" }),
      C.viaje,
    ],
    secciones: [
      { campos: ["Matrícula", "Traza"] },
      { campos: ["Fecha", "Punto de salida", "Punto de llegada", "Distancia (km)", "Duración (min)"], calculo: true,
        nota: "Si grabas la traza, deja vacíos los km y la duración: saldrán de ella." },
      { campos: ["Conductor", "Nº de personas", "Viaje"] },
    ],
    exige: ["Matrícula"],
    falta: [["Conductor", "conductor"], ["Punto de salida", "salida"], ["Punto de llegada", "llegada"], ["Distancia (km)", "km"], ["Duración (min)", "duración"]],
    repite: ["Matrícula", "Conductor", "Nº de personas"],
  },

  "Tren": {
    nombre: "Tren", icono: "tren", que: "trayecto", nota: "Media y larga distancia. Las Cercanías van en Urbano.",
    de: "Salida", a: "Llegada", sale: "Salida real", llega: "Llegada real", prevista: "Llegada prevista", kmh: 320, codigo: () => "TREN",
    campos: [
      C.fecha,
      campo("Compañía", "texto", "Compañía", { lista: "companiasTren" }),
      campo("Servicio", "texto", "Servicio", { lista: "servicios" }),
      campo("Nº Tren", "texto", "Nº de tren", {}),
      campo("Clase", "texto", "Clase", {}),
      campo("Nº de Vagón", "texto", "Vagón", {}),
      campo("Nº de Asiento", "texto", "Asiento", {}),
      C.elegido,
      campo("Salida", "texto", "Salida", { lista: "estaciones" }),
      campo("Salida prevista", "hora", "Salida prevista"),
      campo("Salida real", "hora", "Salida real", { ahora: true }),
      campo("Llegada", "texto", "Llegada", { lista: "estaciones" }),
      campo("Llegada prevista", "hora", "Llegada prevista"),
      campo("Llegada real", "hora", "Llegada real", { ahora: true }),
      C.km, C.traza, C.pago, C.compra, C.causa,
      campo("Indemnización (€)", "numero", "Indemnización", { unidad: "€", paso: "0.01", si: haRetrasado("Indemnización (€)") }),
      C.viaje, C.obs,
    ],
    secciones: [
      { campos: ["Fecha", "Compañía", "Servicio", "Salida", "Llegada", "Distancia (km)", "Traza"] },
      { titulo: "Horario", campos: ["Salida prevista", "Salida real", "Llegada prevista", "Llegada real", "Causa del retraso", "Indemnización (€)"], calculo: true },
      { campos: ["Pago", "Fecha de compra", "Viaje"], plegado: "Más datos", dentro: ["Nº Tren", "Clase", "Nº de Vagón", "Nº de Asiento", "¿Asiento elegido?", "Observaciones"] },
    ],
    exige: ["Salida", "Llegada"],
    falta: [["Compañía", "compañía"], ["Servicio", "servicio"], ["Salida real", "hora de salida"], ["Llegada prevista", "llegada prevista"],
      ["Llegada real", "llegada real"], ["Distancia (km)", "km"], ["Pago", "pago"]],
    repite: ["Compañía", "Servicio"],
  },

  "Autobús": {
    nombre: "Autobús", icono: "autobus", que: "trayecto", nota: "Entre ciudades. Los urbanos y los del Consorcio van en Urbano.",
    de: "Ciudad de salida", a: "Ciudad de llegada", sale: "Salida real", llega: "Llegada real", prevista: "Llegada prevista", kmh: 110, codigo: () => "BUS",
    campos: [
      C.fecha,
      campo("Compañía", "texto", "Compañía", { lista: "companiasBus" }),
      campo("Ciudad de salida", "texto", "Salida", { lista: "ciudadesBus" }),
      campo("Salida prevista", "hora", "Salida prevista"),
      campo("Salida real", "hora", "Salida real", { ahora: true }),
      campo("Ciudad de llegada", "texto", "Llegada", { lista: "ciudadesBus" }),
      campo("Llegada prevista", "hora", "Llegada prevista"),
      campo("Llegada real", "hora", "Llegada real", { ahora: true }),
      C.km, C.traza, C.pago, C.compra, C.causa,
      campo("Nº de Asiento", "texto", "Asiento", {}),
      C.viaje, C.obs,
    ],
    secciones: [
      { campos: ["Fecha", "Compañía", "Ciudad de salida", "Ciudad de llegada", "Distancia (km)", "Traza"] },
      { titulo: "Horario", campos: ["Salida prevista", "Salida real", "Llegada prevista", "Llegada real", "Causa del retraso"], calculo: true },
      { campos: ["Pago", "Fecha de compra", "Viaje"], plegado: "Más datos", dentro: ["Nº de Asiento", "Observaciones"] },
    ],
    exige: ["Ciudad de salida", "Ciudad de llegada"],
    falta: [["Compañía", "compañía"], ["Salida real", "hora de salida"], ["Llegada prevista", "llegada prevista"], ["Llegada real", "llegada real"],
      ["Distancia (km)", "km"], ["Pago", "pago"]],
    repite: ["Compañía"],
  },

  "Avión": {
    nombre: "Avión", icono: "avion", que: "vuelo", husos: true,
    de: "Aeropuerto de salida", a: "Aeropuerto de llegada", sale: "Hora de pushback", llega: "Hora de parking", prevista: "Llegada programada", kmh: 1000,
    campos: [
      C.fecha,
      campo("Aerolínea", "texto", "Aerolínea", { lista: "aerolineas" }),
      campo("Nº de Vuelo", "texto", "Nº de vuelo", { ph: "FR 1234" }),
      campo("Modelo", "texto", "Modelo", {}),
      campo("Matrícula", "texto", "Matrícula", {}),
      campo("Aeropuerto de salida", "texto", "Salida", { lista: "aeropuertos" }),
      campo("Salida programada", "hora", "Salida programada"),
      campo("Aeropuerto de llegada", "texto", "Llegada", { lista: "aeropuertos" }),
      campo("Llegada programada", "hora", "Llegada programada"),
      campo("Nº de Asiento", "texto", "Asiento", { ph: "8A" }),
      C.elegido,
      campo("Clase", "texto", "Clase", {}),
      campo("Precio del billete (€)", "numero", "Precio del billete", { unidad: "€", paso: "0.01" }),
      campo("¿Maleta incluida?", "texto", "¿Maleta incluida?", { op: SI_NO }),
      campo("Precio de la maleta (€)", "numero", "Maleta extra", { unidad: "€", paso: "0.01", si: (d) => d["¿Maleta incluida?"] === "No" }),
      campo("Fecha de compra", "fecha", "Comprado el"),
      campo("Llegué al aeropuerto", "hora", "Aeropuerto", { ahora: "de" }),
      campo("Terminal", "texto", "Terminal", {}),
      campo("Puerta de embarque", "texto", "Puerta", {}),
      campo("Hora de pushback", "hora", "Pushback", { ahora: "de" }),
      campo("Hora de despegue", "hora", "Despegue", { ahora: "de" }),
      campo("Pista de despegue", "texto", "Pista de despegue", {}),
      campo("Hora de aterrizaje", "hora", "Aterrizaje", { ahora: "a" }),
      campo("Pista de aterrizaje", "texto", "Pista de aterrizaje", {}),
      campo("Hora de parking", "hora", "Parking", { ahora: "a" }),
      campo("Distancia (km)", "numero", "Distancia volada", { unidad: "km", paso: "0.1" }),
      campo("¿Comida?", "texto", "¿Comida?", { op: SI_NO }),
      campo("Turbulencias", "texto", "Turbulencias", { sel: ["No", "Leves", "Moderadas", "Fuertes"] }),
      C.causa, C.viaje, C.obs,
    ],
    secciones: [
      { campos: ["Fecha", "Aerolínea", "Nº de Vuelo", "Aeropuerto de salida", "Aeropuerto de llegada", "Salida programada", "Llegada programada"] },
      { titulo: "El día del vuelo", campos: ["Llegué al aeropuerto", "Hora de pushback", "Hora de despegue", "Hora de aterrizaje", "Hora de parking", "Causa del retraso"], calculo: true,
        nota: "Todo en hora local de cada aeropuerto. «Ahora» ya lo tiene en cuenta, aunque el iPhone siga con la hora de salida." },
      { campos: ["Precio del billete (€)", "¿Maleta incluida?", "Precio de la maleta (€)", "Fecha de compra"] },
      { campos: ["Nº de Asiento", "¿Asiento elegido?", "Viaje"], plegado: "Más datos", dentro: ["Distancia (km)", "Terminal", "Puerta de embarque", "Pista de despegue", "Pista de aterrizaje",
        "Modelo", "Matrícula", "Clase", "¿Comida?", "Turbulencias", "Observaciones"] },
    ],
    exige: ["Aeropuerto de salida", "Aeropuerto de llegada"],
    falta: [["Aerolínea", "aerolínea"], ["Nº de Vuelo", "vuelo"], ["Llegada programada", "llegada programada"], ["Nº de Asiento", "asiento"], ["Hora de pushback", "pushback"],
      ["Hora de despegue", "despegue"], ["Hora de aterrizaje", "aterrizaje"], ["Hora de parking", "parking"], ["Precio del billete (€)", "precio"]],
    repite: ["Aerolínea"],
  },

  "Otros": {
    nombre: "Otros", icono: "otros", que: "trayecto", nota: "Barco, taxi, moto, bici, patinete…",
    de: "Origen", a: "Destino", sale: "Hora de salida", llega: "Hora de llegada", prevista: "Llegada prevista", kmh: 130,
    codigo: (d) => ({ "Barco": "BARCO", "Taxi o VTC": "TAXI", "Moto": "MOTO", "Bici": "BICI", "Patinete": "PATINETE", "Otro": "OTRO" }[d.Medio] || null),
    campos: [
      C.fecha,
      campo("Medio", "texto", "Medio", { sel: ["Barco", "Taxi o VTC", "Moto", "Bici", "Patinete", "Otro"] }),
      C.traza,
      campo("Compañía", "texto", "Compañía", {}),
      campo("Origen", "texto", "Origen", { lista: "lugares", aqui: true }),
      campo("Destino", "texto", "Destino", { lista: "lugares", aqui: true }),
      campo("Hora de salida", "hora", "Hora de salida", { ahora: true }),
      campo("Llegada prevista", "hora", "Llegada prevista"),
      campo("Hora de llegada", "hora", "Hora de llegada", { ahora: true }),
      C.km, C.pago, C.viaje, C.obs,
    ],
    secciones: [
      { campos: ["Medio", "Traza"] },
      { campos: ["Fecha", "Origen", "Destino", "Distancia (km)"] },
      { titulo: "Horario", campos: ["Hora de salida", "Hora de llegada", "Llegada prevista"], calculo: true },
      { campos: ["Pago", "Viaje"], plegado: "Más datos", dentro: ["Compañía", "Observaciones"] },
    ],
    exige: ["Medio"],
    falta: [["Origen", "origen"], ["Destino", "destino"], ["Hora de salida", "hora de salida"], ["Hora de llegada", "hora de llegada"], ["Distancia (km)", "km"], ["Pago", "pago"]],
    repite: ["Medio", "Compañía"],
  },

  "A pie": {
    nombre: "Pasos", icono: "pasos", que: "día", ficha: true, nota: "Una fila por día, con lo que marca la app Salud.",
    campos: [
      C.fecha,
      campo("Pasos", "numero", "Pasos", {}),
      campo("Distancia (km)", "numero", "Distancia a pie", { unidad: "km", paso: "0.01" }),
      campo("Ciudad", "texto", "Ciudad donde duermes", { lista: "ciudades" }),
      campo("Pisos subidos", "numero", "Pisos subidos", {}),
      C.obs,
    ],
    secciones: [{ campos: ["Fecha", "Pasos", "Distancia (km)", "Pisos subidos", "Ciudad", "Observaciones"] }],
    exige: [], falta: [], repite: [],
  },

  "Gastos coche": {
    nombre: "Gasto coche", icono: "gastos", que: "gasto", ficha: true, nota: "Gasolina, peajes, parking y las cuentas con quien compartes coche.",
    campos: [
      C.fecha,
      { ...C.matricula, si: noEsAjuste },
      campo("Concepto", "texto", "Concepto", { sel: ["Gasolina", "Peaje", "Parking", "Lavado", "Taller", "ITV", "Seguro", "Multa", "Otro", AJUSTE] }),
      campo("Importe total (€)", "numero", "Importe", { unidad: "€", paso: "0.01" }),
      campo("¿Quién pagó?", "texto", "¿Quién pagó?", { lista: "personas", rapidas: 6, otra: "Otra persona" }),
      campo("¿Entre quiénes?", "texto", "¿Entre quiénes se reparte?", { etAjuste: "¿A quién?", lista: "personas", rapidas: 6, otra: "Otra persona", varios: true }),
      campo("Litros", "numero", "Litros", { unidad: "l", paso: "0.01", si: (d) => d.Concepto === "Gasolina" }),
      campo("Cuentakilómetros", "numero", "Cuentakilómetros", { unidad: "km", si: (d) => d.Concepto === "Gasolina" }),
      { ...C.viaje, si: noEsAjuste }, C.obs,
    ],
    secciones: [
      { campos: ["Concepto", "Matrícula", "Importe total (€)", "Litros", "Cuentakilómetros", "Fecha"] },
      { campos: ["¿Quién pagó?", "¿Entre quiénes?"], reparto: true },
      { campos: ["Viaje", "Observaciones"] },
    ],
    exige: ["Concepto", "Importe total (€)", "¿Quién pagó?", "¿Entre quiénes?"],
    falta: [["Matrícula", "matrícula"]], repite: [],
  },

  "Viajes": {
    nombre: "Viajes", icono: "viajes", que: "viaje", ficha: true,
    nota: "Agrupa los trayectos de una escapada. Si pones las fechas, la app lo elige sola esos días.",
    campos: [
      campo("Viaje", "texto", "Nombre del viaje", { ph: "Ej. Laponia", largo: true }),
      campo("Desde", "fecha", "Desde"), campo("Hasta", "fecha", "Hasta"),
      campo("Destino", "texto", "Destino", {}), campo("País", "texto", "País", { lista: "paises" }),
      campo("Con quién", "texto", "¿Con quién?", { largo: true }), C.obs,
    ],
    secciones: [{ campos: ["Viaje", "Desde", "Hasta"] }, { campos: ["Destino", "País", "Con quién", "Observaciones"] }],
    exige: ["Viaje"], falta: [], repite: [],
  },

  "Abonos": {
    nombre: "Abonos", icono: "abonos", que: "abono", ficha: true, nota: "Una ficha por periodo. Si lo renuevas, repite el mismo nombre. Luego se elige en Pago.",
    campos: [
      campo("Abono", "texto", "Abono", { lista: "abonos" }),
      campo("Desde", "fecha", "Desde"), campo("Hasta", "fecha", "Hasta"),
      campo("Precio (€)", "numero", "Precio", { unidad: "€", paso: "0.01" }), C.obs,
    ],
    secciones: [{ campos: ["Abono", "Desde", "Hasta", "Precio (€)", "Observaciones"] }],
    exige: ["Abono", "Desde", "Hasta"], falta: [["Precio (€)", "precio"]], repite: [],
  },
};

const ICONO_MEDIO = (nombre) => `icons/transport/${nombre}.svg`;
const TRAYECTOS = Object.keys(MEDIOS).filter((h) => !MEDIOS[h].ficha);      // los que suman km
const campoDe = (hoja, c) => MEDIOS[hoja].campos.find((x) => x.c === c);
const fechaDe = (r) => r.datos.Fecha || r.datos.Desde || "";
const vacio = (v) => v === undefined || v === null || v === "";

/* ---------- Horas ---------- */

// Minutos que lleva de adelanto un huso sobre la hora universal en ese momento.
function desfase(fecha, hora, huso) {
  const local = Date.parse(`${fecha}T${hora}:00Z`);
  const partes = (ms) => {
    const p = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: huso, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  };
  const primero = partes(local) - local;
  return (partes(local - primero) - (local - primero)) / 60000;      // se afina por si ese día cambia la hora
}

// Minutos de una hora a otra. Sin husos, las dos son de la misma zona. Si la segunda es menor, es del día siguiente.
function minutosEntre(fecha, desde, hasta, husoDesde, husoHasta) {
  if (!desde || !hasta) return null;
  const min = (h) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
  const huso = husoDesde && husoHasta && fecha ? desfase(fecha, hasta, husoHasta) - desfase(fecha, desde, husoDesde) : 0;
  return (((min(hasta) - min(desde) - huso) % 1440) + 1440) % 1440;
}

// Minutos de retraso; en negativo, llegó antes. Entre -12 y +12 horas.
function minutosRetraso(prevista, real) {
  const m = minutosEntre("", prevista, real);
  return m === null ? null : m > 720 ? m - 1440 : m;
}

// Hora («08:42») de un momento en un huso; sin huso, la del dispositivo.
function horaEn(ms, huso) {
  return new Intl.DateTimeFormat("es-ES", { timeZone: huso || undefined, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
}

/* ---------- Aeropuertos ---------- */

// «aer» es data/aeropuertos.json, o null si no se ha cargado.
const aeropuerto = (aer, codigo) => (aer && aer.aeropuertos[codigo]) || null;
const husoDe = (aer, codigo) => { const a = aeropuerto(aer, codigo); return a ? aer.husos[a[2]] : ""; };

function lineaRecta(aer, x, y) {
  const a = aeropuerto(aer, x), b = aeropuerto(aer, y);
  if (!a || !b) return null;
  const r = Math.PI / 180;
  const h = Math.sin(((b[3] - a[3]) * r) / 2) ** 2 + Math.cos(a[3] * r) * Math.cos(b[3] * r) * Math.sin(((b[4] - a[4]) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/* ---------- Lo que se calcula de cada registro ---------- */

// { min, retraso, km, recta, kmh }. null en lo que no se puede saber.
function calcular(hoja, d, aer) {
  const m = MEDIOS[hoja], r = { min: null, retraso: null, km: null, recta: false, kmh: null };
  if (m.ficha) return r;
  if (m.sale) {
    const husos = m.husos ? [husoDe(aer, d[m.de]), husoDe(aer, d[m.a])] : [];
    // Un vuelo entre husos desconocidos daría una duración falsa: mejor ninguna.
    if (!m.husos || (husos[0] && husos[1])) r.min = minutosEntre(d.Fecha, d[m.sale], d[m.llega], ...husos);
    r.retraso = minutosRetraso(d[m.prevista], d[m.llega]);
  } else if (!vacio(d["Duración (min)"])) r.min = Number(d["Duración (min)"]);
  if (!vacio(d["Distancia (km)"])) r.km = Number(d["Distancia (km)"]);
  else if (m.husos) { r.km = lineaRecta(aer, d[m.de], d[m.a]); r.recta = r.km !== null; }
  if (r.km !== null) r.km = Math.round(r.km * 10) / 10;
  if (r.km && r.min > 0) r.kmh = Math.round((r.km / r.min) * 60);
  return r;
}

// Lo imprescindible que queda por rellenar, como en la columna «Falta» de la plantilla. Lo que no toca no falta, y en
// coche los km y la duración salen de la traza.
function queFalta(hoja, d) {
  const deLaTraza = (c) => hoja === "Coche" && !vacio(d.Traza) && (c === "Distancia (km)" || c === "Duración (min)");
  return MEDIOS[hoja].falta.filter(([c]) => { const { si } = campoDe(hoja, c); return vacio(d[c]) && !deLaTraza(c) && (!si || si(d, {})); }).map(([, nombre]) => nombre);
}

// Solo lo que se ve cuenta (unos litros escritos antes de cambiar a «Peaje», no) y los números van como números.
function limpiar(hoja, d, calc) {
  const r = {};
  MEDIOS[hoja].campos.forEach((c) => {
    let v = c.si && !c.si(d, calc || {}) ? "" : d[c.c];
    if (typeof v === "string") v = v.trim().replace(/\s+/g, " ");
    if (c.traza && v) v = v.toUpperCase();
    if (c.t === "pago") v = leerPago(v);
    if (!vacio(v) && c.t === "numero") { v = Number(String(v).replace(",", ".")); if (!isFinite(v) || v < 0) v = ""; }
    r[c.c] = vacio(v) ? "" : v;
  });
  return r;
}

const tipoDe = (c, v) => (c.t !== "pago" ? c.t : typeof v === "number" ? "numero" : "texto");

// Lo que la app calcula se manda también, al final: con ello se hacen los resúmenes de Google sin repetir allí los
// husos horarios, las líneas rectas ni el reparto de gastos.
const TIEMPOS = [["Duración (min)", (r) => r.calc.min], ["Retraso (min)", (r) => r.calc.retraso]];
const CALCULADAS = {
  "Tren": TIEMPOS, "Autobús": TIEMPOS, "Otros": TIEMPOS,
  "Avión": [...TIEMPOS, ["Km que cuentan", (r) => r.calc.km]],
  "Gastos coche": [["A cada uno (€)", (r) => reparto(r.datos).cada], ["Mi parte (€)", (r) => reparto(r.datos).mia]],
};

// [columna, valor, tipo] para la hoja. En los pasos solo va lo que se sabe: así la ciudad puesta en la app y los
// pasos que manda el atajo del iPhone se juntan en la misma fila, sin borrarse.
function camposRegistro(r) {
  return MEDIOS[r.hoja].campos
    .map((c) => [c.c, vacio(r.datos[c.c]) ? "" : r.datos[c.c], tipoDe(c, r.datos[c.c])])
    .filter(([, v]) => r.hoja !== "A pie" || v !== "")
    .concat((CALCULADAS[r.hoja] || []).map(([c, f]) => [c, r.hoja === "Gastos coche" || r.calc ? f(r) ?? "" : "", "numero"]));
}

// Los pasos son uno por día: el id sale de la fecha, igual que en el atajo.
const idPasos = (fecha) => "pasos-" + fecha;

/* ---------- Pago ---------- */

// «1,50» → 1.5. Cualquier otro texto es el nombre de un abono y se queda igual. "" es que no se sabe.
function leerPago(v) {
  if (typeof v !== "string") return vacio(v) ? "" : v;
  return /^\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.trim().replace(",", ".")) : v.trim();
}
const textoPago = (v) => (vacio(v) ? "" : typeof v !== "number" ? v : v === 0 ? "Gratis" : euros(v));

// Hasta la versión 33 el pago urbano eran tres datos: cómo, qué abono y qué precio.
function pagoAntiguo({ pago, abono, precio }) {
  if (pago === "Abono") return abono || "";
  if (pago === "Billete") return precio ?? "";
  return ["Gratis", "Puntos", "Lo pagó otro"].includes(pago) ? 0 : pago ?? "";
}

// Abonos registrados, primero los que valen ese día: [{ nombre, vale, desde, hasta }], uno por nombre.
function abonosPara(registros, fecha) {
  const r = new Map();
  registros.filter((x) => x.hoja === "Abonos").sort((a, b) => b.datos.Hasta.localeCompare(a.datos.Hasta)).forEach(({ datos: d }) => {
    const vale = d.Desde <= fecha && fecha <= d.Hasta;
    if (!r.has(d.Abono) || (vale && !r.get(d.Abono).vale)) r.set(d.Abono, { nombre: d.Abono, vale, desde: d.Desde, hasta: d.Hasta });
  });
  return [...r.values()].sort((a, b) => b.vale - a.vale);
}

/* ---------- Trazas de OsmAnd ---------- */

// «1234BBB» → «1234». Las que no llevan cuatro cifras seguidas van enteras: «ABC-123» → «ABC123».
function prefijoMatricula(m) {
  if (vacio(m)) return null;
  const cifras = /\d{4}/.exec(m);
  return cifras ? cifras[0] : normalizarMatricula(m).replace(/[^A-Z0-9]/g, "") || null;
}
const normalizarMatricula = (m) => String(m).normalize("NFD").replace(/[\u0300-\u036f\s]/g, "").toUpperCase();

// Siguiente código libre: «1234#3» si ya están «1234#1» y «1234#2». Vale el número más alto, aunque falten otros.
function siguienteTraza(registros, prefijo) {
  const usados = registros.map((r) => String(r.datos.Traza || "").split("#")).filter(([p, n]) => p === prefijo && /^\d+$/.test(n)).map(([, n]) => Number(n));
  return `${prefijo}#${Math.max(0, ...usados) + 1}`;
}

/* ---------- Sitios por ubicación ---------- */

// «sitios» es { nombre: [[lat, lon, metros], ...] }: cada sitio puede tener varios puntos (dos aparcamientos, por ejemplo).
const RADIO = 250, MAX_PUNTOS = 6;
function metros(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180, x = (bLon - aLon) * r * Math.cos(((aLat + bLat) / 2) * r), y = (bLat - aLat) * r;
  return Math.sqrt(x * x + y * y) * 6371000;
}
function sitioCercano(sitios, lat, lon) {
  let mejor = "", minimo = Infinity;
  Object.entries(sitios || {}).forEach(([nombre, puntos]) => puntos.forEach(([a, b, radio]) => {
    const d = metros(lat, lon, a, b);
    if (d <= (radio || RADIO) && d < minimo) { minimo = d; mejor = nombre; }
  }));
  return mejor;
}
// Unos 10 m de precisión son de sobra para reconocer un sitio.
const conSitio = (sitios, nombre, lat, lon) => ({ ...sitios, [nombre]: [[Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4], ...((sitios || {})[nombre] || [])].slice(0, MAX_PUNTOS) });

/* ---------- Cuentas del coche compartido ---------- */

const separar = (texto) => String(texto || "").split(",").map((p) => p.trim()).filter(Boolean);

// A cuánto toca cada uno y cuánto es mío. Un Bizum no es un gasto: solo mueve el saldo.
function reparto(d) {
  const personas = separar(d["¿Entre quiénes?"]), total = Number(d["Importe total (€)"]) || 0;
  const cada = personas.length ? total / personas.length : 0;
  return { personas, cada, mia: d.Concepto !== AJUSTE && personas.includes(YO) ? cada : 0 };
}

// Saldo con cada persona: en positivo, me debe; en negativo, le debo. Los gastos entre terceros no me afectan.
function saldos(registros) {
  const s = new Map(), sumar = (p, n) => s.set(p, (s.get(p) || 0) + n);
  registros.filter((r) => r.hoja === "Gastos coche").forEach(({ datos: d }) => {
    const { personas, cada } = reparto(d), paga = d["¿Quién pagó?"];
    if (paga === YO) personas.filter((p) => p !== YO).forEach((p) => sumar(p, cada));
    else if (paga && personas.includes(YO)) sumar(paga, -cada);
  });
  return [...s].map(([p, n]) => [p, Math.round(n * 100) / 100]).filter(([, n]) => n).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

// Lo que cuesta cada coche. El consumo sale de los litros echados entre el primer repostaje con cuentakilómetros y el
// último, así que es bueno si se llena el depósito; hacen falta dos.
function cuentasCoches(registros) {
  const r = new Map();
  registros.filter((x) => x.hoja === "Gastos coche" && x.datos["Matrícula"] && x.datos.Concepto !== AJUSTE).forEach(({ datos: d }) => {
    const c = r.get(d["Matrícula"]) || { matricula: d["Matrícula"], total: 0, mia: 0, repostajes: [], gasolina: 0, litros: 0 };
    c.total += Number(d["Importe total (€)"]) || 0;
    c.mia += reparto(d).mia;
    if (d.Litros > 0) { c.litros += d.Litros; c.gasolina += Number(d["Importe total (€)"]) || 0; }
    if (d.Litros > 0 && d["Cuentakilómetros"] > 0) c.repostajes.push([d["Cuentakilómetros"], d.Litros]);
    r.set(d["Matrícula"], c);
  });
  return [...r.values()].map(({ repostajes, gasolina, litros, ...c }) => {
    const t = repostajes.sort((a, b) => a[0] - b[0]), km = t.length > 1 ? t[t.length - 1][0] - t[0][0] : 0;
    const consumo = km > 0 ? (t.slice(1).reduce((n, x) => n + x[1], 0) / km) * 100 : null;
    return { ...c, consumo, cada100: consumo === null ? null : consumo * (gasolina / litros) };
  }).sort((a, b) => b.total - a.total);
}

/* ---------- Sugerencias ---------- */

// Opciones de una lista, de la más usada a la menos. «listas» son las importadas.
function opcionesDe(lista, registros, listas) {
  const veces = new Map();
  const sumar = (v, n) => { if (!vacio(v)) veces.set(String(v), (veces.get(String(v)) || 0) + n); };
  registros.forEach((r) => MEDIOS[r.hoja].campos.forEach((c) => { if (c.lista === lista) (c.varios ? separar(r.datos[c.c]) : [r.datos[c.c]]).forEach((v) => sumar(v, 1)); }));
  [...((listas && listas[lista]) || []), ...(LISTAS_BASE[lista] || [])].forEach((v) => sumar(v, 0));
  const orden = [...veces].sort((a, b) => b[1] - a[1]).map(([v]) => v);     // a igualdad se respeta el orden de llegada
  return lista === "personas" ? [YO, ...orden.filter((p) => p !== YO)] : orden;
}

// Lo último que se puso en una columna con esa matrícula: dónde acabó el coche, quién lo llevaba o con quién se reparte.
function ultimoDe(registros, hoja, matricula, columna) {
  const r = registros.filter((x) => x.hoja === hoja && x.datos["Matrícula"] === matricula && !vacio(x.datos[columna]))
    .sort((a, b) => fechaDe(b).localeCompare(fechaDe(a)) || String(b.id).localeCompare(String(a.id)))[0];
  return r ? r.datos[columna] : "";
}

// Km de ese mismo trayecto la última vez que se apuntó: { km, contrario } o null. Si solo se ha hecho al revés
// vale ese, pero se dice: en coche, ir y volver no siempre miden lo mismo.
function kmConocidos(registros, pares, hoja, de, a) {
  if (!de || !a || de === a) return null;
  const m = MEDIOS[hoja];
  const previos = registros.filter((r) => r.hoja === hoja && r.datos["Distancia (km)"]).sort((x, y) => fechaDe(y).localeCompare(fechaDe(x)))
    .map((r) => [hoja, r.datos[m.de], r.datos[m.a], r.datos["Distancia (km)"]]);
  const todos = [...previos, ...(pares || []).filter(([h]) => h === hoja)];
  const igual = todos.find(([, x, y]) => x === de && y === a), contrario = todos.find(([, x, y]) => x === a && y === de);
  const p = igual || contrario;
  return p ? { km: p[3], contrario: !igual } : null;
}

// Viaje que toca en una fecha: el que la tenga entre las suyas (si hay dos a la vez, el más corto) o, si no, el del
// último trayecto apuntado ese mismo día.
function viajeDeFecha(registros, urbanos, fecha) {
  const dias = (r) => Date.parse(r.datos.Hasta) - Date.parse(r.datos.Desde);
  const v = registros.filter((r) => r.hoja === "Viajes" && fecha && r.datos.Desde && r.datos.Desde <= fecha && fecha <= r.datos.Hasta).sort((a, b) => dias(a) - dias(b))[0];
  if (v) return v.datos.Viaje;
  const [ultimo] = [...urbanos.filter((t) => t.fecha === fecha).map((t) => [String(t.id), t.viaje]),
    ...registros.filter((r) => TRAYECTOS.includes(r.hoja) && r.datos.Fecha === fecha).map((r) => [String(r.id), r.datos.Viaje])].sort((a, b) => b[0].localeCompare(a[0]));
  return (ultimo && ultimo[1]) || "";
}

// Nombres de los viajes, el usado más recientemente primero.
function viajesPor(registros, urbanos) {
  const r = new Map();
  const ver = (n, f) => { if (n && (r.get(n) ?? "") <= f) r.set(n, f); };
  urbanos.forEach((t) => ver(t.viaje, t.fecha));
  registros.forEach((x) => ver(x.datos.Viaje, fechaDe(x)));
  return [...r].sort((a, b) => b[1].localeCompare(a[1])).map(([n]) => n);
}

// Lo que lleva un viaje: { trayectos, km, gasto, desde, hasta }.
function sumaViaje(nombre, registros, urbanos) {
  const u = urbanos.filter((t) => t.viaje === nombre), r = registros.filter((x) => x.hoja !== "Viajes" && x.datos.Viaje === nombre), t = r.filter((x) => TRAYECTOS.includes(x.hoja));
  const fechas = [...u.map((x) => x.fecha), ...t.map(fechaDe)].sort();
  const km = [...u.map((x) => x.km), ...t.map((x) => x.calc && x.calc.km)].reduce((s, n) => s + (n || 0), 0);
  return { trayectos: u.length + t.length, km: Math.round(km * 10) / 10, gasto: Math.round([...u.map(costeUrbano), ...r.map(coste)].reduce((s, n) => s + n, 0) * 100) / 100, desde: fechas[0] || "", hasta: fechas[fechas.length - 1] || "" };
}

// Trayectos que se pueden repetir: primero la vuelta del último y luego los más habituales.
function rutasRepetibles(registros, hoja, max) {
  const m = MEDIOS[hoja];
  const suyos = registros.filter((r) => r.hoja === hoja && r.datos[m.de] && r.datos[m.a] && r.datos[m.de] !== r.datos[m.a])
    .sort((a, b) => fechaDe(b).localeCompare(fechaDe(a)) || String(b.id).localeCompare(String(a.id)));
  if (!suyos.length) return [];
  const grupos = new Map();                       // van del más reciente al más antiguo: se queda el primero de cada ruta
  suyos.forEach((r) => {
    const clave = r.datos[m.de] + "→" + r.datos[m.a];
    const g = grupos.get(clave);
    if (g) g.n++; else grupos.set(clave, { r, n: 1 });
  });
  const base = (r, de, a, vuelta) => ({ de, a, vuelta, datos: Object.fromEntries([...m.repite.map((c) => [c, r.datos[c]]), [m.de, de], [m.a, a]].filter(([, v]) => !vacio(v))) });
  const ultimo = suyos[0];
  const lista = [base(ultimo, ultimo.datos[m.a], ultimo.datos[m.de], true),
    ...[...grupos.values()].sort((a, b) => b.n - a.n).map(({ r }) => base(r, r.datos[m.de], r.datos[m.a], false))];
  return lista.filter((x, i) => lista.findIndex((y) => y.de === x.de && y.a === x.a) === i).slice(0, max);
}

// Primer día sin pasos apuntados desde el último que hay; como mucho, hoy.
function diaSinPasos(registros, hoy) {
  const dias = registros.filter((r) => r.hoja === "A pie").map((r) => r.datos.Fecha).sort();
  if (!dias.length) return hoy;
  const siguiente = new Date(Date.parse(dias[dias.length - 1] + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
  return siguiente > hoy ? hoy : siguiente;
}

/* ---------- Resumen ---------- */

const NOMBRE_RESUMEN = { "Autobús": "Autobús interurbano" };

// Un registro con la forma de los trayectos urbanos, para sumarlo en el mismo resumen.
function comoTrayecto(r) {
  return { fecha: r.datos.Fecha, tipo: NOMBRE_RESUMEN[r.hoja] || r.hoja, km: r.calc ? r.calc.km : null, trayecto: r.calc ? r.calc.min : null, espera: null, hoja: r.hoja };
}

// Trayectos hechos con un abono entre sus fechas.
function usosAbono(ficha, registros, urbanos) {
  const { Abono: nombre, Desde: desde, Hasta: hasta } = ficha.datos;
  const dentro = (f) => f >= desde && f <= hasta;
  return urbanos.filter((t) => t.pago === nombre && dentro(t.fecha)).length
    + registros.filter((r) => r.datos.Pago === nombre && dentro(fechaDe(r))).length;
}

// Lo que me cuesta cada cosa, en euros. Un trayecto con abono no suma: ya suma el abono.
const costeUrbano = (t) => (typeof t.pago === "number" ? t.pago : 0);
function coste({ hoja, datos: d }) {
  const n = (c) => Number(d[c]) || 0;
  if (hoja === "Gastos coche") return reparto(d).mia;
  if (hoja === "Abonos") return n("Precio (€)");
  if (hoja === "Avión") return n("Precio del billete (€)") + n("Precio de la maleta (€)");
  return typeof d.Pago === "number" ? d.Pago : 0;
}

// Dinero y pasos de un año («2027») o de todo ("").
function extras(registros, urbanos, anio) {
  const del = (f) => !anio || String(f).startsWith(anio + "-");
  const suyos = registros.filter((r) => del(fechaDe(r)));
  const suma = (v) => v.reduce((s, x) => s + (Number(x) || 0), 0);
  const gasto = suma(urbanos.filter((t) => del(t.fecha)).map(costeUrbano)) + suma(suyos.map(coste));
  return { gasto: Math.round(gasto * 100) / 100, pasos: suma(suyos.filter((r) => r.hoja === "A pie").map((r) => r.datos.Pasos)) };
}

/* ---------- Textos del historial ---------- */

const numeroEs = (n, max) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: max ?? 1 });
const euros = (n) => Number(n).toLocaleString("es-ES", { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 }) + " €";
const diaCorto = (f) => (f ? new Date(f + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" }) : "");
const horasMin = (min) => { const h = Math.floor(min / 60), m = min % 60; return !h ? m + " min" : h + " h" + (m ? ` ${m} min` : ""); };
const textoRetraso = (n) => (n === null ? "" : n === 0 ? "puntual" : n > 0 ? horasMin(n) + " tarde" : horasMin(-n) + " antes");

// { titulo, ruta, detalle: [...] }. «mas» es usosAbono para un abono y sumaViaje para un viaje.
function describir(r, mas) {
  const d = r.datos, m = MEDIOS[r.hoja], x = r.calc || {};
  const juntos = (...v) => v.filter((y) => !vacio(y)).join(" ");
  const entre = (a, b) => (a === b ? diaCorto(a) : [a, b].filter(Boolean).map(diaCorto).join(" – "));
  if (r.hoja === "A pie") return { titulo: vacio(d.Pasos) ? "Pasos sin apuntar" : numeroEs(d.Pasos) + " pasos", ruta: d.Ciudad, detalle: [!vacio(d["Distancia (km)"]) && numeroEs(d["Distancia (km)"]) + " km", !vacio(d["Pisos subidos"]) && d["Pisos subidos"] + " pisos"].filter(Boolean) };
  if (r.hoja === "Viajes") {
    const v = mas || { trayectos: 0 };
    return { titulo: d.Viaje, ruta: [d.Destino, d.País].filter(Boolean).join(", "), detalle: [entre(d.Desde || v.desde, d.Hasta || v.hasta), v.trayectos + (v.trayectos === 1 ? " trayecto" : " trayectos"),
      v.km > 0 && numeroEs(v.km) + " km", v.gasto > 0 && euros(v.gasto), d["Con quién"]].filter(Boolean) };
  }
  if (r.hoja === "Abonos") return { titulo: d.Abono, ruta: entre(d.Desde, d.Hasta), detalle: [!vacio(d["Precio (€)"]) && euros(d["Precio (€)"]), mas + (mas === 1 ? " trayecto" : " trayectos"),
    mas > 0 && !vacio(d["Precio (€)"]) && euros(Math.round((d["Precio (€)"] / mas) * 100) / 100) + " cada uno"].filter(Boolean) };
  if (r.hoja === "Gastos coche") {
    const { personas, cada } = reparto(d), paga = d["¿Quién pagó?"];
    if (d.Concepto === AJUSTE) return { titulo: AJUSTE, ruta: `${paga} → ${personas.join(", ")}`, detalle: [euros(d["Importe total (€)"])] };
    return { titulo: d.Concepto, ruta: [d["Matrícula"], paga === YO ? "pagaste tú" : "pagó " + paga].filter(Boolean).join(" · "), detalle: [euros(d["Importe total (€)"]),
      personas.length > 1 && `${euros(Math.round(cada * 100) / 100)} cada uno (${personas.join(", ")})`, d.Litros > 0 && euros(Math.round((d["Importe total (€)"] / d.Litros) * 100) / 100) + "/l"].filter(Boolean) };
  }
  const titulo = { "Coche": d["Matrícula"], "Tren": [...new Set([d.Compañía, d.Servicio])].filter(Boolean).join(" ") || "Tren", "Autobús": d.Compañía || "Autobús", "Avión": juntos(d.Aerolínea, d["Nº de Vuelo"]) || "Avión", "Otros": juntos(d.Medio, d.Compañía) }[r.hoja];
  return {
    titulo, ruta: d[m.de] || d[m.a] ? `${d[m.de] || "?"} → ${d[m.a] || "?"}` : "",
    detalle: [d.Traza, !vacio(x.km) && (x.recta ? "≈ " : "") + numeroEs(x.km) + " km", !vacio(x.min) && horasMin(x.min), !vacio(x.retraso) && textoRetraso(x.retraso),
      d.Conductor && (d.Conductor === YO ? "conduces tú" : "conduce " + d.Conductor), textoPago(d.Pago)].filter(Boolean),
  };
}

/* ---------- CSV, copia de seguridad y atajo de los pasos ---------- */

// Mismo formato que aCsv (logica.js): separador «;» y coma decimal, como espera Excel en español.
function aCsvRegistros(hoja, registros) {
  const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const columnas = MEDIOS[hoja].campos;
  return [columnas.map((c) => c.c).join(";"), ...registros.filter((r) => r.hoja === hoja).sort((a, b) => fechaDe(a).localeCompare(fechaDe(b)))
    .map((r) => columnas.map((c) => q(typeof r.datos[c.c] === "number" ? String(r.datos[c.c]).replace(".", ",") : r.datos[c.c] ?? "")).join(";"))].join("\r\n");
}

// Junta dos listas de trayectos o registros por id. Del que esté en las dos queda la versión más reciente.
function unir(actuales, nuevos) {
  const r = new Map(actuales.map((x) => [String(x.id), x]));
  nuevos.forEach((x) => { const y = r.get(String(x.id)); if (!y || (x.version || 0) > (y.version || 0)) r.set(String(x.id), x); });
  return [...r.values()];
}

// Comprueba un fichero de copia y devuelve sus partes, sin lo que no se reconozca.
function leerCopia(texto) {
  let c;
  try { c = JSON.parse(texto); } catch { return null; }
  if (!c || c.app !== "mis-trayectos") return null;
  const arr = (v) => (Array.isArray(v) ? v : []);
  const esFecha = (f) => /^\d{4}-\d{2}-\d{2}$/.test(f);
  const textos = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => typeof v === "string"));
  const listas = {};
  Object.keys(LISTAS_BASE).forEach((k) => { const v = arr(c.listas && c.listas[k]).filter((x) => typeof x === "string" && x.trim()); if (v.length) listas[k] = v; });
  return {
    urbanos: arr(c.urbanos).filter((t) => t && t.id && esFecha(t.fecha) && typeof t.tipo === "string" && typeof t.ciudad === "string"),
    registros: arr(c.registros).filter((r) => r && r.id && MEDIOS[r.hoja] && r.datos && (r.hoja === "Viajes" ? r.datos.Viaje : esFecha(fechaDe(r)))),
    listas,
    coches: textos(c.coches),
    sitios: Object.fromEntries(Object.entries(c.sitios || {}).map(([k, v]) => [k, arr(v).filter((p) => Array.isArray(p) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180)]).filter(([, v]) => v.length)),
    km: arr(c.km).filter((p) => Array.isArray(p) && MEDIOS[p[0]] && p[3] > 0),
  };
}

// Texto que envía el atajo del iPhone. Las palabras en mayúsculas se cambian por variables en Atajos.
function textoAtajo(token) {
  return JSON.stringify({ token, accion: "guardar", hoja: "A pie", id: "pasos-FECHA",
    campos: [["Fecha", "FECHA", "fecha"], ["Pasos", "PASOS", "numero"], ["Distancia (km)", "KM", "numero"]] });
}

if (typeof module !== "undefined") module.exports = {
  MEDIOS, TRAYECTOS, CALCULADAS, LISTAS_BASE, YO, AJUSTE, campoDe, fechaDe, desfase, minutosEntre, minutosRetraso, horaEn, lineaRecta, husoDe, calcular, queFalta, limpiar, camposRegistro,
  idPasos, leerPago, textoPago, pagoAntiguo, abonosPara, normalizarMatricula, prefijoMatricula, siguienteTraza, sitioCercano, conSitio, reparto, saldos, cuentasCoches, opcionesDe, ultimoDe, kmConocidos,
  viajeDeFecha, viajesPor, sumaViaje, rutasRepetibles, diaSinPasos, comoTrayecto, usosAbono, extras, describir, textoRetraso, aCsvRegistros, unir, leerCopia, textoAtajo,
};
