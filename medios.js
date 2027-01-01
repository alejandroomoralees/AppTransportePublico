"use strict";

// Los medios que no son urbanos (coche, tren, autobús, avión...) y las fichas (viajes, abonos, gastos y pasos).
// Aquí está lo que no toca la pantalla: qué campos tiene cada uno y sus cálculos. formularios.js lo dibuja y los
// tests (tests/medios.test.js) lo cargan con require.
//
// Un registro es { id, hoja, sync, version, datos, calc }. «datos» usa como claves los nombres de las columnas de
// la plantilla; las que empiezan por «_» son ayudas que se quedan en el móvil. "" es «no se sabe».

/* ---------- Listas ---------- */

const MOTIVOS = ["Clase o máster", "Trabajo", "Amigos y fiesta", "Familia y pareja", "Deporte y karting", "Compras y recados", "Viaje o vacaciones", "Volver a casa"];
const PAGOS = ["Billete", "Abono", "Puntos", "Gratis", "Lo pagó otro"];
const CAUSAS = ["Avería", "Tráfico", "Obras", "Meteorología", "Salió tarde", "Cruce con otro tren", "Huelga", "No lo sé"];
const SI_NO = ["Sí", "No"];

// Lo que se propone de partida. Tus coches, conductores y sitios no están aquí porque este código es público:
// la app los aprende de lo que vas guardando, o de un fichero con tus listas (Copia de seguridad → Restaurar).
const LISTAS_BASE = {
  companiasTren: ["Renfe", "Iryo", "Ouigo"],
  servicios: ["AVLO", "AVE", "Alvia", "Iryo", "Ouigo", "Media Distancia", "Intercity", "Regional", "Nocturno"],
  estaciones: ["Cádiz", "Cádiz - Estadio", "Jerez de la Frontera", "Sevilla Santa Justa", "Sevilla San Bernardo", "Córdoba", "Madrid Atocha",
    "Madrid Chamartín", "Barcelona Sants", "Valencia Joaquín Sorolla", "Alicante", "Málaga María Zambrano", "Granada"],
  companiasBus: ["ALSA", "Socibus", "Avanza", "Comes", "FlixBus"],
  ciudadesBus: ["Cádiz", "Sevilla (Plaza de Armas)", "Sevilla (Prado San Sebastián)", "Madrid", "Granada", "Córdoba", "Málaga", "Valencia", "Alicante", "Barcelona"],
  aerolineas: ["Ryanair", "Vueling", "Iberia", "Air Europa", "Wizz Air", "Finnair", "Norwegian", "easyJet", "Binter", "Volotea"],
  aeropuertos: [], coches: [], conductores: [], lugares: [], ciudades: [], puntos: [], viajes: [], abonos: [], paises: [],
};

/* ---------- Campos ---------- */

// c: columna de la hoja · t: tipo de dato · et: etiqueta en la app
// op: botones · sel: desplegable · lista: elegir o escribir uno nuevo · si: cuándo se muestra · ahora: botón «Ahora»
const campo = (c, t, et, mas) => ({ c, t, et, ...mas });
const conPago = (v) => (d) => d.Pago === v;

const C = {
  fecha: campo("Fecha", "fecha", "Fecha"),
  km: campo("Distancia (km)", "numero", "Distancia", { unidad: "km", paso: "0.1" }),
  kmOjo: campo("¿Km estimados?", "texto", "¿Km a ojo?", { op: SI_NO }),
  pago: campo("Pago", "texto", "Pago", { sel: PAGOS }),
  abono: campo("¿Qué abono?", "texto", "¿Qué abono?", { lista: "abonos", si: conPago("Abono") }),
  precio: campo("Precio (€)", "numero", "Precio", { unidad: "€", paso: "0.01", si: conPago("Billete") }),
  compra: campo("Fecha de compra", "fecha", "Fecha de compra", { si: conPago("Billete") }),
  causa: campo("Causa del retraso", "texto", "Causa del retraso", { sel: CAUSAS, si: (d, x) => x.retraso > 0 || !!d["Causa del retraso"] }),
  elegido: campo("¿Asiento elegido?", "texto", "¿Asiento elegido?", { op: SI_NO }),
  motivo: campo("Motivo", "texto", "Motivo", { sel: MOTIVOS }),
  viaje: campo("Viaje", "texto", "Viaje o escapada", { lista: "viajes" }),
  obs: campo("Observaciones", "texto", "Observaciones", { largo: true }),
};

// Cada medio: «campos» va en el orden de las columnas de la plantilla y «secciones», en el orden de la pantalla.
// falta: [columna, cómo se dice] de lo imprescindible, igual que la columna «Falta» de la plantilla.
// exige: sin esto no se guarda. de/a: origen y destino. sale/llega: horas de las que sale la duración.
const MEDIOS = {
  "Coche": {
    nombre: "Coche", icono: "coche", que: "trayecto", de: "Punto de salida", a: "Punto de llegada", kmh: 140,
    campos: [
      C.fecha,
      campo("Hora de salida", "hora", "Hora de salida"),
      campo("Duración (min)", "numero", "Duración", { unidad: "min" }),
      campo("Coche", "texto", "Coche", { lista: "coches" }),
      campo("Conductor", "texto", "¿Quién conduce?", { lista: "conductores" }),
      campo("Nº de personas", "numero", "Personas, contándote", {}),
      campo("Punto de salida", "texto", "Salida", { lista: "lugares" }),
      campo("Punto de llegada", "texto", "Llegada", { lista: "lugares" }),
      C.km, C.kmOjo,
      campo("¿Había atasco?", "texto", "¿Había atasco?", { op: SI_NO }),
      campo("Minutos parado por el camino", "numero", "Parado por el camino", { unidad: "min" }),
      campo("¿Dónde parasteis?", "texto", "¿Dónde parasteis?", { largo: true, si: (d) => Number(d["Minutos parado por el camino"]) > 0 }),
      C.motivo, C.viaje, C.obs,
      campo("_cuentaSalida", "numero", "Cuentakilómetros al salir", { unidad: "km" }),
      campo("_cuentaLlegada", "numero", "Cuentakilómetros al llegar", { unidad: "km" }),
    ],
    secciones: [
      { crono: true, campos: ["Hora de salida", "Duración (min)"] },
      { campos: ["Fecha", "Coche", "Conductor", "Nº de personas"] },
      { campos: ["Punto de salida", "Punto de llegada", "Distancia (km)", "¿Km estimados?"], plegado: "Calcular con el cuentakilómetros", dentro: ["_cuentaSalida", "_cuentaLlegada"] },
      { campos: ["Motivo"], plegado: "Más datos", dentro: ["Viaje", "¿Había atasco?", "Minutos parado por el camino", "¿Dónde parasteis?", "Observaciones"] },
    ],
    exige: ["Punto de salida", "Punto de llegada"],
    falta: [["Duración (min)", "duración"], ["Coche", "coche"], ["Conductor", "conductor"], ["Punto de salida", "salida"], ["Punto de llegada", "llegada"], ["Distancia (km)", "km"]],
    repite: ["Coche", "Conductor", "Nº de personas", "Motivo"],
  },

  "Tren": {
    nombre: "Tren", icono: "tren", que: "trayecto", nota: "Media y larga distancia. Las Cercanías van en Urbano.",
    de: "Salida", a: "Llegada", sale: "Salida real", llega: "Llegada real", prevista: "Llegada prevista", kmh: 320,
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
      C.km, C.kmOjo, C.pago, C.abono, C.precio, C.compra, C.causa,
      campo("Indemnización (€)", "numero", "Indemnización", { unidad: "€", paso: "0.01", si: (d, x) => x.retraso > 0 || !!d["Indemnización (€)"] }),
      C.motivo, C.viaje, C.obs,
    ],
    secciones: [
      { campos: ["Fecha", "Compañía", "Servicio", "Salida", "Llegada", "Distancia (km)", "¿Km estimados?"] },
      { titulo: "Horario", campos: ["Salida prevista", "Salida real", "Llegada prevista", "Llegada real", "Causa del retraso", "Indemnización (€)"], calculo: true },
      { campos: ["Pago", "¿Qué abono?", "Precio (€)", "Fecha de compra"] },
      { campos: ["Motivo"], plegado: "Más datos", dentro: ["Viaje", "Nº Tren", "Clase", "Nº de Vagón", "Nº de Asiento", "¿Asiento elegido?", "Observaciones"] },
    ],
    exige: ["Salida", "Llegada"],
    falta: [["Compañía", "compañía"], ["Servicio", "servicio"], ["Salida real", "hora de salida"], ["Llegada prevista", "llegada prevista"],
      ["Llegada real", "llegada real"], ["Distancia (km)", "km"], ["Pago", "pago"]],
    repite: ["Compañía", "Servicio", "Motivo"],
  },

  "Autobús": {
    nombre: "Autobús", icono: "autobus", que: "trayecto", nota: "Entre ciudades. Los urbanos y los del Consorcio van en Urbano.",
    de: "Ciudad de salida", a: "Ciudad de llegada", sale: "Salida real", llega: "Llegada real", prevista: "Llegada prevista", kmh: 110,
    campos: [
      C.fecha,
      campo("Compañía", "texto", "Compañía", { lista: "companiasBus" }),
      campo("Ciudad de salida", "texto", "Salida", { lista: "ciudadesBus" }),
      campo("Salida prevista", "hora", "Salida prevista"),
      campo("Salida real", "hora", "Salida real", { ahora: true }),
      campo("Ciudad de llegada", "texto", "Llegada", { lista: "ciudadesBus" }),
      campo("Llegada prevista", "hora", "Llegada prevista"),
      campo("Llegada real", "hora", "Llegada real", { ahora: true }),
      C.km, C.kmOjo, C.pago, C.abono, C.precio, C.compra, C.causa,
      campo("Nº de Asiento", "texto", "Asiento", {}),
      C.motivo, C.viaje, C.obs,
    ],
    secciones: [
      { campos: ["Fecha", "Compañía", "Ciudad de salida", "Ciudad de llegada", "Distancia (km)", "¿Km estimados?"] },
      { titulo: "Horario", campos: ["Salida prevista", "Salida real", "Llegada prevista", "Llegada real", "Causa del retraso"], calculo: true },
      { campos: ["Pago", "¿Qué abono?", "Precio (€)", "Fecha de compra"] },
      { campos: ["Motivo"], plegado: "Más datos", dentro: ["Viaje", "Nº de Asiento", "Observaciones"] },
    ],
    exige: ["Ciudad de salida", "Ciudad de llegada"],
    falta: [["Compañía", "compañía"], ["Salida real", "hora de salida"], ["Llegada prevista", "llegada prevista"], ["Llegada real", "llegada real"],
      ["Distancia (km)", "km"], ["Pago", "pago"]],
    repite: ["Compañía", "Motivo"],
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
      C.pago, C.precio, C.compra,
      campo("Llegué al aeropuerto", "hora", "En el aeropuerto", { ahora: "de" }),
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
      C.causa, C.motivo, C.viaje, C.obs,
    ],
    secciones: [
      { campos: ["Fecha", "Aerolínea", "Nº de Vuelo", "Aeropuerto de salida", "Aeropuerto de llegada", "Salida programada", "Llegada programada"] },
      { titulo: "El día del vuelo", campos: ["Llegué al aeropuerto", "Hora de pushback", "Hora de despegue", "Hora de aterrizaje", "Hora de parking", "Causa del retraso"], calculo: true,
        nota: "Todo en hora local de cada aeropuerto. «Ahora» ya lo tiene en cuenta, aunque el iPhone siga con la hora de salida." },
      { campos: ["Nº de Asiento", "¿Asiento elegido?"] },
      { campos: ["Pago", "Precio (€)", "Fecha de compra"] },
      { campos: ["Motivo"], plegado: "Más datos", dentro: ["Viaje", "Distancia (km)", "Terminal", "Puerta de embarque", "Pista de despegue", "Pista de aterrizaje", "Modelo", "Matrícula",
        "Clase", "¿Comida?", "Turbulencias", "Observaciones"] },
    ],
    exige: ["Aeropuerto de salida", "Aeropuerto de llegada"],
    falta: [["Aerolínea", "aerolínea"], ["Nº de Vuelo", "vuelo"], ["Llegada programada", "llegada programada"], ["Nº de Asiento", "asiento"], ["Hora de pushback", "pushback"],
      ["Hora de despegue", "despegue"], ["Hora de aterrizaje", "aterrizaje"], ["Hora de parking", "parking"], ["Pago", "pago"]],
    repite: ["Aerolínea", "Motivo"],
  },

  "Otros": {
    nombre: "Otros", icono: "otros", que: "trayecto", nota: "Barco, taxi, moto, bici, patinete…",
    de: "Origen", a: "Destino", sale: "Hora de salida", llega: "Hora de llegada", prevista: "Llegada prevista", kmh: 130,
    campos: [
      C.fecha,
      campo("Medio", "texto", "Medio", { sel: ["Barco", "Taxi o VTC", "Moto", "Bici", "Patinete", "Otro"] }),
      campo("Compañía", "texto", "Compañía", {}),
      campo("Origen", "texto", "Origen", { lista: "puntos" }),
      campo("Destino", "texto", "Destino", { lista: "puntos" }),
      campo("Hora de salida", "hora", "Hora de salida", { ahora: true }),
      campo("Llegada prevista", "hora", "Llegada prevista"),
      campo("Hora de llegada", "hora", "Hora de llegada", { ahora: true }),
      C.km, C.kmOjo, C.pago, C.precio, C.motivo, C.viaje, C.obs,
    ],
    secciones: [
      { campos: ["Fecha", "Medio", "Origen", "Destino", "Distancia (km)", "¿Km estimados?"] },
      { titulo: "Horario", campos: ["Hora de salida", "Hora de llegada", "Llegada prevista"], calculo: true },
      { campos: ["Pago", "Precio (€)"] },
      { campos: ["Motivo"], plegado: "Más datos", dentro: ["Viaje", "Compañía", "Observaciones"] },
    ],
    exige: ["Medio"],
    falta: [["Origen", "origen"], ["Destino", "destino"], ["Hora de salida", "hora de salida"], ["Hora de llegada", "hora de llegada"], ["Distancia (km)", "km"], ["Pago", "pago"]],
    repite: ["Medio", "Compañía", "Motivo"],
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
    nombre: "Gasto coche", icono: "gastos", que: "gasto", ficha: true, nota: "Gasolina, peajes, parking y demás.",
    campos: [
      C.fecha,
      campo("Coche", "texto", "Coche", { lista: "coches" }),
      campo("Concepto", "texto", "Concepto", { sel: ["Gasolina", "Peaje", "Parking", "Lavado", "Taller", "ITV", "Seguro", "Multa", "Otro"] }),
      campo("Importe total (€)", "numero", "Importe total", { unidad: "€", paso: "0.01" }),
      campo("Lo que pagué yo (€)", "numero", "Lo que pagué yo", { unidad: "€", paso: "0.01", partes: "Importe total (€)" }),
      campo("Litros", "numero", "Litros", { unidad: "l", paso: "0.01", si: (d) => d.Concepto === "Gasolina" }),
      campo("Cuentakilómetros", "numero", "Cuentakilómetros", { unidad: "km", si: (d) => d.Concepto === "Gasolina" }),
      C.viaje, C.obs,
    ],
    secciones: [
      { campos: ["Fecha", "Coche", "Concepto", "Importe total (€)", "Lo que pagué yo (€)", "Litros", "Cuentakilómetros"] },
      { campos: ["Viaje", "Observaciones"] },
    ],
    exige: ["Concepto", "Importe total (€)"],
    falta: [["Coche", "coche"], ["Lo que pagué yo (€)", "lo que pagaste"]], repite: [],
  },

  "Viajes": {
    nombre: "Viajes", icono: "viajes", que: "viaje", ficha: true,
    nota: "Mientras dure, la app lo pone sola en todo lo que apuntes.",
    campos: [
      campo("Viaje", "texto", "Nombre del viaje", { ph: "Ej. Laponia", largo: true }),
      campo("Desde", "fecha", "Desde"), campo("Hasta", "fecha", "Hasta"),
      campo("Destino", "texto", "Destino", {}), campo("País", "texto", "País", { lista: "paises" }),
      campo("Con quién", "texto", "¿Con quién?", { largo: true }), C.obs,
    ],
    secciones: [{ campos: ["Viaje", "Desde", "Hasta"] }, { campos: ["Destino", "País", "Con quién", "Observaciones"] }],
    exige: ["Viaje", "Desde", "Hasta"], falta: [], repite: [],
  },

  "Abonos": {
    nombre: "Abonos", icono: "abonos", que: "abono", ficha: true, nota: "Una ficha por periodo. Si lo renuevas, repite el mismo nombre.",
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
  const andando = r.min === null ? 0 : r.min - (Number(d["Minutos parado por el camino"]) || 0);
  if (r.km && andando > 0) r.kmh = Math.round((r.km / andando) * 60);
  return r;
}

// Lo imprescindible que queda por rellenar, como en la columna «Falta» de la plantilla.
function queFalta(hoja, d) {
  const falta = MEDIOS[hoja].falta.filter(([c]) => vacio(d[c])).map(([, nombre]) => nombre);
  if (d.Pago === "Billete" && vacio(d["Precio (€)"])) falta.push("precio");
  if (d.Pago === "Abono" && vacio(d["¿Qué abono?"])) falta.push("qué abono");
  return falta;
}

// Solo lo que se ve cuenta (un precio escrito antes de cambiar a «Abono», no) y los números van como números.
function limpiar(hoja, d, calc) {
  const r = {};
  MEDIOS[hoja].campos.forEach((c) => {
    let v = c.si && !c.si(d, calc || {}) ? "" : d[c.c];
    if (typeof v === "string") v = v.trim().replace(/\s+/g, " ");
    if (!vacio(v) && c.t === "numero") { v = Number(String(v).replace(",", ".")); if (!isFinite(v) || v < 0) v = ""; }
    r[c.c] = vacio(v) ? "" : v;
  });
  return r;
}

// [columna, valor, tipo] para la hoja. En los pasos solo va lo que se sabe: así la ciudad puesta en la app y los
// pasos que manda el atajo del iPhone se juntan en la misma fila, sin borrarse.
function camposRegistro(r) {
  return MEDIOS[r.hoja].campos.filter((c) => !c.c.startsWith("_"))
    .map((c) => [c.c, vacio(r.datos[c.c]) ? "" : r.datos[c.c], c.t])
    .filter(([, v]) => r.hoja !== "A pie" || v !== "");
}

// Los pasos son uno por día: el id sale de la fecha, igual que en el atajo.
const idPasos = (fecha) => "pasos-" + fecha;

/* ---------- Sugerencias ---------- */

const NOMBRE_DE = { viajes: ["Viajes", "Viaje"], abonos: ["Abonos", "Abono"] };

// Opciones de una lista, de la más usada a la menos. «listas» son las importadas; «urbanos», los trayectos de siempre.
function opcionesDe(lista, registros, listas, urbanos) {
  const veces = new Map();
  const sumar = (v, n) => { if (!vacio(v)) veces.set(String(v), (veces.get(String(v)) || 0) + n); };
  const deFicha = NOMBRE_DE[lista];
  registros.forEach((r) => MEDIOS[r.hoja].campos.forEach((c) => { if (c.lista === lista && !(deFicha && r.hoja === deFicha[0])) sumar(r.datos[c.c], 1); }));
  if (deFicha) {
    registros.filter((r) => r.hoja === deFicha[0]).forEach((r) => sumar(r.datos[deFicha[1]], 0));
    (urbanos || []).forEach((t) => sumar(lista === "viajes" ? t.viaje : t.abono, 1));
  }
  [...((listas && listas[lista]) || []), ...(LISTAS_BASE[lista] || [])].forEach((v) => sumar(v, 0));
  return [...veces].sort((a, b) => b[1] - a[1]).map(([v]) => v);     // a igualdad se respeta el orden de llegada
}

// Km de ese mismo trayecto la última vez que se apuntó: { km, ojo, contrario } o null. Si solo se ha hecho al revés
// vale ese, pero se dice: en coche, ir y volver no siempre miden lo mismo.
function kmConocidos(registros, pares, hoja, de, a) {
  if (!de || !a || de === a) return null;
  const m = MEDIOS[hoja];
  const previos = registros.filter((r) => r.hoja === hoja && r.datos["Distancia (km)"]).sort((x, y) => fechaDe(y).localeCompare(fechaDe(x)))
    .map((r) => [hoja, r.datos[m.de], r.datos[m.a], r.datos["Distancia (km)"], r.datos["¿Km estimados?"] || ""]);
  const todos = [...previos, ...(pares || []).filter(([h]) => h === hoja)];
  const igual = todos.find(([, x, y]) => x === de && y === a), contrario = todos.find(([, x, y]) => x === a && y === de);
  const p = igual || contrario;
  return p ? { km: p[3], ojo: p[4] || "", contrario: !igual } : null;
}

// Viaje en curso en una fecha. Si hay dos a la vez, el más corto.
function viajeDeFecha(registros, fecha) {
  const dias = (r) => Date.parse(r.datos.Hasta) - Date.parse(r.datos.Desde);
  const v = registros.filter((r) => r.hoja === "Viajes" && fecha && r.datos.Desde <= fecha && fecha <= r.datos.Hasta).sort((a, b) => dias(a) - dias(b))[0];
  return v ? v.datos.Viaje : "";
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
  return urbanos.filter((t) => t.abono === nombre && dentro(t.fecha)).length
    + registros.filter((r) => r.datos["¿Qué abono?"] === nombre && dentro(fechaDe(r))).length;
}

// Dinero y pasos de un año («2027») o de todo ("").
function extras(registros, urbanos, anio) {
  const del = (f) => !anio || String(f).startsWith(anio + "-");
  const suyos = registros.filter((r) => del(fechaDe(r)));
  const suma = (v) => v.reduce((s, x) => s + (Number(x) || 0), 0);
  const gasto = suma(urbanos.filter((t) => del(t.fecha)).map((t) => t.precio))
    + suma(suyos.map((r) => (r.hoja === "Gastos coche" ? r.datos["Lo que pagué yo (€)"] : r.datos["Precio (€)"])));
  return { gasto: Math.round(gasto * 100) / 100, pasos: suma(suyos.filter((r) => r.hoja === "A pie").map((r) => r.datos.Pasos)) };
}

/* ---------- Textos del historial ---------- */

const numeroEs = (n, max) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: max ?? 1 });
const euros = (n) => Number(n).toLocaleString("es-ES", { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 }) + " €";
const diaCorto = (f) => (f ? new Date(f + "T00:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" }) : "");
const horasMin = (min) => { const h = Math.floor(min / 60), m = min % 60; return !h ? m + " min" : h + " h" + (m ? ` ${m} min` : ""); };
const textoRetraso = (n) => (n === null ? "" : n === 0 ? "puntual" : n > 0 ? horasMin(n) + " tarde" : horasMin(-n) + " antes");

// { titulo, ruta, detalle: [...] }
function describir(r, usos) {
  const d = r.datos, m = MEDIOS[r.hoja], x = r.calc || {};
  const juntos = (...v) => v.filter((y) => !vacio(y)).join(" ");
  if (r.hoja === "A pie") return { titulo: vacio(d.Pasos) ? "Pasos sin apuntar" : numeroEs(d.Pasos) + " pasos", ruta: d.Ciudad, detalle: [!vacio(d["Distancia (km)"]) && numeroEs(d["Distancia (km)"]) + " km", !vacio(d["Pisos subidos"]) && d["Pisos subidos"] + " pisos"].filter(Boolean) };
  if (r.hoja === "Viajes") return { titulo: d.Viaje, ruta: [d.Destino, d.País].filter(Boolean).join(", "), detalle: [`${diaCorto(d.Desde)} – ${diaCorto(d.Hasta)}`, d["Con quién"]].filter(Boolean) };
  if (r.hoja === "Abonos") return { titulo: d.Abono, ruta: `${diaCorto(d.Desde)} – ${diaCorto(d.Hasta)}`, detalle: [!vacio(d["Precio (€)"]) && euros(d["Precio (€)"]), usos + (usos === 1 ? " trayecto" : " trayectos"),
    usos > 0 && !vacio(d["Precio (€)"]) && euros(Math.round((d["Precio (€)"] / usos) * 100) / 100) + " cada uno"].filter(Boolean) };
  if (r.hoja === "Gastos coche") return { titulo: d.Concepto, ruta: d.Coche, detalle: [euros(d["Importe total (€)"]), !vacio(d["Lo que pagué yo (€)"]) && d["Lo que pagué yo (€)"] !== d["Importe total (€)"] && euros(d["Lo que pagué yo (€)"]) + " tuyos",
    d.Litros && euros(Math.round((d["Importe total (€)"] / d.Litros) * 100) / 100) + "/l"].filter(Boolean) };
  const titulo = { "Coche": d.Coche || "Coche", "Tren": [...new Set([d.Compañía, d.Servicio])].filter(Boolean).join(" ") || "Tren", "Autobús": d.Compañía || "Autobús", "Avión": juntos(d.Aerolínea, d["Nº de Vuelo"]) || "Avión", "Otros": juntos(d.Medio, d.Compañía) }[r.hoja];
  return {
    titulo, ruta: d[m.de] || d[m.a] ? `${d[m.de] || "?"} → ${d[m.a] || "?"}` : "",
    detalle: [!vacio(x.km) && (x.recta ? "≈ " : "") + numeroEs(x.km) + " km", !vacio(x.min) && horasMin(x.min), !vacio(x.retraso) && textoRetraso(x.retraso), d.Conductor && "conduce " + d.Conductor, d.Motivo].filter(Boolean),
  };
}

/* ---------- CSV, copia de seguridad y atajo de los pasos ---------- */

// Mismo formato que aCsv (logica.js): separador «;» y coma decimal, como espera Excel en español.
function aCsvRegistros(hoja, registros) {
  const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const columnas = MEDIOS[hoja].campos.filter((c) => !c.c.startsWith("_"));
  return [columnas.map((c) => c.c).join(";"), ...registros.filter((r) => r.hoja === hoja).sort((a, b) => fechaDe(a).localeCompare(fechaDe(b)))
    .map((r) => columnas.map((c) => q(c.t === "numero" ? String(r.datos[c.c] ?? "").replace(".", ",") : r.datos[c.c] ?? "")).join(";"))].join("\r\n");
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
  const listas = {};
  Object.keys(LISTAS_BASE).forEach((k) => { const v = arr(c.listas && c.listas[k]).filter((x) => typeof x === "string" && x.trim()); if (v.length) listas[k] = v; });
  return {
    urbanos: arr(c.urbanos).filter((t) => t && t.id && esFecha(t.fecha) && typeof t.tipo === "string" && typeof t.ciudad === "string"),
    registros: arr(c.registros).filter((r) => r && r.id && MEDIOS[r.hoja] && r.datos && esFecha(fechaDe(r))),
    listas,
    km: arr(c.km).filter((p) => Array.isArray(p) && MEDIOS[p[0]] && p[3] > 0),
  };
}

// Texto que envía el atajo del iPhone. Las palabras en mayúsculas se cambian por variables en Atajos.
function textoAtajo(token) {
  return JSON.stringify({ token, accion: "guardar", hoja: "A pie", id: "pasos-FECHA",
    campos: [["Fecha", "FECHA", "fecha"], ["Pasos", "PASOS", "numero"], ["Distancia (km)", "KM", "numero"]] });
}

if (typeof module !== "undefined") module.exports = {
  MEDIOS, TRAYECTOS, LISTAS_BASE, MOTIVOS, PAGOS, campoDe, fechaDe, desfase, minutosEntre, minutosRetraso, horaEn, lineaRecta, husoDe, calcular, queFalta, limpiar, camposRegistro,
  idPasos, opcionesDe, kmConocidos, viajeDeFecha, rutasRepetibles, diaSinPasos, comoTrayecto, usosAbono, extras, describir, textoRetraso, aCsvRegistros, unir, leerCopia, textoAtajo,
};
