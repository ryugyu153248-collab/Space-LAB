import { computeAccess } from '../analysis/access';
import { eciToEcef } from '../orbital/frames';
import { lookAngles } from '../orbital/lookangles';
import { propagateSatellite } from '../orbital/propagate';
import { newEvent } from '../events/EventManager';
import { clock } from '../simulation/runtime';
import { useStore } from '@/stores/store';
import { useUplink } from '@/stores/uplink';
import { newEntryId } from './demo';
import { scenarioActions, simulateUplink, type Row, type SimResult } from './simulate';
import type { Values } from './encode';

/** Simulate the whole stored plan for the selected satellite/station and store the result. */
export function runUplink(): SimResult | { error: string } {
  const s = useStore.getState();
  const sat = s.satellites.find((x) => x.id === s.selectedId), stn = s.stations.find((g) => g.id === s.selectedStationId);
  if (!sat || !stn) return { error: 'เลือกดาวเทียมและสถานีภาคพื้นดินก่อน' };
  const u = useUplink.getState();
  const c = clock.snapshot();
  const passes = computeAccess(sat, stn, c.start, c.end).passes;
  const elAt = (tt: number) => { const st = propagateSatellite(sat, tt); return st ? lookAngles(stn, eciToEcef(st.r, tt)).el : -1; };
  const r = simulateUplink(u.plan, u.catalog, passes, elAt, u.seed);
  u.setResult(r);
  return r;
}

/** Turn executed commands into scenario events (attitude / thruster burn). Replaces events created by a previous apply. */
export function applyUplinkToScenario(result: SimResult): number {
  const s = useStore.getState();
  const sat = s.satellites.find((x) => x.id === s.selectedId), stn = s.stations.find((g) => g.id === s.selectedStationId);
  if (!sat) return 0;
  s.events.filter((e) => e.id.startsWith('upl-')).forEach((e) => s.removeEvent(e.id));
  let n = 0;
  scenarioActions(result).forEach((a, i) => {
    const id = `upl-${i}`;
    if (a.effect.kind === 'attitude') {
      const e = newEvent('attitude', a.t, [sat.id], id); e.name = a.name;
      e.params = a.effect.mode === 'target' && stn ? { mode: 'target', slewSec: 60, lat: stn.lat * 180 / Math.PI, lon: stn.lon * 180 / Math.PI, alt: stn.alt } : { mode: a.effect.mode === 'target' ? 'nadir' : a.effect.mode, slewSec: 60, ...(a.effect.offsets ? { roll: a.effect.offsets.roll, pitch: a.effect.offsets.pitch, yaw: a.effect.offsets.yaw } : {}) };
      s.addEvent(e); n++;
    } else if (a.effect.kind === 'thruster-start') {
      const e = newEvent('burn', a.t, [sat.id], id); e.name = a.name;
      e.params = { kind: 'finite', direction: 'prograde', thrust: 0.0002, duration: Math.round(a.duration ?? 600), isp: 800 };
      s.addEvent(e); n++;
    }
  });
  return n;
}

/** Console action: queue a command at the current simulation time, re-simulate the plan, apply effects. Returns the row for this command. */
export function sendNow(cmd: string, values: Values): { row?: Row; error?: string; nextPassAt?: number } {
  const u = useUplink.getState();
  const id = newEntryId();
  u.addEntry({ id, cmd, values: { ...values }, at: clock.time });
  const r = runUplink();
  if ('error' in r) return { error: r.error };
  applyUplinkToScenario(r);
  return { row: r.rows.find((x) => x.entry.id === id) };
}
