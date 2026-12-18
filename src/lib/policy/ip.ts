/**
 * IPv4 matching for the ipAddress condition. IBM: "Valid values are a range of IP
 * addresses, a comma-separated IP address list or a CIDR IP address." Ranges are written
 * "<start> - <end>". IPv6 is supported by Verify but not by this simulator (returns null).
 */
function v4(s: string): number | null {
  const m = s.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

function one(ip: number, value: string): boolean | null {
  const v = value.trim();
  if (v.includes("/")) {
    const [base, bits] = v.split("/");
    const b = v4(base);
    const n = Number(bits);
    if (b === null || !Number.isInteger(n) || n < 0 || n > 32) return null;
    const mask = n === 0 ? 0 : (0xffffffff << (32 - n)) >>> 0;
    return ((ip & mask) >>> 0) === ((b & mask) >>> 0);
  }
  if (v.includes("-")) {
    const [a, z] = v.split("-").map((x) => v4(x));
    if (a === null || z === null) return null;
    return ip >= a && ip <= z;
  }
  const x = v4(v);
  return x === null ? null : ip === x;
}

/** true / false, or null when the IP or a value can't be compared. */
export function ipMatches(ip: string | undefined, values: string[]): boolean | null {
  if (!ip) return null;
  const n = v4(ip);
  if (n === null) return null;
  const list = values.flatMap((v) => v.split(",")).filter((v) => v.trim());
  let unknown = false;
  for (const v of list) {
    const r = one(n, v);
    if (r === true) return true;
    if (r === null) unknown = true;
  }
  return unknown ? null : false;
}
