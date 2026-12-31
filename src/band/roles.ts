import type { Show, TabPart } from './model.ts';

// The optional zero-based index points into parts, never into the model
// array. Its absence preserves older takes with a dedicated singer.
export function vocalPart(
  parts: Pick<TabPart, 'kind'>[],
  hasVoice: boolean,
  choice = 'auto',
): number | undefined {
  if (choice === 'solo') return;
  if (choice === 'auto') {
    const guitar = parts.findIndex(p => p.kind === 'guitar');
    return hasVoice && guitar >= 0 ? guitar : undefined;
  }
  if (!/^[1-3]$/.test(choice) || Number(choice) > parts.length || !hasVoice)
    throw Error('Use --vocalist auto, solo or the one-based part number on a score with a vocal line.');
  return Number(choice) - 1;
}

export function singerModel(show: Pick<Show, 'voice' | 'vocalPlayer' | 'parts' | 'models'>) {
  const n = show.parts.length;
  const index = show.vocalPlayer;
  if (index !== undefined && (!show.voice.length || !Number.isInteger(index) || index < 0 || index >= n))
    throw Error('Invalid vocal player.');
  const solo = !!show.voice.length && index === undefined;
  if (show.models.length !== 1 + n + Number(solo)) throw Error('Inconsistent performer count.');
  return show.voice.length ? 1 + (index ?? n) : undefined;
}
