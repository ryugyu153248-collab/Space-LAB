import type { CommandDef, FieldDef } from './catalog';

export type Values = Record<string, string>;
const SIZE: Record<string, number> = { char: 1, short: 2, int: 4, float: 4 };

export const defaultValue = (f: FieldDef): string => {
  if (f.kind === 'option') return f.default ?? String(f.options?.[0]?.id ?? 0);
  return f.default ?? (f.kind === 'number' ? '0' : '');
};
export const defaultValues = (d: CommandDef): Values => Object.fromEntries(d.fields.filter((f) => f.kind !== 'fixed').map((f) => [f.key, defaultValue(f)]));

const fieldBytes = (f: FieldDef): number => f.kind === 'hex' ? Math.ceil((f.size ?? 0)) : f.kind === 'string' ? f.size ?? 0 : f.kind === 'time' ? 4 : SIZE[f.type] ?? 1;

function writeNum(buf: number[], pos: number, size: number, type: string, v: number): void {
  while (buf.length < pos + size) buf.push(0);
  if (type === 'float') { const dv = new DataView(new ArrayBuffer(4)); dv.setFloat32(0, v, true); for (let i = 0; i < 4; i++) buf[pos + i] = dv.getUint8(i); return; }
  let x = Math.round(v) >>> 0;
  if (size === 4 && Math.round(v) > 0xffffffff) x = 0xffffffff;
  for (let i = 0; i < size; i++) buf[pos + i] = (x >>> (8 * i)) & 0xff;
}

export interface Encoded { bytes: number[]; errors: string[] }

/** Packs a command into its raw payload (little-endian, as laid out by the XML positions). The framing (AX.25 / ACK id / CRC) is added by the ground software and is not modelled. */
export function encodeCommand(def: CommandDef, values: Values): Encoded {
  const bytes: number[] = [];
  const errors: string[] = [];
  for (const f of def.fields) {
    const raw = f.kind === 'fixed' ? String(f.value ?? 0) : values[f.key] ?? '';
    if (f.kind === 'hex') {
      const h = raw.replace(/\s|0x/gi, '');
      if (h.length % 2 || /[^0-9a-f]/i.test(h)) { errors.push(`${f.name}: not valid hex`); continue; }
      const n = h.length / 2;
      if (f.size && n > f.size) errors.push(`${f.name}: ${n} bytes > max ${f.size}`);
      for (let i = 0; i < n; i++) { while (bytes.length <= f.position + i) bytes.push(0); bytes[f.position + i] = parseInt(h.slice(2 * i, 2 * i + 2), 16); }
    } else if (f.kind === 'string') {
      const s = raw;
      if (f.size && s.length > f.size) errors.push(`${f.name}: ${s.length} chars > max ${f.size}`);
      if (!s && f.type !== 'ascii') errors.push(`${f.name}: required`);
      for (let i = 0; i < s.length; i++) { while (bytes.length <= f.position + i) bytes.push(0); bytes[f.position + i] = s.charCodeAt(i) & 0xff; }
    } else {
      let v = Number(raw === '' ? 0 : raw);
      if (!isFinite(v)) { errors.push(`${f.name}: not a number`); v = 0; }
      if (f.kind === 'number') {
        if (f.min !== undefined && v < f.min) errors.push(`${f.name}: ${v} < min ${f.min}`);
        if (f.max !== undefined && v > f.max) errors.push(`${f.name}: ${v} > max ${f.max}`);
        if (f.gain) v = v * f.gain;
      }
      if (f.kind === 'time') { v = (raw === 'now' || raw === '' ? 0 : Number(raw)) * (f.gain ?? 1); }
      if (f.kind === 'option' && f.mask !== undefined) {
        while (bytes.length <= f.position) bytes.push(0);
        bytes[f.position] |= (Math.round(v) << (f.shift ?? 0)) & f.mask;
        continue;
      }
      writeNum(bytes, f.position, fieldBytes(f), f.type, v);
    }
  }
  return { bytes, errors };
}
export const toHex = (b: number[]): string => b.map((x) => x.toString(16).padStart(2, '0')).join(' ');
