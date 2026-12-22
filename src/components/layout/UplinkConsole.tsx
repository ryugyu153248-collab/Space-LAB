import { useMemo, useState } from 'react';
import { useStore } from '@/stores/store';
import { useUplink } from '@/stores/uplink';
import { findCommand, inputFields } from '@/engine/uplink/catalog';
import { defaultValues, encodeCommand, toHex, type Values } from '@/engine/uplink/encode';
import { jumpOverStation, sendNow } from '@/engine/uplink/runner';
import { stateAt, type Row } from '@/engine/uplink/simulate';
import { clock, jumpTo } from '@/engine/simulation/runtime';
import { Chip } from '../common/ui';
import { shoot } from '@/engine/imaging/shoot';
import { useImages } from '@/stores/images';
import { CAMERA } from '@/engine/imaging/capture';

const FLAGS = ['SAFE', 'AOCS', 'Camera', 'LED', 'Thruster armed', 'Firing', 'TXS', 'TRXVU TX', 'Beacon'] as const;
const flag = (n: (typeof FLAGS)[number], s: ReturnType<typeof stateAt>['state']) => ({ SAFE: s.safe, AOCS: s.aocsPower, Camera: s.camera, LED: s.led, 'Thruster armed': s.thrusterArmed, Firing: s.firing, TXS: s.txs, 'TRXVU TX': s.trxvuTx, Beacon: s.beacon }[n]);
const tone = { executed: 'green', rejected: 'yellow', missed: 'red', invalid: 'red' } as const;
const hms = (ms?: number) => (ms === undefined ? '—' : new Date(ms).toISOString().slice(11, 19));
const QUICK: [string, string, Record<string, string>][] = [
  ['Clear safe flag', 'safe_flag', {}], ['Camera ON', 'simera_power', { 'Camera power state': '1' }], ['Take image', 'simera_take_image', {}],
  ['LED ON', 'led_setpower', { 'Power state': '255' }], ['LED OFF', 'led_setpower', { 'Power state': '0' }],
];

/** Pop-up command console in the full-screen model view: pick a NAPA-2 telecommand, send it, watch the on-board state change. */
export function UplinkConsole() {
  const { catalog, result } = useUplink();
  const t = useStore((s) => s.clock.time);
  const [open, setOpen] = useState(false);
  const [cmdId, setCmdId] = useState('simera_take_image');
  const def = findCommand(catalog, cmdId) ?? catalog.commands[0];
  const [vals, setVals] = useState<Values>(() => defaultValues(def));
  const [msg, setMsg] = useState<{ row?: Row; error?: string } | null>(null);
  const [over, setOver] = useState('');
  const groups = useMemo(() => [...new Set(catalog.commands.map((c) => c.group))], [catalog]);
  const enc = useMemo(() => encodeCommand(def, vals), [def, vals]);
  const cur = stateAt(result, t);
  const pick = (id: string) => { setCmdId(id); const d = findCommand(catalog, id); if (d) setVals(defaultValues(d)); setMsg(null); };
  const send = (cmd = def.id, v: Values = vals) => {
    const r = sendNow(cmd, v); setMsg(r);
    if (r.row?.status === 'executed' && r.row.effects.some((e) => e.kind === 'attitude') && !clock.snapshot().playing) clock.play();   // let the slew play out on screen
    if (cmd === 'simera_take_image' && r.row?.status === 'executed' && r.row.execAt !== undefined) void shoot(r.row.execAt, useUplink.getState().result && stateAt(useUplink.getState().result, r.row.execAt).state.aocsMode !== 'Imaging' ? 'AOCS ไม่ได้อยู่ในโหมด Imaging — ในการจำลองนี้ภาพยังคงถ่ายตรงใต้ดาวเทียม' : undefined);
  };
  const { shots, open: openShot, setOpen: setShot, clear } = useImages();
  const big = shots.find((x) => x.id === openShot);
  const quick = (cmd: string, by: Record<string, string>) => { const d = findCommand(catalog, cmd)!; const v = defaultValues(d); for (const f of d.fields) if (f.name in by) v[f.key] = by[f.name]; send(cmd, v); };
  const row = msg?.row;
  const waiting = row && row.status === 'executed' && row.sentAt !== undefined && row.sentAt > t + 1000;
  const log = (result?.rows ?? []).slice(-6).reverse();

  if (!open) return <button className="btn btn-on absolute left-4 bottom-20 pointer-events-auto" onClick={() => { setOpen(true); setOver(jumpOverStation(true).text); }}>📡 สั่งดาวเทียม</button>;
  const lightbox = big && (
    <div className="fixed inset-0 z-50 bg-black/80 grid place-items-center pointer-events-auto" onClick={() => setShot(null)}>
      <div className="bg-panel border border-edge rounded-lg p-3 max-w-[92vw] max-h-[92vh] overflow-auto text-[11px] text-slate-300" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-2"><span className="font-semibold text-slate-100 text-sm">{big.satName} · MultiScape100 (จำลอง)</span><span className="px-1.5 rounded border border-amber-700 bg-amber-900/40 text-amber-300 text-[10px]">SIMULATED</span><button className="ml-auto text-slate-400 hover:text-slate-100" onClick={() => setShot(null)}>✕</button></div>
        {big.dataUrl ? <img src={big.dataUrl} alt="simulated NAPA-2 image" className="max-h-[68vh] max-w-full mx-auto rounded" /> : <div className="p-8 text-center text-slate-400">{big.status === 'working' ? 'กำลังสร้างภาพ…' : big.note}</div>}
        <div className="num mt-2 grid grid-cols-2 gap-x-6 gap-y-0.5">
          <span>เวลา {new Date(big.t).toISOString().slice(0, 19).replace('T', ' ')} UTC</span><span>จุดกึ่งกลาง {big.lat.toFixed(4)}°, {big.lon.toFixed(4)}°</span>
          <span>ความสูง {big.altKm.toFixed(0)} กม. · ทิศ {big.headingDeg.toFixed(0)}° (บนภาพ = ทิศทางบิน)</span><span>ขนาด {big.widthKm ?? CAMERA.swathKm} × {big.lengthKm ?? 19} กม. (swath {CAMERA.swathKm} กม.)</span>
        </div>
        <div className="mt-2 text-slate-500 leading-snug">ความละเอียดตามสเปกกล้อง: {CAMERA.gsdSpec} · {CAMERA.bands}<br />⚠ นี่ไม่ใช่ภาพจริงของ NAPA-2 — เป็นภาพจำลองที่สุ่มตัวอย่างจากแผนที่ดาวเทียม Esri World Imagery (RGB) แล้วเติมลักษณะกล้องแบบ linescan; ไม่มีข้อมูลแบนด์ NIR{big.note ? <><br />{big.note}</> : null}</div>
        {big.dataUrl && <a className="btn inline-block mt-2" href={big.dataUrl} download={`napa2-sim-${big.t}.png`}>⬇ บันทึก PNG</a>}
      </div>
    </div>
  );
  return (
    <>{lightbox}
    <div className="absolute left-4 bottom-20 w-[330px] max-h-[calc(100%-9rem)] overflow-y-auto bg-panel/90 backdrop-blur border border-edge rounded-lg pointer-events-auto text-[11px]">
      <div className="sticky top-0 z-10 flex items-center gap-2 px-3 py-2 bg-panel border-b border-edge">
        <span className="font-semibold text-slate-100">📡 Command console</span><span className="px-1.5 rounded border border-amber-700 bg-amber-900/40 text-amber-300 text-[10px]">SIMULATED</span>
        <button className="ml-auto text-slate-400 hover:text-slate-100" onClick={() => setOpen(false)}>✕</button>
      </div>
      <div className="p-2 space-y-2">
        <div className="flex items-center gap-2"><button className="btn" onClick={() => setOver(jumpOverStation().text)}>📍 ให้ NAPA-2 อยู่เหนือ SpOC</button><span className="text-slate-500 leading-tight">{over}</span></div>
        <div className="flex flex-wrap gap-1">{QUICK.map(([l, c, b]) => <button key={l} className="btn" onClick={() => quick(c, b)}>{l}</button>)}</div>
        <select className="btn w-full" value={def.id} onChange={(e) => pick(e.target.value)}>
          {groups.map((g) => <optgroup key={g} label={g}>{catalog.commands.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
        </select>
        {def.description.length > 2 && <div className="text-slate-500">{def.description}</div>}
        {inputFields(def).map((f) => (
          <label key={f.key} className="block text-slate-400"><span className="text-[10px] uppercase tracking-wide">{f.name}</span>
            {f.kind === 'option'
              ? <select className="btn w-full" value={vals[f.key] ?? ''} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })}>{f.options!.map((o) => <option key={o.id} value={String(o.id)}>{o.label} ({o.id})</option>)}</select>
              : <input className="w-full bg-black/50 border border-edge rounded px-2 py-1 num text-slate-100" value={vals[f.key] ?? ''} placeholder={f.kind === 'hex' ? 'hex' : ''} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />}
          </label>
        ))}
        <div className="num text-slate-600 break-all">{enc.bytes.length} B: {toHex(enc.bytes) || '—'}</div>
        {enc.errors.length > 0 && <div className="text-red-400">{enc.errors.join('; ')}</div>}
        <button className="btn btn-on w-full !py-1.5" disabled={enc.errors.length > 0} onClick={() => send()}>▶ ส่งคำสั่ง (ที่เวลาจำลองตอนนี้)</button>
        {msg?.error && <div className="text-red-400">{msg.error}</div>}
        {row && (
          <div className="border border-edge rounded p-2 bg-black/30 space-y-1">
            <div className="flex items-center gap-2"><Chip level={tone[row.status]}>{row.status}</Chip><span className="text-slate-200">{row.name}</span></div>
            <div className="text-slate-400">{row.log}</div>
            {row.sentAt !== undefined && <div className="num text-slate-500">ส่งที่ {hms(row.sentAt)} UTC · มุมเงย {row.elDeg?.toFixed(0)}° · {row.attempts} ครั้ง</div>}
            {waiting && <div className="text-amber-300">ดาวเทียมอยู่นอกระยะ — คำสั่งจะถูกส่งเมื่อผ่านสถานี <button className="btn !py-0 ml-1" onClick={() => { jumpTo(row.sentAt! - 5000); clock.play(); }}>⏩ ไปที่ pass</button></div>}
            {row.status === 'missed' && <div className="text-red-300">ไม่ถูกรับในช่วงเวลาที่จำลอง ลองส่งอีกครั้ง</div>}
          </div>
        )}
        <div className="flex flex-wrap gap-1">{FLAGS.map((n) => <span key={n} className={flag(n, cur.state) ? '' : 'opacity-40'}><Chip level={flag(n, cur.state) ? (n === 'SAFE' ? 'red' : 'green') : 'yellow'}>{n}</Chip></span>)}</div>
        <div className="text-slate-400">AOCS: <span className="text-slate-100">{cur.state.aocsMode}</span> · ภาพที่ถ่าย: <span className="text-slate-100">{cur.state.imagesTaken}</span></div>
        {log.length > 0 && <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500 flex items-center">ประวัติคำสั่ง<button className="ml-auto text-slate-500 hover:text-red-400 normal-case" onClick={() => { useUplink.getState().setPlan([]); setMsg(null); }}>ล้าง</button></div>
          {log.map((r) => <div key={r.entry.id} className="flex gap-2 border-t border-edge/40 py-0.5"><span className="num text-slate-500">{hms(r.sentAt ?? r.entry.at)}</span><span className="flex-1 truncate text-slate-300" title={r.log}>{r.name}</span><Chip level={tone[r.status]}>{r.status}</Chip></div>)}
        </div>}
        {shots.length > 0 && <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-500 flex items-center">ภาพที่ถ่าย (จำลอง)<button className="ml-auto text-slate-500 hover:text-red-400 normal-case" onClick={clear}>ล้าง</button></div>
          <div className="grid grid-cols-3 gap-1 mt-1">{shots.map((x) => (
            <button key={x.id} className="relative aspect-square rounded border border-edge overflow-hidden bg-black/40 text-[10px] text-slate-400" onClick={() => setShot(x.id)} title={`${x.lat.toFixed(3)}°, ${x.lon.toFixed(3)}°`}>
              {x.dataUrl ? <img src={x.dataUrl} alt="" className="w-full h-full object-cover" /> : <span className="absolute inset-0 grid place-items-center">{x.status === 'working' ? 'กำลังสร้าง…' : '✕ ล้มเหลว'}</span>}
            </button>))}</div>
        </div>}
        <div className="text-[10px] text-slate-600">คำสั่งส่งได้เฉพาะตอนดาวเทียมผ่านสถานี</div>
      </div>
    </div>
    </>
  );
}
