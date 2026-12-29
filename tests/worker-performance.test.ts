import { expect, it, vi } from 'vitest';
import { DisplayTrack } from '../src/opening-playback';
import { RIG_POSE_FLOATS } from '../src/types';
import { WorkerPerformance, type PoseReply } from '../src/worker-performance';

const pose = (n:number) => new Float32Array(RIG_POSE_FLOATS).fill(n);
function setup() {
  const postMessage = vi.fn();
  const terminate = vi.fn();
  const worker = {postMessage,terminate} as unknown as Worker;
  const track = new DisplayTrack();
  track.append({times:Float64Array.of(0), poses:pose(0)});
  const player = new WorkerPerformance(worker, track, '{}');
  const reply = (data:PoseReply) => worker.onmessage!({data} as MessageEvent);
  return {player, worker, reply, postMessage, terminate};
}

it('keeps precise review and video requests independent of display samples and reply order', async () => {
  const {player,reply,postMessage} = setup();
  player.evaluate_rig_at(0).fill(1);
  expect(player.evaluate_rig_at(0)).toEqual(pose(0));
  const review = player.exact([.00031],true);
  const video = player.exact([1/30,2/30],false);
  expect(postMessage.mock.calls).toEqual([
    [{id:1,times:[.00031],inspect:true}], [{id:2,times:[1/30,2/30],inspect:false}],
  ]);
  reply({id:2,frames:[{pose:pose(1/30)},{pose:pose(2/30)}]});
  reply({id:2,error:'stale'});
  reply({id:1,frames:[{pose:pose(.00031)}]});
  expect((await review)[0].pose).toEqual(pose(.00031));
  expect((await video).map(f=>f.pose)).toEqual([pose(1/30),pose(2/30)]);
  player.free();
});

it('rejects pending requests on replacement and ignores late responses', async () => {
  const {player,reply,terminate} = setup();
  const failed = player.exact([1],true);
  reply({id:1,error:'inspection failed'});
  await expect(failed).rejects.toThrow('inspection failed');
  const batch = Promise.all([player.exact([2],false),player.exact([3],true)]);
  player.free();
  player.free();
  reply({id:2,frames:[{pose:pose(2)}]});
  await expect(batch).rejects.toMatchObject({name:'AbortError'});
  expect(terminate).toHaveBeenCalledOnce();
});

it('closes the evaluator on a worker fault without leaving a pending export', async () => {
  const {player,worker,terminate} = setup();
  const pending = player.exact([.1],false);
  worker.onmessageerror!({} as MessageEvent);
  await expect(pending).rejects.toThrow();
  await expect(player.exact([.2],false)).rejects.toThrow();
  expect(terminate).toHaveBeenCalledOnce();
});
