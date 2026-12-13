export interface CityFootprintPoly {
  /** Metric vertices [x, z] relative to city center (meters) */
  points: [number, number][];
  height: number;
  levels: number;
  role?: 'commercial' | 'residential' | 'landmark';
}

export interface CityRoadSegment {
  points: [number, number][];
  width: number;
}

export interface CityParkArea {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface CityBlueprint {
  city: string;
  neighborhood: string;
  lat: number;
  lng: number;
  source: 'osm_live' | 'blueprint';
  skyHex: number;
  accentHex: number;
  waterHex?: number;
  hasCoastline?: boolean;
  landmarkType: 'dome' | 'arch' | 'clocktower' | 'tech_spire' | 'hawa_facade' | 'gate';
  landmarkLabel: string;
  buildings: CityFootprintPoly[];
  roads: CityRoadSegment[];
  parks: CityParkArea[];
}

export interface CityCoordsMeta {
  city: string;
  neighborhood: string;
  lat: number;
  lng: number;
  skyHex: number;
  accentHex: number;
  hasCoastline?: boolean;
  landmarkType: CityBlueprint['landmarkType'];
  landmarkLabel: string;
  roadAngleDeg: number;
  seed: number;
}

export const CITY_COORDS: Record<string, CityCoordsMeta> = {
  Bengaluru: {
    city: 'Bengaluru',
    neighborhood: 'Indiranagar 100ft Rd',
    lat: 12.9716,
    lng: 77.6412,
    skyHex: 0x0b1630,
    accentHex: 0x34d399,
    landmarkType: 'tech_spire',
    landmarkLabel: 'Indiranagar Metro Skywalk',
    roadAngleDeg: 0,
    seed: 101,
  },
  Mumbai: {
    city: 'Mumbai',
    neighborhood: 'Marine Drive & Fort',
    lat: 18.9389,
    lng: 72.8258,
    skyHex: 0x0a1c36,
    accentHex: 0x38bdf8,
    hasCoastline: true,
    landmarkType: 'arch',
    landmarkLabel: 'Gateway Arch Promenade',
    roadAngleDeg: 14,
    seed: 202,
  },
  Delhi: {
    city: 'Delhi',
    neighborhood: 'Connaught Place Outer Circle',
    lat: 28.6315,
    lng: 77.2167,
    skyHex: 0x160f2e,
    accentHex: 0xf59e0b,
    landmarkType: 'gate',
    landmarkLabel: 'CP Radial Gate',
    roadAngleDeg: 22,
    seed: 303,
  },
  Hyderabad: {
    city: 'Hyderabad',
    neighborhood: 'Old City Charminar Grid',
    lat: 17.3616,
    lng: 78.4747,
    skyHex: 0x13112d,
    accentHex: 0xa78bfa,
    landmarkType: 'arch',
    landmarkLabel: 'Charminar Four Minars',
    roadAngleDeg: 8,
    seed: 404,
  },
  Pune: {
    city: 'Pune',
    neighborhood: 'FC Road Deccan Block',
    lat: 18.5204,
    lng: 73.8567,
    skyHex: 0x0b1e28,
    accentHex: 0x22d3ee,
    landmarkType: 'clocktower',
    landmarkLabel: 'Deccan Clock Square',
    roadAngleDeg: -10,
    seed: 505,
  },
  Chennai: {
    city: 'Chennai',
    neighborhood: 'T. Nagar Pondy Bazaar',
    lat: 13.0418,
    lng: 80.2341,
    skyHex: 0x071b2e,
    accentHex: 0xfbbf24,
    hasCoastline: true,
    landmarkType: 'dome',
    landmarkLabel: 'Pondy Bazaar Mandapam',
    roadAngleDeg: 5,
    seed: 606,
  },
  Mysuru: {
    city: 'Mysuru',
    neighborhood: 'Devaraja Market Heritage Circle',
    lat: 12.3051,
    lng: 76.6551,
    skyHex: 0x19122e,
    accentHex: 0xfde047,
    landmarkType: 'dome',
    landmarkLabel: 'Mysuru Palace Golden Dome',
    roadAngleDeg: 0,
    seed: 707,
  },
  Lucknow: {
    city: 'Lucknow',
    neighborhood: 'Hazratganj Heritage Walk',
    lat: 26.8467,
    lng: 80.9462,
    skyHex: 0x181331,
    accentHex: 0xf472b6,
    landmarkType: 'arch',
    landmarkLabel: 'Rumi Darwaza Arch',
    roadAngleDeg: 18,
    seed: 808,
  },
  Patna: {
    city: 'Patna',
    neighborhood: 'Boring Road Crossing',
    lat: 25.5941,
    lng: 85.1376,
    skyHex: 0x0d192b,
    accentHex: 0x38bdf8,
    landmarkType: 'dome',
    landmarkLabel: 'Golghar Dome Vista',
    roadAngleDeg: -6,
    seed: 909,
  },
  Jaipur: {
    city: 'Jaipur',
    neighborhood: 'MI Road Pink Grid',
    lat: 26.9124,
    lng: 75.7873,
    skyHex: 0x261026,
    accentHex: 0xfb7185,
    landmarkType: 'hawa_facade',
    landmarkLabel: 'Hawa Pink Facade',
    roadAngleDeg: 12,
    seed: 1010,
  },
  Kolkata: {
    city: 'Kolkata',
    neighborhood: 'Park Street Heritage Grid',
    lat: 22.5515,
    lng: 88.3532,
    skyHex: 0x0d1c2e,
    accentHex: 0xfacc15,
    landmarkType: 'dome',
    landmarkLabel: 'Victoria White Dome',
    roadAngleDeg: -14,
    seed: 1111,
  },
  Ahmedabad: {
    city: 'Ahmedabad',
    neighborhood: 'CG Road Pol Grid',
    lat: 23.03,
    lng: 72.56,
    skyHex: 0x121b33,
    accentHex: 0xf97316,
    landmarkType: 'clocktower',
    landmarkLabel: 'Sabarmati Tower Plaza',
    roadAngleDeg: 4,
    seed: 1212,
  },
  Global: {
    city: 'Global',
    neighborhood: 'Downtown Metro Plaza',
    lat: 12.9716,
    lng: 77.6412,
    skyHex: 0x091024,
    accentHex: 0x38bdf8,
    landmarkType: 'tech_spire',
    landmarkLabel: 'Metro Central Spire',
    roadAngleDeg: 0,
    seed: 1313,
  },
};

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

function rectPoly(cx: number, cz: number, w: number, d: number): [number, number][] {
  const hw = w / 2;
  const hd = d / 2;
  return [
    [cx - hw, cz - hd],
    [cx + hw, cz - hd],
    [cx + hw, cz + hd],
    [cx - hw, cz + hd],
  ];
}

/**
 * Generates an instant offline street-block blueprint using real city metadata & street layout
 * so Android APK & offline mode start immediately without waiting for network calls.
 */
export function buildDefaultCityBlueprint(cityName: string): CityBlueprint {
  const meta = CITY_COORDS[cityName] ?? CITY_COORDS.Bengaluru;
  const rand = seededRand(meta.seed);

  // Main orthogonal cross-streets + avenue loop (~88m x 88m arena)
  const roads: CityRoadSegment[] = [
    { points: [[-44, 0], [44, 0]], width: 9.5 },
    { points: [[0, -44], [0, 44]], width: 9.5 },
    { points: [[-44, -26], [44, -26]], width: 6.5 },
    { points: [[-44, 26], [44, 26]], width: 6.5 },
    { points: [[-26, -44], [-26, 44]], width: 6.5 },
    { points: [[26, -44], [26, 44]], width: 6.5 },
  ];

  // Four quadrant city blocks around center plaza (keeps 0,0 plaza clear for spawn + landmark!)
  const buildings: CityFootprintPoly[] = [];
  const blockCenters: Array<[number, number]> = [
    [-14, -14],
    [14, -14],
    [-14, 14],
    [14, 14],
    [-36, -14],
    [36, -14],
    [-36, 14],
    [36, 14],
    [-14, -36],
    [14, -36],
    [-14, 36],
    [14, 36],
    [-36, -36],
    [36, -36],
    [-36, 36],
    [36, 36],
  ];

  for (let i = 0; i < blockCenters.length; i++) {
    const [bx, bz] = blockCenters[i];
    // Leave SE inner quadrant open as an urban Park / Chowk for mosquito chases!
    if (bx === 14 && bz === 14) continue;
    // Subdivide inner blocks into 2 realistic buildings separated by narrow gali alleyways
    if (i < 4) {
      const levelsA = 2 + Math.floor(rand() * 4);
      const levelsB = 2 + Math.floor(rand() * 3);
      buildings.push({
        points: rectPoly(bx - 3.6, bz - 2.6, 5.4, 5.6),
        levels: levelsA,
        height: levelsA * 3.6,
        role: 'commercial',
      });
      buildings.push({
        points: rectPoly(bx + 3.6, bz + 2.8, 5.4, 5.2),
        levels: levelsB,
        height: levelsB * 3.5,
        role: 'residential',
      });
    } else {
      const levels = 3 + Math.floor(rand() * 5);
      const w = 8.4 + rand() * 3.2;
      const d = 8.4 + rand() * 3.2;
      buildings.push({
        points: rectPoly(bx, bz, w, d),
        levels,
        height: levels * 3.6,
        role: rand() > 0.5 ? 'commercial' : 'residential',
      });
    }
  }

  const parks: CityParkArea[] = [
    { x: 14, z: 14, w: 12, d: 12 },
  ];

  return {
    city: meta.city,
    neighborhood: meta.neighborhood,
    lat: meta.lat,
    lng: meta.lng,
    source: 'blueprint',
    skyHex: meta.skyHex,
    accentHex: meta.accentHex,
    waterHex: meta.hasCoastline ? 0x0e7490 : undefined,
    hasCoastline: meta.hasCoastline,
    landmarkType: meta.landmarkType,
    landmarkLabel: meta.landmarkLabel,
    buildings,
    roads,
    parks,
  };
}
