"""
WORLD DOMINION - geographic data pipeline.

Converts the user-supplied Natural Earth 10m cultural shapefiles into compact
GeoJSON layers and static seed metadata used by the browser game.

Inputs  (read-only, never modified):
 10m_cultural/10m_cultural/ne_10m_admin_0_countries.shp
 10m_cultural/10m_cultural/ne_10m_admin_1_states_provinces.shp
 10m_cultural/10m_cultural/ne_10m_populated_places_simple.shp

Outputs (public/data):
 countries.geojson            country polygons (properties: idx, id, name, iso2)
 provinces.geojson            province polygons, detailed (properties: idx, id, name, countryId)
 provinces_low.geojson        province polygons, low detail (same feature order/idx)
 cities.json                  populated places (capitals + cities)
 seed.json                    static country/province snapshot + provenance
 graph.json                   province adjacency: land + sea routes, indexed by feature idx

Coordinate reference system of inputs: WGS84 (EPSG:4326). Output: WGS84 lon/lat.
"""
from __future__ import annotations

import json
import math
import os
import sys
import time
from pathlib import Path

import shapefile
from shapely.geometry import box, shape, mapping
from shapely.geometry.polygon import orient
from shapely.strtree import STRtree
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "10m_cultural" / "10m_cultural"
OUT = ROOT / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)

COUNTRY_SIMPLIFY = 0.035
PROVINCE_SIMPLIFY = 0.022
PROVINCE_SIMPLIFY_LOW = 0.11
COORD_PRECISION = 3


def log(msg: str) -> None:
    print(f"[geo] {msg}", flush=True)


def s(v):
    """Normalise DBF value to clean string."""
    if v is None:
        return ""
    if isinstance(v, bytes):
        return v.decode("utf-8", "replace")
    return str(v).strip()


def f(v, default=0.0) -> float:
    try:
        if v is None or v == "":
            return default
        return float(v)
    except (TypeError, ValueError):
        return default


def valid_iso2(v: str) -> str:
    v = v.strip().upper()
    return v if len(v) == 2 and v.isalpha() else ""


def clean_geom(g):
    if g is None:
        return None
    if not g.is_valid:
        g = make_valid(g)
    # keep only polygonal parts
    if g.geom_type == "GeometryCollection":
        polys = [p for p in g.geoms if p.geom_type in ("Polygon", "MultiPolygon")]
        if not polys:
            return None
        from shapely.ops import unary_union

        g = unary_union(polys)
    if g.geom_type not in ("Polygon", "MultiPolygon"):
        return None
    if g.is_empty:
        return None
    if g.geom_type == "Polygon":
        g = orient(g, sign=1.0)
    else:
        g = type(g)([orient(p, sign=1.0) for p in g.geoms if not p.is_empty])
    return g


def round_coords(obj, nd=COORD_PRECISION):
    if isinstance(obj, (list, tuple)):
        if obj and isinstance(obj[0], (int, float)):
            return [round(float(x), nd) for x in obj]
        return [round_coords(x, nd) for x in obj]
    return obj


def geom_to_geojson_geom(g, nd=COORD_PRECISION):
    m = mapping(g)
    return {"type": m["type"], "coordinates": round_coords(m["coordinates"], nd)}


def haversine(lon1, lat1, lon2, lat2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def geodesic_area_km2(g):
    """Approximate polygon area on the sphere using an equal-area cylindrical projection."""
    if g is None:
        return 0.0
    lat0 = g.centroid.y
    k = math.cos(math.radians(max(-85.0, min(85.0, lat0))))
    return abs(g.area) * (111.32 ** 2) * k


def main():
    t0 = time.time()
    log("reading admin-0 countries")
    r0 = shapefile.Reader(str(SRC / "ne_10m_admin_0_countries"))
    countries = []
    country_geoms = {}
    for sr in r0.iterShapeRecords():
        rec = sr.record.as_dict()
        a3 = s(rec["ADM0_A3"])
        geom = clean_geom(shape(sr.shape.__geo_interface__))
        if geom is None:
            log(f"  skipping {a3}: no polygon geometry")
            continue
        iso2 = valid_iso2(s(rec.get("ISO_A2_EH"))) or valid_iso2(s(rec.get("ISO_A2")))
        iso3 = s(rec.get("ISO_A3_EH"))
        if not iso3 or iso3 == "-99":
            iso3 = s(rec.get("ISO_A3"))
        if not iso3 or iso3 == "-99":
            iso3 = a3
        country_geoms[a3] = geom
        countries.append(
            {
                "id": a3,
                "name": s(rec.get("ADMIN")) or s(rec.get("NAME")),
                "nameLong": s(rec.get("NAME_LONG")) or s(rec.get("FORMAL_EN")),
                "iso2": iso2,
                "iso3": iso3,
                "continent": s(rec.get("CONTINENT")),
                "subregion": s(rec.get("SUBREGION")),
                "regionUn": s(rec.get("REGION_UN")),
                "type": s(rec.get("TYPE")),
                "sovereign": s(rec.get("SOVEREIGNT")),
                "pop": max(0.0, f(rec.get("POP_EST"))),
                "gdp": max(0.0, f(rec.get("GDP_MD"))),
                "economyClass": s(rec.get("ECONOMY")),
                "incomeGroup": s(rec.get("INCOME_GRP")),
                "labelX": f(rec.get("LABEL_X"), geom.centroid.x),
                "labelY": f(rec.get("LABEL_Y"), geom.centroid.y),
                "areaSqKm": round(geodesic_area_km2(geom), 1),
            }
        )
    countries.sort(key=lambda c: c["name"])
    country_by_id = {c["id"]: c for c in countries}
    log(f"  {len(countries)} countries")

    # ---------------- provinces ----------------
    log("reading admin-1 states/provinces")
    r1 = shapefile.Reader(str(SRC / "ne_10m_admin_1_states_provinces"))
    provinces = []
    prov_geoms_full = []
    prov_country = []
    for sr in r1.iterShapeRecords():
        rec = sr.record.as_dict()
        a3 = s(rec.get("adm0_a3"))
        if a3 not in country_by_id:
            continue
        geom = clean_geom(shape(sr.shape.__geo_interface__))
        if geom is None:
            continue
        lat = f(rec.get("latitude"), geom.representative_point().y)
        lon = f(rec.get("longitude"), geom.representative_point().x)
        # label point must be usable; if clearly outside geometry bbox, use representative point
        minx, miny, maxx, maxy = geom.bounds
        if not (minx - 0.01 <= lon <= maxx + 0.01 and miny - 0.01 <= lat <= maxy + 0.01):
            rp = geom.representative_point()
            lon, lat = rp.x, rp.y
        provinces.append(
            {
                "idx": len(provinces),
                "id": s(rec.get("adm1_code")),
                "name": s(rec.get("name")) or s(rec.get("name_en")) or "Unnamed",
                "countryId": a3,
                "type": s(rec.get("type_en")) or "Province",
                "lat": round(lat, 4),
                "lon": round(lon, 4),
                "areaSqKm": round(geodesic_area_km2(geom), 1),
                "synthetic": False,
            }
        )
        prov_geoms_full.append(geom)
        prov_country.append(a3)
    log(f"  {len(provinces)} admin-1 provinces from shapefile")

    covered = {p["countryId"] for p in provinces}
    synthetic_count = 0
    for c in countries:
        if c["id"] in covered:
            continue
        geom = country_geoms[c["id"]]
        rp = geom.representative_point()
        provinces.append(
            {
                "idx": len(provinces),
                "id": f"SYN-{c['id']}",
                "name": c["name"],
                "countryId": c["id"],
                "type": "National territory",
                "lat": round(c["labelY"], 4),
                "lon": round(c["labelX"], 4),
                "areaSqKm": c["areaSqKm"],
                "synthetic": True,
            }
        )
        prov_geoms_full.append(geom)
        prov_country.append(c["id"])
        synthetic_count += 1
    log(f"  synthetic country-level territories: {synthetic_count}; total provinces {len(provinces)}")

    # ---------------- cities ----------------
    log("reading populated places")
    r2 = shapefile.Reader(str(SRC / "ne_10m_populated_places_simple"))
    cities = []
    capitals_by_country = {}
    for sr in r2.iterShapeRecords():
        rec = sr.record.as_dict()
        a3 = s(rec.get("adm0_a3"))
        if a3 not in country_by_id:
            continue
        pop = max(0.0, f(rec.get("pop_max")))
        cap = int(f(rec.get("adm0cap"))) == 1
        if pop <= 0 and not cap:
            continue
        city = {
            "id": int(f(rec.get("ne_id"))),
            "name": s(rec.get("name")) or s(rec.get("nameascii")),
            "nameascii": s(rec.get("nameascii")),
            "countryId": a3,
            "lat": round(f(rec.get("latitude")), 4),
            "lon": round(f(rec.get("longitude")), 4),
            "pop": int(pop),
            "cap": 1 if cap else 0,
            "rank": int(f(rec.get("scalerank"), 8)),
            "adm1": s(rec.get("adm1name")),
        }
        cities.append(city)
        if cap:
            capitals_by_country.setdefault(a3, []).append(city)
    cities.sort(key=lambda c: (-c["pop"], c["name"]))
    log(f"  {len(cities)} cities; {len(capitals_by_country)} countries with flagged capital")

    for c in countries:
        caps = capitals_by_country.get(c["id"], [])
        if caps:
            # prefer the largest flagged capital (handles South Africa / Bolivia multi-capital entries)
            cap = max(caps, key=lambda x: x["pop"])
            c["capital"] = cap["name"]
            c["capitalLat"] = cap["lat"]
            c["capitalLon"] = cap["lon"]
        else:
            c["capital"] = c["name"]
            c["capitalLat"] = round(c["labelY"], 4)
            c["capitalLon"] = round(c["labelX"], 4)

    # ---------------- adjacency graph (from detailed geometries) ----------------
    log("building adjacency graph (land borders + sea routes)")
    # Use a lightly simplified geometry for neighbour tests
    test_geoms = [g.simplify(0.01, preserve_topology=True) for g in prov_geoms_full]
    # guard against simplification producing empty geometry
    test_geoms = [tg if (tg is not None and not tg.is_empty) else g for tg, g in zip(test_geoms, prov_geoms_full)]
    tree = STRtree(test_geoms)
    n = len(provinces)
    land_sets = [set() for _ in range(n)]
    LAND_EPS = 0.03
    log("  land adjacency pairs...")
    for i, g in enumerate(test_geoms):
        minx, miny, maxx, maxy = g.bounds
        cand = tree.query(
            box(minx - LAND_EPS, miny - LAND_EPS, maxx + LAND_EPS, maxy + LAND_EPS),
            predicate="dwithin",
            distance=LAND_EPS,
        )
        for j in cand:
            j = int(j)
            if j <= i:
                continue
            if g.distance(test_geoms[j]) <= LAND_EPS:
                land_sets[i].add(j)
                land_sets[j].add(i)
    land_edges = sum(len(x) for x in land_sets) // 2
    log(f"  land adjacency edges: {land_edges}")

    # Sea routes: provinces that are close (<= SEA_EPS degrees) but not land-adjacent.
    SEA_EPS = 1.25  # ~140 km
    sea_sets = [set() for _ in range(n)]
    log("  short-range sea routes...")
    lats = [p["lat"] for p in provinces]
    lons = [p["lon"] for p in provinces]
    for i, g in enumerate(test_geoms):
        minx, miny, maxx, maxy = g.bounds
        cand = tree.query(
            box(minx - SEA_EPS, miny - SEA_EPS, maxx + SEA_EPS, maxy + SEA_EPS),
            predicate="dwithin",
            distance=SEA_EPS,
        )
        options = []
        for j in cand:
            j = int(j)
            if j == i or j in land_sets[i] or j in sea_sets[i]:
                continue
            # skip pairs already evaluated in reverse to keep symmetric choices cheap
            d = g.distance(test_geoms[j])
            if d <= 0.0005:
                continue
            if d <= SEA_EPS:
                # ground distance approximation (longitude degrees shrink with latitude)
                latm = (lats[i] + lats[j]) / 2
                dkm = haversine(lons[i], lats[i], lons[j], lats[j])
                options.append((dkm, j))
        options.sort()
        for dkm, j in options[:4]:
            if len(sea_sets[i]) >= 4:
                break
            # don't create sea edges that duplicate long land chains; cap at 4 per province
            sea_sets[i].add(j)
            sea_sets[j].add(i)

    # Internal connectivity: every province of a country must be reachable from its mainland.
    log("  internal sea connectivity...")
    by_country: dict[str, list[int]] = {}
    for i, p in enumerate(provinces):
        by_country.setdefault(p["countryId"], []).append(i)
    for a3, members in by_country.items():
        if len(members) <= 1:
            continue
        member_set = set(members)
        # connected components over land + sea edges restricted to this country
        seen = set()
        comps = []
        for m in members:
            if m in seen:
                continue
            stack = [m]
            seen.add(m)
            comp = []
            while stack:
                u = stack.pop()
                comp.append(u)
                for v in (land_sets[u] | sea_sets[u]):
                    if v in member_set and v not in seen:
                        seen.add(v)
                        stack.append(v)
            comps.append(comp)
        if len(comps) > 1:
            comps.sort(key=len, reverse=True)
            main = comps[0]
            for comp in comps[1:]:
                best = None
                for a in comp:
                    for b in main:
                        d = haversine(lons[a], lats[a], lons[b], lats[b])
                        if best is None or d < best[0]:
                            best = (d, a, b)
                if best:
                    _, a, b = best
                    sea_sets[a].add(b)
                    sea_sets[b].add(a)

    # Remote / island fallback: provinces with no external connection get strategic sea lanes.
    log("  strategic sea lanes for remote islands...")
    country_has_external = {a3: False for a3 in by_country}
    for i, p in enumerate(provinces):
        for j in land_sets[i] | sea_sets[i]:
            if prov_country[j] != prov_country[i]:
                country_has_external[prov_country[i]] = True

    def add_nearest_foreign(i: int, groups: list[int], limit: int):
        best = []
        for j in groups:
            if prov_country[j] == prov_country[i]:
                continue
            d = haversine(lons[i], lats[i], lons[j], lats[j])
            best.append((d, j))
        best.sort()
        added = 0
        for d, j in best:
            if added >= limit:
                break
            if j in sea_sets[i] or j in land_sets[i]:
                continue
            sea_sets[i].add(j)
            sea_sets[j].add(i)
            added += 1

    all_idx = list(range(n))
    for a3, members in by_country.items():
        if not country_has_external[a3]:
            for i in members:
                add_nearest_foreign(i, all_idx, 1)
    for i in range(n):
        if not land_sets[i] and not sea_sets[i]:
            add_nearest_foreign(i, all_idx, 2)
        elif not (land_sets[i] | sea_sets[i]):
            add_nearest_foreign(i, all_idx, 2)

    # Ensure every province has at least one land or sea neighbour.
    for i in range(n):
        if not land_sets[i] and not sea_sets[i]:
            add_nearest_foreign(i, all_idx, 1)

    sea_edges = sum(len(x) for x in sea_sets) // 2
    log(f"  sea route edges: {sea_edges}")

    # ---------------- write outputs ----------------
    log("writing countries.geojson")
    c_features = []
    for idx, c in enumerate(countries):
        c["idx"] = idx
        geoms = []
        # a country id must have one geometry; country_geoms keeps the admin-0 shape
        g = country_geoms[c["id"]].simplify(COUNTRY_SIMPLIFY, preserve_topology=True)
        if g is None or g.is_empty:
            g = country_geoms[c["id"]]
        c_features.append(
            {
                "type": "Feature",
                "properties": {"idx": idx, "id": c["id"], "name": c["name"], "iso2": c["iso2"]},
                "geometry": geom_to_geojson_geom(g, 3),
            }
        )
    with open(OUT / "countries.geojson", "w", encoding="utf-8") as fh:
        json.dump({"type": "FeatureCollection", "features": c_features}, fh, ensure_ascii=False, separators=(",", ":"))
    del c_features

    def write_provinces(tol: float, filename: str):
        feats = []
        for i, p in enumerate(provinces):
            g = prov_geoms_full[i].simplify(tol, preserve_topology=True)
            if g is None or g.is_empty:
                g = prov_geoms_full[i]
            feats.append(
                {
                    "type": "Feature",
                    "properties": {"idx": i, "id": p["id"], "name": p["name"], "countryId": p["countryId"]},
                    "geometry": geom_to_geojson_geom(g, 3 if tol < 0.05 else 2),
                }
            )
        with open(OUT / filename, "w", encoding="utf-8") as fh:
            json.dump({"type": "FeatureCollection", "features": feats}, fh, ensure_ascii=False, separators=(",", ":"))

    log("writing provinces.geojson")
    write_provinces(PROVINCE_SIMPLIFY, "provinces.geojson")
    log("writing provinces_low.geojson")
    write_provinces(PROVINCE_SIMPLIFY_LOW, "provinces_low.geojson")

    log("writing cities.json")
    with open(OUT / "cities.json", "w", encoding="utf-8") as fh:
        json.dump(cities, fh, ensure_ascii=False, separators=(",", ":"))

    log("writing graph.json")
    with open(OUT / "graph.json", "w", encoding="utf-8") as fh:
        json.dump(
            {
                "land": [sorted(x) for x in land_sets],
                "sea": [sorted(x) for x in sea_sets],
            },
            fh,
            separators=(",", ":"),
        )

    log("writing seed.json")
    seed = {
        "source": {
            "dataset": "Natural Earth Vector 1:10m Cultural (public domain)",
            "layers": [
                "ne_10m_admin_0_countries",
                "ne_10m_admin_1_states_provinces",
                "ne_10m_populated_places_simple",
            ],
            "crs": "WGS84 (EPSG:4326)",
            "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "notes": "Population and GDP are Natural Earth estimates; gameplay statistics are scenario assumptions layered on this snapshot.",
        },
        "countries": countries,
        "provinces": provinces,
    }
    with open(OUT / "seed.json", "w", encoding="utf-8") as fh:
        json.dump(seed, fh, ensure_ascii=False, separators=(",", ":"))

    log("sizes:")
    for fn in ["countries.geojson", "provinces.geojson", "provinces_low.geojson", "cities.json", "graph.json", "seed.json"]:
        size = (OUT / fn).stat().st_size
        log(f"  {fn:26s} {size/1024/1024:6.2f} MB")
    log(f"done in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
