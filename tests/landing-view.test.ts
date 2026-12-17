import { expect, it } from 'vitest';
import { defaultCamera, desktopCenterY, desktopFit } from '../src/landing-view';
import { opacityAt } from '../src/landing-mask';

it('keeps the original mobile view and frames the kit from the other side on desktop', () => {
  expect(defaultCamera(false)).toEqual({
    view: 'stage', position: [-1.35, 3.30, 3.91], target: [0, .76, .43], fov: 35, near: .05,
  });
  expect(defaultCamera(true).position[0]).toBeGreaterThan(0);
});

it('keeps the lowered center and makes room for the controls on short screens', () => {
  expect(desktopCenterY).toBe(.53);
  expect(desktopFit(800 / 862, 862)).toBeCloseTo(800 / 862 / 1.44);
  for (const height of [700, 768, 806, 862, 1080]) {
    const zoom = desktopFit(1212 / height, height);
    expect(zoom).toBeGreaterThan(1.08 * Math.min(1212 / height / 1.58, (.47 - 80 / height) / .49));
    expect((1 - desktopCenterY - .49 * zoom) * height).toBeGreaterThan(35);
    const bottom = desktopCenterY + .43 * zoom;
    expect((1 - bottom) * height).toBeGreaterThan(79);
  }
});

it('fades near long lines and reveals the same column beside shorter content', () => {
  const lines = [{ top: 300, bottom: 320, right: 600 }, { top: 600, bottom: 620, right: 360 }];
  const at = (x: number, y: number) => opacityAt(x, y, 1212, lines);
  expect(at(595, 310)).toBeLessThan(.06);
  expect(at(595, 610)).toBeGreaterThan(.9);
  expect(at(800, 310)).toBe(1);
  for (let x = 580; x < 810; x++) {
    expect(at(x + 1, 310) - at(x, 310)).toBeGreaterThanOrEqual(0);
    expect(at(x + 1, 310) - at(x, 310)).toBeLessThan(.01);
  }
});
