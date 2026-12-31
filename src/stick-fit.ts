import { msg } from './i18n';
import { textDigest } from './performance-source';
import type { Flight } from './rig-flight';

/** Save only the identity of the cast and the accepted result. Angles and
 * callbacks never come from a project. Recompute them on the saved layout. */
export interface StickFit {
  vrmSha256: string;
  pathsSha256: string;
}

export function readStickFit(value: unknown, mode: unknown, vrm?: string): StickFit | undefined {
  if (value === undefined) return;
  const valid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
  const { vrmSha256, pathsSha256 } = (value ?? {}) as Partial<StickFit>;
  if (mode !== 'shared' || !valid(vrmSha256) || !valid(pathsSha256) ||
      (vrm !== undefined && vrm !== vrmSha256))
    throw Error(msg('Use the same VRM or undo the stick path adjustment in Drum Studio.',
      '같은 VRM을 사용하거나 Drum Studio에서 스틱 경로 보정을 해제하세요.'));
  return { vrmSha256, pathsSha256 };
}

export async function verifyStickFit(
  model: string, flights: readonly Flight[], unresolved: number, expected?: StickFit,
): Promise<StickFit> {
  const vrmSha256 = model.replace(/^vrm1:/, '');
  // The axis, angle and times are computed locally. Ignore only
  // roundoff in axis construction across JS math implementations.
  const paths = flights.map(f => [f.hand, f.pivot, !!f.pinTip, f.angle, f.start, f.enter, f.exit, f.end,
    ...f.axis.toArray().map(n => Math.round(n * 1e9))]);
  const pathsSha256 = await textDigest(JSON.stringify([unresolved, paths]));
  if (expected && (expected.vrmSha256 !== vrmSha256 || expected.pathsSha256 !== pathsSha256))
    throw Error(msg('The stick paths differ. Check motion preferences and refit in Drum Studio.',
      '스틱 경로가 달라졌습니다. 동작 줄이기 설정을 확인하고 Drum Studio에서 다시 보정하세요.'));
  return readStickFit({ vrmSha256, pathsSha256 }, 'shared')!;
}
