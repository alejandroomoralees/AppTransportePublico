"""Utilidades comunes para convertir feeds GTFS en los JSON que usa la PWA."""
import csv, io, math, os, zipfile
from collections import Counter

R_TIERRA = 6371008.8


class Fuente:
    """Carpeta con los .txt del GTFS, o el .zip directamente (se lee sin descomprimir)."""

    def __init__(self, ruta):
        self.ruta = ruta
        self.zip = zipfile.ZipFile(ruta) if ruta.lower().endswith(".zip") else None

    def abrir(self, nombre):
        if self.zip:
            return io.TextIOWrapper(self.zip.open(nombre), encoding="utf-8-sig", newline="")
        return open(os.path.join(self.ruta, nombre), encoding="utf-8-sig", newline="")

    def filas(self, nombre):
        """Filas como dict, con cabeceras y valores sin espacios (Renfe rellena con espacios)."""
        with self.abrir(nombre) as f:
            for row in csv.DictReader(f):
                yield {k.strip(): (v or "").strip() for k, v in row.items() if k}

    def stop_times_de(self, trip_ids):
        """(trip_id, stop_sequence, stop_id) solo de los viajes pedidos. Rápido con ficheros enormes."""
        with self.abrir("stop_times.txt") as f:
            r = csv.reader(f)
            cab = [c.strip() for c in next(r)]
            it, is_, iq = cab.index("trip_id"), cab.index("stop_id"), cab.index("stop_sequence")
            for row in r:
                t = row[it].strip()
                if t in trip_ids:
                    yield t, int(row[iq]), row[is_].strip()


MAX_TRAMOS_REPETIDOS = 0.15   # por encima, el viaje mezcla varias expediciones


def un_recorrido(seq):
    """Deja una sola expedicion cuando el feed junta varias bajo el mismo trip_id.
    El CRTM lo hace en algunas lineas: el viaje trae el recorrido repetido (hasta 25 veces) y, si
    las expediciones coinciden en la calle, con las paradas de unas y otras entrelazadas."""
    # Vueltas seguidas: ABCD ABCD -> ABCD. Si acaba donde empezo, el circuito se deja cerrado.
    for p in range(1, len(seq) // 2 + 1):
        if all(seq[i] == seq[i - p] for i in range(p, len(seq))):
            return seq[:p] if len(seq) % p == 0 else seq[:p + 1]
    # Un viaje parcial y luego vueltas seguidas desde la misma cabecera: valen las vueltas.
    for k in (i for i in range(1, len(seq)) if seq[i] == seq[0]):
        vuelta = un_recorrido(seq[k:])
        if len(vuelta) >= k and len(seq) - k >= 2 * (len(vuelta) - 1) and len(vuelta) < len(seq) - k:
            return vuelta
    # Entrelazadas: todas las paradas salen las mismas veces. La primera expedicion es la primera
    # en llegar a cada parada, asi que el orden de primera aparicion es el del recorrido.
    if len(set(Counter(seq).values())) == 1:
        return list(dict.fromkeys(seq))
    # Vueltas que no son del todo iguales: vale la primera, si ya pasa por casi todas las paradas.
    if tramos_repetidos(seq) > MAX_TRAMOS_REPETIDOS and seq[0] in seq[1:]:
        vuelta = seq[:seq.index(seq[0], 1) + 1]
        if len(set(vuelta)) >= 0.9 * len(set(seq)):
            return vuelta
    return seq


def tramos_repetidos(seq):
    """Fraccion de tramos (parada -> siguiente) que se repiten. En un recorrido real es casi 0,
    aunque pase dos veces por alguna parada; si es alta, son varios viajes mezclados."""
    tramos = list(zip(seq, seq[1:]))
    return 1 - len(set(tramos)) / len(tramos) if tramos else 0.0


def prioridad(seq):
    """Clave para elegir el viaje que representa un trazado: el de mas paradas, pero solo se
    recurre a uno con viajes mezclados si no hay otro."""
    return tramos_repetidos(seq) <= MAX_TRAMOS_REPETIDOS, len(seq)


def hav(lat1, lon1, lat2, lon2):
    """Distancia haversine en metros."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R_TIERRA * math.asin(math.sqrt(a))


def sinuosidad(lista, stops):
    """Longitud del recorrido entre la distancia de sus dos paradas mas alejadas: 1 en linea recta.
    Un viaje que mezcla ida y vuelta salta de una punta a otra y da valores muy altos."""
    pts = [(float(stops[s]["stop_lat"]), float(stops[s]["stop_lon"])) for s, _ in lista]
    extension = max(hav(*a, *b) for a in pts for b in pts)
    return (lista[-1][1] - lista[0][1]) / extension if extension else math.inf


def project(px, py, ax, ay, bx, by):
    """Proyecta P sobre el segmento AB (plano local). Devuelve (t, dist2)."""
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
    qx, qy = ax + t * dx, ay + t * dy
    return t, (px - qx) ** 2 + (py - qy) ** 2


def cumulative(pts):
    cum = [0.0]
    for i in range(1, len(pts)):
        cum.append(cum[-1] + hav(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]))
    return cum


def stop_offset(lat, lon, pts, cum, start_idx):
    """Metros a lo largo del trazado donde queda la parada, y a que distancia (m) del trazado esta.
    Solo busca desde start_idx en adelante para respetar el orden y evitar
    saltos en lineas circulares o con tramos que se solapan."""
    k = math.cos(math.radians(lat))
    best_d2, best_off, best_i = None, 0.0, start_idx
    for i in range(start_idx, len(pts) - 1):
        ax, ay = pts[i][1] * k, pts[i][0]
        bx, by = pts[i + 1][1] * k, pts[i + 1][0]
        t, d2 = project(lon * k, lat, ax, ay, bx, by)
        if best_d2 is None or d2 < best_d2:
            seg = cum[i + 1] - cum[i]
            best_d2, best_off, best_i = d2, cum[i] + t * seg, i
    dist_m = math.sqrt(best_d2) * (math.pi / 180 * R_TIERRA) if best_d2 is not None else 0.0
    return best_off, best_i, dist_m


M_POR_GRADO = math.pi / 180 * R_TIERRA
MARGEN_CANDIDATOS = 300   # m: pasadas del trazado que se consideran para cada parada
MAX_CANDIDATOS = 12
PESO_AVANCE = 0.005       # m de coste por m de trazado y parada: si la linea pasa dos veces junto a
                          # una parada, solo se elige la pasada posterior si queda claramente mas cerca
TOLERANCIA_RETROCESO = 50  # m que una parada puede proyectarse antes que la anterior sin penalizar


def candidatos(lat, lon, pts, cum):
    """Posibles puntos del trazado para una parada: el minimo local de distancia de cada
    pasada cercana (una linea puede pasar varias veces junto a la misma parada).
    Devuelve [(metros_a_lo_largo, distancia_m)] ordenado por metros."""
    k = math.cos(math.radians(lat))
    px, py = lon * k, lat
    proy = []
    for i in range(len(pts) - 1):
        t, d2 = project(px, py, pts[i][1] * k, pts[i][0], pts[i + 1][1] * k, pts[i + 1][0])
        proy.append((cum[i] + t * (cum[i + 1] - cum[i]), math.sqrt(d2) * M_POR_GRADO))
    dmin = min(d for _, d in proy)
    minimos = []
    for i, (off, d) in enumerate(proy):
        if d > dmin + MARGEN_CANDIDATOS:
            continue
        antes = proy[i - 1][1] if i > 0 else math.inf
        despues = proy[i + 1][1] if i + 1 < len(proy) else math.inf
        if d < antes and d <= despues:      # primer punto de cada valle
            minimos.append((off, d))
    minimos = sorted(minimos, key=lambda c: c[1])[:MAX_CANDIDATOS]
    return sorted(minimos)


def paradas_con_offset(seq, stops, pts):
    """seq: ids de parada en orden. pts: [(lat, lon)] del trazado.
    Devuelve ([[id, metros_desde_el_inicio_del_trazado], ...], distancia_maxima_parada_trazado_m).
    Sin trazado, acumula linea recta entre paradas consecutivas (y devuelve None como distancia).

    Con trazado, elige para todas las paradas a la vez la combinacion de pasadas que respeta el
    orden y deja las paradas mas cerca del trazado (programacion dinamica). Asi una parada no
    salta a una pasada posterior por la misma calle solo porque alli quede unos metros mas cerca."""
    out = []
    if len(pts) >= 2:
        cum = cumulative(pts)
        cands = [candidatos(float(stops[s]["stop_lat"]), float(stops[s]["stop_lon"]), pts, cum) for s in seq]
        # Para cada candidato de la parada actual: coste acumulado, candidato previo elegido y
        # distancia efectiva de la parada al trazado. Retroceder por el trazado no es posible:
        # se tolera un poco (paradas casi en el mismo punto) y, mas alla, cuenta como alejarse
        # del trazado, para que un trazado al reves o que no encaja de mas de 300 m y se descarte.
        coste = [d + PESO_AVANCE * off for off, d in cands[0]]
        pasos = [[(None, d) for _, d in cands[0]]]
        for n in range(1, len(seq)):
            nuevo, paso = [], []
            for off, d in cands[n]:
                mejor = (math.inf, None, d)
                for j, (off0, _) in enumerate(cands[n - 1]):
                    atras = off0 - off
                    if atras <= TOLERANCIA_RETROCESO:
                        c, ef = coste[j] + d + PESO_AVANCE * off, d
                    else:
                        c, ef = coste[j] + d + PESO_AVANCE * off + atras + 1000, d + atras
                    if c < mejor[0]:
                        mejor = (c, j, ef)
                nuevo.append(mejor[0])
                paso.append(mejor[1:])
            coste = nuevo
            pasos.append(paso)
        j = min(range(len(coste)), key=lambda i: coste[i])
        elegidos = []
        for n in range(len(seq) - 1, -1, -1):
            previo, ef = pasos[n][j]
            elegidos.append((cands[n][j][0], ef))
            j = previo
        elegidos.reverse()
        last_off, peor = 0.0, 0.0
        for s, (off, d) in zip(seq, elegidos):
            off = max(off, last_off)  # nunca retrocede
            last_off = off
            peor = max(peor, d)
            out.append([s, round(off)])
        return out, peor
    acc, prev = 0.0, None
    for s in seq:
        la, lo = float(stops[s]["stop_lat"]), float(stops[s]["stop_lon"])
        if prev:
            acc += hav(prev[0], prev[1], la, lo)
        prev = (la, lo)
        out.append([s, round(acc)])
    return out, None
