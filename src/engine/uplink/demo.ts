import type { Pass } from '../analysis/access';
import { findCommand, type Catalog } from './catalog';
import { defaultValues, type Values } from './encode';
import type { PlanEntry } from './simulate';

/** Build the values map of a command from `{field name: value}` overrides on top of the XML defaults. */
export function valuesFor(cat: Catalog, cmd: string, byName: Record<string, string | number> = {}): Values {
  const def = findCommand(cat, cmd);
  if (!def) return {};
  const v = defaultValues(def);
  for (const f of def.fields) if (f.name in byName) v[f.key] = String(byName[f.name]);
  return v;
}

let seq = 0;
export const newEntryId = () => `up-${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** Demonstration flight plan (imaging pass, LED pass, thruster pass) laid onto the first passes in the scenario. The thruster password field is left empty on purpose. */
export function demoPlan(cat: Catalog, passes: Pass[]): PlanEntry[] {
  const out: PlanEntry[] = [];
  const add = (t: number, cmd: string, by: Record<string, string | number> = {}, note?: string) => out.push({ id: newEntryId(), cmd, values: valuesFor(cat, cmd, by), at: t, note });
  const p0 = passes[0], p1 = passes[1] ?? passes[0], p2 = passes[2] ?? p1;
  if (!p0) return out;
  const a0 = p0.aos;
  add(a0 + 5_000, 'safe_flag', {}, 'clear the safe flag');
  add(a0 + 15_000, 'tx_onoff', { 'Which radio?': 1, 'Change to:': 255 }, 'S-band transmitter ready for image downlink');
  add(a0 + 30_000, 'aocs_mode_set', { 'AOCS Mode FP Select': 54, 'AOCS Power': 1, 'AOCS Mode': 7, IMTQ: 1, 'Reaction wheels': 1, GNSS: 1, 'Star tracker': 1, Thruster: 1 }, 'AOCS → Imaging (nadir)');
  add(a0 + 60_000, 'simera_power', { 'Camera power state': 1 });
  add(a0 + 90_000, 'simera_take_image', {}, 'take an image over the ground station');
  add(p1.aos + 10_000, 'led_setpower', { 'Power state': 255 }, 'LED payload — tracked by a ground telescope');
  add(p1.aos + 200_000, 'led_setpower', { 'Power state': 0 });
  add(p2.aos + 10_000, 'aocs_thr_firing_arm', { 'Downlink radio to use': 0 }, 'arm the iodine thruster');
  add(p2.aos + 20_000, 'aocs_thr_firing_start', { 'Downlink radio to use': 0 });
  add(p2.aos + 260_000, 'aocs_thr_firing_stop', { 'Downlink radio to use': 0 });
  return out;
}
