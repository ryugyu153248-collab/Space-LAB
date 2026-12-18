import { useShallow } from 'zustand/react/shallow';
import { useEffect, useRef } from 'react';
import { CesiumScene } from '@/engine/cesium/CesiumScene';
import { sceneRegistry } from '@/engine/cesium/registry';
import { clock } from '@/engine/simulation/runtime';
import { formatUtc } from '@/engine/orbital/time';
import { useStore } from '@/stores/store';

export function CesiumView() {
  const ref = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CesiumScene | null>(null);
  const { satellites, stations, layers, selectedId, secondId, selectedStationId, cameraMode, events, target, conjunctionPair, heatmap, pickMode, hidden, style, look, modelStyle } = useStore(useShallow((s) => ({ satellites: s.satellites, stations: s.stations, layers: s.layers, selectedId: s.selectedId, secondId: s.secondId, selectedStationId: s.selectedStationId, cameraMode: s.cameraMode, events: s.events, target: s.target, conjunctionPair: s.conjunctionPair, heatmap: s.heatmap, pickMode: s.pickMode, hidden: s.hidden, style: s.style, look: s.look, modelStyle: s.modelStyle })));

  useEffect(() => {
    let last = 0;
    const scene = new CesiumScene(ref.current!, clock, {
      onSelect: (id) => useStore.getState().select(id),
      onPick: (lat, lon) => { const s = useStore.getState(); s.setTarget({ lat, lon, radiusKm: s.target?.radiusKm }); s.setPickMode(false); s.setBottomTab('coverage'); },
      // UI clock snapshot at ~10 Hz (rendering runs at display rate; simulation time is decoupled from it)
      onFrame: () => {
        const now = performance.now();
        if (now - last > 250 && clock.snapshot().playing) { last = now; useStore.setState({ clock: clock.snapshot() }); }
      },
    });
    scene.setOverlayProvider(() => {
      const s = useStore.getState();
      const sat = s.satellites.find((x) => x.id === s.selectedId);
      const t = clock.time;
      const ev = s.events.find((e) => e.enabled && t >= e.start && t < (e.end ?? e.start + 600_000));
      return { lines: [formatUtc(t), ...(sat ? [sat.name] : []), ...(ev ? [`EVENT: ${ev.name}`] : []), `SPACE LAB · ${s.scenarioName}`] };
    });
    sceneRef.current = scene;
    sceneRegistry.scene = scene;
    const st = useStore.getState();
    scene.setSatellites(st.satellites); scene.setStations(st.stations); scene.setLayers(st.layers); scene.select(st.selectedId); scene.setEvents(st.events, st.satellites);
    return () => { scene.dispose(); sceneRef.current = null; sceneRegistry.scene = null; };
  }, []);

  useEffect(() => { sceneRef.current?.setSatellites(satellites); }, [satellites]);
  useEffect(() => { sceneRef.current?.setStations(stations); }, [stations]);
  useEffect(() => { sceneRef.current?.setLayers(layers); }, [layers, satellites, stations, heatmap]);
  useEffect(() => { sceneRef.current?.setEvents(events, satellites); sceneRef.current?.setLayers(useStore.getState().layers); }, [events, satellites]);
  useEffect(() => { sceneRef.current?.select(selectedId); }, [selectedId, satellites]);
  const selKey = ['earth', 'free', 'thailand'].includes(cameraMode) ? '' : `${selectedId}|${secondId}|${selectedStationId}`;
  useEffect(() => { sceneRef.current?.setCameraMode(cameraMode, { stationId: selectedStationId, secondId }); }, [cameraMode, selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { sceneRef.current?.setHidden(Object.keys(hidden).filter((k) => hidden[k])); }, [hidden, satellites, stations]);
  useEffect(() => { sceneRef.current?.setTarget(target); }, [target]);
  useEffect(() => { sceneRef.current?.setModelStyle(modelStyle); sceneRef.current?.setModelParts(useStore.getState().modelParts); }, [modelStyle, satellites]);
  const modelParts = useStore((s) => s.modelParts);
  useEffect(() => { sceneRef.current?.setModelParts(modelParts); }, [modelParts]);
  useEffect(() => { sceneRef.current?.setLook(look); sceneRef.current?.setStyle(style); }, [look, style, satellites, heatmap]);
  useEffect(() => { sceneRef.current?.setConjunction(conjunctionPair); }, [conjunctionPair]);
  useEffect(() => { sceneRef.current?.setHeatmap(heatmap?.canvas ?? null, heatmap?.rect); sceneRef.current?.setLayers(useStore.getState().layers); }, [heatmap]);
  useEffect(() => { sceneRef.current?.setPickMode(pickMode); }, [pickMode]);

  return <div ref={ref} className="absolute inset-0" />;
}
