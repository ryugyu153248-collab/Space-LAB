import { useMemo, useState } from 'react';
import data from '@/engine/data/napa2nInfo.json';
import { TH_CHAIN, TH_PART, TH_STACK } from './thai';

type Info = [string, string, string, [string, string][]];
const INFO = data.INFO as unknown as Record<string, Info>;
const STACKS = data.STACKS as unknown as [string, string[]][];
const CHAINS = data.CHAINS as unknown as [string, string[], string][];
const nameOf = (id: string) => INFO[id]?.[0].replace(/ ×\d+/, '') ?? id;

/** Separate information page: what is inside the NAPA-2 satellite (stacks, parts, specs, how the subsystems work together). */
export function PartsPage() {
  const [stack, setStack] = useState<string>('all');
  const [q, setQ] = useState('');
  const match = (id: string) => {
    const i = INFO[id], t = TH_PART[id]; if (!i) return false;
    const hay = `${i[0]} ${i[1]} ${i[2]} ${t?.name ?? ''} ${t?.role ?? ''} ${i[3].map((r) => r.join(' ')).join(' ')}`.toLowerCase();
    return !q.trim() || hay.includes(q.trim().toLowerCase());
  };
  const shown = useMemo(() => STACKS.filter(([n]) => stack === 'all' || n === stack).map(([n, ids]) => [n, ids.filter((id) => INFO[id] && match(id))] as [string, string[]]).filter(([, ids]) => ids.length), [stack, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = shown.reduce((a, [, ids]) => a + ids.length, 0);
  return (
    <div className="min-h-screen bg-black text-slate-300 text-[13px]">
      <header className="sticky top-0 z-10 bg-panel/95 backdrop-blur border-b border-edge px-4 py-2 flex items-center gap-3 flex-wrap">
        <a className="btn" href="/">← กลับไปแอป SPACE LAB</a>
        <div><div className="text-slate-100 font-semibold text-base leading-tight">NAPA-2 · ข้อมูลภายในตัวดาวเทียม</div><div className="text-slate-500 text-[11px]">ดาวเทียม CubeSat 6U · 5 สแต็กภายใน + ชิ้นส่วนภายนอก · {Object.keys(INFO).length} รายการ</div></div>
        <input className="ml-auto bg-black/50 border border-edge rounded px-2 py-1 w-64 text-slate-100" placeholder="ค้นหา เช่น battery, กล้อง, GNSS…" value={q} onChange={(e) => setQ(e.target.value)} />
      </header>
      <main className="max-w-6xl mx-auto px-4 py-4 space-y-6">
        <section className="border border-edge rounded-lg bg-panel/60 p-4 leading-relaxed">
          <h1 className="text-slate-100 text-lg font-semibold mb-1">ภายในดาวเทียม NAPA-2 มีอะไรบ้าง</h1>
          <p>โครงสร้าง 6U ประกอบด้วยบอร์ดและโมดูลที่วางซ้อนกันเป็น 5 สแต็ก ได้แก่ อวิโอนิกส์ (ไฟ คอมพิวเตอร์ วิทยุ) กล้อง ตัวติดตามดาว เครื่องขับดัน/ล้อปฏิกิริยา และระบบควบคุมท่าทาง (AOCS) นอกจากนี้มีแผงโซลาร์ สายอากาศ และอุปกรณ์ภายนอกอื่นๆ หน้านี้อธิบายหน้าที่ของแต่ละชิ้นพร้อมค่าสำคัญ และการทำงานร่วมกันเป็น 4 สายงาน</p>
          <p className="text-slate-500 mt-2 text-[11px]">ข้อมูลมาจากไฟล์ 3D ฝึกอบรม NAPA-2N (ชื่ออุปกรณ์ ผู้ผลิต คำอธิบาย และค่าสเปกเป็นภาษาอังกฤษตามต้นฉบับ ส่วนสรุปภาษาไทยเขียนโดยอิงจากคำอธิบายเดิม) วงโคจรในแอปเป็นค่าสมมติ ไม่ใช่ข้อมูลจริงของ NAPA-2 โมเดลที่แสดงเป็นแบบฝึกอบรมแบบง่าย</p>
        </section>

        <section>
          <div className="text-[10px] uppercase tracking-widest text-slate-500 mb-1">การทำงานร่วมกัน (4 สายงาน)</div>
          <div className="grid md:grid-cols-2 gap-3">
            {CHAINS.map(([name, ids, text]) => (
              <div key={name} className="border border-edge rounded-lg bg-panel/60 p-3">
                <div className="text-slate-100 font-semibold">{TH_CHAIN[name]?.name ?? name} <span className="text-slate-500 font-normal">· {name}</span></div>
                <div className="flex flex-wrap gap-1 my-1.5 items-center">{ids.map((id, i) => (<span key={id} className="flex items-center gap-1"><a className="px-1.5 py-0.5 rounded border border-accent/50 text-accent hover:bg-accent/10" href={`#p-${id}`} onClick={() => { setStack('all'); setQ(''); }}>{nameOf(id).replace(/ \(.*\)/, '')}</a>{i < ids.length - 1 && <span className="text-slate-600">→</span>}</span>))}</div>
                <div className="text-slate-300">{TH_CHAIN[name]?.text}</div>
                <div className="text-slate-500 text-[11px] mt-1">{text}</div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <div className="flex flex-wrap gap-1 mb-3 items-center">
            <span className="text-[10px] uppercase tracking-widest text-slate-500 mr-2">ชิ้นส่วนทั้งหมด ({total})</span>
            <button className={`btn ${stack === 'all' ? 'btn-on' : ''}`} onClick={() => setStack('all')}>ทั้งหมด</button>
            {STACKS.map(([n]) => <button key={n} className={`btn ${stack === n ? 'btn-on' : ''}`} onClick={() => setStack(n)}>{(TH_STACK[n] ?? n).split(':')[0]}</button>)}
          </div>
          {shown.length === 0 && <div className="text-slate-500 border border-edge rounded p-4">ไม่พบชิ้นส่วนที่ตรงกับ “{q}”</div>}
          {shown.map(([n, ids]) => (
            <div key={n} className="mb-5">
              <h2 className="text-slate-100 font-semibold mb-2">{TH_STACK[n] ?? n} <span className="text-slate-500 font-normal text-[11px]">· {n}</span></h2>
              <div className="grid md:grid-cols-2 gap-3">
                {ids.map((id) => {
                  const i = INFO[id], t = TH_PART[id];
                  return (
                    <article key={id} id={`p-${id}`} className="border border-edge rounded-lg bg-panel/60 p-3 scroll-mt-20">
                      <div className="flex items-start gap-2">
                        <div className="flex-1">
                          <div className="text-slate-100 font-semibold">{t?.name ?? i[0]}</div>
                          <div className="text-accent text-[11px]">{i[0]}{i[1] ? ` · ${i[1]}` : ''}</div>
                        </div>
                        <a className="btn whitespace-nowrap" href={`/#part=${id}`} title="เปิดโมเดล 3 มิติและแยกแสดงชิ้นนี้">🔍 ดูใน 3D</a>
                      </div>
                      {t && <p className="mt-2 text-slate-200">{t.role}</p>}
                      <p className="mt-1 text-slate-500 text-[11px] leading-snug">{i[2]}</p>
                      {i[3].length > 0 && <table className="mt-2 w-full text-[12px]"><tbody>{i[3].map(([k, v]) => <tr key={k} className="border-t border-edge/60"><td className="text-slate-500 pr-3 py-0.5 align-top">{k}</td><td className="text-slate-200 py-0.5">{v}</td></tr>)}</tbody></table>}
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
