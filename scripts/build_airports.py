#!/usr/bin/env python3
"""Genera data/aeropuertos.json a partir del paquete «airportsdata» (licencia MIT, Mike Borsetti).

    pip install airportsdata
    python3 scripts/build_airports.py

Cada aeropuerto con código IATA queda como [nombre, país, huso, latitud, longitud]. El huso es la posición
en la lista «husos». La app lo usa para poner la hora local de cada aeropuerto y calcular la línea recta.
"""
import json
import re
from pathlib import Path

# Nombres en español, y los que hacen falta para distinguir los de una misma ciudad.
NOMBRES = {
    "XRY": "Jerez", "AGP": "Málaga", "LEI": "Almería", "RMU": "Murcia", "PMI": "Palma de Mallorca", "MAH": "Menorca",
    "OVD": "Asturias", "LCG": "A Coruña", "TFN": "Tenerife Norte", "TFS": "Tenerife Sur", "LPA": "Gran Canaria",
    "ACE": "Lanzarote", "FUE": "Fuerteventura", "SPC": "La Palma", "LIS": "Lisboa", "OPO": "Oporto",
    "LGW": "Londres Gatwick", "LHR": "Londres Heathrow", "STN": "Londres Stansted", "LTN": "Londres Luton", "LCY": "Londres City",
    "DUB": "Dublín", "EDI": "Edimburgo", "CDG": "París Charles de Gaulle", "ORY": "París Orly", "BVA": "París Beauvais",
    "MRS": "Marsella", "NCE": "Niza", "FCO": "Roma Fiumicino", "CIA": "Roma Ciampino", "MXP": "Milán Malpensa", "LIN": "Milán Linate",
    "BGY": "Milán Bérgamo", "VCE": "Venecia Marco Polo", "TSF": "Venecia Treviso", "BLQ": "Bolonia", "NAP": "Nápoles", "AMS": "Ámsterdam",
    "BRU": "Bruselas", "CRL": "Bruselas Charleroi", "FRA": "Fráncfort", "HHN": "Fráncfort Hahn", "MUC": "Múnich", "BER": "Berlín",
    "HAM": "Hamburgo", "CGN": "Colonia", "VIE": "Viena", "ZRH": "Zúrich", "GVA": "Ginebra", "CPH": "Copenhague", "ARN": "Estocolmo Arlanda",
    "NYO": "Estocolmo Skavsta", "BMA": "Estocolmo Bromma", "PRG": "Praga", "WAW": "Varsovia", "KRK": "Cracovia", "ATH": "Atenas",
    "RAK": "Marrakech", "TNG": "Tánger", "FEZ": "Fez", "JFK": "Nueva York JFK", "EWR": "Nueva York Newark", "LGA": "Nueva York LaGuardia",
    "IST": "Estambul", "SAW": "Estambul Sabiha Gökçen",
}


def nombre(codigo, a):
    """Ciudad y, si el aeropuerto se llama de otra forma, también su nombre."""
    if codigo in NOMBRES:
        return NOMBRES[codigo]
    propio = re.sub(r"\b(International|Intl|Regional|Municipal|Airport|Airfield|Air Base)\b", "", a["name"])
    propio = re.sub(r"\s+", " ", propio).strip(" -/")
    ciudad = a["city"].strip()
    if not ciudad:
        return propio or codigo
    return ciudad if not propio or propio.lower() in ciudad.lower() or ciudad.lower() in propio.lower() else f"{ciudad} ({propio})"


def construir(aeropuertos):
    husos = sorted({a["tz"] for a in aeropuertos.values()})
    return {
        "husos": husos,
        "aeropuertos": {
            codigo: [nombre(codigo, a), a["country"], husos.index(a["tz"]), round(a["lat"], 3), round(a["lon"], 3)]
            for codigo, a in sorted(aeropuertos.items())
        },
    }


if __name__ == "__main__":
    import airportsdata

    destino = Path(__file__).resolve().parent.parent / "data" / "aeropuertos.json"
    destino.write_text(json.dumps(construir(airportsdata.load("IATA")), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(destino, destino.stat().st_size // 1024, "KB")
