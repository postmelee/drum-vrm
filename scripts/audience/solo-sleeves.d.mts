import type { loopRoutine } from './motion-bank.mjs';

type SoloLoop = ReturnType<typeof loopRoutine>;
export function fitSoloSleeves(move: SoloLoop, style: number): SoloLoop;
