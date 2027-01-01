import type { Pose } from './floor-rig.mjs';
import type { envelopes } from './cloth-envelope.mjs';
import type { Listener } from '../../src/band/crowd/people.ts';
import type { Response } from '../../src/band/crowd/drive.ts';
import type { Withdrawal } from '../../src/band/crowd/withdrawal.ts';

type Job = {
  p: Listener;
  h: { guard: number; visitor: number; start: number; time: number; end: number; pads: ReadonlyArray<unknown> };
  r: Withdrawal;
};
type Shell = ReturnType<typeof envelopes>;
type Mark = { x: number; z: number; yaw: number };
type Context = Job & {
  people: Listener[];
  acts: ((t: number) => { pose: Pose; mark: Mark; solo?: unknown })[];
  locate(id: number, t: number): { x: number; z: number };
  shell: Shell;
  frame(dt: number): { obs: ReturnType<Shell>[] };
  cues: Pick<Response, 'cover' | 'solos' | 'guards' | 'pushes'> & { withdrawals: Withdrawal[][] };
  reaches(side: number): boolean;
  anchorOK(side: number): boolean;
};
export function fitPassage(context: Context, tasks: Job[], lead?: boolean): void;
export function finishExit(context: Context, tasks: Job[]): void;
