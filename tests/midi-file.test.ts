import { expect, it } from 'vitest';
import { guideMidi, singleMidi } from '../src/midi-file';
import { MAX_FILE_BYTES } from '../src/types';

it('accepts nonempty MIDI files through the common byte limit', () => {
  const accepts = (name: string, size: number) => guideMidi({name, size} as File);
  expect(accepts('study.MID', 1)).toBe(true);
  expect(accepts('study.midi', MAX_FILE_BYTES)).toBe(true);
  expect(accepts('empty.mid', 0)).toBe(false);
  expect(accepts('large.mid', MAX_FILE_BYTES + 1)).toBe(false);
  expect(accepts('score.mid.gp', 20)).toBe(false);
});

it('rejects empty and multiple drops without selecting an arbitrary file', () => {
  const midi = new File(['data'], 'demo.mid');
  const dropped = (...files: File[]) => singleMidi(files as unknown as FileList);
  expect(dropped()).toBeUndefined();
  expect(dropped(midi, midi)).toBeUndefined();
  expect(dropped(new File([], 'empty.mid'))).toBeUndefined();
  expect(dropped(midi)).toBe(midi);
});
