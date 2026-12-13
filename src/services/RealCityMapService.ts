import {
  CITY_COORDS,
  buildDefaultCityBlueprint,
  type CityBlueprint,
  type CityFootprintPoly,
  type CityRoadSegment,
} from '../config/cityBlueprints';

const OSM_CACHE_PREFIX = 'machchhar_osm_city_v1_';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

interface OverpassNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
}

interface OverpassWay {
  type: 'way';
  id: number;
  nodes: number[];
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: Array<OverpassNode | OverpassWay>;
}

function latLonToMeters(
  lat: number,
  lon: number,
  centerLat: number,
  centerLng: number
): [number, number] {
  const cosLat = Math.cos((centerLat * Math.PI) / 180);
  const x = (lon - centerLng) * 111320 * cosLat;
  const z = -(lat - centerLat) * 111320;
  return [Number(x.toFixed(2)), Number(z.toFixed(2))];
}

function polygonCenter(pts: [number, number][]): [number, number] {
  let sx = 0;
  let sz = 0;
  for (const [x, z] of pts) {
    sx += x;
    sz += z;
  }
  const n = Math.max(1, pts.length);
  return [sx / n, sz / n];
}

function clampArena<T extends [number, number]>(pt: T): boolean {
  return Math.abs(pt[0]) <= 58 && Math.abs(pt[1]) <= 58;
}

class RealCityMapService {
  private memoryCache = new Map<string, CityBlueprint>();

  getCityBlueprint(cityName: string): CityBlueprint {
    const key = cityName in CITY_COORDS ? cityName : 'Bengaluru';
    const mem = this.memoryCache.get(key);
    if (mem) return mem;

    try {
      const raw = localStorage.getItem(`${OSM_CACHE_PREFIX}${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CityBlueprint;
        if (parsed && Array.isArray(parsed.buildings) && parsed.buildings.length > 0) {
          this.memoryCache.set(key, parsed);
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }

    const def = buildDefaultCityBlueprint(key);
    this.memoryCache.set(key, def);
    return def;
  }

  hasLiveOsmCache(cityName: string): boolean {
    return this.getCityBlueprint(cityName).source === 'osm_live';
  }

  /**
   * Resolves any custom real-world locality via OpenStreetMap Nominatim (free, zero key).
   */
  async searchCityCoords(query: string): Promise<{ lat: number; lng: number; displayName: string } | null> {
    const q = query.trim();
    if (!q) return null;
    try {
      const controller = new AbortController();
      const t = window.setTimeout(() => controller.abort(), 5000);
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(t);
      if (!res.ok) return null;
      const rows = (await res.json()) as Array<{ lat?: string; lon?: string; display_name?: string }>;
      const first = rows[0];
      if (!first?.lat || !first?.lon) return null;
      return {
        lat: Number(first.lat),
        lng: Number(first.lon),
        displayName: (first.display_name ?? q).split(',').slice(0, 2).join(', '),
      };
    } catch {
      return null;
    }
  }

  /**
   * Queries free OpenStreetMap Overpass API around real lat/lng (~170m x 170m neighborhood block)
   * and converts real building polygons + roads into Three.js metric coordinates.
   */
  async fetchLiveOsmCity(
    cityName: string,
    overrideCoords?: { lat: number; lng: number; neighborhood?: string }
  ): Promise<CityBlueprint> {
    const meta = CITY_COORDS[cityName] ?? CITY_COORDS.Bengaluru;
    const base = buildDefaultCityBlueprint(meta.city);
    const centerLat = overrideCoords?.lat ?? meta.lat;
    const centerLng = overrideCoords?.lng ?? meta.lng;
    const deltaLat = 0.00072; // ~80m N/S radius
    const deltaLng = 0.00076; // ~80m E/W radius
    const bbox = `${(centerLat - deltaLat).toFixed(6)},${(centerLng - deltaLng).toFixed(6)},${(centerLat + deltaLat).toFixed(6)},${(centerLng + deltaLng).toFixed(6)}`;

    const query = `
      [out:json][timeout:8];
      (
        way["building"](${bbox});
        way["highway"~"primary|secondary|tertiary|residential|living_street|pedestrian|service"](${bbox});
      );
      (._;>;);
      out body;
    `.trim();

    let payload: OverpassResponse | null = null;
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 7500);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          payload = (await res.json()) as OverpassResponse;
          if (payload?.elements?.length) break;
        }
      } catch {
        // try mirror / fallback cleanly
      }
    }

    if (!payload?.elements?.length) {
      return this.getCityBlueprint(meta.city);
    }

    const nodes = new Map<number, [number, number]>();
    for (const el of payload.elements) {
      if (el.type === 'node') {
        nodes.set(el.id, latLonToMeters(el.lat, el.lon, centerLat, centerLng));
      }
    }

    const buildings: CityFootprintPoly[] = [];
    const roads: CityRoadSegment[] = [];

    for (const el of payload.elements) {
      if (el.type !== 'way' || !el.tags || el.nodes.length < 2) continue;

      if (el.tags.building) {
        const rawPts: [number, number][] = [];
        for (const nid of el.nodes) {
          const p = nodes.get(nid);
          if (p) rawPts.push(p);
        }
        // Drop duplicated closing vertex if present
        if (
          rawPts.length > 3 &&
          rawPts[0][0] === rawPts[rawPts.length - 1][0] &&
          rawPts[0][1] === rawPts[rawPts.length - 1][1]
        ) {
          rawPts.pop();
        }
        if (rawPts.length < 3 || rawPts.length > 24) continue;
        const [cx, cz] = polygonCenter(rawPts);
        if (!clampArena([cx, cz])) continue;
        // Keep central spawn plaza open so player never gets trapped in a real building!
        if (Math.hypot(cx, cz) < 8.5) continue;

        const levelsRaw = Number(el.tags['building:levels']);
        const levels = Number.isFinite(levelsRaw) && levelsRaw > 0 ? Math.min(10, Math.round(levelsRaw)) : 2 + (el.id % 4);
        const height = levels * 3.4;
        buildings.push({
          points: rawPts,
          levels,
          height,
          role: el.tags.building === 'commercial' || el.tags.shop ? 'commercial' : 'residential',
        });
        if (buildings.length >= 42) continue;
      } else if (el.tags.highway) {
        const pts: [number, number][] = [];
        for (const nid of el.nodes) {
          const p = nodes.get(nid);
          if (p) pts.push(p);
        }
        if (pts.length >= 2 && roads.length < 36) {
          const hw = el.tags.highway;
          const width = hw === 'primary' ? 10 : hw === 'secondary' ? 8 : hw === 'tertiary' ? 6.5 : 5;
          roads.push({ points: pts, width });
        }
      }
    }

    if (buildings.length < 3) {
      return this.getCityBlueprint(meta.city);
    }

    const liveBlueprint: CityBlueprint = {
      ...base,
      neighborhood: overrideCoords?.neighborhood ?? meta.neighborhood,
      lat: centerLat,
      lng: centerLng,
      source: 'osm_live',
      buildings,
      roads: roads.length > 0 ? roads : base.roads,
    };

    this.memoryCache.set(meta.city, liveBlueprint);
    try {
      localStorage.setItem(`${OSM_CACHE_PREFIX}${meta.city}`, JSON.stringify(liveBlueprint));
    } catch {
      // ignore quota errors
    }

    return liveBlueprint;
  }
}

export const realCityMapService = new RealCityMapService();
