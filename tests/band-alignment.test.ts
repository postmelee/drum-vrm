import { describe, expect, it } from 'vitest';
import { extendWithStrings, refineBandBreaks } from '../src/band/alignment';
import type { Chord, StringNote } from '../src/band/model';
import { ONSET_RATE, type AttackPlanes, type Strike } from '../src/recording-sync';
import { tempoTime, validTempo } from '../src/tempo-sync';
import type { SyncPoints } from '../src/two-point-sync';

function pick(time: number, flags: Partial<StringNote> = {}): Chord {
  return {
    time,
    end: time + 0.1,
    beat: 0,
    pick: 1,
    notes: [
      {
        string: 1,
        fret: 0,
        finger: 0,
        dead: false,
        tie: false,
        legato: false,
        slide: 0,
        hammer: false,
        palm: false,
        bend: [],
        vibrato: false,
        into: 0,
        ...flags,
      },
    ],
  };
}

// Authored attack planes use the same one-hop rise delay as the PCM detector.
function fixture(rows: [number, number, Strike['instrument']][]) {
  const channel = () => new Float32Array(16 * ONSET_RATE);
  const planes: AttackPlanes = { peaks: channel(), low: channel(), mid: channel(), high: channel() };
  const sync = rows.map(([midi, video]) => ({ midi, video })) as SyncPoints;
  const hits: Strike[] = rows.map(([time, , instrument]) => ({ time, instrument }));
  const chords: Chord[] = [];
  function attack(time: number, strength: number, high = 0.001, mid = 0.1) {
    const i = Math.round(time * ONSET_RATE) + 1;
    planes.peaks[i] = strength;
    planes.high[i] = high;
    planes.mid[i] = mid;
  }
  function refine() {
    const before = structuredClone({ sync, hits, chords });
    const result = refineBandBreaks(sync, planes, hits, chords, 15);
    expect({ sync, hits, chords }).toEqual(before);
    expect(validTempo(result, 15, 16)).toBe(true);
    for (const p of result) expect(tempoTime(p.video, result, 'video')).toBeCloseTo(p.midi, 8);
    return result;
  }
  return { sync, hits, planes, chords, attack, refine };
}

function breakFixture() {
  const f = fixture([
    [1, 2, 'snare'],
    [2, 3, 'kick'],
    [4.1, 4.7, 'hihat'],
    [4.3, 4.9, 'ride'],
    [6.1, 7.1, 'snare'],
    [7, 8, 'kick'],
  ]);
  f.hits.unshift({ time: 2.012, instrument: 'crash' });
  for (const t of [3, 4, 4.6, 4.7, 4.9, 6.4, 7.1]) f.attack(t, 0.9);
  f.attack(5.11, 0.56, 0.43);
  f.attack(5.285, 0.72, 0.65);
  f.chords.push(pick(3), pick(3.6), pick(5.4));
  return f;
}

describe('ensemble timing through drum breaks', () => {
  it('moves isolated cymbal hits only with independent string evidence and fixed boundaries', () => {
    const f = breakFixture();
    const result = f.refine();
    expect(result.map(p => p.video)).toEqual([2, 3, 5.11, 5.285, 7.1, 8]);
    expect(result.map(p => p.midi)).toEqual(f.sync.map(p => p.midi));
    const points = extendWithStrings(result, f.planes.peaks, f.chords, 15);
    expect(points.filter(p => !result.includes(p)).map(p => p.video)).toEqual([4, 4.6, 6.4]);
    expect(f.refine()).toEqual(result);
  });

  it('does not count doubled tracks, ties, legato or a cymbal unison as separate pick evidence', () => {
    const f = breakFixture();
    f.chords.splice(1, 2, pick(3), pick(3.6, { tie: true }), pick(5.4, { legato: true }), pick(4.1));
    expect(f.refine()).toEqual(f.sync);
  });

  it('retains a plausible competing clock, a full-kit onset and a coarse-only map', () => {
    const f = breakFixture();
    f.attack(4.7, 1, 0.8);
    f.attack(4.9, 1, 0.9);
    expect(f.refine()).toEqual(f.sync);
    const g = breakFixture();
    g.hits.push({ time: 4.1, instrument: 'kick' });
    expect(g.refine()).toEqual(g.sync);
    g.sync.splice(1, 4);
    expect(g.refine()).toEqual(g.sync);
  });

  it('leaves the input alone if a bright attack is missing', () => {
    const f = breakFixture();
    f.attack(5.11, 0, 0, 0);
    expect(f.refine()).toEqual(f.sync);
  });
});

function ending() {
  const f = fixture([
    [1.4, 2.4, 'kick'],
    [2, 3, 'crash'],
    [2.6, 3.6, 'tomLow'],
    [2.8, 3.8, 'kick'],
    [3, 4, 'kick'],
    [3.2, 4.2, 'snare'],
    [4, 5, 'pedalHat'],
  ]);
  for (const t of [2.4, 3, 4, 4.2, 4.4]) f.attack(t, 0.8);
  f.attack(4.6, 1, 0.9, 0.8);
  f.attack(5.425, 0.42, 0.18);
  return f;
}

describe('delayed release after a held pause', () => {
  it('requires one distinct peak per strike through the final accent and follows the soft release', () => {
    const f = ending();
    const result = f.refine();
    expect(result.map(p => p.video)).toEqual([2.4, 3, 4, 4.2, 4.4, 4.6, 5.425]);
    expect(result.map(p => p.midi)).toEqual(f.sync.map(p => p.midi));
    expect(refineBandBreaks(result, f.planes, f.hits, f.chords, 15)).toEqual(result);
  });

  it('uses relative band energy on quiet recordings', () => {
    for (const f of [breakFixture(), ending()]) {
      const original = f.refine();
      expect(original).not.toEqual(f.sync);
      f.planes.high = f.planes.high.map(x => x * 0.03);
      f.planes.mid = f.planes.mid.map(x => x * 0.02);
      expect(f.refine()).toEqual(original);
    }
  });

  it('pins muted follow-ups only when every stroke has compatible evidence', () => {
    const f = ending();
    f.chords.push(pick(3.32, { dead: true }), pick(3.44, { dead: true }));
    f.attack(4.695, 0.59);
    expect(f.refine()).toHaveLength(f.sync.length);
    f.attack(4.8, 0.55);
    expect(f.refine().map(p => p.video)).toEqual([2.4, 3, 4, 4.2, 4.4, 4.6, 4.695, 4.8, 5.425]);
  });

  it('rejects missing peaks, competing accents, continued playing and implausible pauses', () => {
    const missing = ending();
    missing.attack(4.4, 0, 0, 0);
    expect(missing.refine()).toEqual(missing.sync);
    const tie = ending();
    tie.attack(4.4, 1, 0.92, 0.8);
    expect(tie.refine()).toEqual(tie.sync);
    const playing = ending();
    playing.chords.push(pick(3.33));
    expect(playing.refine()).toEqual(playing.sync);
    const excessive = ending();
    excessive.attack(4, 0, 0, 0);
    excessive.attack(4.35, 0.85);
    expect(excessive.refine()).toEqual(excessive.sync);
  });

  it('does not override a supported ending or move a soft hit onto decay', () => {
    const supported = ending();
    supported.attack(3.6, 0.68);
    supported.attack(3.8, 0.72);
    expect(supported.refine()).toEqual(supported.sync);
    const decay = ending();
    decay.attack(5.425, 0.7, 0);
    expect(decay.refine()).toEqual(decay.sync);
  });
});
