/**
 * Minimal ZIP reader and writer for theme packages (no dependency).
 * Reads stored (0) and deflate (8) entries; inflates with DecompressionStream
 * ("deflate-raw"), available in browsers and Node 18+. Writes stored entries.
 * Limits guard against zip bombs: entry count, per-file and total size.
 */

export interface ZipEntry {
  path: string;
  size: number;
  bytes: Uint8Array;
}

export const ZIP_LIMITS = { maxEntries: 5000, maxFileBytes: 5 * 1024 * 1024, maxTotalBytes: 40 * 1024 * 1024 };

export class ZipError extends Error {}

async function inflateRaw(data: Uint8Array, expected: number): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > Math.max(expected, 0) + 1024 || n > ZIP_LIMITS.maxFileBytes) {
      await reader.cancel();
      throw new ZipError("A file in the zip is larger than it says (or too large).");
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Reads every file entry (directories skipped). Paths are normalised and checked for traversal. */
export async function readZip(buf: Uint8Array): Promise<ZipEntry[]> {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError("Not a zip file.");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  if (count > ZIP_LIMITS.maxEntries) throw new ZipError(`Too many files (${count}).`);
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || v.getUint32(p, true) !== 0x02014b50) throw new ZipError("The zip's directory is damaged.");
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true);
    const xlen = v.getUint16(p + 30, true);
    const clen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const raw = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (raw.endsWith("/")) continue;
    if (flags & 1) throw new ZipError(`${raw} is encrypted.`);
    const path = raw.replace(/\\/g, "/");
    if (path.startsWith("/") || path.split("/").includes("..")) throw new ZipError(`Unsafe path in zip: ${path}`);
    if (usize > ZIP_LIMITS.maxFileBytes) throw new ZipError(`${path} is too large (${usize} bytes).`);
    total += usize;
    if (total > ZIP_LIMITS.maxTotalBytes) throw new ZipError("The zip is too large when unpacked.");
    if (v.getUint32(local, true) !== 0x04034b50) throw new ZipError(`Damaged entry: ${path}`);
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = buf.subarray(start, start + csize);
    let bytes: Uint8Array;
    if (method === 0) bytes = data.slice();
    else if (method === 8) bytes = await inflateRaw(data, usize);
    else throw new ZipError(`${path} uses an unsupported compression method (${method}).`);
    out.push({ path, size: bytes.length, bytes });
  }
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Stored (uncompressed) zip. */
export function writeZip(files: { path: string; bytes: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.path);
    const crc = crc32(f.bytes);
    const h = new Uint8Array(30 + name.length);
    const hv = new DataView(h.buffer);
    hv.setUint32(0, 0x04034b50, true);
    hv.setUint16(4, 20, true);
    hv.setUint16(6, 0x0800, true); // UTF-8 names
    hv.setUint32(14, crc, true);
    hv.setUint32(18, f.bytes.length, true);
    hv.setUint32(22, f.bytes.length, true);
    hv.setUint16(26, name.length, true);
    h.set(name, 30);
    const c = new Uint8Array(46 + name.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.bytes.length, true);
    cv.setUint32(24, f.bytes.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, off, true);
    c.set(name, 46);
    parts.push(h, f.bytes);
    central.push(c);
    off += h.length + f.bytes.length;
  }
  const csize = central.reduce((n, c) => n + c.length, 0);
  const e = new Uint8Array(22);
  const ev = new DataView(e.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, csize, true);
  ev.setUint32(16, off, true);
  const out = new Uint8Array(off + csize + 22);
  let o = 0;
  for (const x of [...parts, ...central, e]) {
    out.set(x, o);
    o += x.length;
  }
  return out;
}
