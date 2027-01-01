# Fuentes y licencias de los datos

Los ficheros de `data/` y `manual/` son **datos tratados**: a partir del GTFS (o de las
coordenadas) de cada fuente se han extraído las paradas de cada sentido y se han calculado
las distancias a lo largo del trazado. No son los datos originales ni una copia de ellos.

Ninguno de estos organismos participa en esta app, la patrocina ni la respalda. Los datos se
ofrecen tal como se publicaron, sin garantía de que sean exactos, completos o actuales.

| Ficheros | Fuente | Licencia y atribución | Tratados |
|---|---|---|---|
| `interurbanos-madrid.json`, `urbano-madrid.json`, `madrid-metro.json`, `metro-ligero-madrid.json` | Consorcio Regional de Transportes de Madrid (CRTM) | [Licencia de datos abiertos del CRTM](https://www.crtm.es/licencia-de-uso/). Atribución: «Powered by CRTM» con enlace a [crtm.es](https://www.crtm.es). Los datos se ofrecen bajo el mismo tipo de licencia. | oct. y dic. 2026 |
| `emt-madrid.json` | EMT Madrid (Ayuntamiento de Madrid), vía [datos.madrid.es](https://datos.madrid.es) y Mobility Database | Condiciones de uso de datos.madrid.es. Atribución: «Origen de los datos: EMT Madrid». | dic. 2026 |
| `cercanias-cadiz.json`, `cercanias-madrid.json`, `rodalies-catalunya.json`, `trambahia.json` | Renfe Operadora, [data.renfe.com](https://data.renfe.com) | [Condiciones legales de Renfe Data](https://data.renfe.com/legal). Atribución: «Origen de los datos: Renfe Operadora». | sept. y oct. 2026 |
| `bahia-cadiz.json` | Consorcio de Transportes de Andalucía (Junta de Andalucía) | Datos abiertos de la Junta de Andalucía. Atribución: «Origen de los datos: Consorcio de Transportes de Andalucía». | dic. 2026 |
| `tussam-sevilla.json`, `metrocentro-sevilla.json` | TUSSAM, vía el Punto de Acceso Nacional de Transporte Multimodal | [Licencia de datos abiertos del Ministerio de Transportes](https://nap.transportes.gob.es/licencia-datos). Atribución: «Powered by MITRAMS» con enlace a [transportes.gob.es](https://www.transportes.gob.es). | oct. 2026 |
| `metro-granada.json` | Agencia de Obra Pública de la Junta de Andalucía | Datos abiertos de la Junta de Andalucía. Atribución: «Origen de los datos: Junta de Andalucía». | oct. 2026 |
| `tmb-barcelona-metro.json`, `tmb-barcelona-bus.json` | Transports Metropolitans de Barcelona (TMB) | Condiciones del [portal de desarrolladores de TMB](https://developer.tmb.cat). Atribución: «Origen de los datos: TMB». | oct. 2026 |
| `urbano-cadiz.json`, `manual/urbano-cadiz.txt` | © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright) (todas las líneas) y orden de paradas del Ayuntamiento de Cádiz | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Estos ficheros se ofrecen bajo ODbL. | dic. 2026 |
| `madrid-metro.json` (línea 3), `manual/madrid-metro.txt` | Coordenadas de estaciones tomadas de Wikipedia | Datos de hecho (coordenadas). | sept. 2026 |
| `aeropuertos.json` | [airportsdata](https://github.com/mborsetti/airportsdata), © Mike Borsetti | Licencia MIT. | ene. 2027 |

Los iconos de los medios (`icons/transport/`: `urbano`, `coche`, `tren`, `autobus`, `avion`, `otros`, `pasos`, `gastos`, `viajes` y
`abonos`) usan dibujos de [Material Icons](https://fonts.google.com/icons) de Google, con licencia Apache 2.0.

La app muestra estas atribuciones en «Información → Fuentes de los datos» y en la nota del
final de la página. Si regeneras un fichero, actualiza aquí y en `index.html` la fecha de
tratamiento.
