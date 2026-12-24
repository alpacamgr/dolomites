/** A value on its way to a goal, both 0 to 1. */
export interface Eased { value: number; speed: number }

/**
 * One step of a critically damped spring, solved exactly: starts gently, arrives gently (95 % after `ms`), and turns
 * round without a jerk when the goal changes on the way. `dt` in ms, Infinity arrives at once. True while under way.
 */
export function easeTo(v: Eased, to: number, dt: number, ms: number): boolean {
  const w = 4.74 / ms;
  const x = v.value - to;
  const k = (v.speed + w * x) * dt;
  const e = Math.exp(-w * dt);
  v.speed = (v.speed - w * k) * e;
  v.value = Math.min(1, Math.max(0, to + (x + k) * e));
  if (dt !== Infinity && (Math.abs(v.value - to) > 0.004 || Math.abs(v.speed) * ms > 0.05)) return true;
  v.value = to;
  v.speed = 0;
  return false;
}
