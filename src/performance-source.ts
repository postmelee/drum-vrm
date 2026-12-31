import { msg } from './i18n';
import type { PerformancePlan } from './types';

export async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function textDigest(json: string) {
  return sha256(new TextEncoder().encode(json));
}

/** Both studios re-interpret the supplied MIDI with the saved selection.
 * A matching filename or even a matching source digest alone is insufficient. */
export function assertSameSource(parsed: PerformancePlan, stored: PerformancePlan) {
  for(const key of ['midiHash','sourceEvents','tempoMap','timeSignatures','duration','ppq','mappingProfile','mappingVersion','countInNote75','hihatPolicy','hihatOpenness','controls','interpretations','omittedSourceEventIds','handOverrides'] as const){
    if(JSON.stringify(parsed[key])!==JSON.stringify(stored[key]))throw new Error(msg("The relinked MIDI does not match the saved source and interpretation.", "저장한 원본·해석과 다시 연결한 MIDI가 일치하지 않습니다."));
  }
}
