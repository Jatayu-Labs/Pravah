"""Generate a ~5 km grid of pilot zones in Uttarakhand and seed Supabase with terrain features."""

import math
import os
import time
from pathlib import Path
import psycopg2
import requests
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

# Pilot bounding box: Rudraprayag / Chamoli / Uttarkashi belt (Uttarakhand)
LAT_MIN, LAT_MAX = 30.30, 30.80
LON_MIN, LON_MAX = 78.85, 79.45
STEP_LAT = 0.045  # ~5.0 km
STEP_LON = 0.052  # ~5.0 km at 30.5 deg N

OPEN_METEO_ELEVATION_URL = "https://api.open-meteo.com/v1/elevation"


def assign_region(lat: float, lon: float) -> str:
    if lon < 79.00:
        return "Uttarkashi"
    if lat < 30.55 and lon < 79.20:
        return "Rudraprayag"
    return "Chamoli"


def fallback_elevation(lat: float, lon: float) -> float:
    """Deterministic Himalayan elevation approximation (meters) if API is rate-limited."""
    # Elevation generally increases NE toward Greater Himalayas
    base = 1100.0 + (lat - LAT_MIN) * 4200.0 + (lon - LON_MIN) * 1800.0
    ridge = 350.0 * math.sin((lat - LAT_MIN) * 45.0) * math.cos((lon - LON_MIN) * 40.0)
    return round(max(600.0, base + ridge), 1)


def fetch_elevations(coords: list[tuple[float, float]]) -> list[float]:
    """Fetch elevations in batches of 100 from Open-Meteo Elevation API, with deterministic fallback."""
    results: list[float] = []
    for i in range(0, len(coords), 100):
        batch = coords[i : i + 100]
        lats = ",".join(f"{lat:.5f}" for lat, _ in batch)
        lons = ",".join(f"{lon:.5f}" for _, lon in batch)
        try:
            resp = requests.get(
                OPEN_METEO_ELEVATION_URL,
                params={"latitude": lats, "longitude": lons},
                timeout=15,
            )
            if resp.status_code == 429:
                print("Open-Meteo elevation rate-limited (429); using deterministic Himalayan DEM fallback.")
                return [fallback_elevation(lat, lon) for lat, lon in coords]
            resp.raise_for_status()
            elevs = resp.json().get("elevation", [])
            results.extend(float(e) for e in elevs)
            if i + 100 < len(coords):
                time.sleep(0.5)
        except requests.RequestException as exc:
            print(f"Open-Meteo elevation error ({exc}); using deterministic Himalayan DEM fallback.")
            return [fallback_elevation(lat, lon) for lat, lon in coords]
    return results


def compute_terrain(elevs_3x3: list[float], cell_w_m: float, cell_h_m: float) -> dict:
    """Compute elevation_mean, slope_mean (deg), slope_max (deg), relief (m), drainage_density."""
    elev_mean = sum(elevs_3x3) / len(elevs_3x3)
    relief = max(elevs_3x3) - min(elevs_3x3)

    # 3x3 grid indices:
    # 0 1 2
    # 3 4 5
    # 6 7 8
    dx = cell_w_m / 2.0
    dy = cell_h_m / 2.0
    slopes: list[float] = []
    pairs = [
        (0, 1, dx), (1, 2, dx), (3, 4, dx), (4, 5, dx), (6, 7, dx), (7, 8, dx),
        (0, 3, dy), (3, 6, dy), (1, 4, dy), (4, 7, dy), (2, 5, dy), (5, 8, dy),
    ]
    for a, b, dist in pairs:
        rise = abs(elevs_3x3[a] - elevs_3x3[b])
        slopes.append(math.degrees(math.atan2(rise, dist)))

    slope_mean = sum(slopes) / len(slopes)
    slope_max = max(slopes)
    # Proxy drainage density (km/km^2) scaled by relief & slope
    drainage_density = round(1.2 + (relief / 1000.0) * 1.5 + (slope_mean / 45.0) * 0.8, 3)

    return {
        "elevation_mean": round(elev_mean, 1),
        "slope_mean": round(slope_mean, 2),
        "slope_max": round(slope_max, 2),
        "relief": round(relief, 1),
        "drainage_density": drainage_density,
    }


def main() -> None:
    cells: list[dict] = []
    sample_coords: list[tuple[float, float]] = []

    lat = LAT_MIN
    row = 0
    while lat < LAT_MAX - 1e-6:
        lon = LON_MIN
        col = 0
        while lon < LON_MAX - 1e-6:
            lat0, lat1 = lat, lat + STEP_LAT
            lon0, lon1 = lon, lon + STEP_LON
            clat = (lat0 + lat1) / 2.0
            clon = (lon0 + lon1) / 2.0

            # 3x3 sample points inside the cell
            for r_frac in (0.15, 0.5, 0.85):
                for c_frac in (0.15, 0.5, 0.85):
                    sample_coords.append((lat0 + r_frac * STEP_LAT, lon0 + c_frac * STEP_LON))

            region = assign_region(clat, clon)
            cells.append({
                "name": f"{region[:3].upper()}-R{row:02d}C{col:02d}",
                "region": region,
                "lat0": lat0, "lat1": lat1,
                "lon0": lon0, "lon1": lon1,
                "clat": clat, "clon": clon,
            })
            lon += STEP_LON
            col += 1
        lat += STEP_LAT
        row += 1

    print(f"Generated {len(cells)} grid cells. Fetching DEM elevations for {len(sample_coords)} points...")
    elevations = fetch_elevations(sample_coords)

    cell_h_m = STEP_LAT * 111_320.0
    cell_w_m = STEP_LON * 111_320.0 * math.cos(math.radians(30.55))

    db_url = os.environ["DATABASE_URL"]
    with psycopg2.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute("select count(*) from zones;")
            existing = cur.fetchone()[0]
            if existing > 0:
                print(f"Clearing {existing} existing zones...")
                cur.execute("truncate table zones cascade;")

            for idx, cell in enumerate(cells):
                elevs_3x3 = elevations[idx * 9 : (idx + 1) * 9]
                terrain = compute_terrain(elevs_3x3, cell_w_m, cell_h_m)
                wkt_poly = (
                    f"POLYGON(({cell['lon0']} {cell['lat0']}, "
                    f"{cell['lon1']} {cell['lat0']}, "
                    f"{cell['lon1']} {cell['lat1']}, "
                    f"{cell['lon0']} {cell['lat1']}, "
                    f"{cell['lon0']} {cell['lat0']}))"
                )
                wkt_pt = f"POINT({cell['clon']} {cell['clat']})"
                cur.execute(
                    """
                    insert into zones (
                      name, region, geom, centroid,
                      elevation_mean, slope_mean, slope_max, relief, drainage_density
                    ) values (
                      %s, %s,
                      ST_GeomFromText(%s, 4326),
                      ST_GeomFromText(%s, 4326),
                      %s, %s, %s, %s, %s
                    )
                    """,
                    (
                        cell["name"],
                        cell["region"],
                        wkt_poly,
                        wkt_pt,
                        terrain["elevation_mean"],
                        terrain["slope_mean"],
                        terrain["slope_max"],
                        terrain["relief"],
                        terrain["drainage_density"],
                    ),
                )
        conn.commit()

    print(f"Seeded {len(cells)} zones into Supabase.")


if __name__ == "__main__":
    main()
