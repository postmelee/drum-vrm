import type { SyncPoints } from '../two-point-sync';
import type { RigProfile, TempoAnchor } from '../types';

export interface StringNote {
  /** 1 = thickest string, matching the GP importer. */
  string: number;
  fret: number;
  finger: number;
  dead: boolean;
  tie: boolean;
  legato: boolean;
  slide: number;
  hammer: boolean;
  palm: boolean;
  bend: [number, number][];
  vibrato: boolean;
  into: number;
}
export interface Chord {
  time: number;
  end: number;
  beat: number;
  pick: number;
  notes: StringNote[];
}
export interface HandFrame extends Chord {
  position: number;
}
export interface PowerGrip {
  ring: number;
  little: number;
}
export interface TabPart {
  powerGrip?: PowerGrip;
  name: string;
  track: number;
  kind: 'guitar' | 'bass';
  strings: number;
  tuning: number[];
  capo: number;
  frames: HandFrame[];
  warnings: string[];
}
export interface Voice {
  time: number;
  end: number;
  pitch: number;
  tie: boolean;
}
export interface Show {
  title: string;
  parts: TabPart[];
  voice: Voice[];
  vocalPlayer?: number;
  tempoMap: TempoAnchor[];
  bars: number[];
  ppq: number;
  duration: number;
  sync: SyncPoints;
  profile: RigProfile;
  midiHash: string;
  midiSha256?: string;
  drumTracks?: number[];
  models: string[];
  labels: string[];
  audioType: string;
  audioHash: string;
  kitHash: string;
  wasm: string;
  counts: number[];
  coverage: number;
  groups: number;
  primary: number;
}

/** Inclusive predecessor. Input sorted by time, including during reverse scrubs. */
export function before<T>(xs: readonly T[], t: number, value: (x: T) => number): number {
  let lo = 0,
    hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (value(xs[mid]) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
export const at = (x: { time: number }) => x.time;
export const sat = (x: number) => Math.min(1, Math.max(0, x));
export const ease = (x: number) => {
  const u = sat(x);
  return u * u * (3 - 2 * u);
};
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export function beatAt(show: Pick<Show, 'tempoMap' | 'ppq'>, t: number) {
  const a = show.tempoMap[Math.max(0, before(show.tempoMap, t, at))];
  return a.tick / show.ppq + ((t - a.time) * 1e6) / a.microsecondsPerQuarter;
}
