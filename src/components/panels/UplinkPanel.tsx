import { useMemo, useState } from 'react';
import { useAccess } from '@/hooks/useAccess';
import { useStore } from '@/stores/store';
import { useUplink } from '@/stores/uplink';
import { findCommand, inputFields } from '@/engine/uplink/catalog';
import { defaultValues, encodeCommand, toHex, type Values } from '@/engine/uplink/encode';
import { demoPlan, newEntryId } from '@/engine/uplink/demo';
import { scenarioActions, simulateUplink, stateAt, type Status } from '@/engine/uplink/simulate';
import { eciToEcef } from '@/engine/orbital/frames';
import { lookAngles } from '@/engine/orbital/lookangles';
import { propagateSatellite } from '@/engine/orbital/propagate';
import { newEvent } from '@/engine/events/EventManager';
import { jumpTo } from '@/engine/simulation/runtime';
import { Chip, Field, Sim, fmtUtcInput, inputCls, parseUtc } from '../common/ui';

const hms = (ms?: number) => (ms === undefined ? '—' : new Date(ms).toISOString().slice(5, 19).replace('T', ' '));
const LEVEL: Record<Status, 'green' | 'yellow' | 'red'> = { executed: 'green', rejected: 'yellow', missed: 'red', invalid: 'red' };
const FLAGS: [string, (s: ReturnType<typeof stateAt>['state']) => boolean][] = [
  ['SAFE', (s) => s.safe], ['AOCS', (s) => s.aocsPower], ['Camera', (s) => s.camera], ['LED', (s) => s.led], ['Thruster armed', (s) => s.thrusterArmed], ['Firing', (s) => s.firing],
  ['TXS S-band', (s) => s.txs], ['TRXVU TX', (s) => s.trxvuTx], ['Beacon', (s) => s.beacon], ['Uplink ant.', (s) => s.antsUplink],
];

/** Command-uplink simulator: ISISpace Flight-Plan-Assembler style plan → VHF uplink during passes → virtual NAPA-2 state. */
export function UplinkPanel() {
  const { sat, stn, result: access } = useAccess();
  const { catalog, plan, result, seed, addEntry, removeEntry, setPlan, setResult, setSeed, loadCatalogXml, resetCatalog } = useUplink();
  const { addEvent, removeEvent, events, notify } = useStore();
  const t = useStore((s) => s.clock.time);
  const [cmdId, setCmdId] = useState('simera_take_image');
  const def = findCommand(catalog, cmdId) ?? catalog.commands[0];
  const [vals, setVals] = useState<Values>(() => defaultValues(def));
  const [atTxt, setAtTxt] = useState('');
  const [err, setErr] = useState('');
  const groups = useMemo(() => [...new Set(catalog.commands.map((c) => c.group))], [catalog]);
  const enc = useMemo(() => encodeCommand(def, vals), [def, vals]);
  const passes = access?.passes ?? [];
  const cur = stateAt(result, t);

  const pick = (id: string) => { setCmdId(id); const d = findCommand(catalog, id); if (d) setVals(defaultValues(d)); };
  const nextPass = passes.find((p) => p.los > t);
  const add = () => {
    const at = atTxt ? parseUtc(atTxt) : nextPass ? Math.max(t, nextPass.aos) + 10_000 : t;
    if (isNaN(at)) return setErr('Time must be "YYYY-MM-DD HH:MM:SS" (UTC)');
    if (enc.errors.length) return setErr(enc.errors.join('; '));
    setErr(''); addEntry({ id: newEntryId(), cmd: def.id, values: vals, at });
  };
  const run = () => {
    if (!sat || !stn) return setErr('Select a satellite and a ground station first.');
    const elAt = (tt: number) => { const st = propagateSatellite(sat, tt); return st ? lookAngles(stn, eciToEcef(st.r, tt)).el : -1; };
    setErr(''); setResult(simulateUplink(plan, catalog, passes, elAt, seed));
  };
  const apply = () => {
    if (!result || !sat) return;
    events.filter((e) => e.id.startsWith('upl-')).forEach((e) => removeEvent(e.id));
    let n = 0;
    scenarioActions(result).forEach((a, i) => {
      const id = `upl-${i}`;
      if (a.effect.kind === 'attitude') {
        const e = newEvent('attitude', a.t, [sat.id], id); e.name = a.name;
        e.params = a.effect.mode === 'target' && stn ? { mode: 'target', slewSec: 60, lat: stn.lat * 180 / Math.PI, lon: stn.lon * 180 / Math.PI, alt: stn.alt } : { mode: a.effect.mode === 'target' ? 'nadir' : a.effect.mode, slewSec: 60 };
        addEvent(e); n++;
      } else if (a.effect.kind === 'thruster-start') {
        const e = newEvent('burn', a.t, [sat.id], id); e.name = a.name;
        e.params = { kind: 'finite', direction: 'prograde', thrust: 0.0002, duration: Math.round(a.duration ?? 600), isp: 800 };
        addEvent(e); n++;
      }
    });
    notify(n ? `Added ${n} scenario event(s) from the executed uplink commands (attitude / thruster).` : 'No executed command changes attitude or orbit.');
  };
  const loadFile = async (f?: File | null) => {
    if (!f) return;
    try { loadCatalogXml(await f.text(), f.name); pick(useUplink.getState().catalog.commands[0].id); setErr(''); } catch (e) { setErr(String((e as Error).message)); }
  };

  return (
    <div className="flex h-full text-[11px]">
      <div className="w-[300px] shrink-0 overflow-y-auto border-r border-edge p-2 space-y-1.5">
        <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-slate-500">Command builder <Sim>SIMULATED</Sim></div>
        <div className="text-slate-500">Commands from <span className="text-slate-300">{catalog.source}</span> ({catalog.commands.length}){catalog.callsign ? ` · callsign ${catalog.callsign}` : ''}</div>
        <select className={inputCls} value={def.id} onChange={(e) => pick(e.target.value)}>
          {groups.map((g) => <optgroup key={g} label={g}>{catalog.commands.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
        </select>
        {def.description.length > 2 && <div className="text-slate-500">{def.description}</div>}
        {inputFields(def).map((f) => (
          <Field key={f.key} label={f.name}>
            {f.kind === 'option'
              ? <select className={inputCls} value={vals[f.key] ?? ''} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })}>{f.options!.map((o) => <option key={o.id} value={String(o.id)}>{o.label} ({o.id})</option>)}</select>
              : <input className={inputCls} value={vals[f.key] ?? ''} placeholder={f.kind === 'hex' ? 'hex bytes' : f.kind === 'time' ? 'now' : ''} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />}
          </Field>
        ))}
        <Field label="Earliest uplink time (UTC) — blank = next pass"><input className={inputCls} placeholder={nextPass ? fmtUtcInput(nextPass.aos + 10_000) : 'no pass in window'} value={atTxt} onChange={(e) => setAtTxt(e.target.value)} /></Field>
        <div className="num text-slate-500 break-all">packet ({enc.bytes.length} B, little-endian): {toHex(enc.bytes) || '—'}</div>
        {(err || enc.errors.length > 0) && <div className="text-red-400">{err || enc.errors.join('; ')}</div>}
        <div className="flex flex-wrap gap-1">
          <button className="btn" onClick={add}>＋ Add to plan</button>
          <label className="btn cursor-pointer">Load XML…<input type="file" accept=".xml" className="hidden" onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
          {catalog.source !== 'NAPA_2_uplink.xml' && <button className="btn" onClick={() => { resetCatalog(); pick('simera_take_image'); }}>NAPA-2 set</button>}
        </div>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 bg-panel px-2 py-1 border-b border-edge">
          <span className="text-[10px] uppercase tracking-widest text-slate-500">Flight plan · {plan.length} cmds · {stn ? `via ${stn.name}` : 'no station'} · {passes.length} passes</span>
          <button className="btn" onClick={() => setPlan(demoPlan(catalog, passes))} disabled={!passes.length}>Load demo plan</button>
          <button className="btn btn-on" onClick={run} disabled={!plan.length}>▶ Simulate uplink</button>
          <button className="btn" onClick={apply} disabled={!result}>Apply to scenario</button>
          <button className="btn" onClick={() => setPlan([])} disabled={!plan.length}>Clear</button>
          <label className="text-slate-500">seed <input type="number" className="bg-black/50 border border-edge rounded px-1 w-12 num text-slate-100" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 1)} /></label>
        </div>
        <table className="w-full num">
          <thead className="text-slate-500 text-left"><tr><th className="px-2">Command</th><th>Earliest (UTC)</th><th>Sent</th><th>El°</th><th>Tx</th><th>Status</th><th>Result</th><th /></tr></thead>
          <tbody>
            {(result ? result.rows : plan.map((e) => ({ entry: e, name: findCommand(catalog, e.cmd)?.name ?? e.cmd, status: undefined, sentAt: undefined, elDeg: undefined, attempts: undefined, log: e.note ?? '' }))).map((r) => (
              <tr key={r.entry.id} className="border-t border-edge/50 hover:bg-white/5 cursor-pointer" onClick={() => jumpTo(('sentAt' in r && r.sentAt) || r.entry.at)}>
                <td className="px-2 py-0.5 text-slate-200">{r.name}</td><td>{hms(r.entry.at)}</td><td>{hms(r.sentAt)}</td><td>{r.elDeg?.toFixed(0) ?? '—'}</td><td>{r.attempts ?? '—'}</td>
                <td>{r.status ? <Chip level={LEVEL[r.status]}>{r.status}</Chip> : <span className="text-slate-500">queued</span>}</td>
                <td className="text-slate-400 max-w-[260px] truncate" title={r.log}>{r.log}</td>
                <td><button className="text-slate-500 hover:text-red-400 px-1" onClick={(ev) => { ev.stopPropagation(); removeEntry(r.entry.id); }}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!plan.length && <div className="p-3 text-slate-500">Plan is empty — build commands on the left, or press “Load demo plan”. Commands can only be transmitted during a pass of the selected ground station.</div>}
        <div className="px-2 py-2 text-slate-600">Link model is illustrative: each repeat succeeds with a probability that grows with elevation (25 % at the horizon → 100 % overhead); the packet bytes follow the XML layout, but real framing/CRC/ACK handling is not modelled. Effects are limited to those the simulation can represent (attitude mode, thruster burn, power flags); every other command is accepted and logged only. Thruster password fields are left blank.</div>
      </div>

      <div className="w-[190px] shrink-0 overflow-y-auto border-l border-edge p-2 space-y-1">
        <div className="text-[10px] uppercase tracking-widest text-slate-500">NAPA-2 state at clock</div>
        <div className="text-slate-500">after: <span className="text-slate-300">{cur.label}</span></div>
        <div className="text-slate-400">AOCS mode: <span className="text-slate-100">{cur.state.aocsMode}</span></div>
        <div className="text-slate-400">Images: <span className="text-slate-100">{cur.state.imagesTaken}</span> · repeats ×{cur.state.nrRepeat}</div>
        <div className="flex flex-wrap gap-1">{FLAGS.map(([n, f]) => <Chip key={n} level={f(cur.state) ? (n === 'SAFE' ? 'red' : 'green') : 'yellow'}>{n}</Chip>).map((c, i) => <span key={i} className={FLAGS[i][1](cur.state) ? '' : 'opacity-40'}>{c}</span>)}</div>
        {result && <div className="text-slate-500 pt-1">{result.rows.filter((r) => r.status === 'executed').length}/{result.rows.length} executed in {result.passesUsed} pass(es).</div>}
      </div>
    </div>
  );
}
