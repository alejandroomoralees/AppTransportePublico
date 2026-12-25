"""Tests de los generadores de datos con feeds GTFS mínimos.
Ejecutar con: python3 -m unittest discover tests"""
import csv, json, os, subprocess, sys, tempfile, unittest

SCRIPTS = os.path.join(os.path.dirname(__file__), "..", "scripts")
sys.path.insert(0, SCRIPTS)
from gtfs_lib import un_recorrido

# Paradas A..F en línea recta, separadas unos 1,1 km.
PARADAS = {s: (40 + i / 100, -3.7) for i, s in enumerate("ABCDEF")}
RECTO = [PARADAS[s] for s in "ABCDEF"]


class UnRecorrido(unittest.TestCase):
    def test_un_viaje_normal_no_cambia(self):
        self.assertEqual(un_recorrido(list("ABCD")), list("ABCD"))

    def test_una_circular_no_cambia(self):
        self.assertEqual(un_recorrido(list("ABCDA")), list("ABCDA"))

    def test_ida_y_vuelta_por_las_mismas_paradas_no_cambia(self):
        self.assertEqual(un_recorrido(list("ABCBA")), list("ABCBA"))

    def test_expediciones_seguidas_se_quedan_en_una(self):
        self.assertEqual(un_recorrido(list("ABCD" * 3)), list("ABCD"))

    def test_expediciones_entrelazadas_se_quedan_en_una(self):
        # La segunda sale de A cuando la primera va por C.
        self.assertEqual(un_recorrido(list("ABCADBCD")), list("ABCD"))

    def test_varias_vueltas_a_una_circular_se_quedan_en_una_cerrada(self):
        self.assertEqual(un_recorrido(list("ABCDABCDABCDA")), list("ABCDA"))

    def test_varias_vueltas_a_una_circular_que_repite_paradas(self):
        self.assertEqual(un_recorrido(list("ABCBD" * 2 + "A")), list("ABCBDA"))


class Generadores(unittest.TestCase):
    def generar(self, script, viajes, trazados, *args):
        """viajes: [(trip_id, direction_id, shape_id, paradas)]. Devuelve los sentidos de la línea 1."""
        with tempfile.TemporaryDirectory() as d:
            def escribir(nombre, cab, filas):
                with open(os.path.join(d, nombre), "w", encoding="utf-8", newline="") as f:
                    csv.writer(f).writerows([cab, *filas])
            tipo = args[0] if args else "3"
            escribir("routes.txt", ["route_id", "agency_id", "route_short_name", "route_long_name", "route_type", "route_color", "route_text_color"],
                     [["R1", "X", "1", "Alfa - Foxtrot", tipo, "112233", "FFFFFF"]])
            escribir("trips.txt", ["route_id", "trip_id", "direction_id", "shape_id", "trip_headsign"],
                     [["R1", t, dr, sh, ""] for t, dr, sh, _ in viajes])
            escribir("stop_times.txt", ["trip_id", "stop_id", "stop_sequence"],
                     [[t, s, n] for t, _, _, seq in viajes for n, s in enumerate(seq)])
            escribir("stops.txt", ["stop_id", "stop_name", "stop_lat", "stop_lon"],
                     [[s, "Parada " + s, la, lo] for s, (la, lo) in PARADAS.items()])
            escribir("shapes.txt", ["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"],
                     [[sh, la, lo, n] for sh, pts in trazados.items() for n, (la, lo) in enumerate(pts)])
            salida = os.path.join(d, "salida.json")
            r = subprocess.run([sys.executable, os.path.join(SCRIPTS, script), d, *args, salida], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            with open(salida, encoding="utf-8") as f:
                return next(iter(json.load(f)["routes"].values()))["dirs"]

    def paradas(self, sentidos):
        return sorted("".join(s for s, _ in d["stops"]) for d in sentidos.values())

    def test_madrid_varias_expediciones_en_un_viaje(self):
        for script, args in (("build_madrid_buses.py", ()), ("build_gtfs_routes.py", ("3",)), ("build_metro_gtfs.py", ())):
            with self.subTest(script):
                sentidos = self.generar(script, [("t1", "0", "s1", "ABCDEF" * 4), ("t2", "0", "s1", "ABCDE")], {"s1": RECTO}, *args)
                self.assertEqual(self.paradas(sentidos), ["ABCDEF"])
                self.assertNotIn("aprox", sentidos["0"])          # encaja en el trazado
                self.assertAlmostEqual(sentidos["0"]["stops"][-1][1], 5560, delta=10)

    def test_madrid_prefiere_un_viaje_limpio_a_otro_mas_largo_con_tramos_repetidos(self):
        # t1 mezcla un viaje completo y otro que empieza en B; t2 es el recorrido real.
        sentidos = self.generar("build_madrid_buses.py", [("t1", "0", "s1", "ABCDEFBCDEF"), ("t2", "0", "s1", "ABCDEF")], {"s1": RECTO})
        self.assertEqual(self.paradas(sentidos), ["ABCDEF"])

    def test_madrid_descarta_un_viaje_que_mezcla_ida_y_vuelta_si_hay_otro_bueno(self):
        sentidos = self.generar("build_madrid_buses.py", [("t1", "0", "s1", "AFBECD"), ("t2", "0", "s2", "ABCDEF")], {"s1": RECTO, "s2": RECTO})
        self.assertEqual(self.paradas(sentidos), ["ABCDEF"])

    def test_madrid_conserva_un_recorrido_aproximado_mas_largo_que_su_variante_corta(self):
        mal_dibujado = [(la, lo + 0.01) for la, lo in RECTO]       # a unos 850 m de las paradas
        sentidos = self.generar("build_madrid_buses.py", [("t1", "0", "s1", "ABCDEF"), ("t2", "0", "s2", "ABC")], {"s1": mal_dibujado, "s2": RECTO})
        self.assertEqual(self.paradas(sentidos), ["ABC", "ABCDEF"])

    def test_madrid_no_pierde_variantes_al_sustituir_una_repetida(self):
        # s4 repite las paradas de s2 con un trazado mejor: la sustituye sin pisar la de s3.
        lejos = [(la, lo + 0.002) for la, lo in RECTO]            # a unos 170 m
        sentidos = self.generar("build_madrid_buses.py",
                                [("t1", "0", "s1", "ABC"), ("t2", "0", "s2", "ABCD"), ("t3", "0", "s3", "ABCDE"), ("t4", "0", "s4", "ABCD")],
                                {"s1": RECTO, "s2": lejos, "s3": RECTO, "s4": RECTO})
        self.assertEqual(self.paradas(sentidos), ["ABC", "ABCD", "ABCDE"])

    def test_madrid_un_viaje_sin_trazado_queda_como_aproximado(self):
        sentidos = self.generar("build_madrid_buses.py", [("t1", "0", "", "ABC"), ("t2", "1", "s1", "CBA")], {"s1": RECTO[::-1]})
        self.assertEqual(self.paradas(sentidos), ["ABC", "CBA"])
        self.assertTrue(sentidos["0"]["aprox"])

    def test_barcelona_no_repite_sentidos_iguales(self):
        sentidos = self.generar("build_barcelona_gtfs.py",
                                [("t1", "0", "s1", "ABC"), ("t2", "0", "s2", "ABC"), ("t3", "1", "s3", "CBA")],
                                {"s1": RECTO, "s2": RECTO, "s3": RECTO[::-1]}, "3")
        self.assertEqual(self.paradas(sentidos), ["ABC", "CBA"])


if __name__ == "__main__":
    unittest.main()
