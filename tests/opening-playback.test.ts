import { expect, it, vi } from 'vitest';
import { displayBlocks, OpeningPlayback, scoreKey } from '../src/opening-playback';
import { RIG_POSE_FLOATS, type PerformancePlan } from '../src/types';
import { outputDuration, PRE_ROLL } from '../src/studio-time';

const hit = { time: 5.12345, instrument:'snare', velocity:80, limb:0 };
const score = { duration:8.013, hits:[hit, {...hit, instrument:'kick'}] } as PerformancePlan;
const pose = (t:number) => new Float32Array(RIG_POSE_FLOATS).fill(t);
function opening() {
  const player = {evaluate_rig_at:vi.fn((t:number)=>pose(-10-t)), transition_at:vi.fn((t:number, _b:Float32Array, w:number)=>pose(t+w)), free:vi.fn()};
  const live = new OpeningPlayback(score,player);
  return {player,live};
}

it('keeps the source clock, chords, exact off-grid contacts and the last output frame', () => {
  const blocks = [...displayBlocks(score,pose)];
  const times = blocks.flatMap(b => [...b.times]);
  expect(times[0]).toBe(-PRE_ROLL);
  expect(times.at(-1)).toBeGreaterThanOrEqual(outputDuration(score)-PRE_ROLL-1e-7);
  expect(times.filter(t=>t===hit.time)).toHaveLength(1);
  expect(times.every((t,i) => !i || (t > times[i-1] && t-times[i-1] <= 1/240+1e-9))).toBe(true);
  for (const block of blocks) expect(block.poses.length).toBe(block.times.length*RIG_POSE_FLOATS);
});

it('selects the least displaced join ahead, keeps it on rewind and samples across block boundaries', () => {
  const {live,player} = opening();
  player.evaluate_rig_at.mockImplementation(t=>pose(t+Math.abs(t-2.3)));
  const blocks = [...displayBlocks(score,pose)];
  blocks.forEach(block => live.append(block));
  expect(live.evaluate(7)).toEqual(pose(11.7));
  live.finish(0);
  expect(live.evaluate(2)).toEqual(pose(2.3));
  expect(live.evaluate(2.3)[0]).toBeCloseTo(2.8);
  expect(live.evaluate(2.6)).toEqual(pose(2.6));
  const before = blocks[0].times.at(-1)!;
  expect(live.evaluate(before+.00001)).toEqual(pose(before));
  const after = blocks[1].times[0];
  expect(live.evaluate(after-.00001)).toEqual(pose(after));
  expect(live.evaluate(hit.time)).toEqual(pose(hit.time));
  expect(live.evaluate(2)).toEqual(pose(2.3));
  expect(live.evaluate(outputDuration(score)-PRE_ROLL)[0]).toBeGreaterThan(8);
});

it('keeps live motion on an incomplete transfer and releases canceled waiters exactly once', async () => {
  const {live,player} = opening();
  live.append([...displayBlocks(score,pose)][0]);
  live.finish(0);
  expect(live.evaluate(2)[0]).toBe(-12);
  const first = live.waitForStop();
  live.stopped();
  await first;
  const second = live.waitForStop();
  live.dispose();
  live.dispose();
  await second;
  expect(player.free).toHaveBeenCalledTimes(1);
});

it('identifies synthesis changes independently of the visual grip solution', () => {
  const changed = structuredClone(score);
  changed.hits[0].limb = 1;
  expect(scoreKey(changed)).toBe(scoreKey(score));
  changed.hits[0].velocity++;
  expect(scoreKey(changed)).not.toBe(scoreKey(score));
});

it('keeps opening motion when every possible join would miss a strike', () => {
  const dense = {...score,hits:Array.from({length:25},(_,i)=>({
    ...score.hits[0],time:i*.2,target:[0,0,0] as [number,number,number],
  }))};
  const {player} = opening();
  const live = new OpeningPlayback(dense,player);
  for (const block of displayBlocks(dense,pose)) live.append(block);
  live.finish(0);
  expect(player.transition_at).toHaveBeenCalled();
  expect(live.evaluate(6)).toEqual(pose(-16));
  live.dispose();
});

it('keeps verified display blocks available on rewind after retiring the opening player', () => {
  const {live} = opening();
  const track = live.track;
  const blocks = [...displayBlocks(score,pose)];
  live.append(blocks[0]);
  expect(track.complete(score)).toBe(false);
  expect(()=>live.append(blocks[0])).toThrow('Invalid display transfer');
  blocks.slice(1).forEach(b=>live.append(b));
  live.dispose();
  expect(track.complete(score)).toBe(true);
  expect(track.sample(outputDuration(score)-PRE_ROLL)![0]).toBeGreaterThan(8);
  expect(track.sample(-PRE_ROLL)).toEqual(pose(-PRE_ROLL));
  expect(track.sample(hit.time)).toEqual(pose(hit.time));
});
