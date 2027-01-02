import { msg } from '../i18n';
import { textDigest } from '../performance-source';
import type { PerformancePlan } from '../types';
import type * as Engine from '../wasm/drum_engine';
import type { Show } from './model';
import type { AcceptedMotion, DrumTransfer } from './part-conversion';

export type PartSource = Pick<Show, 'midiHash' | 'midiSha256' | 'drumTracks' | 'models' | 'wasm'>;

/** Only accepts the private result of our worker or offline builder. User
 * documents always go through convertDrumPart, including saved projects. */
export async function openDrumPart(
  transfer: DrumTransfer, source: PartSource, engine: Pick<typeof Engine, 'Performance'>,
  previous?: AcceptedMotion & { perf: Engine.Performance },
) {
  const { prepared, ...part } = transfer;
  try {
    if (prepared !== null && await textDigest(prepared) !== part.motionSha256) throw Error();
    if (previous && previous.motionSha256 === part.motionSha256 && previous.motionMode === part.motionMode
        && JSON.stringify(previous.profile) === JSON.stringify(part.profile))
      return { perf: previous.perf, plan: previous.plan, ...part };
    if (prepared === null) throw Error();
    const perf = engine.Performance.from_prepared_json(prepared, source.midiHash, JSON.stringify(part.profile));
    try {
      const plan: PerformancePlan = JSON.parse(perf.plan_json());
      return { perf, plan, ...part };
    } catch (error) { perf.free(); throw error; }
  } catch {
    throw Error(msg('The prepared drum motion is incompatible or damaged. Export it again.',
      '드럼 동작이 호환되지 않거나 손상되었습니다. 다시 내보내 주세요.'));
  }
}

export type ImportedDrumPart = Awaited<ReturnType<typeof openDrumPart>>;
