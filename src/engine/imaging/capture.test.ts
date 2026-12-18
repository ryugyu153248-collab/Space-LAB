import { describe, expect, it } from 'vitest';
import { groundPoint, mercPx } from './capture';

describe('imaging geometry', () => {
  const fix = { lat: 0.2, lon: 1.7, alt: 550e3, headingRad: 0 };
  it('forward = along heading, right = 90° clockwise', () => {
    const [la, lo] = groundPoint(fix, 10000, 0);
    expect(la).toBeGreaterThan(fix.lat); expect(lo).toBeCloseTo(fix.lon, 9);
    const [la2, lo2] = groundPoint(fix, 0, 10000);
    expect(lo2).toBeGreaterThan(fix.lon); expect(la2).toBeCloseTo(fix.lat, 9);
    const [la3, lo3] = groundPoint({ ...fix, headingRad: Math.PI / 2 }, 10000, 0);   // flying east
    expect(lo3).toBeGreaterThan(fix.lon); expect(la3).toBeCloseTo(fix.lat, 9);
  });
  it('web-mercator pixel: lon 0 / lat 0 is the map centre; ~9.5 m per px at z14', () => {
    const [x, y] = mercPx(0, 0, 3); expect(x).toBeCloseTo(1024, 6); expect(y).toBeCloseTo(1024, 6);
    const [x1] = mercPx(0, (1000 / 6371000), 14), [x0] = mercPx(0, 0, 14);
    expect(1000 / (x1 - x0)).toBeGreaterThan(9); expect(1000 / (x1 - x0)).toBeLessThan(10.2);
  });
});
