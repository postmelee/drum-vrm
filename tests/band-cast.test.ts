import { describe, expect, it, vi } from 'vitest';
import { playerBytes, playerFiles } from '../src/band/cast';

describe('local stage casting', () => {
  it('matches private files to the written parts, leaving other choices intact', () => {
    const files = playerFiles(3, false, 'one,two,three', [
      '3=Other bass.VRM', '1=Band = first.vrm',
    ]);
    expect(files).toEqual(['Band = first.vrm', 'public/characters/two.vrm', 'Other bass.VRM']);
    expect(playerFiles(2, true, undefined, ['4=voice.vrm'])).toEqual([
      'public/characters/avatar-sample-b.vrm', 'public/characters/avatar-sample-a.vrm', 'voice.vrm',
    ]);
    expect(playerFiles(1, true, 'one,two,three,four')).toEqual([
      'public/characters/one.vrm', 'public/characters/four.vrm',
    ]);
  });

  it('allows repeated avatars but rejects ambiguous or missing parts before preparation', () => {
    expect(playerFiles(2, false, undefined, ['1=same.vrm', '2=same.vrm'])).toEqual(['same.vrm', 'same.vrm']);
    for (const args of [['1=a.vrm', '1=b.vrm'], ['0=a.vrm'], ['3=a.vrm'], ['4=a.vrm'],
      ['1=wrong.vrm.zip'], ['1='], ['bass.vrm']])
      expect(() => playerFiles(2, false, undefined, args)).toThrow();
    expect(() => playerFiles(2, false, 'only-one')).toThrow();
    expect(() => playerFiles(1, false, '../external')).toThrow();
  });

  it('decodes repeated bytes once and keeps independent lookups for other models', () => {
    const read = vi.fn((name: string) => new Uint8Array([Number(name.slice(5))]));
    const actor = playerBytes(['same', 'b', 'same', 'same'], read);
    const copy = actor(3);
    expect(actor(2)).toBe(copy);
    expect(actor(0)).toBe(copy);
    expect(actor(1)[0]).toBe(1);
    expect(read.mock.calls).toEqual([['actor0'], ['actor1']]);
  });

  it('reads the first embedded string copy even when drums and voice use the same bytes', () => {
    const read = vi.fn((_id: string) => new Uint8Array(2));
    const strings = playerBytes(['a', 'a', 'b', 'a', 'a'], read, 1, 4);
    expect(strings(3)).toBe(strings(1));
    expect(strings(2)).not.toBe(strings(1));
    expect(read.mock.calls).toEqual([['actor1'], ['actor2']]);
    for (const id of [0, 4, -1, 1.25, NaN]) expect(() => strings(id)).toThrow();
  });
});
