import { describe, expect, it } from 'vitest';
import { napa2Catalog, findCommand } from './catalog';
import { defaultValues, encodeCommand } from './encode';
import { valuesFor } from './demo';
import { scenarioActions, simulateUplink, stateAt, type PlanEntry } from './simulate';
import type { Pass } from '../analysis/access';
import { attitudeFromBoresight, quatRotate, targetQuat, type AttitudeContext } from '../orbital/attitude';

const cat = napa2Catalog();
const pass = (aos: number, min = 8): Pass => ({ aos, los: aos + min * 60_000, duration: min * 60, maxEl: 1, maxElTime: aos + (min * 30_000), aosAz: 0, losAz: 0, minRange: 5e5, clippedStart: false, clippedEnd: false });
const entry = (cmd: string, at: number, by: Record<string, string | number> = {}): PlanEntry => ({ id: `${cmd}-${at}`, cmd, at, values: valuesFor(cat, cmd, by) });

describe('NAPA-2 uplink catalogue', () => {
  it('parses the shipped XML', () => {
    expect(cat.commands.length).toBeGreaterThan(70);
    expect(findCommand(cat, 'led_setpower')!.fields.filter((f) => f.kind === 'option')[0].options).toHaveLength(2);
  });
  it('encodes fixed bytes and chosen option', () => {
    const d = findCommand(cat, 'led_setpower')!;
    expect(encodeCommand(d, valuesFor(cat, 'led_setpower', { 'Power state': 255 })).bytes).toEqual([172, 1, 255]);
  });
  it('encodes floats (deg→rad) little-endian and flags range errors', () => {
    const d = findCommand(cat, 'aocs_control_target_lvlh_set')!;
    const v = valuesFor(cat, 'aocs_control_target_lvlh_set', { 'roll (deg)': 90 });
    const e = encodeCommand(d, v);
    const dv = new DataView(new Uint8Array(e.bytes).buffer);
    expect(dv.getFloat32(16, true)).toBeCloseTo(Math.PI / 2, 5);
    const n = findCommand(cat, 'nr_repeat')!;
    expect(encodeCommand(n, { ...defaultValues(n), '0:nr_times_to_send': '5000' }).errors.length).toBe(1);
  });
});

describe('uplink simulation', () => {
  const passes = [pass(1_000_000), pass(1_000_000 + 6_000_000), pass(1_000_000 + 12_000_000)];
  const high = () => Math.PI / 2; // overhead → p = 1
  it('executes only inside passes and updates state', () => {
    const plan = [entry('simera_power', 0, { 'Camera power state': 1 }), entry('simera_take_image', 0)];
    const r = simulateUplink(plan, cat, passes, high, 1);
    expect(r.rows.every((x) => x.status === 'executed')).toBe(true);
    expect(r.rows[0].sentAt!).toBeGreaterThanOrEqual(passes[0].aos);
    expect(stateAt(r, 1e12).state.imagesTaken).toBe(1);
  });
  it('rejects payload commands in safe mode and rejects image with camera off', () => {
    const r = simulateUplink([entry('simera_take_image', 0)], cat, passes, high, 1);
    expect(r.rows[0].status).toBe('rejected');
    const s = simulateUplink([entry('set_param_bool', 0, { 'index of the flight parameter': 26, Value: 4294967295 }), entry('led_setpower', 1, { 'Power state': 255 })], cat, passes, high, 1);
    expect(s.rows.map((x) => x.status)).toEqual(['executed', 'rejected']);
  });
  it('misses a command when elevation is ~0 and the uplink antenna is off', () => {
    const r = simulateUplink([entry('eps_channel_power', 0, { 'Which channel?': 4, 'OFF or ON?': 0 }), entry('led_setpower', 1, { 'Power state': 255 })], cat, passes, high, 1);
    const led = r.rows.find((x) => x.entry.cmd === 'led_setpower')!;
    expect(led.status).toBe('missed');
    expect(led.log).toMatch(/antenna/);
  });
  it('is reproducible for a given seed and turns thruster firing into a burn action', () => {
    const plan = [
      entry('aocs_mode_set', 0, { 'AOCS Power': 1, 'AOCS Mode': 7, Thruster: 1 }), entry('aocs_thr_firing_arm', 10), entry('aocs_thr_firing_start', 20), entry('aocs_thr_firing_stop', 200_000),
    ];
    const a = simulateUplink(plan, cat, passes, () => 0.2, 7), b = simulateUplink(plan, cat, passes, () => 0.2, 7);
    expect(a.rows.map((x) => x.sentAt)).toEqual(b.rows.map((x) => x.sentAt));
    const acts = scenarioActions(simulateUplink(plan, cat, passes, high, 1));
    expect(acts.some((x) => x.effect.kind === 'thruster-start' && x.duration! > 0)).toBe(true);
    expect(acts.some((x) => x.effect.kind === 'attitude')).toBe(true);
  });
});

describe('LVLH control target → attitude offsets', () => {
  const passes = [pass(1_000_000), pass(1_000_000 + 6_000_000)];
  const high = () => Math.PI / 2;
  it('turns the stored roll/pitch/yaw into an attitude effect when the matching mode is active', () => {
    const plan = [
      entry('aocs_mode_set', 0, { 'AOCS Power': 1, 'AOCS Mode': 5 }),
      entry('aocs_control_target_lvlh_set', 10, { index: 165, 'roll (deg)': -20, 'pitch (deg)': 5, 'yaw (deg)': 10 }),
    ];
    const acts = scenarioActions(simulateUplink(plan, cat, passes, high, 1)).filter((a) => a.effect.kind === 'attitude');
    const last = acts[acts.length - 1].effect as { offsets?: { roll: number; pitch: number; yaw: number } };
    expect(last.offsets).toEqual({ roll: -20, pitch: 5, yaw: 10 });
  });
  it('shows a target set for another pointing mode right away, and uses the stored one when that mode is entered', () => {
    const plan = [
      entry('aocs_control_target_lvlh_set', 0, { index: 166, 'roll (deg)': 30 }),
      entry('aocs_mode_set', 10, { 'AOCS Power': 1, 'AOCS Mode': 6 }),
    ];
    const acts = scenarioActions(simulateUplink(plan, cat, passes, high, 1)).filter((a) => a.effect.kind === 'attitude');
    expect(acts).toHaveLength(2);
    expect(acts.map((a) => (a.effect as { offsets?: { roll: number } }).offsets?.roll)).toEqual([30, 30]);
  });
  it('rotates the body by the offsets relative to the nadir attitude (roll about the flight direction)', () => {
    const c: AttitudeContext = { r: [7e6, 0, 0], v: [0, 7500, 0], sunEci: [1, 0, 0], utcMs: 0 };
    const base = targetQuat({ mode: 'nadir' }, c);
    const rolled = targetQuat({ mode: 'nadir', offsets: { roll: 90, pitch: 0, yaw: 0 } }, c);
    const zb = quatRotate(base, [0, 0, 1]), zr = quatRotate(rolled, [0, 0, 1]), xr = quatRotate(rolled, [1, 0, 0]), xb = quatRotate(base, [1, 0, 0]);
    expect(zb[0]).toBeCloseTo(-1, 6);                                   // nadir boresight
    expect(Math.abs(zr[0] * zb[0] + zr[1] * zb[1] + zr[2] * zb[2])).toBeLessThan(1e-6); // roll 90° tips the boresight 90° away
    expect(xr).toEqual(xb.map((x) => expect.closeTo(x, 6)) as never);   // roll axis (flight direction) unchanged
    expect(attitudeFromBoresight([-1, 0, 0], [0, 1, 0])).toBeTruthy();
  });
});
