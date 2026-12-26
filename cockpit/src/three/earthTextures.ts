import * as THREE from 'three';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countriesAtlas from 'world-atlas/countries-110m.json';

export interface EarthTextureSet {
  albedo: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  clouds: THREE.CanvasTexture;
  dispose: () => void;
}

interface CountryProperties {
  name?: string;
}

interface GeoPolygonFeature {
  type: 'Feature';
  id?: string | number;
  properties?: CountryProperties;
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

// Major metropolitan clusters [lon, lat, intensity, radiusPx] for realistic night-side glow
const CITY_CLUSTERS: ReadonlyArray<readonly [number, number, number, number]> = [
  // India & South Asia
  [77.2, 28.6, 1.0, 7],
  [72.8, 19.0, 0.95, 6],
  [77.6, 12.9, 0.9, 6],
  [88.3, 22.6, 0.88, 6],
  [80.2, 13.1, 0.85, 5],
  [78.5, 17.4, 0.85, 5],
  [72.6, 23.0, 0.72, 5],
  [75.8, 26.9, 0.7, 4],
  [73.0, 33.7, 0.7, 5],
  [67.0, 24.9, 0.7, 5],
  [90.4, 23.8, 0.8, 5],
  [79.9, 6.9, 0.6, 4],
  // Europe
  [-0.1, 51.5, 0.95, 7],
  [2.3, 48.9, 0.92, 6],
  [4.9, 52.4, 0.88, 6],
  [8.7, 50.1, 0.85, 6],
  [12.5, 41.9, 0.82, 5],
  [9.2, 45.5, 0.86, 5],
  [-3.7, 40.4, 0.76, 5],
  [21.0, 52.2, 0.72, 5],
  [37.6, 55.8, 0.9, 7],
  [28.9, 41.0, 0.8, 5],
  [18.1, 59.3, 0.65, 4],
  // Middle East & Africa
  [31.2, 30.0, 0.95, 6],
  [55.3, 25.2, 0.85, 5],
  [46.7, 24.7, 0.75, 5],
  [39.2, 21.5, 0.65, 4],
  [51.4, 35.7, 0.78, 5],
  [3.4, 6.5, 0.72, 5],
  [28.0, -26.2, 0.76, 5],
  [36.8, -1.3, 0.55, 4],
  [-7.6, 33.6, 0.62, 4],
  // East & Southeast Asia
  [116.4, 39.9, 1.0, 8],
  [121.5, 31.2, 1.0, 8],
  [113.3, 23.1, 0.95, 7],
  [114.2, 22.3, 0.92, 6],
  [139.7, 35.7, 1.0, 8],
  [135.5, 34.7, 0.88, 6],
  [127.0, 37.6, 0.95, 6],
  [121.5, 25.0, 0.82, 5],
  [103.8, 1.35, 0.88, 5],
  [100.5, 13.7, 0.76, 5],
  [106.8, -6.2, 0.82, 5],
  [121.0, 14.6, 0.74, 5],
  [106.7, 10.8, 0.68, 4],
  // North America
  [-74.0, 40.7, 1.0, 9],
  [-87.6, 41.9, 0.92, 7],
  [-118.2, 34.0, 0.95, 8],
  [-122.4, 37.8, 0.86, 6],
  [-95.4, 29.8, 0.88, 6],
  [-96.8, 32.8, 0.86, 6],
  [-80.2, 25.8, 0.84, 6],
  [-84.4, 33.7, 0.82, 6],
  [-79.4, 43.7, 0.84, 6],
  [-99.1, 19.4, 0.88, 6],
  [-77.0, 38.9, 0.86, 6],
  [-112.1, 33.4, 0.72, 5],
  [-122.3, 47.6, 0.72, 5],
  // South America & Oceania
  [-46.6, -23.5, 0.92, 7],
  [-43.2, -22.9, 0.82, 5],
  [-58.4, -34.6, 0.86, 6],
  [-74.1, 4.7, 0.68, 4],
  [-77.0, -12.0, 0.66, 4],
  [-70.7, -33.4, 0.72, 5],
  [151.2, -33.9, 0.78, 5],
  [145.0, -37.8, 0.72, 5],
  [174.8, -36.8, 0.56, 4],
];

function lonLatToXY(lon: number, lat: number, width: number, height: number): [number, number] {
  const x = ((lon + 180) / 360) * width;
  const y = ((90 - lat) / 180) * height;
  return [x, y];
}

function traceRing(ctx: CanvasRenderingContext2D, ring: number[][], w: number, h: number) {
  if (ring.length === 0) return;
  let prevLon = ring[0][0];
  const [sx, sy] = lonLatToXY(ring[0][0], ring[0][1], w, h);
  ctx.moveTo(sx, sy);

  for (let i = 1; i < ring.length; i++) {
    const lon = ring[i][0];
    const lat = ring[i][1];
    const [x, y] = lonLatToXY(lon, lat, w, h);
    // Avoid horizontal wraparound streaks across the antimeridian (±180°)
    if (Math.abs(lon - prevLon) > 180) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
    prevLon = lon;
  }
}

function traceGeometry(
  ctx: CanvasRenderingContext2D,
  geometry: GeoPolygonFeature['geometry'],
  w: number,
  h: number,
) {
  if (geometry.type === 'Polygon') {
    const coords = geometry.coordinates as number[][][];
    for (const ring of coords) {
      traceRing(ctx, ring, w, h);
    }
  } else if (geometry.type === 'MultiPolygon') {
    const coords = geometry.coordinates as number[][][][];
    for (const polygon of coords) {
      for (const ring of polygon) {
        traceRing(ctx, ring, w, h);
      }
    }
  }
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates crisp, geographically accurate equirectangular PBR Earth textures
 * from world-atlas vector coastlines (zero external network fetches).
 */
export function createEarthTextures(maxAnisotropy: number, isSoftwareGl: boolean): EarthTextureSet {
  const width = isSoftwareGl ? 1024 : 2048;
  const height = width / 2;

  const topology = countriesAtlas as unknown as Topology<{ countries: GeometryCollection }>;
  const countriesGeo = feature(topology, topology.objects.countries) as unknown as {
    type: 'FeatureCollection';
    features: GeoPolygonFeature[];
  };

  // --- 1. ALBEDO MAP (Realistic dark-orbital aerospace palette) ---
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;

  // Deep ocean latitudinal gradient with polar cooling
  const oceanGrad = aCtx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0.0, '#102A43');
  oceanGrad.addColorStop(0.14, '#0B2440');
  oceanGrad.addColorStop(0.5, '#071D38');
  oceanGrad.addColorStop(0.86, '#0B2440');
  oceanGrad.addColorStop(1.0, '#132C47');
  aCtx.fillStyle = oceanGrad;
  aCtx.fillRect(0, 0, width, height);

  // Subtle continental shelf bloom around oceans via soft bathymetry noise
  const rand = seededRand(20261124);
  for (let i = 0; i < 65; i++) {
    const cx = rand() * width;
    const cy = rand() * height;
    const rx = (0.04 + rand() * 0.1) * width;
    const grad = aCtx.createRadialGradient(cx, cy, 0, cx, cy, rx);
    grad.addColorStop(0, 'rgba(20, 74, 118, 0.22)');
    grad.addColorStop(1, 'rgba(7, 29, 56, 0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(cx - rx, cy - rx, rx * 2, rx * 2);
  }

  // Subtle lat/lon orbital graticule on ocean floor
  aCtx.strokeStyle = 'rgba(123, 208, 255, 0.08)';
  aCtx.lineWidth = Math.max(0.75, width / 1800);
  aCtx.beginPath();
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * height;
    aCtx.moveTo(0, y);
    aCtx.lineTo(width, y);
  }
  for (let lon = -150; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * width;
    aCtx.moveTo(x, 0);
    aCtx.lineTo(x, height);
  }
  aCtx.stroke();

  // Fill landmasses with natural biome latitude gradient
  const landGrad = aCtx.createLinearGradient(0, 0, 0, height);
  landGrad.addColorStop(0.0, '#6E8296'); // Arctic tundra / ice
  landGrad.addColorStop(0.14, '#2E433B'); // Boreal forest
  landGrad.addColorStop(0.3, '#2D4838'); // Temperate
  landGrad.addColorStop(0.41, '#4A4634'); // Subtropical arid belt
  landGrad.addColorStop(0.5, '#1F4233'); // Equatorial rainforest
  landGrad.addColorStop(0.64, '#444132'); // Southern savanna/arid
  landGrad.addColorStop(0.78, '#2C3F37'); // Southern temperate
  landGrad.addColorStop(0.9, '#6C8094'); // Antarctic shelf
  landGrad.addColorStop(1.0, '#8FA3B5'); // Polar cap

  aCtx.save();
  aCtx.beginPath();
  for (const feat of countriesGeo.features) {
    traceGeometry(aCtx, feat.geometry, width, height);
  }
  aCtx.fillStyle = landGrad;
  aCtx.fill('evenodd');

  // Subtle terrain micro-variation clipped strictly to land
  aCtx.clip('evenodd');
  for (let i = 0; i < 420; i++) {
    const lx = rand() * width;
    const ly = rand() * height;
    const lr = (0.008 + rand() * 0.03) * width;
    const shade = rand() > 0.45 ? 'rgba(92, 118, 96, 0.14)' : 'rgba(18, 28, 36, 0.18)';
    const g = aCtx.createRadialGradient(lx, ly, 0, lx, ly, lr);
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
  }
  aCtx.restore();

  // Crisp country borders
  aCtx.strokeStyle = 'rgba(123, 208, 255, 0.24)';
  aCtx.lineWidth = Math.max(0.65, width / 2048);
  aCtx.beginPath();
  for (const feat of countriesGeo.features) {
    traceGeometry(aCtx, feat.geometry, width, height);
  }
  aCtx.stroke();

  // Subtle tactical coastline highlight for India (ISO numeric 356)
  const indiaFeature = countriesGeo.features.find(
    (f) => String(f.id) === '356' || f.properties?.name === 'India',
  );
  if (indiaFeature) {
    aCtx.save();
    aCtx.beginPath();
    traceGeometry(aCtx, indiaFeature.geometry, width, height);
    aCtx.fillStyle = 'rgba(52, 211, 153, 0.16)';
    aCtx.fill('evenodd');
    aCtx.strokeStyle = 'rgba(52, 211, 153, 0.68)';
    aCtx.lineWidth = Math.max(1.2, width / 1200);
    aCtx.stroke();
    aCtx.restore();
  }

  // --- 2. ROUGHNESS MAP (Glossy oceans = darker, matte land = brighter) ---
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#4A4A4A'; // ocean roughness ~0.29 (crisp solar glint)
  rCtx.fillRect(0, 0, width, height);
  rCtx.beginPath();
  for (const feat of countriesGeo.features) {
    traceGeometry(rCtx, feat.geometry, width, height);
  }
  rCtx.fillStyle = '#D8D8D8'; // land roughness ~0.85 (matte diffuse)
  rCtx.fill('evenodd');

  // --- 3. BUMP MAP (Ocean flat, land elevated) ---
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, 0, width, height);
  bCtx.beginPath();
  for (const feat of countriesGeo.features) {
    traceGeometry(bCtx, feat.geometry, width, height);
  }
  bCtx.fillStyle = '#B8B8B8';
  bCtx.fill('evenodd');

  // --- 4. EMISSIVE NIGHT LIGHTS MAP ---
  const emCanvas = document.createElement('canvas');
  emCanvas.width = width;
  emCanvas.height = height;
  const eCtx = emCanvas.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, width, height);

  const scaleFactor = width / 1024;
  for (const [lon, lat, intensity, radius] of CITY_CLUSTERS) {
    const [cx, cy] = lonLatToXY(lon, lat, width, height);
    const r = radius * scaleFactor * 1.45;
    const grad = eCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, `rgba(255, 206, 130, ${0.9 * intensity})`);
    grad.addColorStop(0.35, `rgba(245, 166, 66, ${0.42 * intensity})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    eCtx.fillStyle = grad;
    eCtx.beginPath();
    eCtx.arc(cx, cy, r, 0, Math.PI * 2);
    eCtx.fill();

    // Micro city scatter sparks
    const sparkCount = Math.floor(6 * intensity);
    for (let s = 0; s < sparkCount; s++) {
      const ang = rand() * Math.PI * 2;
      const dist = rand() * r * 0.85;
      eCtx.fillStyle = `rgba(255, 224, 168, ${0.55 * rand()})`;
      eCtx.fillRect(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, scaleFactor, scaleFactor);
    }
  }

  // --- 5. SUBTLE CLOUD VEIL MAP ---
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = width / 2;
  cloudCanvas.height = height / 2;
  const cCtx = cloudCanvas.getContext('2d')!;
  cCtx.clearRect(0, 0, cloudCanvas.width, cloudCanvas.height);

  for (let i = 0; i < 110; i++) {
    const cx = rand() * cloudCanvas.width;
    const cy = (0.08 + rand() * 0.84) * cloudCanvas.height;
    const rx = (0.03 + rand() * 0.1) * cloudCanvas.width;
    const ry = rx * (0.22 + rand() * 0.2);
    cCtx.save();
    cCtx.translate(cx, cy);
    cCtx.rotate((rand() - 0.5) * 0.35);
    cCtx.scale(1, ry / rx);
    const cg = cCtx.createRadialGradient(0, 0, 0, 0, 0, rx);
    cg.addColorStop(0, `rgba(218, 232, 248, ${0.06 + rand() * 0.12})`);
    cg.addColorStop(1, 'rgba(218, 232, 248, 0)');
    cCtx.fillStyle = cg;
    cCtx.beginPath();
    cCtx.arc(0, 0, rx, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.restore();
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = maxAnisotropy;
  albedo.wrapS = THREE.RepeatWrapping;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.anisotropy = maxAnisotropy;
  roughness.wrapS = THREE.RepeatWrapping;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.anisotropy = maxAnisotropy;
  bump.wrapS = THREE.RepeatWrapping;

  const emissive = new THREE.CanvasTexture(emCanvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.anisotropy = maxAnisotropy;
  emissive.wrapS = THREE.RepeatWrapping;

  const clouds = new THREE.CanvasTexture(cloudCanvas);
  clouds.colorSpace = THREE.SRGBColorSpace;
  clouds.anisotropy = maxAnisotropy;
  clouds.wrapS = THREE.RepeatWrapping;

  return {
    albedo,
    roughness,
    bump,
    emissive,
    clouds,
    dispose: () => {
      albedo.dispose();
      roughness.dispose();
      bump.dispose();
      emissive.dispose();
      clouds.dispose();
    },
  };
}
