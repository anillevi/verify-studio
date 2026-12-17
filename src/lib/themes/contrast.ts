/** Colour parsing and WCAG 2.x contrast (relative luminance). */

const NAMED: Record<string, string> = {
  white: "#ffffff", black: "#000000", red: "#ff0000", green: "#008000", blue: "#0000ff", gray: "#808080", grey: "#808080",
  silver: "#c0c0c0", yellow: "#ffff00", orange: "#ffa500", purple: "#800080", navy: "#000080", teal: "#008080",
  lightgray: "#d3d3d3", lightgrey: "#d3d3d3", darkgray: "#a9a9a9", darkgrey: "#a9a9a9", transparent: "",
};

/** [r, g, b] 0–255, or null when it isn't a solid colour we can read. */
export function parseColor(raw: string): [number, number, number] | null {
  const v = raw.trim().toLowerCase().replace(/\s*!important$/, "");
  const named = NAMED[v];
  if (named === "") return null;
  const s = named ?? v;
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (m) {
    const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (a < 1) return null;
    return [+m[1], +m[2], +m[3]].map((n) => Math.min(255, n)) as [number, number, number];
  }
  return null;
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(fg: string, bg: string): number | null {
  const a = parseColor(fg);
  const b = parseColor(bg);
  if (!a || !b) return null;
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export interface CssBlock {
  selector: string;
  decls: Map<string, string>;
  /** Offset of the block in the file. */
  at: number;
}

/** Flat list of rule blocks; @media wrappers are looked into, comments removed. */
export function cssBlocks(css: string): CssBlock[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (c) => " ".repeat(c.length));
  const out: CssBlock[] = [];
  const re = /([^{}@;]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const decls = new Map<string, string>();
    for (const d of m[2].split(";")) {
      const i = d.indexOf(":");
      if (i > 0) decls.set(d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim());
    }
    out.push({ selector: m[1].trim().replace(/\s+/g, " "), decls, at: m.index + (m[1].length - m[1].trimStart().length) });
  }
  return out;
}

/** The background colour of a block: background-color, or a solid background shorthand. */
export function blockBackground(b: CssBlock): string | undefined {
  const bc = b.decls.get("background-color");
  if (bc) return bc;
  const bg = b.decls.get("background");
  if (!bg) return undefined;
  const one = bg.replace(/\s*!important$/, "").trim();
  return parseColor(one) ? one : undefined;
}
