/** Stand-in until the real part is merged: dying.ts, act dying: the sea floor full of shells goes out. */
import type { MakePart } from './part';

export const createDying: MakePart = () => ({ warm: async () => {}, draw() {}, dispose() {} });
