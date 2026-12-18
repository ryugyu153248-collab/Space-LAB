import { create } from 'zustand';
import { napa2Catalog, parseCatalog, type Catalog } from '@/engine/uplink/catalog';
import type { PlanEntry, SimResult } from '@/engine/uplink/simulate';

const KEY = 'space-lab.uplink-plan.v1';
const load = (): PlanEntry[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const save = (p: PlanEntry[]) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable */ } };

interface UplinkStore {
  catalog: Catalog;
  plan: PlanEntry[];
  result: SimResult | null;
  seed: number;
  setPlan: (p: PlanEntry[]) => void;
  addEntry: (e: PlanEntry) => void;
  removeEntry: (id: string) => void;
  setResult: (r: SimResult | null) => void;
  setSeed: (n: number) => void;
  loadCatalogXml: (xml: string, name: string) => void;
  resetCatalog: () => void;
}
export const useUplink = create<UplinkStore>((set) => ({
  catalog: napa2Catalog(), plan: load(), result: null, seed: 1,
  setPlan: (plan) => { save(plan); set({ plan, result: null }); },
  addEntry: (e) => set((s) => { const plan = [...s.plan, e]; save(plan); return { plan, result: null }; }),
  removeEntry: (id) => set((s) => { const plan = s.plan.filter((x) => x.id !== id); save(plan); return { plan, result: null }; }),
  setResult: (result) => set({ result }),
  setSeed: (seed) => set({ seed, result: null }),
  loadCatalogXml: (xml, name) => set({ catalog: parseCatalog(xml, name), result: null }),
  resetCatalog: () => set({ catalog: napa2Catalog(), result: null }),
}));
