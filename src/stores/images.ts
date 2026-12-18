import { create } from 'zustand';

export interface Shot {
  id: string; t: number; lat: number; lon: number; altKm: number; headingDeg: number; satName: string;
  status: 'working' | 'ready' | 'failed'; dataUrl?: string; note?: string; widthKm?: number; lengthKm?: number; tilesOk?: number; tilesTotal?: number;
}
interface ImageStore { shots: Shot[]; open: string | null; add: (s: Shot) => void; patch: (id: string, p: Partial<Shot>) => void; setOpen: (id: string | null) => void; clear: () => void }
export const useImages = create<ImageStore>((set) => ({
  shots: [], open: null,
  add: (s) => set((x) => ({ shots: [s, ...x.shots].slice(0, 12) })),
  patch: (id, p) => set((x) => ({ shots: x.shots.map((s) => (s.id === id ? { ...s, ...p } : s)) })),
  setOpen: (open) => set({ open }), clear: () => set({ shots: [], open: null }),
}));
