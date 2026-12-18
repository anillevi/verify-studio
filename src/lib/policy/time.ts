/**
 * timeAttributes, per IBM: day names (Monday..Sunday) with "hh:mm-hh:mm", an optional
 * timeZone ("UTC+10", "GMT-5" or an IANA name; default UTC), and optional startDate /
 * endDate "YYYY-MM-DD HH:mm:ss". "The startDate takes precedence over the days of the
 * week." The simulator treats the condition as true when the time falls inside a window.
 */
import type { AttributeTrace, PolicyAttribute } from "@/lib/policy/types";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Wall-clock parts of a UTC instant in a zone. null when the zone isn't understood. */
function local(utc: Date, zone: string): { day: string; minutes: number; stamp: string } | null {
  const off = zone.match(/^(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i);
  let d: Date;
  if (!zone || /^(UTC|GMT)$/i.test(zone)) d = utc;
  else if (off) d = new Date(utc.getTime() + (off[1] === "-" ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3] ?? 0)) * 60_000);
  else {
    try {
      const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
      const p = Object.fromEntries(f.formatToParts(utc).map((x) => [x.type, x.value]));
      d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second));
    } catch {
      return null;
    }
  }
  const iso = d.toISOString();
  return { day: DAYS[d.getUTCDay()], minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), stamp: `${iso.slice(0, 10)} ${iso.slice(11, 19)}` };
}

const hm = (s: string) => {
  const m = s.trim().match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export function timeMatches(attrs: PolicyAttribute[], timeUtc: string | undefined): AttributeTrace {
  const label = "Time of day";
  if (!timeUtc) return { label, outcome: "unknown", why: "No sign-in time given." };
  const at = new Date(timeUtc.endsWith("Z") ? timeUtc : `${timeUtc}Z`);
  if (Number.isNaN(at.getTime())) return { label, outcome: "unknown", why: "Couldn't read the sign-in time." };
  const get = (n: string) => attrs.find((a) => a.name.toLowerCase() === n.toLowerCase())?.values[0];
  const zone = get("timeZone") ?? get("timezone") ?? "UTC";
  const t = local(at, zone);
  if (!t) return { label, outcome: "unknown", why: `Time zone '${zone}' isn't understood.` };
  const start = get("startDate");
  const end = get("endDate");
  if (start && t.stamp < start) return { label, outcome: "no-match", why: `${t.stamp} (${zone}) is before ${start}.` };
  if (end && t.stamp > end) return { label, outcome: "no-match", why: `${t.stamp} (${zone}) is after ${end}.` };
  const days = attrs.filter((a) => DAYS.includes(a.name));
  if (!days.length) return { label, outcome: start ? "match" : "unknown", why: start ? `${t.stamp} (${zone}) is inside the dates.` : "No days or dates set." };
  const today = days.find((a) => a.name === t.day);
  if (!today) return { label: `${label}: ${days.map((d) => d.name.slice(0, 3)).join(", ")}`, outcome: "no-match", why: `${t.day} isn't listed (${zone}).` };
  const inside = today.values.some((v) => {
    const [a, b] = v.split("-").map(hm);
    return a !== null && b !== null && t.minutes >= a && t.minutes <= b;
  });
  const hh = `${String(Math.floor(t.minutes / 60)).padStart(2, "0")}:${String(t.minutes % 60).padStart(2, "0")}`;
  return { label: `${label}: ${t.day} ${today.values.join(", ")}`, outcome: inside ? "match" : "no-match", why: `${t.day} ${hh} (${zone})` };
}
