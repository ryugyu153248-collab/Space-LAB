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

/** The handful of switches most people need; everything else lives under “ตั้งค่าขั้นสูง”. */
const CHIPS: [keyof Layers, string, string][] = [
  ['borders', 'เส้นแบ่งประเทศ', 'เส้นขอบประเทศ (ไทยเน้นเป็นพิเศษ)'],
  ['orbits', 'วงโคจร', 'เส้นวงโคจรของดาวเทียม'],
  ['models', 'โมเดลดาวเทียม', 'แสดงโมเดล 3 มิติ'],
  ['labels', 'ชื่อ', 'ป้ายชื่อดาวเทียมและสถานี'],
  ['visibilityCones', 'วงครอบคลุมสถานี', 'พื้นที่ที่สถานีมองเห็นดาวเทียมได้'],
  ['commLinks', 'เส้นสัญญาณ', 'เส้นเชื่อมสถานี–ดาวเทียมเมื่ออยู่ในระยะ'],
  ['groundTracks', 'เส้นทางบนพื้นโลก', 'ground track'],
  ['graticule', 'เส้นกริด', 'เส้นละติจูด/ลองจิจูด'],
];

const Title = ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => (
  <div className="flex items-center px-3 pt-4 pb-1.5 text-[11px] font-semibold text-slate-300">{children}<span className="flex-1" />{action}</div>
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

  return (
    <div className="h-full bg-panel overflow-y-auto pb-6 text-[12px]">
      <div className="px-3 pt-3 text-[10px] text-slate-500 truncate" title={scenarioName}>{scenarioName}</div>

      <Title action={<button className="btn !py-0" title="เพิ่มดาวเทียม" onClick={() => setDialog('import')}>+ เพิ่ม</button>}>ดาวเทียม</Title>
      {sats.map((s) => {
        const active = s.id === selectedId;
        return (
          <div key={s.id} className="group">
            <div onClick={() => { select(s.id); setTleOpen({ ...tleOpen, [s.id]: active ? !tleOpen[s.id] : true }); }} title="คลิกเพื่อวางข้อมูล TLE" className={`mx-2 rounded px-2 py-2 cursor-pointer flex items-center gap-2 ${active ? 'bg-slate-800 ring-1 ring-accent/60' : 'hover:bg-slate-800/50'}`}>
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
              <span className="flex-1 truncate text-slate-100">{s.name}</span>
              <span className={`text-[10px] px-1.5 rounded ${s.origin === 'SIMULATED' ? 'text-amber-300 bg-amber-900/30' : 'text-emerald-300 bg-emerald-900/30'}`}>{s.origin === 'SIMULATED' ? 'จำลอง' : 'ข้อมูลจริง'}</span>
              {baseSatellites.some((b) => b.id === s.id) && <button className="text-slate-600 hover:text-red-400 opacity-0 group-hover:opacity-100" title="ลบ" onClick={(e) => { e.stopPropagation(); removeSatellite(s.id); }}>✕</button>}
            </div>
            {active && info && (
              <div className="mx-2 mb-1 px-3 py-1.5 grid grid-cols-3 gap-1 text-center text-slate-400">
                <div><div className="num text-slate-100">{info.alt.toFixed(0)}</div>กม. สูง</div>
                <div><div className="num text-slate-100">{info.speed.toFixed(2)}</div>กม./วิ</div>
                <div><div className="num text-slate-100">{info.period.toFixed(0)}</div>นาที/รอบ</div>
              </div>
            )}
            {active && tleOpen[s.id] && baseSatellites.some((b) => b.id === s.id) && <TleBox key={s.id + (s.source.kind === 'tle' ? s.source.line1 : '')} sat={s} />}
            {active && age && age.level !== 'fresh' && <div className="mx-3 mb-1 text-[11px] text-amber-300">⚠ ข้อมูลวงโคจรเก่า {Math.abs(age.days).toFixed(1)} วัน</div>}
          </div>
        );
      })}

      <Title action={<button className="btn !py-0" title="เพิ่มสถานี" onClick={() => setDialog('station')}>+ เพิ่ม</button>}>สถานีภาคพื้นดิน</Title>
      {stations.map((g) => {
        const active = g.id === selectedStationId;
        return (
          <div key={g.id} className="group">
            <div onClick={() => selectStation(g.id)} className={`mx-2 rounded px-2 py-2 cursor-pointer flex items-center gap-2 ${active ? 'bg-slate-800 ring-1 ring-accent/60' : 'hover:bg-slate-800/50'}`}>
              <span className="w-2.5 h-2.5 rotate-45 shrink-0" style={{ background: g.color }} />
              <span className="flex-1 truncate text-slate-100">{g.name}</span>
              <button className="text-slate-600 hover:text-red-400 opacity-0 group-hover:opacity-100" title="ลบ" onClick={(e) => { e.stopPropagation(); removeStation(g.id); }}>✕</button>
            </div>
            {active && (
              <div className="mx-2 mb-1 px-3 py-1.5 text-slate-400 space-y-1">
                <div className="num">{(g.lat * 180 / Math.PI).toFixed(4)}° N · {(g.lon * 180 / Math.PI).toFixed(4)}° E</div>
                <label className="flex items-center gap-2">มุมเงยต่ำสุด
                  <input type="range" min={0} max={60} step={1} className="flex-1" value={Math.round(g.minElevation * 180 / Math.PI)} onChange={(e) => updateStation(g.id, { minElevation: Number(e.target.value) * Math.PI / 180 })} />
                  <span className="num w-8 text-right text-slate-100">{Math.round(g.minElevation * 180 / Math.PI)}°</span></label>
              </div>
            )}
          </div>
        );
      })}

      <Title>มุมมองโลก</Title>
      <div className="px-3 grid grid-cols-3 gap-1">
        {LOOKS.map(([k, label, hint]) => <button key={k} title={hint} className={`btn !py-1.5 ${look === k ? 'btn-on' : ''}`} onClick={() => setLook(k)}>{label}</button>)}
      </div>

      <Title>แสดงผล</Title>
      <div className="px-3 flex flex-wrap gap-1.5">
        {CHIPS.map(([k, label, hint]) => <button key={k} title={hint} onClick={() => toggleLayer(k)}
          className={`px-2 py-1 rounded-full border text-[11px] ${layers[k] ? 'border-accent text-accent bg-accent/10' : 'border-edge text-slate-500 hover:text-slate-300'}`}>{label}</button>)}
      </div>

      <div className="px-3 pt-5">
        <button className="btn w-full" onClick={onAdvanced}>⚙ ตั้งค่าขั้นสูง (Advanced)</button>
        <div className="pt-2 text-[10px] text-slate-600 leading-snug">เปิดแผงขวา “Info ◂” เพื่อดูข้อมูลละเอียดและเครื่องมือวิเคราะห์ · กด H เพื่อกลับหน้าแรก</div>
      </div>
    </div>
  );
}
