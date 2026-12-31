import { at, before, ease, sat } from './model';

export interface Pulse {
  time: number;
  instrument: string;
  velocity: number;
}

// A solo string preview only needs these three drum values to reproduce
// the same dynamics. Timing stays in score seconds in both studios.
export function bandDrive(hits: Pulse[]) {
  const accents = hits.filter(h => ['kick', 'crash', 'snare'].includes(h.instrument));
  return (t: number) => {
    // Wind into the accent while leaving the exact contact clock intact.
    let accent = 0;
    for (let k = before(accents, t + 0.055, at); k >= 0 && accents[k].time > t - 0.75; k--) {
      const dt = t - accents[k].time;
      const pulse = dt < 0 ? ease(1 + dt / 0.055) : (1 + 18 * dt) * Math.exp(-18 * dt);
      accent = Math.max(accent, (pulse * accents[k].velocity) / 127);
    }
    let sum = 0;
    for (let i = before(hits, t + 1.25, at); i >= 0 && hits[i].time > t - 1.25; i--)
      sum += (hits[i].velocity / 127) * (1 - Math.abs(t - hits[i].time) / 1.25);
    return { energy: sat(0.115 + sum / 10), accent };
  };
}
