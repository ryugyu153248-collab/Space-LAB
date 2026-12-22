import { useEffect, useState } from 'react';
import { modelUrl } from '@/engine/cesium/models/templates';
import { preloadModel } from '@/engine/cesium/models/preload';
import { useStore } from '@/stores/store';
import data from '@/engine/data/napa2nInfo.json';
import { INTERNAL } from '@/engine/data/napa2Parts';

type Info = [string, string, string, [string, string][]];
const INFO = data.INFO as unknown as Record<string, Info>;
const STACKS = data.STACKS as unknown as [string, string[]][];
const CHAINS = data.CHAINS as unknown as [string, string[], string][];

/** NAPA-2N "insight" panel: stacks → parts → description/specs, plus the four function chains. Text and values come from the NAPA-2N 3D training file. */
export function Napa2Insight() {
  const { modelStyle, setModelStyle, modelParts, setModelParts } = useStore();
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const [load, setLoad] = useState<'ok' | 'loading' | 'error'>('ok');
  const [retry, setRetry] = useState(0);
  useEffect(() => { preloadModel(modelUrl('napa2', 'inside').url).catch(() => undefined); preloadModel(modelUrl('napa2', 'realistic').url).catch(() => undefined); }, []);   // both files ready before they are needed
  useEffect(() => {
    if (modelStyle === 'subsystems') { setLoad('ok'); return; }
    let live = true; setLoad('loading');
    preloadModel(modelUrl('napa2', modelStyle).url, retry > 0).then(() => live && setLoad('ok')).catch(() => live && setLoad('error'));
    return () => { live = false; };
  }, [modelStyle, retry]);
  const info = sel ? INFO[sel] : null;
  const choose = (parts: string[], card: string | null) => {
    setSel(card);
    if (parts.some((p) => INTERNAL.has(p)) && modelStyle !== 'inside') setModelStyle('inside');
    setModelParts(parts);
  };
  const all = () => { setSel(null); setModelParts(null); };
  return (
    <div className="absolute right-4 top-14 w-[340px] max-h-[calc(100%-7rem)] overflow-y-auto bg-panel/85 backdrop-blur border border-edge rounded-lg pointer-events-auto text-[11px]">
      <div className="flex items-center gap-1 p-2 sticky top-0 bg-panel/95 border-b border-edge">
        {(['realistic', 'inside', 'subsystems'] as const).map((m) => <button key={m} className={`btn ${modelStyle === m ? 'btn-on' : ''}`} onClick={() => { setModelStyle(m); all(); }}>{m === 'realistic' ? 'Exterior' : m === 'inside' ? 'Inside' : 'Colour code'}</button>)}
        <a className="btn ml-auto" href="/parts" target="_blank" rel="noopener" title="เปิดหน้าข้อมูลภายในตัวดาวเทียม">📖 ข้อมูล</a>
        <button className="btn" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} Insight</button>
      </div>
      {open && modelStyle !== 'subsystems' && (
        <div className="p-2 space-y-2">
          {load === 'loading' && <div className="rounded border border-amber-700 bg-amber-900/30 text-amber-200 px-2 py-1">⏳ กำลังโหลดโมเดล{modelStyle === 'inside' ? 'ภายใน (~7 MB)' : 'ภายนอก (~6 MB)'} — ตัวดาวเทียมจะแสดงเมื่อโหลดเสร็จ</div>}
          {load === 'error' && <div className="rounded border border-red-700 bg-red-900/30 text-red-200 px-2 py-1">⚠ โหลดไฟล์โมเดลไม่สำเร็จ (เช็กอินเทอร์เน็ต) <button className="btn !py-0 ml-1" onClick={() => setRetry(retry + 1)}>ลองใหม่</button></div>}
          {modelParts && <div className="text-slate-400">แสดงเฉพาะชิ้นส่วนที่เลือก (ขยายให้ใหญ่ขึ้นแล้ว) — ลากเมาส์หมุนดู กด “Show all parts” เพื่อดูทั้งหมด</div>}
          {modelParts && <button className="btn w-full" onClick={all}>Show all parts</button>}
          {info && (
            <div className="border border-accent/50 rounded p-2 bg-black/30">
              <div className="text-sm font-semibold text-slate-100">{info[0]}</div>
              {info[1] && <div className="text-accent">{info[1]}</div>}
              <div className="text-slate-300 mt-1">{info[2]}</div>
              {info[3].length > 0 && <table className="mt-1 w-full"><tbody>{info[3].map(([k, v]) => <tr key={k} className="border-t border-edge/50"><td className="text-slate-500 pr-2 py-0.5">{k}</td><td className="text-slate-200">{v}</td></tr>)}</tbody></table>}
            </div>
          )}
          {STACKS.map(([name, parts]) => (
            <div key={name}>
              <button className="text-slate-400 uppercase tracking-wide text-[10px] hover:text-accent" onClick={() => choose(parts, null)}>{name}</button>
              <div className="flex flex-wrap gap-1 mt-0.5">{parts.filter((p) => INFO[p]).map((p) => <button key={p} className={`btn ${sel === p ? 'btn-on' : ''}`} onClick={() => choose([p], p)}>{INFO[p][0].replace(/ ×\d+/, '')}</button>)}</div>
            </div>
          ))}
          <div className="text-slate-400 uppercase tracking-wide text-[10px] pt-1">How it works (function chains)</div>
          {CHAINS.map(([name, parts, text]) => (
            <div key={name} className="border-t border-edge/50 pt-1">
              <button className="font-semibold text-slate-200 hover:text-accent" onClick={() => choose(parts, null)}>▸ {name}</button>
              <div className="text-slate-400">{text}</div>
            </div>
          ))}
          <div className="text-[10px] text-slate-600">Source: NAPA-2N 3D training file. Click a part to read it and isolate it in 3D.</div>
        </div>
      )}
      {modelStyle === 'subsystems' && <div className="p-2 text-slate-500">Colour-coded illustrative layout — switch to “Inside” for the training-model internals.</div>}
    </div>
  );
}
