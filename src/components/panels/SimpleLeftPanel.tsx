import { useState } from 'react';
import { useStore, type Layers } from '@/stores/store';
import { parseTleText } from '@/engine/data/tle';
import { jumpTo } from '@/engine/simulation/runtime';
import { formatUtc } from '@/engine/orbital/time';
import type { Satellite } from '@/types';
import { propagateSatellite } from '@/engine/orbital/propagate';
import { ecefToGeodetic, eciToEcef } from '@/engine/orbital/frames';
import { derivedElements, rvToElements } from '@/engine/orbital/elements';
import { norm } from '@/engine/orbital/vec';
import { tleStaleness } from '@/engine/data/tle';
import { AdvancedLeftPanel } from './LeftPanel';
import type { EarthLook } from '@/engine/cesium/style';

const LOOKS: [EarthLook, string, string][] = [['standard', 'ภาพถ่ายดาวเทียม', 'ภาพถ่ายจริง + เส้นแบ่งประเทศ'], ['schematic', 'แผนผัง', 'โลกสีฟ้าแบบแผนผัง'], ['cinematic', 'ภาพยนตร์', 'เมฆ ไฟเมือง แสงเรือง']];

/** Layer switches grouped by purpose. */
const GROUPS: [string, [keyof Layers, string, string][]][] = [
  ['ดาวเทียม', [['models', 'โมเดล 3 มิติ', 'แสดงโมเดล 3 มิติของดาวเทียม'], ['labels', 'ป้ายชื่อ', 'ป้ายชื่อดาวเทียมและสถานี'], ['orbits', 'เส้นวงโคจร', 'เส้นวงโคจรของดาวเทียม'], ['groundTracks', 'เส้นทางบนพื้นโลก', 'ground track']]],
  ['การสื่อสาร', [['visibilityCones', 'วงครอบคลุมสถานี', 'พื้นที่ที่สถานีมองเห็นดาวเทียมได้'], ['commLinks', 'เส้นสัญญาณ', 'เส้นเชื่อมสถานี–ดาวเทียมเมื่ออยู่ในระยะ']]],
  ['แผนที่', [['borders', 'เส้นแบ่งประเทศ', 'เส้นขอบประเทศ (ไทยเน้นเป็นพิเศษ)'], ['graticule', 'เส้นกริด', 'เส้นละติจูด/ลองจิจูด']]],
];

/** Collapsible section with a persistent open/closed state. */
function Section({ id, title, action, children, defaultOpen = true }: { id: string; title: string; action?: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean }) {
  const key = `space-lab.left.${id}`;
  const [open, setOpen] = useState(() => { try { const v = localStorage.getItem(key); return v === null ? defaultOpen : v === '1'; } catch { return defaultOpen; } });
  const toggle = () => { setOpen(!open); try { localStorage.setItem(key, open ? '0' : '1'); } catch { /* ignore */ } };
  return (
    <section className="mx-2 mt-2 rounded-lg border border-edge bg-black/20">
      <div className="flex items-center px-2.5 py-1.5">
        <button className="flex-1 text-left text-[11px] font-semibold tracking-wide text-slate-300 flex items-center gap-1.5" onClick={toggle}><span className="text-slate-500 w-3">{open ? '▾' : '▸'}</span>{title}</button>
        {action}
      </div>
      {open && <div className="px-2 pb-2">{children}</div>}
    </section>
  );
}
const Switch = ({ on, label, hint, onClick }: { on: boolean; label: string; hint: string; onClick: () => void }) => (
  <button title={hint} onClick={onClick} className="w-full flex items-center gap-2 px-1.5 py-1 rounded hover:bg-slate-800/60 text-left">
    <span className={`relative w-7 h-4 rounded-full shrink-0 transition-colors ${on ? 'bg-accent/80' : 'bg-slate-700'}`}><span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${on ? 'left-3.5' : 'left-0.5'}`} /></span>
    <span className={on ? 'text-slate-100' : 'text-slate-500'}>{label}</span>
  </button>
);

export function SimpleLeftPanel() {
  const { advancedPanel, setAdvancedPanel } = useStore();
  if (advancedPanel) return <AdvancedLeftPanel />;
  return <Simple onAdvanced={() => setAdvancedPanel(true)} />;
}

/** Paste a TLE (2 or 3 lines) to give the selected satellite a real SGP4 orbit. */
function TleBox({ sat }: { sat: Satellite }) {
  const replaceTle = useStore((s) => s.replaceTle), notify = useStore((s) => s.notify);
  const [text, setText] = useState(sat.source.kind === 'tle' ? `${/^SAT \d+$/.test(sat.source.name) ? '' : sat.source.name + '\n'}${sat.source.line1}\n${sat.source.line2}` : '');
  const [errors, setErrors] = useState<string[]>([]);
  const apply = () => {
    const r = parseTleText(text);
    if (!r.tles.length) return setErrors(r.errors.length ? r.errors : ['ไม่พบข้อมูล TLE']);
    const t = r.tles[0];
    replaceTle(sat.id, t);
    // a recent TLE is only meaningful near "now"; an old one near its own epoch
    const recent = Math.abs(Date.now() - t.epoch) < 14 * 86_400_000;
    jumpTo(recent ? Date.now() : t.epoch);
    setErrors(r.tles.length > 1 ? [`พบ ${r.tles.length} ชุด ใช้ชุดแรกเท่านั้น`] : []);
    notify(`ใช้ TLE แล้ว · NORAD ${t.noradId} · epoch ${formatUtc(t.epoch).slice(0, 16)} UTC${recent ? ' · เลื่อนเวลาไปที่ปัจจุบัน' : ' · เลื่อนเวลาไปที่ epoch (TLE เก่า)'}`);
  };
  return (
    <div className="mx-2 mb-2 p-2 rounded bg-black/30 border border-edge space-y-1.5">
      <div className="text-[11px] font-semibold text-slate-300">วางข้อมูล TLE</div>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setErrors([]); }} spellCheck={false} rows={5}
        placeholder={'NAPA-2\n1 99999U 24001A   26001.50000000  .00000000  00000-0  00000-0 0  9990\n2 99999  97.6000  40.0000 0001000   0.0000   0.0000 15.0000000000010'}
        className="w-full bg-black/50 border border-edge rounded p-1.5 num text-[10px] leading-snug text-slate-100 resize-y" />
      {errors.length > 0 && <ul className="text-[11px] text-red-400 list-disc pl-4">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      <div className="flex gap-1.5">
        <button className="btn btn-on flex-1" disabled={!text.trim()} onClick={apply}>ใช้ TLE นี้</button>
        <button className="btn" onClick={() => { setText(''); setErrors([]); }}>ล้าง</button>
      </div>
      <div className="text-[10px] text-slate-500 leading-snug">วาง 2 บรรทัด (line 1, 2) หรือ 3 บรรทัด (ชื่อ + line 1, 2) ตรวจ checksum ให้อัตโนมัติ · แหล่งข้อมูลล่าสุด: <a className="text-accent" href="https://celestrak.org" target="_blank" rel="noreferrer">CelesTrak</a>{sat.source.kind === 'tle' ? ' · ดาวเทียมนี้ใช้ TLE อยู่ (SGP4)' : ' · ตอนนี้ใช้วงโคจรจำลอง'}</div>
    </div>
  );
}

function Simple({ onAdvanced }: { onAdvanced: () => void }) {
  const [tleOpen, setTleOpen] = useState<Record<string, boolean>>({});
  const { satellites, stations, selectedId, selectedStationId, select, selectStation, layers, toggleLayer, look, setLook, setDialog, removeSatellite, removeStation, updateStation, baseSatellites, scenarioName } = useStore();
  const clockTime = useStore((s) => s.clock.time);
  const sats = satellites.filter((s) => s.kind !== 'debris');
  const sel = sats.find((s) => s.id === selectedId);
  const st = sel ? propagateSatellite(sel, clockTime) : null;
  const info = st ? (() => { const g = ecefToGeodetic(eciToEcef(st.r, clockTime)); const d = derivedElements(rvToElements(st.r, st.v)); return { alt: g.alt / 1000, speed: norm(st.v) / 1000, period: d.period / 60 }; })() : null;
  const age = sel?.source.kind === 'tle' ? tleStaleness(sel.epoch, clockTime) : null;

  const { setModelView, setCameraMode, setBottomTab } = useStore();
  return (
    <div className="h-full bg-panel overflow-y-auto pb-6 text-[12px]">
      <div className="px-3 pt-3 pb-1 text-[10px] text-slate-500 truncate" title={scenarioName}>{scenarioName}</div>
      <div className="mx-2 grid grid-cols-3 gap-1">
        <button className="btn !py-1.5" title="กลับหน้าแรก (H)" onClick={() => useStore.getState().goHome()}>⌂ หน้าแรก</button>
        <button className="btn !py-1.5" disabled={!selectedId} title="ดูโมเดลดาวเทียมเต็มจอ" onClick={() => { setModelView(true); setCameraMode('closeup'); }}>🛰 โมเดล</button>
        <button className="btn !py-1.5" title="จำลองการส่งคำสั่ง" onClick={() => setBottomTab('uplink')}>📡 คำสั่ง</button>
      </div>

      <Section id="sats" title="ดาวเทียม" action={<button className="btn !py-0" title="เพิ่มดาวเทียม" onClick={() => setDialog('import')}>+ เพิ่ม</button>}>
        {sats.map((s) => {
          const active = s.id === selectedId;
          return (
            <div key={s.id} className="group">
              <div onClick={() => { select(s.id); setTleOpen({ ...tleOpen, [s.id]: active ? !tleOpen[s.id] : true }); }} title="คลิกเพื่อวางข้อมูล TLE" className={`rounded px-2 py-1.5 cursor-pointer flex items-center gap-2 ${active ? 'bg-slate-800 ring-1 ring-accent/60' : 'hover:bg-slate-800/50'}`}>
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
                <span className="flex-1 truncate text-slate-100">{s.name}</span>
                <span className={`text-[10px] px-1.5 rounded ${s.origin === 'SIMULATED' ? 'text-amber-300 bg-amber-900/30' : 'text-emerald-300 bg-emerald-900/30'}`}>{s.origin === 'SIMULATED' ? 'จำลอง' : 'ข้อมูลจริง'}</span>
                {baseSatellites.some((b) => b.id === s.id) && <button className="text-slate-600 hover:text-red-400 opacity-0 group-hover:opacity-100" title="ลบ" onClick={(e) => { e.stopPropagation(); removeSatellite(s.id); }}>✕</button>}
              </div>
              {active && info && (
                <div className="mt-1 grid grid-cols-3 gap-1 text-center text-[10px] text-slate-500">
                  {[[info.alt.toFixed(0), 'กม. สูง'], [info.speed.toFixed(2), 'กม./วิ'], [info.period.toFixed(0), 'นาที/รอบ']].map(([v, l]) => <div key={l} className="rounded bg-black/30 py-1"><div className="num text-[13px] text-slate-100">{v}</div>{l}</div>)}
                </div>
              )}
              {active && tleOpen[s.id] && baseSatellites.some((b) => b.id === s.id) && <div className="mt-1 -mx-2"><TleBox key={s.id + (s.source.kind === 'tle' ? s.source.line1 : '')} sat={s} /></div>}
              {active && !tleOpen[s.id] && baseSatellites.some((b) => b.id === s.id) && <div className="text-[10px] text-slate-600 pt-1 px-1">คลิกชื่อดาวเทียมอีกครั้งเพื่อวาง TLE</div>}
              {active && age && age.level !== 'fresh' && <div className="mt-1 text-[11px] text-amber-300">⚠ ข้อมูลวงโคจรเก่า {Math.abs(age.days).toFixed(1)} วัน</div>}
            </div>
          );
        })}
      </Section>

      <Section id="stations" title="สถานีภาคพื้นดิน" action={<button className="btn !py-0" title="เพิ่มสถานี" onClick={() => setDialog('station')}>+ เพิ่ม</button>}>
        {stations.map((g) => {
          const active = g.id === selectedStationId;
          return (
            <div key={g.id} className="group">
              <div onClick={() => selectStation(g.id)} className={`rounded px-2 py-1.5 cursor-pointer flex items-center gap-2 ${active ? 'bg-slate-800 ring-1 ring-accent/60' : 'hover:bg-slate-800/50'}`}>
                <span className="w-2.5 h-2.5 rotate-45 shrink-0" style={{ background: g.color }} />
                <span className="flex-1 truncate text-slate-100">{g.name}</span>
                <button className="text-slate-600 hover:text-red-400 opacity-0 group-hover:opacity-100" title="ลบ" onClick={(e) => { e.stopPropagation(); removeStation(g.id); }}>✕</button>
              </div>
              {active && (
                <div className="px-2 py-1.5 text-slate-400 space-y-1">
                  <div className="num text-[11px]">{(g.lat * 180 / Math.PI).toFixed(4)}° N · {(g.lon * 180 / Math.PI).toFixed(4)}° E</div>
                  <label className="flex items-center gap-2 text-[11px]">มุมเงยต่ำสุด
                    <input type="range" min={0} max={60} step={1} className="flex-1" value={Math.round(g.minElevation * 180 / Math.PI)} onChange={(e) => updateStation(g.id, { minElevation: Number(e.target.value) * Math.PI / 180 })} />
                    <span className="num w-8 text-right text-slate-100">{Math.round(g.minElevation * 180 / Math.PI)}°</span></label>
                </div>
              )}
            </div>
          );
        })}
      </Section>

      <Section id="look" title="มุมมองโลก">
        <div className="grid grid-cols-3 gap-1">
          {LOOKS.map(([k, label, hint]) => <button key={k} title={hint} className={`btn !py-1.5 !px-1 text-[11px] ${look === k ? 'btn-on' : ''}`} onClick={() => setLook(k)}>{label}</button>)}
        </div>
      </Section>

      <Section id="layers" title="แสดงผล">
        {GROUPS.map(([g, items]) => (
          <div key={g} className="mb-1">
            <div className="px-1.5 pt-1 text-[10px] uppercase tracking-wide text-slate-600">{g}</div>
            {items.map(([k, label, hint]) => <Switch key={k} on={layers[k]} label={label} hint={hint} onClick={() => toggleLayer(k)} />)}
          </div>
        ))}
      </Section>

      <div className="px-2 pt-3">
        <button className="btn w-full" onClick={onAdvanced}>⚙ ตั้งค่าขั้นสูง (Advanced)</button>
        <div className="pt-2 px-1 text-[10px] text-slate-600 leading-snug">เปิดแผงขวา “Info ◂” เพื่อดูข้อมูลละเอียดและเครื่องมือวิเคราะห์ · กด H เพื่อกลับหน้าแรก</div>
      </div>
    </div>
  );
}
