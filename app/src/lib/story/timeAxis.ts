/**
 * Geometry of the time rail: a broken axis whose last fifth magnifies the last ~130 ka. Pure and
 * browser-safe. Positions are percentages of the axis width.
 */
import { toMa, type ClientChapter } from './types';

export interface AxisSpec {
  /** oldest time on the axis, Ma */
  windowMa: number;
  /** start of the magnified inset, Ma; 0 = no inset */
  insetMa: number;
}

/** Share of the axis for the inset, and width of the break before it (% of the axis). */
const INSET = 0.2;
export const GAP_PCT = 1.6;

/** Interval a chapter is placed at on the axis (Ma, older first). */
export function chapterInterval(ch: ClientChapter): { start_ma: number; end_ma: number } {
  return ch.subject ?? { start_ma: toMa(ch.time.unit, ch.time.start), end_ma: toMa(ch.time.unit, ch.time.end) };
}

/** The age a jump to a chapter leads to: that of its first card. */
export const landingMa = (ch: ClientChapter): number => ch.subject?.start_ma ?? toMa(ch.time.unit, ch.shots[0].time ?? ch.time.start);

/** Axis extent from the chapters: the oldest chapter time, and an inset covering every ka chapter. */
export function axisSpec(chapters: ClientChapter[]): AxisSpec {
  const windowMa = Math.max(...chapters.map((ch) => chapterInterval(ch).start_ma), 1);
  const insetKa = Math.max(0, ...chapters.filter((ch) => ch.time.unit === 'ka').map((ch) => ch.time.start));
  // pad the inset a little and round up to 10 ka so its left edge gets a clean label
  return { windowMa, insetMa: insetKa > 0 ? (Math.ceil((insetKa * 1.08) / 10) * 10) / 1000 : 0 };
}

/** x position (% of the axis) of an age in Ma. */
export function xPct(ma: number, { windowMa, insetMa }: AxisSpec): number {
  const m = Math.min(Math.max(ma, 0), windowMa);
  if (insetMa <= 0) return ((windowMa - m) / windowMa) * 100;
  const usable = 100 - GAP_PCT;
  const main = usable * (1 - INSET);
  if (m >= insetMa) return ((windowMa - m) / (windowMa - insetMa)) * main;
  return main + GAP_PCT + ((insetMa - m) / insetMa) * usable * INSET;
}

/**
 * Spread button centres (px) so neighbours keep at least `min` px apart, inside [lo, hi].
 * Order along the axis is kept; ties keep reading order.
 */
export function relax(xs: number[], min: number, lo: number, hi: number): number[] {
  const idx = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b] || a - b);
  const out = xs.slice();
  let prev = -Infinity;
  for (const i of idx) {
    out[i] = Math.max(lo, out[i], prev + min);
    prev = out[i];
  }
  let next = Infinity;
  for (let k = idx.length - 1; k >= 0; k--) {
    const i = idx[k];
    out[i] = Math.min(hi, out[i], next - min);
    next = out[i];
  }
  return out;
}
