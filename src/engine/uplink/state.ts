import type { CommandDef } from './catalog';
import type { Values } from './encode';

/** Virtual NAPA-2 on-board state driven by uplinked commands (simulation model — not the flight software). */
export interface Napa2State {
  safe: boolean;
  aocsPower: boolean; aocsMode: string; reactionWheels: boolean; magnetorquers: boolean; starTracker: boolean; gnss: boolean;
  thrusterPower: boolean; thrusterArmed: boolean; firing: boolean;
  camera: boolean; imagesTaken: number; led: boolean;
  trxvuTx: boolean; txs: boolean; beacon: boolean; sBeacon: boolean; antsUplink: boolean; antsDownlink: boolean;
  pdhuPower: number; nrRepeat: number; reboots: number;
  /** LVLH control targets [deg] stored per flight-parameter index (165 coarse pointing, 166 fine control, 167 imaging) */
  lvlhTargets: Record<number, Rpy>;
}
export interface Rpy { roll: number; pitch: number; yaw: number }
const ZERO: Rpy = { roll: 0, pitch: 0, yaw: 0 };
/** Which stored control target the AOCS mode follows (index of the flight parameter). */
export const targetIndexForMode = (mode: string): number | undefined => (/Coarse/.test(mode) ? 165 : /Fine/.test(mode) ? 166 : /Imaging/.test(mode) ? 167 : undefined);
const fmtRpy = (o: Rpy) => `roll ${o.roll}° · pitch ${o.pitch}° · yaw ${o.yaw}°`;
export const initialState = (): Napa2State => ({
  safe: false, aocsPower: true, aocsMode: 'Coarse Pointing', reactionWheels: true, magnetorquers: true, starTracker: false, gnss: true,
  thrusterPower: false, thrusterArmed: false, firing: false, camera: false, imagesTaken: 0, led: false,
  trxvuTx: true, txs: false, beacon: true, sBeacon: false, antsUplink: true, antsDownlink: true, pdhuPower: 2, nrRepeat: 5, reboots: 0,
  lvlhTargets: { 165: { ...ZERO }, 166: { ...ZERO }, 167: { ...ZERO } },
});

/** Things a command asks the scenario to do (turned into ordinary scenario events). */
export type SideEffect =
  | { kind: 'attitude'; mode: 'nadir' | 'sun' | 'target' | 'inertial'; label: string; /** LVLH roll/pitch/yaw offsets [deg] for mode 'nadir' */ offsets?: Rpy }
  | { kind: 'thruster-start' } | { kind: 'thruster-stop' };

export interface Outcome { state: Napa2State; log: string; rejected?: string; effects: SideEffect[] }

const optLabel = (def: CommandDef, name: string, v: Values): string => {
  const f = def.fields.find((x) => x.name === name);
  const raw = f ? v[f.key] ?? f.default : undefined;
  return f?.options?.find((o) => String(o.id) === String(raw))?.label ?? String(raw ?? '');
};
const optId = (def: CommandDef, name: string, v: Values): number | undefined => {
  const f = def.fields.find((x) => x.name === name);
  const raw = f ? v[f.key] ?? f.default ?? f.options?.[0]?.id : undefined;
  return raw === undefined ? undefined : Number(raw);
};
const numVal = (def: CommandDef, name: string, v: Values): number => {
  const f = def.fields.find((x) => x.name === name);
  const raw = f ? v[f.key] ?? f.default : undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
};
const on = (def: CommandDef, name: string, v: Values) => optId(def, name, v) === 1 || optId(def, name, v) === 255;

const PAYLOAD = new Set(['simera_take_image', 'simera_power', 'led_setpower', 'aocs_thr_firing_arm', 'aocs_thr_firing_start']);

/** Applies one *accepted* command to the virtual state. Only commands with a modelled effect change anything; the rest are logged as "accepted — no modelled effect". */
export function applyCommand(def: CommandDef, v: Values, s0: Napa2State): Outcome {
  const s = { ...s0 };
  const effects: SideEffect[] = [];
  const done = (log: string): Outcome => ({ state: s, log, effects });
  const reject = (why: string): Outcome => ({ state: s0, log: `Rejected: ${why}`, rejected: why, effects: [] });
  if (s0.safe && PAYLOAD.has(def.id)) return reject('satellite is in SAFE mode (clear the safe flag first)');

  switch (def.id) {
    case 'nr_repeat': s.nrRepeat = Math.max(1, Math.round(Number(v['0:nr_times_to_send'] ?? 5))); return done(`Ground sends every command ${s.nrRepeat}× (not an on-board effect)`);
    case 'safe_flag': s.safe = false; return done('Safe flag cleared');
    case 'set_param_bool': {
      const idx = optId(def, 'index of the flight parameter', v); const val = optId(def, 'Value', v) !== 0;
      if (idx === 10) { s.beacon = val; return done(`VHF/UHF beacon ${val ? 'enabled' : 'disabled'}`); }
      if (idx === 12) { s.sBeacon = val; return done(`S-band beacon ${val ? 'enabled' : 'disabled'}`); }
      if (idx === 26) { s.safe = val; return done(`Safe flag ${val ? 'SET' : 'cleared'}`); }
      return done('Flight parameter written');
    }
    case 'pdhu_powerstate': s.pdhuPower = optId(def, 'Value', v) ?? 0; return done(`PDHU power state = ${optLabel(def, 'Value', v)}`);
    case 'tx_onoff': {
      const which = optId(def, 'Which radio?', v) === 1 ? 'txs' : 'trxvuTx'; const val = optId(def, 'Change to:', v) === 255;
      s[which] = val; return done(`${which === 'txs' ? 'TXS (S-band)' : 'TRXVU'} transmitter ${val ? 'ON' : 'OFF'}`);
    }
    case 'beacon_on': s.beacon = true; return done(`Beacon active for ${v['2:For how many seconds?'] ?? '?'} s`);
    case 'eps_channel_power': {
      const ch = optId(def, 'Which channel?', v); const val = optId(def, 'OFF or ON?', v) === 255;
      if (ch === 4) s.antsUplink = val; else if (ch === 5) s.antsDownlink = val; else if (ch === 7) s.txs = val;
      return done(`EPS channel "${optLabel(def, 'Which channel?', v)}" ${val ? 'ON' : 'OFF'}`);
    }
    case 'reboot': s.reboots++; return done('Reboot requested — subsystems restart (state kept in this model)');
    case 'led_setpower': s.led = optId(def, 'Power state', v) === 255; return done(`LED payload ${s.led ? 'ON' : 'OFF'} (limit 10 min duty / 24 h)`);
    case 'simera_power': s.camera = optId(def, 'Camera power state', v) === 1; return done(`Simera camera ${s.camera ? 'ON' : 'OFF'}`);
    case 'simera_take_image':
      if (!s0.camera) return reject('camera is not powered');
      s.imagesTaken++; return done(`Image #${s.imagesTaken} captured (needs Imaging pointing; stored on 4 TB mass memory)`);
    case 'aocs_mode_set': {
      s.aocsPower = on(def, 'AOCS Power', v); s.aocsMode = optLabel(def, 'AOCS Mode', v);
      s.magnetorquers = on(def, 'IMTQ', v); s.reactionWheels = on(def, 'Reaction wheels', v); s.gnss = on(def, 'GNSS', v); s.starTracker = on(def, 'Star tracker', v); s.thrusterPower = on(def, 'Thruster', v);
      if (!s.aocsPower) return done('AOCS powered OFF');
      const m = s.aocsMode;
      if (/Imaging|Fine|Coarse/.test(m)) {
        const o = s.lvlhTargets[targetIndexForMode(m) ?? 165] ?? ZERO;
        effects.push({ kind: 'attitude', mode: 'nadir', label: `AOCS ${m}${o.roll || o.pitch || o.yaw ? ` · LVLH ${fmtRpy(o)}` : ''}`, offsets: { ...o } });
      }
      else if (/Safe/.test(m)) effects.push({ kind: 'attitude', mode: 'sun', label: 'AOCS Safe (sun-pointing)' });
      else if (/GS Tracking/.test(m)) effects.push({ kind: 'attitude', mode: 'target', label: 'AOCS GS tracking' });
      return done(`AOCS mode → ${m}`);
    }
    case 'aocs_control_target_lvlh_set': {
      const idx = optId(def, 'index', v) ?? 165;
      const o: Rpy = { roll: numVal(def, 'roll (deg)', v), pitch: numVal(def, 'pitch (deg)', v), yaw: numVal(def, 'yaw (deg)', v) };
      s.lvlhTargets = { ...s0.lvlhTargets, [idx]: o };
      const matching = targetIndexForMode(s.aocsMode) === idx;
      const pointing = s.aocsPower && targetIndexForMode(s.aocsMode) !== undefined;
      if (!pointing) return done(`LVLH control target stored (${optLabel(def, 'index', v)}): ${fmtRpy(o)} — used when the AOCS enters a pointing mode (Coarse / Fine / Imaging)`);
      // the model shows the newly commanded angles right away; if the target belongs to another mode than the active one, say so
      effects.push({ kind: 'attitude', mode: 'nadir', label: `AOCS ${s.aocsMode} · LVLH ${fmtRpy(o)}`, offsets: { ...o } });
      return done(`LVLH control target stored (${optLabel(def, 'index', v)}): ${fmtRpy(o)} — satellite slews to it${matching ? '' : ` (shown now as a preview; strictly this target belongs to another mode, the active mode is ${s.aocsMode})`}`);
    }
    case 'aocs_thr_firing_arm':
      if (!s0.thrusterPower) return reject('thruster is not powered (enable it in the AOCS mode command)');
      s.thrusterArmed = true; return done('Thruster ARMED');
    case 'aocs_thr_firing_start':
      if (!s0.thrusterArmed) return reject('thruster not armed');
      s.firing = true; effects.push({ kind: 'thruster-start' }); return done('Thruster FIRING (iodine electric propulsion, ~0.2 mN)');
    case 'aocs_thr_firing_stop': s.firing = false; s.thrusterArmed = false; effects.push({ kind: 'thruster-stop' }); return done('Thruster stopped, disarmed');
    default: return done(`Accepted — ${def.name} (no modelled effect; logged only)`);
  }
}
