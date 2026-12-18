import type { Pass } from '../analysis/access';
import { mulberry32 } from '../events/EventManager';
import { findCommand, type Catalog } from './catalog';
import { encodeCommand, type Values } from './encode';
import { applyCommand, initialState, type Napa2State, type SideEffect } from './state';

export interface PlanEntry { id: string; cmd: string; values: Values; /** earliest uplink time, UTC ms */ at: number; note?: string }
export type Status = 'executed' | 'rejected' | 'missed' | 'invalid';
export interface Row {
  entry: PlanEntry; name: string; status: Status; hex: string;
  passIndex?: number; sentAt?: number; elDeg?: number; attempts?: number; execAt?: number; ackAt?: number;
  log: string; effects: SideEffect[];
}
export interface SimResult { rows: Row[]; timeline: { t: number; state: Napa2State; label: string }[]; passesUsed: number }

/** Per-frame success probability vs elevation (illustrative VHF-uplink model: weak near the horizon, ~certain overhead). */
export const frameProbability = (elRad: number): number => Math.min(1, 0.25 + 0.75 * Math.sin(Math.max(0, elRad)));
const FRAME_GAP_S = 2;        // spacing between repeated transmissions
const EXEC_LATENCY_S = 1;     // OBC executes ~1 s after the frame is received
const MAX_PASS_TRIES = 3;     // a command is abandoned after this many passes

/**
 * Sequentially "sends" every plan entry in time order. A command can only be transmitted while the satellite is above the station's mask
 * (a pass), the satellite's uplink antenna channel is ON, and then it is repeated `nr_times_to_send` times; each repeat succeeds with
 * `frameProbability(elevation)` (seeded PRNG → reproducible). First success = received; the OBC executes it and the ACK is downlinked on UHF.
 */
export function simulateUplink(plan: PlanEntry[], catalog: Catalog, passes: Pass[], elevationAt: (t: number) => number, seed = 1): SimResult {
  const rnd = mulberry32(seed);
  let state = initialState();
  const rows: Row[] = [];
  const timeline: SimResult['timeline'] = [];
  const usedPass = new Set<number>();
  let clockT = -Infinity;
  for (const entry of [...plan].sort((a, b) => a.at - b.at)) {
    const def = findCommand(catalog, entry.cmd);
    if (!def) { rows.push({ entry, name: entry.cmd, status: 'invalid', hex: '', log: 'Unknown command', effects: [] }); continue; }
    const enc = encodeCommand(def, entry.values);
    const hex = enc.bytes.map((x) => x.toString(16).padStart(2, '0')).join(' ');
    if (enc.errors.length) { rows.push({ entry, name: def.name, status: 'invalid', hex, log: enc.errors.join('; '), effects: [] }); continue; }

    let t = Math.max(entry.at, clockT);
    let sent = false;
    let attempts = 0;
    let tries = 0;
    for (let pi = 0; pi < passes.length && !sent && tries < MAX_PASS_TRIES; pi++) {
      const p = passes[pi];
      if (p.los <= t) continue;
      tries++;
      if (!state.antsUplink) break;
      for (let k = 0; k < state.nrRepeat; k++) {
        const tx = Math.max(t, p.aos) + k * FRAME_GAP_S * 1000;
        if (tx > p.los) break;
        attempts++;
        const el = elevationAt(tx);
        if (rnd() < frameProbability(el)) {
          const execAt = tx + EXEC_LATENCY_S * 1000;
          const out = applyCommand(def, entry.values, state);
          state = out.state;
          clockT = tx;
          usedPass.add(pi);
          rows.push({ entry, name: def.name, status: out.rejected ? 'rejected' : 'executed', hex, passIndex: pi, sentAt: tx, elDeg: (el * 180) / Math.PI, attempts, execAt, ackAt: execAt + 1500, log: out.log, effects: out.effects });
          timeline.push({ t: execAt, state, label: def.name });
          sent = true;
          break;
        }
      }
      t = p.los;
    }
    if (!sent) rows.push({ entry, name: def.name, status: 'missed', hex, attempts, log: state.antsUplink ? `Not received within ${tries || 0} pass(es) (${attempts} frames sent)` : 'Uplink antenna channel is OFF', effects: [] });
  }
  rows.sort((a, b) => (a.sentAt ?? a.entry.at) - (b.sentAt ?? b.entry.at));
  return { rows, timeline, passesUsed: usedPass.size };
}

export const stateAt = (r: SimResult | null, t: number): { state: Napa2State; label: string } =>
  [...(r?.timeline ?? [])].reverse().find((x) => x.t <= t) ?? { state: initialState(), label: 'initial (before first command)' };

/** Sequence of timestamped scenario effects from an executed row list (thruster start pairs with the next stop, default 10 min, max 1 h). */
export interface ScenarioAction { t: number; name: string; effect: SideEffect; duration?: number }
export function scenarioActions(r: SimResult): ScenarioAction[] {
  const out: ScenarioAction[] = [];
  const rows = r.rows.filter((x) => x.status === 'executed' && x.execAt !== undefined);
  rows.forEach((row, i) => {
    for (const e of row.effects) {
      if (e.kind === 'attitude') out.push({ t: row.execAt!, name: `${e.label} (uplink)`, effect: e });
      if (e.kind === 'thruster-start') {
        const stop = rows.slice(i + 1).find((x) => x.effects.some((f) => f.kind === 'thruster-stop'));
        const dur = stop ? Math.max(1, (stop.execAt! - row.execAt!) / 1000) : 600;
        out.push({ t: row.execAt!, name: 'Thruster firing (uplink)', effect: e, duration: Math.min(3600, dur) });
      }
    }
  });
  return out;
}
