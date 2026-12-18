import { useStore } from '@/stores/store';
import { useImages } from '@/stores/images';
import { renderProduct, subSatellite } from './capture';

/** Simulate one MultiScape100 exposure at time t under the selected satellite; the preview is produced asynchronously. */
export async function shoot(t: number, note?: string): Promise<void> {
  const s = useStore.getState();
  const sat = s.satellites.find((x) => x.id === s.selectedId);
  const fix = sat ? subSatellite(sat, t) : null;
  if (!sat || !fix) return;
  const id = `img-${t}-${Math.random().toString(36).slice(2, 6)}`;
  const im = useImages.getState();
  im.add({ id, t, lat: fix.lat * 180 / Math.PI, lon: fix.lon * 180 / Math.PI, altKm: fix.alt / 1000, headingDeg: (((fix.headingRad * 180) / Math.PI) + 360) % 360, satName: sat.name, status: 'working', note });
  try {
    const p = await renderProduct(fix);
    if (p.tilesOk === 0) useImages.getState().patch(id, { status: 'failed', note: 'โหลดภาพแผนที่อ้างอิงไม่ได้ (ต้องเชื่อมต่ออินเทอร์เน็ตไปยัง Esri World Imagery)' });
    else useImages.getState().patch(id, { status: 'ready', dataUrl: p.dataUrl, widthKm: p.widthKm, lengthKm: p.lengthKm, tilesOk: p.tilesOk, tilesTotal: p.tilesTotal });
  } catch (e) { useImages.getState().patch(id, { status: 'failed', note: String((e as Error).message) }); }
}
