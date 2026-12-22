import { lazy, Suspense, useEffect, useRef } from 'react';
import { Toolbar } from '@/components/layout/Toolbar';
import { LeftPanel } from '@/components/panels/LeftPanel';
import { RightDock } from '@/components/layout/RightDock';
import { ResizeHandle, ResizeCorner } from '@/components/layout/ResizeHandle';
import { ModelViewOverlay } from '@/components/layout/ModelViewOverlay';
import { ContactBadge } from '@/components/layout/ContactBadge';
import { TimelineBar } from '@/components/timeline/TimelineBar';
import { Map2D } from '@/components/layout/Map2D';
import { TimelineView } from '@/components/timeline/TimelineView';
import { OrbitCharts } from '@/components/charts/OrbitCharts';
import { AccessPanel } from '@/components/panels/AccessPanel';
import { StationDialog } from '@/components/dialogs/StationDialog';
import { ImportDialog } from '@/components/dialogs/ImportDialog';
import { ScenarioDialog } from '@/components/dialogs/ScenarioDialog';
import { CaptureDialog } from '@/components/dialogs/CaptureDialog';
import { EventEditor } from '@/components/dialogs/EventEditor';
import { useStore, type BottomTab } from '@/stores/store';
import { INTERNAL } from '@/engine/data/napa2Parts';
import { formatUtc } from '@/engine/orbital/time';
import { propagateSatellite } from '@/engine/orbital/propagate';
import { ecefToGeodetic, eciToEcef } from '@/engine/orbital/frames';

// Cesium is large: load it as its own chunk so the shell paints first.
const CesiumView = lazy(() => import('@/components/layout/CesiumView').then((m) => ({ default: m.CesiumView })));

const BOTTOM_TABS: [BottomTab, string][] = [['timeline', 'Timeline view'], ['orbit', 'Orbit charts'], ['access', 'Ground access']];

function PresentationOverlay() {
  const { satellites, selectedId, events, setCameraMode } = useStore();
  const t = useStore((s) => s.clock.time);
  const sat = satellites.find((s) => s.id === selectedId);
  const ev = events.find((e) => e.enabled && t >= e.start && t < (e.end ?? e.start + 600_000));
  const lastEv = useRef<string | null>(null);
  // automatic camera: dual view for collision/docking events, follow for others
  useEffect(() => {
    if (ev && lastEv.current !== ev.id) { lastEv.current = ev.id; setCameraMode(ev.type === 'collision' || ev.type === 'docking' ? 'dual' : 'follow'); }
    if (!ev) lastEv.current = null;
  }, [ev, setCameraMode]);
  const st = sat ? propagateSatellite(sat, t) : null;
  const g = st ? ecefToGeodetic(eciToEcef(st.r, t)) : null;
  return (
    <div className="absolute left-4 bottom-4 pointer-events-none text-slate-100 space-y-1">
      <div className="num text-2xl font-semibold drop-shadow">{formatUtc(t)}</div>
      {sat && g && <div className="num drop-shadow">{sat.name} · alt {(g.alt / 1000).toFixed(1)} km · {(g.lat * 180 / Math.PI).toFixed(2)}°, {(g.lon * 180 / Math.PI).toFixed(2)}° · {sat.origin === 'SIMULATED' ? 'SIMULATED' : 'element set ' + formatUtc(sat.epoch).slice(0, 10)}</div>}
      {ev && <div className="num text-lg text-amber-300 drop-shadow">▶ {ev.name}</div>}
    </div>
  );
}

export function App() {
  const { panels, togglePanel, sizes, setSize, bottomTab, setBottomTab, presentation, uiHidden, modelView, toast, notify, mapMode, setMapMode } = useStore();
  const bare = uiHidden || presentation || modelView; // canvas-only layouts
  useEffect(() => {   // deep link from the parts page: /#part=gnss → model view with only that part
    const m = /part=([a-z0-9]+)/.exec(window.location.hash); if (!m) return;
    const st = useStore.getState(); st.setModelView(true); st.setModelStyle(INTERNAL.has(m[1]) ? 'inside' : 'realistic'); st.setModelParts([m[1]]);
  }, []);
  useEffect(() => { if (toast) { const id = setTimeout(() => notify(null), 3500); return () => clearTimeout(id); } }, [toast, notify]);
  useEffect(() => { // Esc leaves model view / presentation
    const f = (e: KeyboardEvent) => {
      if ((e.key === 'h' || e.key === 'H') && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) { useStore.getState().goHome(); return; }
      if (e.key === 'Escape') { const s = useStore.getState(); if (s.modelView) s.setModelView(false); else if (s.presentation) s.setPresentation(false); } };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, []);
  return (
    <div className="h-full flex flex-col relative">
      {!bare && <Toolbar />}
      <div className="flex-1 flex min-h-0">
        {!bare && panels.left && <><aside style={{ width: sizes.left }} className="shrink-0 min-h-0 border-r border-edge"><LeftPanel /></aside><ResizeHandle dir="x" onDrag={(d) => setSize('left', sizes.left + d)} /></>}
        <main className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 min-h-0 flex">
            <div className={`relative min-w-0 ${mapMode === '2d' && !bare ? 'hidden' : 'flex-1'}`}>
              <Suspense fallback={<div className="p-4 text-slate-400">Loading 3D engine…</div>}><CesiumView /></Suspense>
              {presentation && !uiHidden && <><PresentationOverlay /><button className="absolute top-2 right-2 z-40 btn" onClick={() => useStore.getState().setPresentation(false)}>Exit presentation</button></>}
              {modelView && !uiHidden && <ModelViewOverlay />}
              {!uiHidden && <ContactBadge />}
              {!bare && !panels.left && <button className="absolute left-0 top-1/2 -translate-y-1/2 z-10 btn !rounded-l-none opacity-70 hover:opacity-100" title="Open objects & layers" onClick={() => togglePanel('left')}>▸ Objects</button>}
              {!bare && !panels.right && <button className="absolute right-0 top-1/2 -translate-y-1/2 z-10 btn !rounded-r-none opacity-70 hover:opacity-100" title="Open info & analysis tools" onClick={() => togglePanel('right')}>Info ◂</button>}
              {!bare && !panels.bottom && <button className="absolute left-1/2 -translate-x-1/2 bottom-0 z-10 btn !rounded-b-none opacity-70 hover:opacity-100" title="Open timeline view & charts" onClick={() => togglePanel('bottom')}>▴ Timeline & charts</button>}
              {!bare && <div className="absolute right-2 top-2 flex gap-1 z-10"><button className="btn" title="Back to the start view over Thailand (H)" onClick={() => useStore.getState().goHome()}>⌂ Home</button>{(['3d', 'split', '2d'] as const).map((m) => <button key={m} className={`btn ${mapMode === m ? 'btn-on' : ''}`} onClick={() => setMapMode(m)}>{m === '3d' ? '3D' : m === '2d' ? '2D' : '3D + 2D'}</button>)}</div>}
              {!bare && mapMode === 'split' && (
                <div style={{ width: sizes.map, aspectRatio: '2 / 1' }} className="absolute right-3 bottom-3 z-20 rounded-md overflow-hidden border border-slate-500/70 shadow-2xl shadow-black/60 bg-black">
                  <Map2D inset />
                  <div className="absolute right-1 top-1 flex gap-1 z-10">
                    <button className="btn !py-0 !px-1.5" title="ขยายเป็นแผนที่เต็มจอ (2D)" onClick={() => setMapMode('2d')}>⤢</button>
                    <button className="btn !py-0 !px-1.5" title="ปิดแผนที่ย่อ" onClick={() => setMapMode('3d')}>✕</button>
                  </div>
                  <ResizeCorner onDrag={(dx) => setSize('map', sizes.map - dx)} />
                </div>
              )}
            </div>
            {!bare && mapMode === '2d' && <><div className="min-w-0 relative flex-1"><Map2D /><div className="absolute right-2 top-2 flex gap-1 z-10">{(['3d', 'split', '2d'] as const).map((m) => <button key={m} className={`btn ${mapMode === m ? 'btn-on' : ''}`} onClick={() => setMapMode(m)}>{m === '3d' ? '3D' : m === '2d' ? '2D' : '3D + 2D'}</button>)}</div></div></>}
          </div>
          {!bare && (
            <div className="shrink-0 bg-panel border-t border-edge">
              <TimelineBar />
              {panels.bottom && (
                <>
                  <ResizeHandle dir="y" onDrag={(d) => setSize('bottom', sizes.bottom - d)} />
                  <div className="flex gap-1 px-2 pt-1 overflow-x-auto">
                    {BOTTOM_TABS.map(([k, l]) => <button key={k} className={`px-3 py-0.5 text-[11px] border-b-2 whitespace-nowrap ${bottomTab === k ? 'text-accent border-accent' : 'text-slate-500 border-transparent'}`} onClick={() => setBottomTab(k)}>{l}</button>)}
                  </div>
                  <div style={{ height: sizes.bottom }} className="overflow-hidden">
                    {bottomTab === 'timeline' && <TimelineView />}{bottomTab === 'orbit' && <OrbitCharts />}{bottomTab === 'access' && <AccessPanel />}
                  </div>
                </>
              )}
            </div>
          )}
        </main>
        {!bare && panels.right && <><ResizeHandle dir="x" onDrag={(d) => setSize('right', sizes.right - d)} /><aside style={{ width: sizes.right }} className="shrink-0 min-h-0 border-l border-edge"><RightDock /></aside></>}
      </div>
      <ImportDialog /><StationDialog /><ScenarioDialog /><CaptureDialog /><EventEditor />
      {toast && <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-panel border border-accent text-slate-100 px-3 py-1.5 rounded z-50">{toast}</div>}
    </div>
  );
}
