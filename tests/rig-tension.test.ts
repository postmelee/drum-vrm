import { afterEach, describe, expect, it } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Matrix4, MeshBasicMaterial, SkinnedMesh, Vector3 } from 'three';
import type { Elbow } from '../src/rig-elbow-fold';
import type { LayerField } from '../src/rig-layers';
import { separateLocks, type Strand } from '../src/rig-locks';
import type { FabricVertex } from '../src/rig-skin';
import { ClothFrame, sameTension, sleeveTension } from '../src/rig-tension';

const cleanup: (() => void)[] = [];
afterEach(() => { for (const dispose of cleanup.splice(0)) dispose(); });

function drawn(points: number[][], faces: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
  geometry.setIndex(faces);
  const material = new MeshBasicMaterial();
  cleanup.push(() => { geometry.dispose(); material.dispose(); });
  return new SkinnedMesh(geometry, material);
}

function corner(index: number, upper = 1): FabricVertex {
  return { index, copies: [index], joints: [{ matrix: new Matrix4(), weight: 1, bone: 0 }],
    leftUpper: upper, rightUpper: 0, rightLower: 0, leftLower: 0, trunk: 1 - upper, torso: 1 - upper, clavicle: 0 };
}

// One loaded strip with a split corner, an appliqué and a separate
// copy of the cloth away from the hinge. The display can be rescaled.
function strip(scale = 1, gap = .006, pin = false) {
  const points = [
    [0, .22, 0], [.28, .22, 0], [0, .42, 0], [.28, .42, 0],
    [.075, .26, gap], [.095, .26, gap], [.08, .28, gap],
    [.2, .25, -.1], [.3, .24, -.1], [.3, .39, -.1], [0, .42, 0],
  ];
  const mesh = drawn(points, [0, 1, 2, 10, 1, 3, 4, 5, 6, 7, 8, 9]);
  const vertices = points.slice(0, 10).map((_, i) => corner(i, i >= 4 && i < 7 ? 0 : 1));
  vertices[2].copies.push(10);
  const rest = vertices.map(v => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, v.index));
  const samples = vertices.map((vertex, i) => ({ vertex, bind: rest[i], side: 0, distance: 0, start: 0, end: 0 }));
  const field: LayerField = {
    samples, indices: new Uint32Array(), weights: new Float64Array(), mass: new Float64Array(),
    shifts: new Float64Array(), spacing: 0, hinges: [],
    folds: pin ? [0, 1].map(i => ({ sample: samples[i], vertex: vertices[i], joints: [],
      free: i === 0 ? 0 : .5, limit: 1, strength: 1 })) : [],
  };
  const bend: Elbow = {
    axis: new Vector3(1, 0, 0), centre: new Vector3(), length: scale, size: 1,
    upper: vertices[0].joints[0], lower: vertices[1].joints[0],
    points: vertices.slice(0, 4).map(vertex => ({ vertex, weight: 0, shift: 0, radius: 0, mobility: 1,
      limit: 1, along: rest[vertex.index].x, side: 0, arc: 1 })),
  };
  const frame = new ClothFrame();
  const build = () => sleeveTension(mesh, field, [bend]);
  const surface = build()!;
  const world = new Matrix4().makeScale(scale, scale, scale);
  function solve(move: (p: Vector3, i: number) => void) {
    frame.solve(surface, (v, p) => {
      p.copy(rest[v.index]);
      move(p, v.index);
      p.applyMatrix4(world);
    }, () => world, (v, p) => p.copy(rest[v.index]));
    return surface.position.map(p => p.clone().multiplyScalar(1 / scale));
  }
  return { build, mesh, bend, field, rest, surface, solve, world };
}

describe('cloth strain in the current pose', () => {
  it('limits excess pull and compression without carrying a previous pose across a seek', () => {
    for (const scale of [.17, 1, 15]) {
      const { surface, solve, rest } = strip(scale);
      const stretch = (p: Vector3, i: number) => { if (i < 4) p.x *= 2; };
      const first = solve(stretch);
      expect(surface.edges).toHaveLength(5);
      expect(first[1].distanceTo(first[0])).toBeLessThan(.52);
      expect(first[1].x).toBeGreaterThan(.46);
      expect(surface.moving.every(p => p.vertex.index < 7)).toBe(true);
      const folded = solve((p, i) => { if (i < 4) p.x *= .10; });
      expect(folded[1].distanceTo(folded[0])).toBeGreaterThan(.035);
      const neutral = solve(() => {});
      for (let i = 0; i < 7; i++) expect(neutral[i].distanceTo(rest[i])).toBeLessThan(1e-10);
      expect(solve(stretch)).toEqual(first);
    }
  });

  it('translates a complete patch as one unit and follows the current backing normal', () => {
    for (const scale of [.25, 2]) {
      const { surface, solve, rest } = strip(scale);
      expect(surface.badges).toHaveLength(1);
      const posed = solve((p, i) => {
        if (i >= 4) p.z -= .008;
        p.applyAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
      });
      for (const i of [4, 5, 6]) {
        expect(posed[i].x).toBeCloseTo(.003, 7);
        expect(posed[i].distanceTo(posed[4])).toBeCloseTo(rest[i].distanceTo(rest[4]), 7);
      }
      const far = solve((p, i) => { if (i >= 4) p.z = -.10; });
      expect(far[4].z).toBeCloseTo(-.082, 7);
      const flat = solve((p, i) => { if (i < 4) p.set(0, 0, 0); });
      expect(flat[4].z).toBeCloseTo(.006, 7);
    }
  });

  it('does not infer a free patch from a stitched detail or a masked triangle', () => {
    expect(strip(1, 0).surface.badges).toHaveLength(0);
    const { surface, mesh, bend, build, field } = strip();
    expect(sameTension(surface, build())).toBe(true);
    mesh.geometry.setDrawRange(0, 6);
    expect(build()!.badges).toHaveLength(0);
    expect(sameTension(surface, build())).toBe(false);
    expect(sleeveTension(mesh, field, [])).toBeUndefined();
    bend.points.forEach(v => { v.arc = 0; });
    expect(build()).toBeUndefined();
  });

  it('measures rest lengths in the elbow bind frame even for a rotated and scaled draw', () => {
    const { build, mesh, bend, surface } = strip();
    mesh.bindMatrix.makeRotationZ(.7).scale(new Vector3(3, 3, 3)).setPosition(1, 2, 3);
    bend.size *= 3;
    const transformed = build()!;
    expect(transformed.edges).toHaveLength(surface.edges.length);
    surface.edges.forEach((e, i) => {
      expect(transformed.edges[i].rest).toBeCloseTo(e.rest, 10);
      expect(transformed.edges[i].minimum).toBeCloseTo(e.minimum, 10);
    });
    expect(transformed.badges[0].spacing).toBeCloseTo(surface.badges[0].spacing, 10);
    expect(transformed.badges[0].base).toEqual(surface.badges[0].base);
  });

  it('carries a detached stitch with its sleeve anchor without pulling on loose trim', () => {
    const { field, build, surface, rest, world } = strip(1, .006, true);
    const sample = field.samples[7];
    field.folds.push({ ...field.folds[0], sample, vertex: sample.vertex });
    const stitched = build()!;
    expect(sameTension(surface, stitched)).toBe(false);
    expect(stitched.moving.filter(p => p.vertex.index >= 7).map(p => p.vertex.index)).toEqual([7]);
    const frame = new ClothFrame();
    frame.solve(stitched, (v, p) => { p.copy(rest[v.index]); }, () => world.makeTranslation(0, 0, .02),
      (v, p) => { p.copy(rest[v.index]); });
    expect(stitched.position[7].z).toBeCloseTo(rest[7].z + .02, 7);
    expect(stitched.edges.every(e => e.a < 7 && e.b < 7)).toBe(true);
  });

  it('keeps the buckle on its anchor and shares only part of that movement with the next row', () => {
    const { solve, surface } = strip(1, .006, true);
    const result = solve((p, i) => { if (i < 4) p.z += .013; });
    expect(result[0].z).toBeCloseTo(0);
    expect(result[1].z).toBeGreaterThan(0);
    expect(result[1].z).toBeLessThan(.013);
    expect(surface.anchors[1]).toBeUndefined();
  });
});

function locks(outerDepth = -.45) {
  const points = [
    [-.2, -.12, -.50], [.2, -.12, -.50], [0, .12, -.10],
    [-.18, .08, outerDepth], [.18, .08, outerDepth], [0, -.16, outerDepth],
    [.40, .08, -.45], [.65, .08, -.45], [.55, -.16, -.45],
  ];
  const mesh = drawn(points, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const tips: Strand[] = points.map(([x, y, z], i) =>
    ({ bind: new Vector3(x, y, z), vertex: corner(i), rear: 1, flank: 0 }));
  const apply = () => separateLocks(mesh, tips, [0, 0, 0, 1, 1, 1, 2, 2, 2]);
  return { mesh, tips, apply };
}

describe('rear locks in the head frame', () => {
  it('opens only a measured crossing and leaves a separate cover lock alone', () => {
    const { apply, tips } = locks();
    const rest = tips.map(v => v.bind.clone());
    apply();
    const z = tips.map(v => v.bind.z + (v.spacing?.z ?? 0));
    expect(Math.min(...z.slice(0, 3))).toBeGreaterThan(Math.max(...z.slice(3, 6)));
    expect(tips.every(v => !v.spacing || v.spacing.length() <= .100001)).toBe(true);
    expect(tips.slice(6).every(p => !p.spacing)).toBe(true);
    expect(tips.map(p => p.bind)).toEqual(rest);
  });

  it('treats an undrawn or already separated sheet as clear', () => {
    const clear = locks(-.61);
    clear.apply();
    expect(clear.tips.every(p => !p.spacing)).toBe(true);
    const masked = locks();
    masked.mesh.geometry.setDrawRange(0, 3);
    masked.apply();
    expect(masked.tips.every(p => !p.spacing)).toBe(true);
  });

  it('keeps the root at the nape stationary when the outer lock crosses the rear panel', () => {
    const { tips } = locks();
    for (const z of [-.21, -.34]) {
      tips.push({ bind: new Vector3(0, .02, z), vertex: corner(tips.length), rear: 0, flank: 0 });
    }
    const mesh = drawn(tips.map(p => p.bind.toArray()), [0, 1, 2, 3, 4, 5, 6, 7, 8, 2, 9, 10]);
    separateLocks(mesh, tips, [0, 0, 0, 1, 1, 1, 2, 2, 2, 0, 0]);
    expect(tips[9].spacing).toBeUndefined();
    expect(tips[10].spacing!.z).toBeGreaterThan(0);
    expect(tips[10].spacing!.z).toBeLessThan(tips[0].spacing!.z);
    expect(tips[3].spacing!.z).toBeLessThan(0);
  });

  it('tucks both free rims inside the stationary lock while opening the split', () => {
    const { tips } = locks();
    tips[5].bind.z = -.15;
    tips.slice(3, 6).forEach(p => { p.flank = 1; });
    for (const x of [-.66, .66]) {
      tips.push({ bind: new Vector3(x, .1, -.25), vertex: corner(tips.length), rear: .7, flank: .7 });
    }
    const mesh = drawn(tips.map(p => p.bind.toArray()), [0, 1, 2, 3, 4, 5, 6, 7, 8, 3, 9, 5, 5, 10, 4]);
    separateLocks(mesh, tips, [0, 0, 0, 1, 1, 1, 2, 2, 2, 1, 1]);
    expect(tips[9].spacing!.x).toBeGreaterThan(0);
    expect(tips[9].spacing!.x).toBeLessThan(.001);
    expect(tips[10].spacing!.x).toBeCloseTo(-tips[9].spacing!.x, 10);
    expect(tips[3].spacing!.x).toBeLessThan(0);
    expect(tips[4].spacing!.x).toBeGreaterThan(0);
    expect(tips.slice(6, 9).every(p => !p.spacing)).toBe(true);
  });

  it('separates an overlapping flank from an inner fan without dragging the crown', () => {
    const { tips, apply } = locks();
    tips[5].bind.z = -.15;
    tips.slice(3, 6).forEach(p => { p.flank = 1; });
    apply();
    expect(tips[1].spacing?.x).toBeLessThan(0);
    expect(tips[4].spacing?.x).toBeGreaterThan(0);
    expect(tips[2].spacing).toBeUndefined();
  });
});
