# Mis trayectos

PWA para registrar todos los trayectos del año: urbano, coche, tren, autobús, avión, barco, taxi, bici y a pie.
Funciona offline y guarda los datos solo en tu iPhone (localStorage).

Arriba se elige qué se apunta. **Urbano** es el formulario de metro, tranvía, Cercanías y autobús de ciudad,
con sus líneas, paradas y km reales:

- **Cronómetro**: marca cuándo empiezas a esperar, cuándo subes y cuándo bajas, y rellena la hora
  y los minutos. Sigue contando aunque se cierre la app.
- **Lo que no sabes se deja vacío**: un 0 o un No son respuestas, y vacío es «no lo sé».
- **Pago en una casilla**: el precio del billete o uno de los abonos registrados. Se recuerda por operador.
- **Un transbordo son dos trayectos** seguidos.
- **Editar**: cualquier trayecto guardado se puede corregir, y la corrección actualiza su fila en la hoja.
- **Ciudad**: con permiso de ubicación se elige sola y solo aparecen sus transportes. También se
  puede elegir a mano. Para esto la posición no se guarda ni se envía.
- **Línea y paradas con buscador**: por número o nombre, sin importar tildes. Las paradas salen
  dibujadas sobre la línea, con la más cercana señalada y los km hasta cada destino.
- **Repetir un trayecto**: los más habituales de la ciudad se rellenan con un toque.
- **Resumen por año**: totales, gasto, pasos, trayectos por mes, por transporte y líneas más usadas.

El resto de medios y de fichas comparten otro formulario:

- **Coche**: solo pide la matrícula, con las más usadas a mano. La salida se pone sola si estás en un sitio conocido
  o, si no, donde acabó el último viaje de ese coche.
- **Trazas de OsmAnd**: en coche, tren, autobús y otros, la app da el nombre para la traza de GPS: `1234#3` es el tercer
  viaje del coche `1234…`, y los demás van como `TREN#1`, `BUS#1`, `BARCO#1`, `TAXI#1`, `BICI#1`… Con él se sabe a qué
  fila corresponde cada traza. En coche, los km y la duración salen de ella.
- **«Aquí»** pone el sitio en el que estás. La primera vez se le da nombre y queda aprendido, en el iPhone.
- **Tren, autobús, avión y otros**: un botón «Ahora» en cada hora. El retraso, la duración y la velocidad salen solos.
  En los vuelos, cada hora es la local de su aeropuerto, y sin km cuenta la línea recta.
- **Gastos del coche**: quién pagó y entre quiénes se reparte, a partes iguales. «Cuentas» dice quién te debe y a quién
  debes, y «Saldar» prepara el Bizum que lo pone a cero (no cuenta como gasto). Con dos repostajes con cuentakilómetros
  sale lo que gasta cada coche.
- **Viajes**: agrupan trayectos. Se crean al vuelo desde cualquier trayecto y, si tienen fechas, se ponen solos esos días.
- **Abonos**: cuántos trayectos llevas con cada uno y a cuánto sale cada trayecto.
- **Nada se pierde a medias**: lo escrito sin guardar sigue ahí al volver a abrir la app.
- **Por completar**: un billete se puede guardar antes de viajar. El día del viaje aparece arriba con lo que falta.
- **Aprende**: matrículas, personas, sitios y km salen de lo que ya has apuntado. El código es público, así que esas
  listas no están en él: viven en el iPhone.
- **Copia de seguridad**: un fichero con todo, menos la URL y el token de Google. Al restaurarlo no se duplica nada.

## Publicar en GitHub Pages

1. Crea un repositorio nuevo en GitHub (por ejemplo `mis-trayectos`), público.
2. Sube todo el contenido de esta carpeta a la raíz del repositorio.
3. En el repositorio: **Settings → Pages → Build and deployment**
   - Source: *Deploy from a branch*
   - Branch: `main`, carpeta `/ (root)` → Save
4. Espera 1-2 minutos. La app quedará en `https://TU_USUARIO.github.io/mis-trayectos/`

## Instalar en el iPhone

1. Abre esa URL **con Safari** (no funciona desde otros navegadores en iOS).
2. Botón Compartir → **Añadir a pantalla de inicio**.

## Guardar los trayectos en Google Sheets

Cada trayecto se guarda primero en el iPhone y después se envía a tu hoja. Si no hay
conexión queda como «pendiente» y se reenvía solo al abrir la app o al volver la red.
Cada trayecto lleva un ID único: un reintento nunca duplica filas y una corrección actualiza la suya.
Los trayectos guardados antes de activar esto no se suben.

> **¿Ya lo tenías funcionando antes de 2027?** Hay que actualizar el script una vez:
> 1. Abre tu hoja → **Extensiones → Apps Script** y **copia tu token** (la línea `const TOKEN = …`).
> 2. Sustituye todo el código por el de `google-apps-script/Code.gs`, vuelve a poner tu token y guarda.
> 3. **Implementar → Gestionar implementaciones → editar (lápiz) → Versión: Nueva versión → Implementar.**
>    No crees una implementación nueva: cambiaría la URL.
>
> Hasta que lo hagas, la app guarda los trayectos en el iPhone y avisa de que falta. Después los envía
> todos, también los de 2027 que ya estaban en la hoja antigua. La hoja `Trayectos` no se toca.

**1. Crear la hoja y el script**
1. Crea una hoja de cálculo nueva en Google Sheets (el nombre da igual).
2. Menú **Extensiones → Apps Script**. Borra lo que haya y pega el contenido de
   `google-apps-script/Code.gs`.
3. Cambia `CAMBIA-ESTE-TEXTO` por un token tuyo (largo y aleatorio). Guarda.
4. Engranaje **Configuración del proyecto** → zona horaria `Europe/Madrid`.

**2. Publicarlo**
1. **Implementar → Nueva implementación** → tipo **Aplicación web**.
2. *Ejecutar como*: **Yo**. *Quién tiene acceso*: **Cualquier persona**. → Implementar.
3. Autoriza los permisos. Si sale «Google no ha verificado esta aplicación»:
   *Configuración avanzada → Ir a (nombre del proyecto)*. Es tu propio script.
4. Copia la **URL de la aplicación web** (termina en `/exec`).

**3. Conectar la app**
1. Abre la app **desde el icono de la pantalla de inicio** (no desde Safari: en iOS la app
   instalada tiene su propio almacenamiento, aparte del de Safari).
2. Sección **Google Sheets → Configuración**: pega la URL y el token → **Probar conexión**.

La URL y el token se guardan solo en tu iPhone. No los subas a GitHub.

**4. Los resúmenes, en la misma hoja** (opcional)

`google-apps-script/Resumen.gs` crea en tu hoja de Google las pestañas `Resumen`, `Cuentas`, `Coches`, `Viajes y abonos`
y `Rankings`. Son fórmulas: se actualizan solas con cada trayecto que manda la app, sin exportar ni copiar nada.

1. En la hoja: **Extensiones → Apps Script → ＋ (junto a «Archivos») → Secuencia de comandos**. Llámalo `Resumen` y pega el
   archivo entero. `Code.gs` y el token no se tocan, y no hay que volver a implementar.
2. Guarda, elige **crearResumenes** en el desplegable de arriba y pulsa **Ejecutar**. La primera vez pide permiso.
3. Al acabar avisa de si hay alguna celda con error.

Se puede repetir cuando quieras; al volver a abrir la hoja lo tienes también en el menú **Mis trayectos → Rehacer los
resúmenes**. Hazlo si borras, cambias de nombre o reordenas alguna hoja y las fórmulas dan error. Solo se conservan el año
de `Resumen` y la tabla «Tus coches» de `Coches`, donde escribes qué coche es cada matrícula: el resto se vuelve a crear.

No importes la plantilla de Excel en ese mismo archivo: sus pestañas se llaman igual y la app escribiría en ellas.

Si cambias `Code.gs` más adelante, copiar el código a Apps Script desde GitHub no actualiza por sí solo la aplicación web: **Implementar → Gestionar implementaciones → editar → Versión nueva** y guardar el despliegue. Si no, Google sigue sirviendo la versión anterior.

**La hoja `Urbano`** se crea sola con el primer trayecto. Sus columnas son las de la hoja «Urbano» de la
plantilla de Excel y van en el mismo orden, de `Fecha` a `Viaje`, así que se copian y se pegan
tal cual a partir de la columna `Fecha`. Al final van `id` y `registrado_en`, que usa el script.
Las columnas se buscan por su nombre: puedes moverlas o añadir las tuyas, pero no cambies los títulos.

`Pago` lleva un número si es el precio del billete y un texto si es un abono.

> **¿Ya tenías la hoja `Urbano` con las columnas del 1 de enero de 2027** (motivo, sentado, ocupación…)? Borra esa hoja
> en Google y pulsa en la app **Google Sheets → Configuración → Volver a enviar todo lo de 2027**. Se crea otra vez con
> las columnas buenas. Si no la borras, las antiguas se quedan y las nuevas se añaden al final.

**El resto de hojas** (`Coche`, `Tren`, `Autobús`, `Avión`, `Otros`, `A pie`, `Viajes`, `Abonos` y `Gastos coche`)
funcionan igual: se crean con el primer registro y llevan las columnas de su hoja en la plantilla, en el mismo orden.
Al final van las que calcula la app (duración, retraso, km que cuentan y reparto de gastos), que son las que usan los resúmenes.
La app manda los nombres de las columnas, así que el script no hay que cambiarlo cuando se añadan más.

En `A pie` hay una fila por día, en el orden en que llegan, y la plantilla ya trae puestos los 365 días. Antes de copiarla,
ordénala por `Fecha`, comprueba que no falta ninguno y pega desde la columna `Pasos`. Los pasos pueden llegar solos con un atajo del iPhone (instrucciones en la app, en Pasos).

La hoja `Trayectos`, de la primera versión, tiene otras columnas y se conserva con los datos de 2026.

**Si convertiste la hoja en una tabla** (*Formato → Convertir en tabla*) y alguna columna es de
tipo «Texto», Sheets no deja guardar fechas en ella. El script lo detecta y guarda ese valor
como texto (p. ej. `2026-12-10`); para que `Fecha` y `registrado_en` sean fechas de verdad, pon
esas columnas de la tabla como tipo «Fecha» o «Fecha y hora».

**Borrar en la app no borra en la hoja.** La hoja es el registro histórico; si quieres quitar
una fila, hazlo en la propia hoja.

## De dónde salen los datos de cada operador

| Opción en la app | Fichero | Fuente | Estado |
|---|---|---|---|
| Autobús → Consorcio Bahía de Cádiz | `data/bahia-cadiz.json` | GTFS del Consorcio de Transportes de Andalucía | ✅ |
| Autobús → TUSSAM Sevilla | `data/tussam-sevilla.json` | GTFS TUSSAM, tipo de ruta 3 | ✅ 58 líneas, distancias aproximadas (el feed no incluye `shapes.txt`) |
| Tranvía → Trambahía (T1) | `data/trambahia.json` | GTFS de Cercanías de Renfe (núcleo 31, líneas T) | ✅ |
| Tranvía → Metrocentro Sevilla (T1) | `data/metrocentro-sevilla.json` | GTFS TUSSAM, tipo de ruta 0 | ✅ 1 línea, distancia aproximada (el feed no incluye `shapes.txt`) |
| Tranvía → Metro Ligero de Madrid | `data/metro-ligero-madrid.json` | GTFS del CRTM, tipo de ruta 0 | ✅ ML1–ML4; ML4 incluye un sentido aproximado |
| Tranvía → Metropolitano de Granada | `data/metro-granada.json` | GTFS oficial del Metro de Granada, tipo de ruta 0 | ✅ línea 1, 26 paradas |
| Tren → Cercanías de Cádiz (C1, C1a) | `data/cercanias-cadiz.json` | GTFS de Cercanías de Renfe (núcleo 31, líneas C) | ✅ |
| Tren → Cercanías de Madrid | `data/cercanias-madrid.json` | GTFS de Cercanías de Renfe (núcleo 10T) | ✅ C1–C5, C7–C10; variantes C4a/b y C8a/b |
| Tren → Rodalies de Catalunya | `data/rodalies-catalunya.json` | GTFS de Cercanías de Renfe (núcleo 51T) | ✅ 19 rutas/variantes, 203 paradas |
| Autobús → Interurbanos de Madrid | `data/interurbanos-madrid.json` | GTFS del CRTM | ✅ 343 rutas, 6.772 paradas |
| Autobús → Autobuses urbanos de Madrid | `data/urbano-madrid.json` | GTFS del CRTM | ✅ 113 rutas, 3.079 paradas |
| Autobús → EMT Madrid | `data/emt-madrid.json` | GTFS de EMT | ✅ 238 rutas, 4.939 paradas |
| Autobús → Autobús de Cádiz (urbano) | `data/urbano-cadiz.json` | Orden y códigos de parada de las fichas del Ayuntamiento (líneas 2, 3, 5 y 7) ([2](https://turismo.cadiz.es/es/como-moverse-por-la-ciudad/l%C3%ADnea-2), [3](https://turismo.cadiz.es/es/como-moverse-por-la-ciudad/l%C3%ADnea-3), [5](https://turismo.cadiz.es/es/node/490), [7](https://turismo.cadiz.es/es/como-moverse-por-la-ciudad/l%C3%ADnea-7)); coordenadas de las paradas de todas las líneas de [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL) | ✅ líneas 1, 2, 3, 5 y 7 · km aproximados; no hay GTFS público |
| Metro → Metro de Madrid | `data/madrid-metro.json` | GTFS del CRTM; la línea 3 se conserva del conjunto manual anterior porque el feed no contiene viajes para ella | ✅ líneas 1–12 y R |
| Metro → TMB Barcelona | `data/tmb-barcelona-metro.json` | GTFS de TMB, tipos de ruta 1 (metro) y 7 (funicular) | ✅ 10 líneas de metro y funicular FM |
| Autobús → TMB Barcelona | `data/tmb-barcelona-bus.json` | GTFS de TMB, tipo de ruta 3 | ✅ 104 líneas |
| Resto de operadores | — | Sin datos todavía | km manuales |

Los km se calculan siguiendo el trazado real de la línea cuando el GTFS permite ajustarlo. Los datos manuales o los sentidos con un trazado ambiguo se marcan como aproximados.

Para situar cada parada en el trazado, `scripts/gtfs_lib.py` elige a la vez para todas las paradas
la combinación de puntos que respeta su orden y las deja más cerca del trazado. Si la línea pasa
dos veces junto a una parada (bucles, ida y vuelta por la misma calle), se queda con la primera
pasada salvo que la posterior quede claramente más cerca.

### Regenerar Consorcio Bahía de Cádiz

```bash
# GTFS unificado: https://api.ctan.es/v1/datos/UNIFICADO/gtfs.zip  (carpeta o .zip)
python3 scripts/build_gtfs.py RUTA_GTFS 2_ data/bahia-cadiz.json
# Prefijos: 1_ Sevilla, 2_ Bahía de Cádiz, 3_ Granada, 4_ Málaga, 5_ Campo de Gibraltar,
#           6_ Almería, 7_ Jaén, 8_ Córdoba, 9_ Huelva
```

### Regenerar Trambahía y Cercanías de Cádiz

```bash
# Descarga el zip oficial de Renfe (toda España, ~2 MB):
#   https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip
# No hace falta descomprimirlo (de hecho, algunos descompresores fallan con él):
python3 scripts/build_renfe.py fomento_transit.zip 31T C data/cercanias-cadiz.json
python3 scripts/build_renfe.py fomento_transit.zip 31T T data/trambahia.json
python3 scripts/build_renfe.py fomento_transit.zip 10T C data/cercanias-madrid.json
python3 scripts/build_renfe.py fomento_transit 51T R data/rodalies-catalunya.json
```

`31T` es el núcleo de Cádiz, `10T` el de Madrid y `51T` el de Cataluña. La última letra filtra
por tipo: `C` para Cercanías o `R` para las rutas Rodalies de Cataluña (el GTFS `51T` usa códigos
R, RG, RL y RT). Otros núcleos se generan igual cambiando el prefijo.
El script puede tardar alrededor de un minuto porque el zip contiene un `stop_times.txt` muy
voluminoso. Si una parada queda a más de 300 m del trazado, usa distancias entre paradas y marca
ese sentido como aproximado en la app.

> Nota: el feed de Renfe dibuja algunos trazados en sentido contrario al del tren que los
> usa. El script lo detecta solo (prueba ambas orientaciones y se queda con la que encaja).

### Regenerar Metro de Madrid

```bash
# Carpeta descomprimida con routes, trips, stop_times, stops y shapes:
python3 scripts/build_metro_gtfs.py RUTA_GTFS data/madrid-metro.json
```

El script ajusta las paradas a los trazados del GTFS y calcula los km siguiendo la línea. Conserva
las rutas que ya existan en el JSON cuando el feed no trae viajes para ellas; en el feed recibido,
la línea 3 no tiene viajes y se mantiene desde los datos manuales anteriores.

### Regenerar TUSSAM Sevilla y Metro Ligero

```bash
# GTFS de TUSSAM (route_type 3 = autobús; route_type 0 = Metrocentro):
python3 scripts/build_gtfs_routes.py RUTA_GTFS 3 data/tussam-sevilla.json
python3 scripts/build_gtfs_routes.py RUTA_GTFS 0 data/metrocentro-sevilla.json
# GTFS CRTM de Metro Ligero (route_type 0):
python3 scripts/build_gtfs_routes.py RUTA_GTFS 0 data/metro-ligero-madrid.json
# GTFS del Metropolitano de Granada (route_type 0):
python3 scripts/build_gtfs_routes.py RUTA_GTFS 0 data/metro-granada.json
```

El generador usa `shapes.txt` para seguir la geometría cuando está disponible; si falta, suma
las distancias entre paradas y marca esos sentidos como aproximados.

### Regenerar autobuses de Madrid

```bash
# Cada carpeta (o .zip) contiene un GTFS del operador correspondiente. Copias recientes en
# Mobility Database: https://files.mobilitydatabase.org/mdb-791/latest.zip (interurbanos),
# mdb-2820 (urbanos del CRTM) y mdb-793 (EMT).
python3 scripts/build_madrid_buses.py gtfs_interurbanomadrid data/interurbanos-madrid.json
python3 scripts/build_madrid_buses.py gtfs_urbanomadrid data/urbano-madrid.json
python3 scripts/build_madrid_buses.py gtfs_emtmadrid data/emt-madrid.json
```

El generador usa todas las rutas de autobús del feed y sigue `shapes.txt`. Los sentidos con
trazado ausente o a más de 300 m de las paradas se marcan como aproximados.

El feed del CRTM junta a veces varias expediciones en un mismo viaje (hasta 25), seguidas,
entrelazadas o mezclando ida y vuelta. El generador se queda con un solo recorrido y descarta los
que van y vienen sin seguir el trazado; si no puede resolver alguno, avisa con «!!».

Las rutas que el feed lista sin ningún viaje se conservan tal como estaban en el JSON anterior. En
los datos actuales son las interurbanas 196, 223, 224, 224A, 226, 227, 229 y 819 y la urbana 5.

### Regenerar Metro y autobús de Barcelona (TMB)

```bash
# Carpeta descomprimida con los ficheros GTFS de TMB:
python3 scripts/build_barcelona_gtfs.py RUTA_GTFS 1,7 data/tmb-barcelona-metro.json
python3 scripts/build_barcelona_gtfs.py RUTA_GTFS 3 data/tmb-barcelona-bus.json
```

El tipo 1 incluye el metro y el tipo 7 el funicular FM; el tipo 3 corresponde a autobuses.
El generador sigue los trazados de `shapes.txt` y guarda cada variante de sentido con sus paradas.

### Operadores sin GTFS: paradas a mano (autobús urbano de Cádiz)

`manual/urbano-cadiz.txt` lista las paradas con sus coordenadas y el orden de cada sentido
(el formato está explicado en la cabecera del fichero). Para añadir o modificar una línea:
edita sus paradas y sus filas `sentido`, y ejecuta:

```bash
python3 scripts/build_manual.py manual/urbano-cadiz.txt data/urbano-cadiz.json
```

Los km se calculan encadenando la distancia en línea recta entre paradas consecutivas: en una
avenida recta queda ~1 % por debajo del trazado real, y en tramos con curvas, hasta ~6-10 %. La
app los marca como «≈» y el CSV lleva la columna `km_aprox`. (En Google Sheets no hay columna
de aproximado: se distinguen por la columna `ciudad`.)
El script avisa con «!!» si dos paradas consecutivas quedan a menos de 40 m o a más de 3 km,
que casi siempre es una errata en una coordenada.

Dos filas opcionales para casos puntuales:
- `tramo | id_origen | id_destino | metros` — fija a mano la distancia real entre dos paradas
  consecutivas concretas, para cuando el autobús rodea una manzana o un polideportivo y la
  línea recta se queda muy corta (ejemplo: tramo Cortadura–Complejo Deportivo en Cádiz).
- `cabecera | linea | sentido | Texto` — fija el texto que ve el usuario en el desplegable de
  sentido, para cuando la cabecera real de la línea no coincide con el nombre de la primera o
  última parada de ese sentido (ejemplo: la línea 1 de Cádiz se llama «Cortadura», aunque esa
  parada no sea ni la primera del sentido de ida ni la última del de vuelta).

### Regenerar los aeropuertos

```bash
pip install airportsdata
python3 scripts/build_airports.py
```

## Añadir otro operador

1. Genera su JSON con el script que corresponda y guárdalo en `data/`.
2. En `app.js`, dentro de `CIUDADES`, añade `data: "data/su-archivo.json"` a la entrada y su `zona`
   (la ciudad en la que se ofrece). Si la ciudad es nueva, defínela en `ZONAS`, en `logica.js`.
3. Añade el archivo a `ARCHIVOS` en `sw.js` y sube `VERSION`.

## Comprobar los cambios

```bash
node --test                            # lógica de la app y coherencia de los datos
python3 -m unittest discover tests     # generadores de datos
```

No hay que instalar nada más que Node y Python. GitHub los ejecuta también en cada pull request.
Los cálculos del urbano (km, nombres de los sentidos, colores, CSV) están en `logica.js`; `app.js` se ocupa
de su pantalla, del resumen, del historial y de la sincronización. El resto de medios se define en `medios.js`
(campos, listas y cálculos) y `formularios.js` los dibuja: para añadir un dato basta con añadirlo en `medios.js`.

## Actualizar la app tras cambios

Cada vez que cambies cualquier archivo, sube `VERSION` en `sw.js`; si no, el iPhone
seguirá mostrando la versión cacheada.

## Licencia

© 2026 Alejandro Morales. Todos los derechos reservados. El código es visible, pero no se
permite copiarlo, modificarlo, distribuirlo ni usarlo sin permiso del autor. Consulta
[LICENSE](LICENSE).

Los datos de transporte de `data/` y `manual/` no entran en esa reserva: siguen las licencias
de sus fuentes, que se detallan en [DATOS.md](DATOS.md).
