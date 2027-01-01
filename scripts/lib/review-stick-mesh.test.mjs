import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Triangle, Vector3 } from 'three';
import { crossesFace, sticksIntersect } from './review-stick-mesh.mjs';

test('accept only edges that pass through a face with space on both sides', () => {
  const v = (...p) => new Vector3(...p);
  const face = new Triangle(v(0, 0, 0), v(.1, 0, 0), v(0, .1, 0));
  for (const t of [face, new Triangle(face.c, face.b, face.a)]) {
    const cuts = (x, y, z) => crossesFace(v(x, y, z), v(x, y, -.05), t);
    assert(cuts(.03, .04, .001));
    assert(!cuts(.03, .04, -.01));
    assert(!cuts(.03, .04, .5e-6));
    assert(!cuts(.03, .04, 0));
    assert(!cuts(.03, .07, .1));
    assert(!cuts(.03, .08, .1));
    assert(!cuts(.03, .07 - .5e-6, .1));
    assert(!crossesFace(face.a, face.b, t));
  }
  assert(!crossesFace(v(0, 0, 1), v(0, 0, -1), new Triangle()));
});

test('a stick witness uses both edge directions and all parent transforms', () => {
  const root = new Group();
  function stick(name, points) {
    const g = new BufferGeometry().setIndex([0, 1, 2]);
    g.setAttribute('position', new Float32BufferAttribute(points, 3));
    const mesh = new Mesh(g);
    mesh.name = name;
    mesh.userData.rigTool = true;
    return mesh;
  }
  const a = stick('leftStick', [0, 0, 0, .1, 0, 0, 0, .1, 0]);
  const b = stick('rightStick', [.03, .03, -.02, .03, .03, .02, .02, .03, .02]);
  const grip = new Group();
  root.add(a, grip);
  grip.add(b);
  root.rotation.set(.2, -.1, .4);
  assert(sticksIntersect(root));
  [a.name, b.name] = [b.name, a.name];
  assert(sticksIntersect(root));
  grip.position.x = .1;
  assert(!sticksIntersect(root));
  grip.remove(b);
  assert.throws(() => sticksIntersect(root), /Missing stick/);
});
