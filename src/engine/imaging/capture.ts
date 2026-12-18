import type { Satellite } from '@/types';
import { ecefToGeodetic, eciToEcef } from '../orbital/frames';
import { propagateSatellite } from '../orbital/propagate';

/** NAPA-2 MultiScape100 (Simera Sense) published figures used for the simulated product. */
export const CAMERA = { swathKm: 19, gsdSpec: 'ดีกว่า 5 ม. ที่ 500 กม.', bands: '7 แบนด์ VNIR 450–900 นาโนเมตร', focalMm: 580 };

export interface Fix { lat: number; lon: number; alt: number; headingRad: number }
const R = 6_371_000;

/** Sub-satellite point and ground-track heading (clockwise from north) at time t. */
export function subSatellite(sat: Satellite, t: number): Fix | null {
  const a = propagateSatellite(sat, t), b = propagateSatellite(sat, t + 5000);
  if (!a || !b) return null;
  const ga = ecefToGeodetic(eciToEcef(a.r, t)), gb = ecefToGeodetic(eciToEcef(b.r, t + 5000));
  const dE = (gb.lon - ga.lon) * Math.cos(ga.lat), dN = gb.lat - ga.lat;
  return { lat: ga.lat, lon: ga.lon, alt: ga.alt, headingRad: Math.atan2(dE, dN) };
}

/** Web-Mercator pixel coordinates (256-px tiles) of lat/lon (rad) at zoom z. */
export const mercPx = (lat: number, lon: number, z: number): [number, number] => {
  const n = 256 * 2 ** z, la = Math.max(-1.4844, Math.min(1.4844, lat));
  return [((lon + Math.PI) / (2 * Math.PI)) * n, ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n];
};

/** Ground position (lat, lon in rad) of a point a metres along-track (forward) and c metres cross-track (right) from the centre. */
export function groundPoint(f: Fix, a: number, c: number): [number, number] {
  const h = f.headingRad, e = a * Math.sin(h) + c * Math.cos(h), n = a * Math.cos(h) - c * Math.sin(h);
  return [f.lat + n / R, f.lon + e / (R * Math.cos(f.lat))];
}

export interface TileSource { (z: number, x: number, y: number): Promise<ImageBitmap | HTMLImageElement | null> }
export const esriTiles: TileSource = (z, x, y) => new Promise((res) => {
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => res(im); im.onerror = () => res(null);
  im.src = `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
});

export interface Product { dataUrl: string; size: number; zoom: number; tilesOk: number; tilesTotal: number; widthKm: number; lengthKm: number }

/**
 * Builds a simulated strip image: the MultiScape100 swath (19 km) × a chosen along-track length, oriented along-track up,
 * resampled from a reference base map (NOT real NAPA-2 data), then given a linescan-camera look (per-line gain noise, mild sensor noise, contrast stretch).
 */
export async function renderProduct(fix: Fix, opts: { lengthKm?: number; size?: number; zoom?: number; tiles?: TileSource; seed?: number } = {}): Promise<Product> {
  const widthKm = CAMERA.swathKm, lengthKm = opts.lengthKm ?? 19, size = opts.size ?? 900, z = opts.zoom ?? 14, tiles = opts.tiles ?? esriTiles;
  const W = size, H = Math.round(size * lengthKm / widthKm);
  // tile range covering the four corners (+ margin)
  const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sa, sc]) => mercPx(...groundPoint(fix, (sa * lengthKm * 1000) / 2, (sc * widthKm * 1000) / 2), z));
  const x0 = Math.floor(Math.min(...corners.map((p) => p[0])) / 256) - 0, x1 = Math.floor(Math.max(...corners.map((p) => p[0])) / 256);
  const y0 = Math.floor(Math.min(...corners.map((p) => p[1])) / 256), y1 = Math.floor(Math.max(...corners.map((p) => p[1])) / 256);
  const tw = x1 - x0 + 1, th = y1 - y0 + 1;
  const mos = document.createElement('canvas'); mos.width = tw * 256; mos.height = th * 256;
  const mc = mos.getContext('2d', { willReadFrequently: true })!; mc.fillStyle = '#20252b'; mc.fillRect(0, 0, mos.width, mos.height);
  let ok = 0; const jobs: Promise<void>[] = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) jobs.push(tiles(z, tx, ty).then((im) => { if (im) { mc.drawImage(im as CanvasImageSource, (tx - x0) * 256, (ty - y0) * 256); ok++; } }));
  await Promise.all(jobs);
  const src = mc.getImageData(0, 0, mos.width, mos.height), sw = mos.width;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const oc = out.getContext('2d')!, img = oc.createImageData(W, H);
  let rnd = (opts.seed ?? 7) >>> 0; const rand = () => { rnd = (rnd * 1664525 + 1013904223) >>> 0; return rnd / 4294967296; };
  const lineGain = Float32Array.from({ length: W }, () => 1 + (rand() - 0.5) * 0.03); // pixel-to-pixel response (linescan striping)
  for (let j = 0; j < H; j++) {
    const a = (0.5 - (j + 0.5) / H) * lengthKm * 1000;
    for (let i = 0; i < W; i++) {
      const c = ((i + 0.5) / W - 0.5) * widthKm * 1000;
      const [px, py] = mercPx(...groundPoint(fix, a, c), z);
      const fx = px - x0 * 256 - 0.5, fy = py - y0 * 256 - 0.5, ix = Math.max(0, Math.min(sw - 2, Math.floor(fx))), iy = Math.max(0, Math.min(mos.height - 2, Math.floor(fy)));
      const ux = Math.max(0, Math.min(1, fx - ix)), uy = Math.max(0, Math.min(1, fy - iy)), o = (j * W + i) * 4;
      for (let k = 0; k < 3; k++) {
        const p = (iy * sw + ix) * 4 + k;
        const v = src.data[p] * (1 - ux) * (1 - uy) + src.data[p + 4] * ux * (1 - uy) + src.data[p + sw * 4] * (1 - ux) * uy + src.data[p + sw * 4 + 4] * ux * uy;
        img.data[o + k] = Math.max(0, Math.min(255, ((v / 255 - 0.5) * 1.12 + 0.5 + 0.015) * 255 * lineGain[i] + (rand() - 0.5) * 6));
      }
      img.data[o + 3] = 255;
    }
  }
  oc.putImageData(img, 0, 0);
  return { dataUrl: out.toDataURL('image/png'), size: W, zoom: z, tilesOk: ok, tilesTotal: tw * th, widthKm, lengthKm };
}
