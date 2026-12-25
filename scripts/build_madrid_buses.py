#!/usr/bin/env python3
"""Build compact bus route/stops JSON from CRTM or EMT GTFS folders.

Usage: python build_madrid_buses.py GTFS_DIR OUTPUT [ROUTE_ID_PREFIX]
Examples:
  python build_madrid_buses.py gtfs_interurbanomadrid data/interurbanos-madrid.json
  python build_madrid_buses.py gtfs_urbanomadrid data/urbano-madrid.json 9__
  python build_madrid_buses.py gtfs_emtmadrid data/emt-madrid.json
"""
import json
import math
import os
import re
import sys
from collections import defaultdict
from gtfs_lib import MAX_TRAMOS_REPETIDOS, Fuente, paradas_con_offset, prioridad, sinuosidad, tramos_repetidos, un_recorrido

if len(sys.argv) not in (3, 4):
    sys.exit(__doc__)
GTFS, OUT = sys.argv[1:3]
PREFIX = sys.argv[3] if len(sys.argv) == 4 else ""
MAX_WINDING_RATIO = 2
source = Fuente(GTFS)
routes = {r["route_id"]: r for r in source.filas("routes.txt")
          if r.get("route_type") == "3" and r["route_id"].startswith(PREFIX)}
trips = {t["trip_id"]: t for t in source.filas("trips.txt") if t["route_id"] in routes}
print(f"Routes: {len(routes)}; trips: {len(trips)}; prefix: {PREFIX or '(all)'}")
if not routes or not trips:
    sys.exit("No bus routes or trips matched the selected feed/prefix.")

# Use the fullest trip for every route, direction and shape, preserving branch variants.
seqs = defaultdict(list)
for trip_id, sequence, stop_id in source.stop_times_de(set(trips)):
    seqs[trip_id].append((sequence, stop_id))
seqs = {tid: un_recorrido([sid for _, sid in sorted(rows)]) for tid, rows in seqs.items()}
groups = defaultdict(list)
for tid, trip in trips.items():
    if tid in seqs:
        groups[(trip["route_id"], trip.get("direction_id") or "0", trip.get("shape_id") or "")].append(tid)
# Candidate stop sequences of every pattern, the fullest first and mixed trips last.
patterns = {key: sorted({tuple(seqs[tid]): tid for tid in ids}.items(), key=lambda item: prioridad(item[0]), reverse=True)
            for key, ids in groups.items()}
print(f"Patterns: {len(patterns)}")

stops_all = {s["stop_id"]: s for s in source.filas("stops.txt")}
needed_shapes = {key[2] for key in patterns if key[2]}
shape_points = defaultdict(list)
for row in source.filas("shapes.txt"):
    if row["shape_id"] in needed_shapes:
        shape_points[row["shape_id"]].append((int(row["shape_pt_sequence"]), float(row["shape_pt_lat"]), float(row["shape_pt_lon"])))
for points in shape_points.values():
    points.sort()

routes_by_id = defaultdict(list)
for key in sorted(patterns):
    routes_by_id[key[0]].append(key)


def fit(sequence, points):
    """Stop offsets along the shape in its best orientation, and how far the worst stop is from it."""
    if len(points) < 2:
        return None, math.inf                       # without a shape there is nothing to fit
    return min((paradas_con_offset(sequence, stops_all, points),
                paradas_con_offset(sequence, stops_all, points[::-1])), key=lambda item: item[1])


out_routes, used_stops = {}, set()
approx_count = 0
for route_id, route_groups in routes_by_id.items():
    route = routes[route_id]
    code = route.get("route_short_name", "").strip() or route_id
    long_name = re.sub(r"\s+", " ", route.get("route_long_name", "")).strip()
    entry = {"code": code, "name": re.sub(r"\s*-\s*", " – ", long_name),
             "color": route.get("route_color") or "555555",
             "textColor": route.get("route_text_color") or "FFFFFF", "dirs": {}}
    seen_sequences, variants = {}, defaultdict(int)
    for _, direction, shape_id in route_groups:
        points = [(lat, lon) for _, lat, lon in shape_points.get(shape_id, [])]
        # The fullest trip that fits the shape: some long ones mix runs and do not follow it.
        chosen = None
        for stop_ids, trip_id in patterns[(route_id, direction, shape_id)]:
            sequence = [sid for sid in stop_ids if sid in stops_all]
            if len(sequence) < 2:
                continue
            option = (sequence, trip_id, *fit(sequence, points))
            chosen = chosen or option
            # A trip with only the termini fits any shape, but it does not replace the real route.
            if option[3] <= 300 and len(sequence) * 3 > len(chosen[0]):
                chosen = option
                break
        if not chosen:
            continue
        sequence, tid, result, worst = chosen
        if tramos_repetidos(sequence) > MAX_TRAMOS_REPETIDOS:
            print(f"  !! {code} direction {direction} shape {shape_id}: trip {tid} mixes several runs "
                  f"({len(sequence)} stops); review it by hand")
        approx = worst > 300
        if approx:
            result, _ = paradas_con_offset(sequence, stops_all, [])
        signature = (direction, tuple(sequence))
        candidate = {"headsign": trips[tid].get("trip_headsign", ""), "stops": result}
        if approx:
            candidate["aprox"] = True
        # Duplicate shape variants with the same stops: keep the most reliable geometry.
        previous = seen_sequences.get(signature)
        if previous is not None:
            old_data, old_worst = previous
            if approx and not old_data.get("aprox") or approx == old_data.get("aprox", False) and worst >= old_worst:
                continue
            key = old_data["key"]                     # takes the place of the one it improves
        else:
            key = f"{direction}-{variants[direction]}" if variants[direction] else direction
            variants[direction] += 1
        entry["dirs"][key] = candidate
        seen_sequences[signature] = (dict(candidate, key=key), worst)
    # Some trips mix outward and return runs: they do not fit their shape and zigzag between both.
    # They are useless when the same direction has patterns that do fit.
    winding = {key: sinuosidad(pattern["stops"], stops_all) for key, pattern in entry["dirs"].items()}
    for key, pattern in list(entry["dirs"].items()):
        fitted = [winding[k] for k, p in entry["dirs"].items() if k.split("-")[0] == key.split("-")[0] and not p.get("aprox")]
        if pattern.get("aprox") and fitted and winding[key] > MAX_WINDING_RATIO * max(fitted):
            print(f"  Dropped {code}/{key}: it zigzags {winding[key]:.1f}x its extent, its fitted variants {max(fitted):.1f}x")
            del entry["dirs"][key]
    for pattern in entry["dirs"].values():
        sequence = [sid for sid, _ in pattern["stops"]]
        approx_count += bool(pattern.get("aprox"))
        if sequence[0] == sequence[-1]:
            entry["circular"] = True
        used_stops.update(sequence)
    if entry["dirs"]:
        out_routes[route_id] = entry

stops_out = {sid: [stops_all[sid]["stop_name"], round(float(stops_all[sid]["stop_lat"]), 5), round(float(stops_all[sid]["stop_lon"]), 5)] for sid in used_stops}
# Routes listed in the feed without trips keep what the output file already had for them.
if os.path.isfile(OUT):
    with open(OUT, encoding="utf-8") as f:
        previous_data = json.load(f)
    for route_id in routes.keys() - out_routes.keys():
        kept = previous_data["routes"].get(route_id)
        if kept:
            print(f"  Kept {kept['code']} from the previous file: the feed has no trips for it")
            out_routes[route_id] = kept
            for pattern in kept["dirs"].values():
                for sid, _ in pattern["stops"]:
                    stops_out.setdefault(sid, previous_data["stops"][sid])

out = {
    "fuente": "crtm-gtfs" + (":" + PREFIX if PREFIX else "") if routes and next(iter(routes.values())).get("agency_id") == "CRTM" else "emt-gtfs",
    "stops": dict(sorted(stops_out.items())),
    "routes": dict(sorted(out_routes.items(), key=lambda item: (re.sub(r"\d+", lambda m: m.group().zfill(6), item[1]["code"].casefold()), item[0]))),
}
os.makedirs(os.path.dirname(OUT) or ".", exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print(f"OK: {OUT} ({os.path.getsize(OUT)/1024:.0f} KB), {len(out_routes)} routes, {len(stops_out)} stops, {approx_count} approximate patterns")

