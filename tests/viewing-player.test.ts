import { expect, it } from 'vitest';
import { scrubFraction } from '../src/viewing-player';
import { playerView } from '../src/scene';
import { validateProjectView } from '../src/project';

it('maps the player track independently of the wider MIDI overview', () => {
  expect(scrubFraction(75,75,240)).toBe(0);
  expect(scrubFraction(195,75,240)).toBe(.5);
  expect(scrubFraction(-8,75,240)).toBe(0);
  expect(scrubFraction(391,75,240)).toBe(1);
  expect(scrubFraction(12,12,0)).toBe(0);
});

it('keeps the shoulder composition on the visible stage layer through a project round trip', () => {
  const view = playerView([0,1.46,.14]);
  expect(view.view).toBe('stage');
  expect(view.position[0]).toBeCloseTo(.48);
  expect(view.position[1]).toBeCloseTo(1.745);
  expect(view.position[2]).toBeCloseTo(-.125);
  expect(view.target).toEqual([.105,.94,.66]);
  expect(view.fov).toBe(66);
  expect(validateProjectView(view)).toEqual(view);
  const old = {view:'player',position:[0,1.55,-.3],target:[0,.9,.7],near:.025,fov:65};
  expect(validateProjectView(old)).toEqual(old);
});

it('follows the rig head anchor with a bounded vertical adjustment', () => {
  const small = playerView([.05,1,.2]), tall = playerView([.05,2,.2]);
  expect(tall.position[1] - small.position[1]).toBeCloseTo(.19);
  expect(small.position[0]).toBeCloseTo(.43);
  expect(tall.position[2]).toBeCloseTo(-.065);
});
