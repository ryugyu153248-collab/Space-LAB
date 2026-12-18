/** Minimal tolerant XML reader (elements + attributes only) — enough for the ISISpace "UplinkCommandPacker" definition files; works in the browser and in Node. */
export interface XNode { tag: string; attrs: Record<string, string>; children: XNode[] }

const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function parseXml(src: string): XNode {
  const s = src.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const root: XNode = { tag: '#root', attrs: {}, children: [] };
  const stack: XNode[] = [root];
  const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const attrRe = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const [, close, tag, attrText, self] = m;
    if (close) { if (stack.length > 1) stack.pop(); continue; }
    const attrs: Record<string, string> = {};
    let a: RegExpExecArray | null;
    attrRe.lastIndex = 0;
    while ((a = attrRe.exec(attrText))) attrs[a[1]] = decode(a[2] ?? a[3] ?? '');
    const node: XNode = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!self) stack.push(node);
  }
  const top = root.children[0];
  if (!top) throw new Error('XML: no root element');
  return top;
}
