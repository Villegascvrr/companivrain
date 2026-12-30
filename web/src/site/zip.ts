// A zip without compression, which is all a folder of text needs.
const table = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc = (b: Uint8Array) => {
  let c = ~0;
  for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8);
  return ~c >>> 0;
};
type Field = [size: 2 | 4, value: number];
const pack = (fields: Field[]) => {
  const v = new DataView(new ArrayBuffer(fields.reduce((n, [s]) => n + s, 0)));
  let at = 0;
  for (const [s, x] of fields) {
    if (s === 2) v.setUint16(at, x, true);
    else v.setUint32(at, x, true);
    at += s;
  }
  return new Uint8Array(v.buffer);
};

export function zip(files: Record<string, string>, root: string): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  const now = new Date();
  const clock = (now.getHours() << 11) | (now.getMinutes() << 5);
  const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let at = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = enc.encode(root + path);
    const body = enc.encode(text);
    const mode = /\.(sh|py)$/.test(path) ? 0o100755 : 0o100644;
    // 0x800: names are UTF-8
    const common: Field[] = [[2, 0x800], [2, 0], [2, clock], [2, day], [4, crc(body)], [4, body.length], [4, body.length], [2, name.length], [2, 0]];
    parts.push(pack([[4, 0x04034b50], [2, 20], ...common]), name, body);
    index.push(pack([[4, 0x02014b50], [2, 0x314], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, (mode << 16) >>> 0], [4, at]]), name);
    at += 30 + name.length + body.length;
  }
  const size = index.reduce((n, x) => n + x.length, 0);
  const count = Object.keys(files).length;
  const end = pack([[4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, at], [2, 0]]);
  return new Blob([...parts, ...index, end], { type: "application/zip" });
}
