export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** "#RGB" | "#RGBA" | "#RRGGBB" | "#RRGGBBAA" → 0..1 channels. */
export function parseHex(hex: string): Rgba {
  let h = hex.replace(/^#/, "");
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) throw new Error(`Invalid color "${hex}"`);
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) : 1 };
}

const byte = (v: number) =>
  Math.round(Math.min(1, Math.max(0, v)) * 255)
    .toString(16)
    .padStart(2, "0");

/** 0..1 channels → "#RRGGBB", or "#RRGGBBAA" when alpha < 1. */
export function toHex(color: RGB | RGBA, alpha = "a" in color ? color.a : 1): string {
  const base = `#${byte(color.r)}${byte(color.g)}${byte(color.b)}`;
  return alpha < 0.999 ? base + byte(alpha) : base;
}

export const rgb = ({ r, g, b }: Rgba): RGB => ({ r, g, b });
