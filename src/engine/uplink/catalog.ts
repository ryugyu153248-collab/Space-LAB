import { parseXml, type XNode } from './xml';
import napa2Xml from './NAPA_2_uplink.xml?raw';

/** One input / constant field of a telecommand packet (from ISISpace UplinkCommandPacker XML). */
export interface FieldDef {
  key: string;                 // unique within a command: "<position>:<name or kind>"
  kind: 'fixed' | 'option' | 'number' | 'string' | 'time' | 'hex';
  position: number;            // byte offset in the packet
  type: string;                // char | short | int | float | hex | ascii | filename | tle | epochs
  name: string;
  description: string;
  value?: number;              // fixed fields
  options?: { id: number; label: string }[];
  default?: string;
  min?: number; max?: number;
  gain?: number;               // engineering → raw multiplier (e.g. deg→rad)
  mask?: number; shift?: number;
  size?: number;               // bytes for hex / string fields
}
export interface CommandDef { id: string; name: string; description: string; group: string; fields: FieldDef[] }
export interface Catalog { source: string; callsign: string; commands: CommandDef[] }

const GROUPS: [RegExp, string][] = [
  [/^aocs_|^pl_firmware/, 'AOCS (ADCS)'], [/^simera_/, 'Camera (Simera MultiScape100)'], [/^led_/, 'LED payload'], [/^cmdsched_/, 'Command scheduler'],
  [/^wod_|^start_wod|^clear_wod|^minmax_/, 'Telemetry / WOD'], [/file|^session_list|^update_file_list|^move_files|filetransfer/, 'File transfer'],
  [/^tx_|^beacon|^set_additional_beacons|^eps_/, 'Radio / EPS'], [/^pdhu_/, 'PDHU'], [/param|safe_flag|^reset_param|^nr_repeat/, 'Flight parameters'],
  [/time|^reboot|^sdcard|^iobc|^free_hex/, 'Platform / OBC'],
];
export const groupOf = (id: string): string => GROUPS.find(([re]) => re.test(id))?.[1] ?? 'Other';

const num = (v: string | undefined): number | undefined => (v === undefined || v === '' || isNaN(Number(v)) ? undefined : Number(v));

function fieldOf(n: XNode): FieldDef | null {
  const a = n.attrs;
  const position = num(a.position) ?? 0;
  const name = a.name ?? a.description ?? n.tag;
  const base = { position, type: a.type ?? 'char', name, description: a.description ?? '', key: `${position}:${a.name ?? n.tag}${a.mask ? ':' + a.mask : ''}` };
  if (n.tag === 'number') {
    if (a.value !== undefined && a.value !== '') return { ...base, kind: 'fixed', value: num(a.value) ?? 0 };
    return { ...base, kind: 'number', default: a.default, min: num(a.min), max: num(a.max), gain: num(a.gain) };
  }
  if (n.tag === 'option') {
    const options = n.children.filter((c) => c.tag === 'item').map((c) => ({ id: num(c.attrs.id) ?? 0, label: c.attrs.value ?? '' }));
    return { ...base, kind: 'option', options, default: a.default, mask: a.mask ? parseInt(a.mask, 2) : undefined, shift: num(a.shift) };
  }
  if (n.tag === 'string') return { ...base, kind: 'string', size: num(a.size), default: a.default };
  if (n.tag === 'time') return { ...base, kind: 'time', gain: num(a.gain), default: a.default };
  if (n.tag === 'datablock_variable') return { ...base, kind: 'hex', size: num(a.size) };
  return null;
}

export function parseCatalog(xml: string, source = 'custom'): Catalog {
  const root = parseXml(xml);
  const sel = root.children.find((c) => c.tag === 'option');
  if (!sel) throw new Error('uplink XML: no <option name="commandType"> found');
  const commands: CommandDef[] = [];
  for (const it of sel.children) {
    if (it.tag !== 'item' || !it.attrs.value) continue;
    const fields = it.children.map(fieldOf).filter((f): f is FieldDef => !!f);
    commands.push({ id: it.attrs.value, name: it.attrs.name ?? it.attrs.value, description: it.attrs.description ?? '', group: groupOf(it.attrs.value), fields });
  }
  if (!commands.length) throw new Error('uplink XML: no commands found');
  return { source, callsign: root.attrs.callsignfrom ?? '', commands };
}

let builtin: Catalog | null = null;
/** The NAPA-2 command set shipped with the app (from the user's NAPA_2_uplink.xml). */
export const napa2Catalog = (): Catalog => (builtin ??= parseCatalog(napa2Xml, 'NAPA_2_uplink.xml'));
export const findCommand = (c: Catalog, id: string): CommandDef | undefined => c.commands.find((x) => x.id === id);
export const inputFields = (d: CommandDef): FieldDef[] => d.fields.filter((f) => f.kind !== 'fixed');
