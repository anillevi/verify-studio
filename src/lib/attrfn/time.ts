/**
 * Timestamps and durations for attribute functions. Times are UTC, as on the
 * tenant. formatTime uses Go layouts (the reference time
 * "Mon Jan 2 15:04:05 MST 2006"), which IBM's docs describe and the tenant uses.
 */
import { CelDuration, CelError, CelTimestamp } from "./values";

const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?([Zz]|[+-]\d{2}:\d{2})$/;

export function parseTimestamp(s: string): CelTimestamp {
  const m = RFC3339.exec(s);
  const ms = m ? Date.parse(s) : NaN;
  if (!m || Number.isNaN(ms)) throw new CelError(`invalid RFC 3339 timestamp "${s}"`, "runtime");
  return new CelTimestamp(ms);
}

const UNIT_NS: Record<string, number> = { h: 3.6e12, m: 6e10, s: 1e9, ms: 1e6, us: 1e3, "µs": 1e3, ns: 1 };

/** Go time.ParseDuration: "3600s", "1.5h", "1m100ms", "-90m". */
export function parseDuration(s: string): CelDuration {
  const m = /^([+-])?((?:\d+(?:\.\d*)?|\.\d+)(?:h|ms|us|µs|ns|m|s))+$/.exec(s);
  if (!m) throw new CelError(`invalid duration "${s}"`, "runtime");
  let ns = 0;
  for (const part of s.replace(/^[+-]/, "").matchAll(/(\d+(?:\.\d*)?|\.\d+)(h|ms|us|µs|ns|m|s)/g)) ns += Number(part[1]) * UNIT_NS[part[2]];
  return new CelDuration(m[1] === "-" ? -ns : ns);
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const p2 = (n: number) => String(n).padStart(2, "0");

/** Go layout tokens, longest first. */
const TOKENS: [string, (d: Date) => string][] = [
  ["January", (d) => MONTHS[d.getUTCMonth()]],
  ["Monday", (d) => DAYS[d.getUTCDay()]],
  ["Z07:00", () => "Z"],
  ["-07:00", () => "+00:00"],
  ["-0700", () => "+0000"],
  ["2006", (d) => String(d.getUTCFullYear())],
  ["Jan", (d) => MONTHS[d.getUTCMonth()].slice(0, 3)],
  ["Mon", (d) => DAYS[d.getUTCDay()].slice(0, 3)],
  ["MST", () => "UTC"],
  ["002", (d) => String(dayOfYear(d) + 1).padStart(3, "0")],
  [".000", (d) => `.${String(d.getUTCMilliseconds()).padStart(3, "0")}`],
  [".999", (d) => (d.getUTCMilliseconds() ? `.${String(d.getUTCMilliseconds()).padStart(3, "0").replace(/0+$/, "")}` : "")],
  ["15", (d) => p2(d.getUTCHours())],
  ["06", (d) => p2(d.getUTCFullYear() % 100)],
  ["01", (d) => p2(d.getUTCMonth() + 1)],
  ["02", (d) => p2(d.getUTCDate())],
  ["_2", (d) => String(d.getUTCDate()).padStart(2, " ")],
  ["03", (d) => p2(d.getUTCHours() % 12 || 12)],
  ["04", (d) => p2(d.getUTCMinutes())],
  ["05", (d) => p2(d.getUTCSeconds())],
  ["PM", (d) => (d.getUTCHours() < 12 ? "AM" : "PM")],
  ["pm", (d) => (d.getUTCHours() < 12 ? "am" : "pm")],
  ["1", (d) => String(d.getUTCMonth() + 1)],
  ["2", (d) => String(d.getUTCDate())],
  ["3", (d) => String(d.getUTCHours() % 12 || 12)],
  ["4", (d) => String(d.getUTCMinutes())],
  ["5", (d) => String(d.getUTCSeconds())],
];

export function formatTime(t: CelTimestamp, layout: string): string {
  const d = new Date(t.ms);
  let out = "";
  for (let i = 0; i < layout.length; ) {
    const tok = TOKENS.find(([k]) => layout.startsWith(k, i));
    if (tok) { out += tok[1](d); i += tok[0].length; } else out += layout[i++];
  }
  return out;
}

export function dayOfYear(d: Date): number {
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000);
}

/** The documented getters. IBM: getDate is 1-based, getDayOfMonth/getDayOfYear/getMonth 0-based. */
export const TIME_GETTERS: Record<string, (d: Date) => number> = {
  getDate: (d) => d.getUTCDate(),
  getDayOfMonth: (d) => d.getUTCDate() - 1,
  getDayOfWeek: (d) => d.getUTCDay(),
  getDayOfYear: (d) => dayOfYear(d),
  getMonth: (d) => d.getUTCMonth(),
  getFullYear: (d) => d.getUTCFullYear(),
  getHours: (d) => d.getUTCHours(),
  getMinutes: (d) => d.getUTCMinutes(),
  getSeconds: (d) => d.getUTCSeconds(),
  getMilliseconds: (d) => d.getUTCMilliseconds(),
};
