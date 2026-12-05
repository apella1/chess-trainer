/*
 * WCAG contrast from the theme's OKLCH tokens (ADR 0042 §6). jsdom cannot compute rendered
 * colours, so the contrast test reads the tokens from index.css and checks them here.
 */

export type Rgba = [number, number, number, number];

/** oklch(L C H [/ alpha]) to linear sRGB, clipped to the gamut, with alpha (Björn Ottosson's OKLab). */
export function oklchToLinearRgb(l: number, c: number, h: number, alpha = 1): Rgba {
  const hr = (h * Math.PI) / 180;
  const a = c * Math.cos(hr);
  const b = c * Math.sin(hr);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (v: number) => Math.min(1, Math.max(0, v));
  return [
    clip(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
    clip(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
    clip(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
    alpha,
  ];
}

/** Parses "oklch(0.52 0.21 277)" or "oklch(1 0 0 / 9%)". */
export function parseOklch(value: string): Rgba {
  const m = value.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)/);
  if (!m) throw new Error(`not an oklch colour: ${value}`);
  const alpha = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
  return oklchToLinearRgb(Number(m[1]), Number(m[2]), Number(m[3]), alpha);
}

/** [top] with extra [opacity] over an opaque [bottom], in linear light. */
export function over(top: Rgba, bottom: Rgba, opacity = 1): Rgba {
  const a = top[3] * opacity;
  return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1) as Rgba;
}

const luminance = ([r, g, b]: Rgba) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** WCAG 2 contrast ratio of two opaque colours. */
export function contrast(x: Rgba, y: Rgba): number {
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

/** The `--name: value;` tokens of one CSS block (":root" or ".dark") of a stylesheet. */
export function themeTokens(css: string, selector: ":root" | ".dark"): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`no ${selector} block`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
