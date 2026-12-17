import { beforeEach, expect, it, vi } from 'vitest';
import { canSplitGrips, planInWorker, type GripInput } from '../src/parallel-grip';
import { equipmentSlices, planGrip } from '../src/equipment-slices';
import type { EngineRequest } from '../src/engine-protocol';
import type { PerformancePlan, RigProfile } from '../src/types';

const wasm = vi.hoisted(() => ({
  compares_grips: vi.fn(() => true),
  from_grip_candidate: vi.fn(),
  from_json_with_profile: vi.fn(),
}));
const search = vi.hoisted(() => ({ start: vi.fn(), advance: vi.fn(), finish: vi.fn(), free: vi.fn() }));
vi.mock('../src/wasm/drum_engine', () => ({ Performance: wasm, EquipmentSearch: search }));

const hardware = { hardwareConcurrency: 4 };
const request: EngineRequest = {
  kind: 'prepare',
  plan: { hits: Array.from({length: 520}, () => ({})) } as PerformancePlan,
  profile: {id: 'shared'} as RigProfile,
};
const open = {
  plan_json: () => '{}', prepared_json: () => 'open',
  prefers_open_grip: vi.fn((_other?: string) => false), free: vi.fn(),
};
const serial = { ...open, prepared_json: () => 'serial', free: vi.fn() };
beforeEach(() => {
  vi.clearAllMocks();
  wasm.from_grip_candidate.mockReturnValue(open);
  wasm.from_json_with_profile.mockReturnValue(serial);
  search.start.mockReturnValue(search);
  search.advance.mockReturnValue(new Float64Array());
  search.finish.mockReturnValue(open);
});

function child() {
  return {
    onmessage: null as Worker['onmessage'],
    onmessageerror: null as Worker['onmessageerror'],
    postMessage: vi.fn((_data: GripInput) => {}),
    terminate: vi.fn(),
    send(data: unknown) { this.onmessage?.call(this as unknown as Worker, {data} as MessageEvent); },
  };
}

it('bounds speculative work by device and score size', () => {
  expect(canSplitGrips(512, 4, 4)).toBe(true);
  expect(canSplitGrips(4096, 4)).toBe(true);
  for (const [hits, cores, memory] of [[511, 8], [4097, 8], [1720, 2], [1720, 8, 2]]) {
    expect(canSplitGrips(hits, cores, memory)).toBe(false);
  }
});

it('limits extra equipment workers to long scores on larger devices', () => {
  expect(equipmentSlices(1024, 8, 8)).toBe(3);
  expect(equipmentSlices(4096, 10, 8)).toBe(4);
  expect(equipmentSlices(1720, 11, 16)).toBe(4);
  expect(equipmentSlices(1720, 12, 8)).toBe(4);
  expect(equipmentSlices(1720, 12, 16)).toBe(5);
  expect(equipmentSlices(4096, 24, 32)).toBe(5);
  expect(equipmentSlices(1720, 12)).toBe(0);
  for (const [hits, cores, memory] of [[1023, 10, 8], [4097, 10, 8], [1720, 6, 8], [1720, 12, 4]]) {
    expect(equipmentSlices(hits, cores, memory)).toBe(0);
  }
});

it('reassembles both hands by source index even when the last slice finishes first', async () => {
  const children = [child(), child(), child()];
  const input = { plan: '{}', profile: '{}', slices: 3 };
  let next = 0;
  const job = planGrip(input, true, () => children[next++] as unknown as Worker);
  expect(search.start).toHaveBeenCalledWith('{}', '{}', true);
  expect(search.advance).not.toHaveBeenCalled();
  children[2].send(Uint8Array.of(4, 5));
  children[0].send(Uint8Array.of(0, 1, 6, 7));
  children[1].send(Uint8Array.of(2, 3));
  expect(await job).toBe(open);
  expect(search.start).toHaveBeenCalledOnce();
  expect(search.advance).toHaveBeenCalledWith(Uint8Array.of(0, 1, 2, 3, 4, 5, 6, 7));
  expect(search.finish).toHaveBeenCalledOnce();
  expect(search.free).not.toHaveBeenCalled();
  children.forEach((child, offset) => {
    expect(child.postMessage).toHaveBeenCalledWith({ plan: '{}', profile: '{}', conservative: true, offset, stride: 3 });
    expect(child.terminate).toHaveBeenCalledOnce();
  });
});

it.each([false, true])('reuses the same workers for sparse refinement, failure=%s', async fail => {
  const children = [child(), child(), child()];
  const times = Float64Array.of(.23, .73);
  search.advance.mockReturnValueOnce(times);
  let next = 0;
  const job = planGrip({ plan: '{}', profile: '{}', slices: 3 }, false, () => children[next++] as unknown as Worker);
  children.forEach(c => c.send(Uint8Array.of(1, 2)));
  await vi.waitFor(() => expect(children[0].postMessage).toHaveBeenLastCalledWith(times));
  children[2].send(new Uint8Array());
  children[1].send(fail ? null : Uint8Array.of(5, 6));
  children[0].send(Uint8Array.of(3, 4));
  expect(await job).toBe(open);
  expect(search.free).toHaveBeenCalledTimes(fail ? 1 : 0);
  expect(search.finish).toHaveBeenCalledTimes(fail ? 0 : 1);
  if (fail) expect(wasm.from_grip_candidate).toHaveBeenCalledWith('{}', '{}', false, undefined);
  else expect(search.advance).toHaveBeenLastCalledWith(Uint8Array.of(3, 4, 5, 6));
  children.forEach(c => expect(c.terminate).toHaveBeenCalledOnce());
});

it.each(['ok', 'worker', 'replay'])('reuses equipment workers for curve fits with ordered replay and serial recovery (%s)', async failure => {
  const children = [child(), child(), child()];
  const owner = {
    ...search,
    begin_curves: vi.fn(() => 'track input'),
    finish_curves: vi.fn(() => {
      if (failure === 'replay') throw new Error('stale curve result');
      return open;
    }),
  };
  search.start.mockReturnValueOnce(owner);
  let next = 0;
  const job = planGrip({ plan: '{}', profile: '{}', slices: 3 }, false, () => children[next++] as unknown as Worker);
  children.forEach(c => c.send(Uint8Array.of(0, 1)));
  await vi.waitFor(() => expect(children[2].postMessage).toHaveBeenLastCalledWith('track input'));
  children[1].send('second');
  children[2].send(failure === 'worker' ? null : 'third');
  children[0].send('first');
  expect(await job).toBe(open);
  expect(owner.begin_curves).toHaveBeenCalledOnce();
  if (failure === 'worker') expect(owner.finish_curves).not.toHaveBeenCalled();
  else expect(owner.finish_curves).toHaveBeenCalledWith(['first', 'second', 'third']);
  expect(owner.free).toHaveBeenCalledTimes(failure === 'worker' ? 1 : 0);
  expect(owner.finish).not.toHaveBeenCalled();
  expect(wasm.from_grip_candidate).toHaveBeenCalledTimes(failure === 'ok' ? 0 : 1);
  children.forEach(c => expect(c.terminate).toHaveBeenCalledOnce());
});

it.each(['ok', 'worker', 'stale'])('orders swivel hints before hand curves and discards invalid routes (%s)', async failure => {
  const children = [child(), child(), child()];
  const owner = {
    ...search,
    begin_curves: vi.fn(),
    begin_route: vi.fn(() => 'route input'),
    begin_routed_curves: vi.fn(() => {
      if (failure === 'stale') throw new Error('stale route');
      return 'tracks';
    }),
    finish_curves: vi.fn(() => open),
  };
  search.start.mockReturnValueOnce(owner);
  let next = 0;
  const job = planGrip({ plan: '{}', profile: '{}', slices: 3 }, false, () => children[next++] as unknown as Worker);
  children.forEach(c => c.send(Uint8Array.of(0, 1)));
  await vi.waitFor(() => expect(children[2].postMessage).toHaveBeenLastCalledWith({ route: 'route input' }));
  children[2].send('last');
  children[1].send(failure === 'worker' ? null : 'second');
  children[0].send('first');
  if (failure === 'ok') {
    await vi.waitFor(() => expect(children[2].postMessage).toHaveBeenLastCalledWith('tracks'));
    children.forEach(c => c.send('curve'));
  }
  expect(await job).toBe(open);
  expect(owner.begin_curves).not.toHaveBeenCalled();
  expect(owner.begin_route).toHaveBeenCalledOnce();
  if (failure === 'worker') expect(owner.begin_routed_curves).not.toHaveBeenCalled();
  else expect(owner.begin_routed_curves).toHaveBeenCalledWith(['first', 'second', 'last']);
  expect(owner.finish_curves).toHaveBeenCalledTimes(failure === 'ok' ? 1 : 0);
  expect(owner.free).toHaveBeenCalledTimes(failure === 'ok' ? 0 : 1);
  expect(wasm.from_grip_candidate).toHaveBeenCalledTimes(failure === 'ok' ? 0 : 1);
  children.forEach(c => expect(c.terminate).toHaveBeenCalledOnce());
});

it('releases all sample workers and solves the same grip locally when one fails', async () => {
  const children = [child(), child(), child()];
  let next = 0;
  const job = planGrip({ plan: '{}', profile: '{}', slices: 3 }, false, () => children[next++] as unknown as Worker);
  children[1].send(null);
  expect(await job).toBe(open);
  expect(search.free).toHaveBeenCalledOnce();
  expect(wasm.from_grip_candidate).toHaveBeenCalledWith('{}', '{}', false, undefined);
  children.forEach(child => expect(child.terminate).toHaveBeenCalledOnce());
});

it('waits for the second WASM instance before blocking the parent and delegates ranking to Rust', async () => {
  const c = child();
  const task = planInWorker(request, () => c as unknown as Worker, hardware);
  expect(c.postMessage).toHaveBeenCalledOnce();
  expect(wasm.from_grip_candidate).not.toHaveBeenCalled();
  c.send('ready');
  await Promise.resolve();
  const [{plan, profile}] = c.postMessage.mock.calls[0];
  expect(wasm.from_grip_candidate).toHaveBeenCalledWith(plan, profile, false);
  c.send({comparison: 'score', response: 'closed'});
  expect(await task).toBe('closed');
  expect(open.prefers_open_grip).toHaveBeenLastCalledWith('score');
  expect(open.free).toHaveBeenCalledOnce();
  expect(c.terminate).toHaveBeenCalledOnce();
});

it('releases a speculative worker immediately when the open path qualifies', async () => {
  const c = child();
  open.prefers_open_grip.mockReturnValueOnce(true);
  const task = planInWorker(request, () => c as unknown as Worker, hardware);
  c.send('ready');
  expect(JSON.parse(await task).prepared).toBe('open');
  expect(c.terminate).toHaveBeenCalledOnce();
  expect(open.free).toHaveBeenCalledOnce();
});

it('keeps the serial planner for unsupported profiles and disabled nested workers', async () => {
  const blocked = vi.fn(() => { throw new Error('disabled'); });
  wasm.compares_grips.mockReturnValueOnce(false);
  expect(JSON.parse(await planInWorker(request, blocked, hardware)).prepared).toBe('serial');
  expect(blocked).not.toHaveBeenCalled();
  expect(JSON.parse(await planInWorker(request, blocked, hardware)).prepared).toBe('serial');
  const c = child();
  const task = planInWorker(request, () => c as unknown as Worker, hardware);
  c.send(null);
  expect(JSON.parse(await task).prepared).toBe('serial');
  expect(wasm.from_grip_candidate).not.toHaveBeenCalled();
  expect(c.terminate).toHaveBeenCalledOnce();
  expect(serial.free).toHaveBeenCalledTimes(3);
});
