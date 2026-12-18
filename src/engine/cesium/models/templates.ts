import type { Satellite } from '@/types';
import { ModelBuilder, type Material } from './glb';
import { norm } from '../../orbital/vec';
import { propagateSatellite } from '../../orbital/propagate';

/**
 * Procedural spacecraft models (primitive geometry — no downloaded assets). Shapes follow the real vehicles' overall layout
 * and approximate proportions (metres) but are SIMPLIFIED illustrations, not CAD. Body frame: +Z nadir/sensor, +Y array axis, +X along-track.
 */
export type ModelKind = 'napa2' | 'iss' | 'tiangong' | 'hubble' | 'starlink' | 'gps' | 'geocomsat' | 'weather' | 'cubesat' | 'generic';

export const MODEL_LABEL: Record<ModelKind, string> = {
  napa2: 'NAPA-2 6U CubeSat (from NAPA-2N training model)',
  iss: 'ISS-like modular station', tiangong: 'Tiangong-like T-shape station', hubble: 'Hubble-like space telescope', starlink: 'Starlink-like flat-panel',
  gps: 'GNSS (GPS-like) satellite', geocomsat: 'GEO communications satellite', weather: 'Weather / Earth-observation satellite', cubesat: 'CubeSat', generic: 'Generic LEO satellite bus',
};

const M = {
  gold: { color: [0.83, 0.64, 0.2, 1], metallic: 0.9, roughness: 0.35 } as Material,
  silver: { color: [0.78, 0.8, 0.84, 1], metallic: 0.85, roughness: 0.3 } as Material,
  white: { color: [0.92, 0.93, 0.95, 1], metallic: 0.2, roughness: 0.55 } as Material,
  dark: { color: [0.12, 0.13, 0.15, 1], metallic: 0.5, roughness: 0.5 } as Material,
  cell: { color: [0.05, 0.1, 0.32, 1], metallic: 0.6, roughness: 0.25, emissive: [0.0, 0.01, 0.04] } as Material,
  cellGold: { color: [0.55, 0.4, 0.12, 1], metallic: 0.7, roughness: 0.3 } as Material,
  frame: { color: [0.7, 0.7, 0.72, 1], metallic: 0.8, roughness: 0.4 } as Material,
  radiator: { color: [0.96, 0.96, 0.98, 1], metallic: 0.1, roughness: 0.7 } as Material,
  red: { color: [0.8, 0.12, 0.1, 1], metallic: 0.3, roughness: 0.5 } as Material,
  lens: { color: [0.1, 0.4, 0.55, 1], metallic: 0.2, roughness: 0.1, emissive: [0.0, 0.05, 0.08] } as Material,
};

const generic = (b: ModelBuilder) => {
  b.box('gold', M.gold, [0, 0, 0], [2, 2, 3]);
  b.box('silver', M.silver, [0, 0, 1.6], [1.6, 1.6, 0.2]);
  b.cylinder('dark', M.dark, [0, 0, 2.2], 2, 0.9, 0.45, 0.5, 18);        // nadir sensor barrel
  b.cylinder('lens', M.lens, [0, 0, 2.7], 2, 0.05, 0.4);                  // lens
  b.wing(M.cell, M.frame, 0, 1.1, 1, 2, 2.2, 3.2);
  b.wing(M.cell, M.frame, 0, -1.1, -1, 2, 2.2, 3.2);
  b.dish('white', M.white, [-1.2, 0, 0.3], 0, -1, 0.7, 0.3);              // comm dish on the back
  b.cylinder('silver', M.silver, [-1.0, 0, 0.3], 0, 0.3, 0.06);
  b.cylinder('dark', M.dark, [-1.05, 0.7, -1.4], 0, 0.3, 0.12, 0.2);      // thrusters
  b.cylinder('dark', M.dark, [-1.05, -0.7, -1.4], 0, 0.3, 0.12, 0.2);
  b.box('dark', M.dark, [0.6, 0.5, -1.7], [0.3, 0.3, 0.3]);               // star tracker
};

/** Subsystem colour code (matches the legend of the NAPA-2 command-simulator concept). */
export const SUBSYSTEMS = [
  { id: 'imager', label: 'Imager (MultiScape100)', color: '#f59e0b' },
  { id: 'adcs', label: 'ADCS (RW, MTQ, STR, GNSS)', color: '#8b83e6' },
  { id: 'obc', label: 'OBC / PDHU', color: '#22a35a' },
  { id: 'eps', label: 'EPS / battery', color: '#3b82f6' },
  { id: 'trxvu', label: 'TRXVU (VHF up / UHF down)', color: '#14a38b' },
  { id: 'thruster', label: 'Thruster (iodine I2T5)', color: '#ef5b3c' },
  { id: 'sband', label: 'S-band TXS + patch', color: '#e879f9' },
  { id: 'led', label: 'LED payload', color: '#fde047' },
] as const;
const hex = (h: string, a = 1): Material => {
  const c = [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  // matte + a little self-illumination so the colour code stays saturated under strong sunlight
  return { color: [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, a], metallic: 0, roughness: 0.9, emissive: [c[0] * 0.3, c[1] * 0.3, c[2] * 0.3] };
};
export const hasSubsystemView = (k: ModelKind): boolean => k === 'napa2';

/** Real NAPA-2N colours (from the training model). Metalness is kept low: without an environment map Cesium renders strongly metallic PBR materials nearly black. */
const rgb = (h: number, metallic = 0.1, roughness = 0.55, e = 0): Material => ({ color: [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255, 1], metallic, roughness, ...(e ? { emissive: [(((h >> 16) & 255) / 255) * e, (((h >> 8) & 255) / 255) * e, ((h & 255) / 255) * e] as [number, number, number] } : {}) });
const PCB = rgb(0x6b4423, 0.15, 0.6, 0.2);       // copper-brown PCB as in the reference render
const COPPER = rgb(0xd9822b, 0.3, 0.5, 0.35);
const ALU = rgb(0xc3c7cb, 0.3, 0.45, 0.2);
const BLACK = rgb(0x24272a, 0.15, 0.6, 0.12);
const STEEL = rgb(0xdfe2e5, 0.35, 0.35, 0.2);
const PATCH = rgb(0xc7a86c, 0.1, 0.7, 0.25);
const TAPE = rgb(0xdfe2e5, 0.3, 0.4, 0.3);
const CELL = rgb(0x151d3c, 0.3, 0.25, 0.12);
const GOLD = rgb(0xd9a93a, 0.35, 0.4, 0.25);

/**
 * NAPA-2 6U CubeSat built from the dimensions/positions of the NAPA-2N 3D training model (mm, body frame: +X flight direction,
 * +Z nadir, −Z zenith, −X thruster face, −Y star-tracker cut-out, +Y stowed deployable panel). 1 model unit = 100 mm (real size ×1, i.e. the
 * 226 × 100 × 340 mm bus is 2.26 × 1.0 × 3.4 units). Realistic view: body-mounted PCB solar panels with cells, MultiScape100 imager,
 * S-band patch cylinder, LED board, GNSS antenna, Sun sensors, star tracker, I2T5 nozzle, magnetometer boom (deployed), UHF/VHF dipoles.
 * Subsystem view: translucent shell + colour-coded internals at approximate stack positions. Simplified geometry, not CAD.
 */
export function buildNapa2(b: ModelBuilder, style: 'realistic' | 'subsystems'): void {
  const k = 0.01;
  const box = (key: string, m: Material, c: [number, number, number], s: [number, number, number]) => b.box(key, m, [c[0] * k, c[1] * k, c[2] * k], [s[0] * k, s[1] * k, s[2] * k]);
  const cyl = (key: string, m: Material, c: [number, number, number], axis: 0 | 1 | 2, len: number, r0: number, r1 = r0, seg = 24) => b.cylinder(key, m, [c[0] * k, c[1] * k, c[2] * k], axis, len * k, r0 * k, r1 * k, seg);
  const HX = 113.15, HY = 50, HZ = 170.25;
  if (style === 'realistic') {
    box('frame', BLACK, [0, 0, 0], [220, 94, 336]);                                             // structure core
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) box('frame', BLACK, [sx * 108.9, sy * 45.75, 0], [8.5, 8.5, 340.5]); // anodised rails
    const SP = (face: 'x' | 'y' | 'z', side: 1 | -1, cols: number[], rows: number[], cw: number, rh: number, skip: (a: number, c: number) => boolean = () => false) => {
      const off = (face === 'x' ? HX : face === 'y' ? HY : HZ) * side;
      const pcbSize: [number, number, number] = face === 'x' ? [3.2, 92, 332] : face === 'y' ? [214, 3.2, 332] : [214, 92, 3.2];
      const pc: [number, number, number] = face === 'x' ? [off - side * 1.6, 0, 0] : face === 'y' ? [0, off - side * 1.6, 0] : [0, 0, off - side * 1.6];
      box('pcb', PCB, pc, pcbSize);
      for (const a of cols) for (const c of rows) {
        if (skip(a, c)) continue;
        if (face === 'x') box('cell', CELL, [off + side * 0.6, a, c], [1.4, cw, rh]);
        else if (face === 'y') box('cell', CELL, [a, off + side * 0.6, c], [cw, 1.4, rh]);
        else box('cell', CELL, [a, c, off + side * 0.6], [cw, rh, 1.4]);
      }
    };
    const z8 = [-145, -104, -63, -21, 21, 63, 104, 145], x4 = [-79, -26, 26, 79];
    SP('x', 1, [-22, 22], z8, 40, 38);                                                          // +X (flight direction)
    SP('x', -1, [-35, 35], z8, 22, 38);                                                         // −X (thruster cut-out in the middle)
    SP('y', -1, x4, z8, 50, 38, (x, z) => x < -10 && z < -85);                                  // −Y with the star-tracker cut-out
    SP('z', -1, [-79, -26, 26, 79], [-21, 21], 50, 38, (x, y) => Math.hypot(x - 25, y + 9.4) < 32 || Math.hypot(x - 44, y - 14.4) < 22);   // −Z (zenith): GNSS + Sun sensor
    // +Y: deployable 6U array, shown DEPLOYED (hinged on the zenith edge of +Y, unfolded 90° so the cells face zenith) + hold-down & release on the +Y face
    box('pcb', PCB, [0, HY + 170, -HZ - 2.5], [226, 340, 3]);
    for (const x of [-52, 52]) for (let i = 0; i < 7; i++) box('cell', CELL, [x, HY + 22 + i * 46, -HZ - 4.6], [96, 42, 1.4]);
    box('copper', COPPER, [0, HY + 170, -HZ - 4], [3, 330, 0.6]);
    cyl('steel', STEEL, [0, HY + 1, -HZ - 2], 0, 226, 3);
    for (const z of [-150, 0, 150]) box('gold', GOLD, [0, HY + 4, z], [18, 4, 10]);
    box('pcb', PCB, [0, HY - 1.6, 0], [214, 3.2, 332]);                                       // +Y face PCB (under the deployed array)
    // copper traces on the side panels
    for (const z of [-150, 150]) box('copper', COPPER, [HX + 0.3, 0, z + 14], [0.6, 80, 2]);
    // nadir (+Z): panel, MultiScape100, S-band cylinder, LED board
    box('alu', ALU, [0, 0, HZ - 2], [226, 100, 4.2]);
    cyl('black', BLACK, [58, 0, HZ + 0.5], 2, 14, 50.5);                                      // imager barrel (protrudes a few mm)
    cyl('alu', ALU, [58, 0, HZ + 7.2], 2, 1.6, 50.5);
    cyl('lens', M.lens, [58, 0, HZ + 8.2], 2, 0.6, 46);                                        // aperture glass
    cyl('black', BLACK, [-58.7, 0, HZ + 18], 2, 38, 40);                                        // S-band cylinder
    cyl('patch', PATCH, [-58.7, 0, HZ + 37.5], 2, 2.4, 33);                                     // patch antenna
    box('led', ALU, [6, -28, HZ + 2], [16, 34, 3]);                                        // LED board
    for (let i = 0; i < 10; i++) box('ledon', M.red, [6 + (i % 2 ? 4 : -4), -28 + (i >> 1) * 6 - 12, HZ + 4], [2.4, 2.4, 1.6]);
    // zenith (−Z): GNSS antenna and Sun sensor
    box('alu', ALU, [25, -9.4, -HZ - 3], [24.5, 24.5, 4]);
    box('alu', ALU, [44, 14.4, -HZ - 2.5], [27, 27, 4]); box('black', BLACK, [44, 14.4, -HZ - 5], [20, 20, 1]);
    // Sun sensors on ±X
    box('alu', ALU, [HX + 5, 10, -36], [4, 27, 27]); box('alu', ALU, [-HX - 5, -3, -52], [4, 27, 27]);
    // −X: iodine thruster nozzle
    cyl('steel', STEEL, [-HX - 4, 0, 0], 0, 8, 23, 15); cyl('black', BLACK, [-HX - 9.5, 0, 0], 0, 3, 12.5);
    // −Y: star tracker (Sodern Auriga) with baffle in the cut-out, magnetometer boom stowed along the side
    box('black', BLACK, [-59, -HY + 2, -122], [62, 28, 62]); cyl('black', BLACK, [-59, -HY - 14, -122], 1, 26, 31, 27, 6);
    cyl('steel', STEEL, [59, -HY - 131, 140], 1, 262, 0.9);                                   // magnetometer boom (deployed, 262 mm)
    box('steel', STEEL, [59, -HY - 262, 140], [6, 6, 6]);
    // UHF dipoles (±X, zenith end) and VHF dipoles (±Y, nadir end) — deployed tapes
    for (const sx of [-1, 1]) cyl('tape', TAPE, [sx * (HX + 100), -20, -HZ + 3], 0, 200, 0.7);
    for (const sy of [-1, 1]) cyl('tape', TAPE, [-43, sy * (HY + 150), HZ - 4], 1, 300, 0.7);
    return;
  }
  const S = (id: string): Material => hex(SUBSYSTEMS.find((x) => x.id === id)!.color);
  box('xray', { color: [0.75, 0.8, 0.9, 0.16], metallic: 0, roughness: 0.2 }, [0, 0, 0], [226, 100, 340]);   // translucent shell
  cyl('imager', S('imager'), [58, 0, 112], 2, 118, 47.4);                                                   // MultiScape100 (Stack 2)
  box('sband', S('sband'), [-60, 0, 135], [90, 80, 30]); cyl('sband', S('sband'), [-58.7, 0, 175], 2, 40, 40);  // TXS + patch
  box('led', S('led'), [6, -28, 168], [16, 34, 3]);
  box('adcs', S('adcs'), [-35, 0, 80], [100, 80, 16]);                                                      // AOCS computer
  for (let i = 0; i < 3; i++) box('adcs', S('adcs'), [10 + i * 30 - 30, 0, 45], [26, 50, 26]);               // reaction wheels
  box('adcs', S('adcs'), [-59, -40, -122], [62, 28, 62]);                                                   // star tracker
  box('adcs', S('adcs'), [25, -9.4, -150], [24, 24, 8]);                                                    // GNSS
  cyl('thruster', S('thruster'), [-80, 0, 0], 0, 70, 23);                                                   // I2T5 (Stack 4)
  box('eps', S('eps'), [0, 0, -30], [190, 80, 14]); box('eps', S('eps'), [0, 0, -50], [190, 80, 14]);          // battery packs + EPS
  box('obc', S('obc'), [0, 0, -75], [190, 80, 12]); box('obc', S('obc'), [0, 0, -92], [190, 80, 12]);          // iOBC + PDHU
  box('trxvu', S('trxvu'), [0, 0, -110], [190, 80, 12]);                                                    // TRXVU
  for (const sx of [-1, 1]) cyl('trxvu', S('trxvu'), [sx * (HX + 40), -20, -HZ + 3], 0, 80, 1.5, 1.5, 8);
  for (const sy of [-1, 1]) cyl('trxvu', S('trxvu'), [-43, sy * (HY + 50), HZ - 4], 1, 100, 1.5, 1.5, 8);
}

const BUILD: Record<ModelKind, (b: ModelBuilder) => void> = {
  napa2: (b) => buildNapa2(b, 'realistic'),
  generic,
  cubesat: (b) => {
    b.box('gold', M.gold, [0, 0, 0], [1, 1, 3]);                          // 3U (shown larger than real 0.1×0.1×0.34 m)
    b.box('cell', M.cell, [0.52, 0, 0], [0.05, 0.9, 2.8]); b.box('cell', M.cell, [-0.52, 0, 0], [0.05, 0.9, 2.8]);
    b.wing(M.cell, M.frame, 0, 0.5, 1, 2, 0.9, 2.6, 0.04, 0); b.wing(M.cell, M.frame, 0, -0.5, -1, 2, 0.9, 2.6, 0.04, 0);
    b.cylinder('dark', M.dark, [0, 0, 1.6], 2, 0.2, 0.3);
  },
  weather: (b) => {
    generic(b);
    b.box('cell', M.cell, [0, 4.3, 0], [2.2, 6, 0.04]);                    // long single wing look
    b.cylinder('white', M.white, [0, -1.6, 1.0], 1, 1.2, 0.35);            // microwave sounder
  },
  starlink: (b) => {
    b.box('white', M.white, [0, 0, 0], [2.8, 1.6, 0.25]);                  // flat-panel bus
    b.box('dark', M.dark, [0, 0, 0.2], [2.4, 1.3, 0.12]);                  // phased-array antenna (nadir)
    b.wing(M.cell, M.frame, 0, 0.8, 1, 1, 2.8, 8.0, 0.05, -0.05);         // single large array
    b.cylinder('silver', M.silver, [0, -0.9, -0.3], 1, 0.25, 0.1);
  },
  gps: (b) => {
    b.box('gold', M.gold, [0, 0, 0], [2, 2, 3]);
    b.box('white', M.white, [0, 0, 1.7], [1.8, 1.8, 0.3]);                 // L-band array (nadir)
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) b.cylinder('silver', M.silver, [-0.6 + i * 0.4, -0.6 + j * 0.4, 1.95], 2, 0.2, 0.08);
    b.wing(M.cell, M.frame, 0, 1.1, 1, 3, 1.8, 2.4); b.wing(M.cell, M.frame, 0, -1.1, -1, 3, 1.8, 2.4);
    b.dish('white', M.white, [-1.2, 0, 0.5], 0, -1, 0.5, 0.2);
  },
  geocomsat: (b) => {
    b.box('gold', M.gold, [0, 0, 0], [2.4, 2.4, 4]);
    b.dish('white', M.white, [1.2, 0, 0.8], 0, 1, 1.6, 0.7); b.dish('white', M.white, [-1.2, 0, -0.5], 0, -1, 1.3, 0.6);
    b.wing(M.cell, M.frame, 0, 1.3, 1, 4, 2.6, 4.4); b.wing(M.cell, M.frame, 0, -1.3, -1, 4, 2.6, 4.4);
    b.cylinder('dark', M.dark, [0, 0, -2.4], 2, 0.8, 0.5, 0.2);            // apogee motor nozzle (anti-nadir)
  },
  hubble: (b) => {
    b.cylinder('silver', M.silver, [0, 0, 0], 0, 13.2, 2.2, 2.2, 28);      // tube along X
    b.cylinder('dark', M.dark, [-6.9, 0, 0], 0, 1.2, 2.4, 2.4, 28);        // aft shroud
    b.cylinder('gold', M.gold, [4.2, 0, 0], 0, 5, 2.25, 2.25, 28);         // light shield band
    b.cylinder('dark', M.dark, [6.9, 0, 0], 0, 0.5, 2.2, 1.9, 28);         // aperture door
    b.wing(M.cell, M.frame, 0.5, 2.3, 1, 1, 2.6, 7.1, 0.05, 0.4); b.wing(M.cell, M.frame, 0.5, -2.3, -1, 1, 2.6, 7.1, 0.05, 0.4);
    b.dish('white', M.white, [-1.5, 0, 2.4], 0, 1, 0.6, 0.25);
    b.cylinder('silver', M.silver, [-1.5, 0, 2.2], 2, 0.5, 0.05);
  },
  iss: (b) => {
    b.box('frame', M.frame, [0, 0, 0], [1.2, 108, 1.2]);                    // integrated truss along Y (≈109 m)
    for (const s of [-1, 1]) for (const yy of [38, 50]) { // 4 solar-array wing pairs
      b.box('cell', M.cell, [-1.2, s * yy, 0], [12, 33, 0.08]); b.box('cell', M.cell, [1.2, s * yy, 0], [12, 33, 0.08]);
    }
    for (const s of [-1, 1]) b.box('radiator', M.radiator, [0, s * 16, -1.2], [3.2, 12, 0.1]);
    b.cylinder('white', M.white, [0, 0, 0], 0, 14, 2.2, 2.2, 20);          // US lab / node core along X
    b.cylinder('silver', M.silver, [-11, 0, 0], 0, 13, 2.1, 2.1, 20);      // Russian segment
    b.cylinder('gold', M.gold, [-17.5, 0, 0], 0, 1.4, 2.1, 1.6, 20);
    b.cylinder('white', M.white, [9, 0, 0], 0, 7, 2.1, 2.1, 20);           // Columbus / Kibo
    b.cylinder('white', M.white, [4, 4.5, 0], 1, 9, 2.0, 2.0, 20); b.cylinder('white', M.white, [4, -4.5, 0], 1, 9, 2.0, 2.0, 20);
    b.box('radiator', M.radiator, [0, 0, 2.4], [1.5, 1.5, 0.3]);
    b.cylinder('silver', M.silver, [2, 0, -3], 2, 8, 0.25);                  // Canadarm2-like boom
  },
  tiangong: (b) => {
    b.cylinder('white', M.white, [0, 0, 0], 0, 17.9, 2.1, 2.1, 20);        // Tianhe core along X
    b.cylinder('silver', M.silver, [-9.5, 0, 0], 0, 3.2, 2.1, 1.5, 20);
    for (const s of [-1, 1]) {                                              // Wentian / Mengtian T-arms
      b.cylinder('white', M.white, [6, s * 7, 0], 1, 14, 2.0, 2.0, 20);
      b.box('cell', M.cell, [6, s * 12, 0.5], [3.2, 26, 0.06]);
    }
    b.box('cell', M.cell, [0, 6, 2], [4.5, 20, 0.06]); b.box('cell', M.cell, [0, -6, 2], [4.5, 20, 0.06]);
    b.dish('white', M.white, [-2, 0, 2.4], 0, 1, 0.8, 0.3);
  },
};

/** Choose the closest real-vehicle template from NORAD id / name; otherwise from the orbit regime. */
export function modelKindFor(sat: Satellite): ModelKind {
  const n = `${sat.name} ${sat.noradId ?? ''}`.toUpperCase();
  const id = sat.noradId ?? '';
  if (/NAPA/.test(n)) return 'napa2';
  if (id === '25544' || /\bISS\b|ZARYA/.test(n)) return 'iss';
  if (/TIANHE|CSS\b|TIANGONG|\b48274\b/.test(n)) return 'tiangong';
  if (id === '20580' || /HST|HUBBLE/.test(n)) return 'hubble';
  if (/STARLINK|ONEWEB/.test(n)) return 'starlink';
  if (/NAVSTAR|\bGPS\b|GALILEO|GLONASS|BEIDOU|BDS|QZS/.test(n)) return 'gps';
  if (/NOAA|METOP|GOES|HIMAWARI|METEOSAT|FENGYUN|\bFY-|LANDSAT|SENTINEL|TERRA|AQUA|SUOMI|JPSS|WORLDVIEW|THAICHOTE|THEOS/.test(n)) return 'weather';
  if (/CUBE|\bCUBESAT|\bLEMUR|\bDOVE|FLOCK|\bSAT-?\d?U\b/.test(n)) return 'cubesat';
  // fall back on the orbit regime at the satellite's epoch
  const st = propagateSatellite({ ...sat, maneuvers: [], endTime: undefined }, sat.epoch);
  if (st) {
    const r = norm(st.r) / 1000;
    if (r > 40000) return 'geocomsat';
    if (r > 24000) return 'gps';
  }
  return 'generic';
}

const cache = new Map<string, { url: string; radius: number }>();
export type ModelStyle = 'realistic' | 'subsystems' | 'inside';

/** Blob URL (cached) of the GLB for a kind plus its bounding radius in metres. */
export function modelUrl(kind: ModelKind, style: ModelStyle = 'realistic'): { url: string; radius: number } {
  const st: ModelStyle = hasSubsystemView(kind) ? style : 'realistic';
  if (kind === 'napa2' && st === 'inside') return { url: `${import.meta.env.BASE_URL}models/napa2n-inside.glb`, radius: 4 };
  // NAPA-2: exterior geometry exported from the NAPA-2N training model itself (public/models/napa2n.glb, 1 unit = 100 mm)
  if (kind === 'napa2' && st === 'realistic') return { url: `${import.meta.env.BASE_URL}models/napa2n.glb`, radius: 4 };
  const key = `${kind}|${st}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const b = new ModelBuilder();
  if (kind === 'napa2') buildNapa2(b, st === 'subsystems' ? 'subsystems' : 'realistic'); else BUILD[kind](b);
  const glb = b.build();
  const out = { url: URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' })), radius: b.radius };
  cache.set(key, out);
  return out;
}

export function buildModelGlb(kind: ModelKind, style: ModelStyle = 'realistic'): ArrayBuffer { const b = new ModelBuilder(); if (kind === 'napa2') buildNapa2(b, style === 'subsystems' ? 'subsystems' : 'realistic'); else BUILD[kind](b); return b.build(); }
export const MODEL_KINDS = Object.keys(BUILD) as ModelKind[];
