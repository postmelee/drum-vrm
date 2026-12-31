import { AnimationClip, Scene, Vector3 } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { bodyTracks, firstFrame } from './body-tracks.mjs';
import { actor, rolesFor } from './rim-actor.mjs';

const up = new Vector3(0, 1, 0);

// Export one continuous interval in real seconds. Keep only the people
// carrying this contact. Nothing in the take, score or recording is copied.
export async function exportCatch(event, people, acts, natural) {
  const scene = new Scene(),
    tracks = [],
    cast = [];
  const { lo, hi, guard, visitor, start, time, end, nx, nz, relays } = event;
  const centre = acts[guard](time).mark;
  const yaw = Math.PI / 2 - Math.atan2(nx, nz);
  const at = (id, t) => acts[id](lo + t);
  const holds = [event, ...relays.flatMap(r => (r.support?.pads ? [r.support] : []))];
  const cue = t => t - lo;
  const name = id => 'P' + String(id + 1).padStart(3, '0');
  scene.name = 'Rim';
  scene.userData = {
    recordingStart: lo,
    visitor: name(visitor),
    guard: name(guard),
    contact: cue(start),
    compression: cue(time),
    release: cue(end),
    relays: relays.map(r => ({
      from: name(r.from),
      to: name(r.to),
      row: r.depth,
      response: cue(r.time),
      ...(r.support?.pads
        ? {
            palm: r.support.side === 0 ? 'left' : 'right',
            touch: cue(r.support.start),
            release: cue(r.support.end),
          }
        : {}),
    })),
  };
  try {
    for (const [id, role] of rolesFor(event)) {
      const prefix = name(id) + '_';
      const p = people[id];
      const item = actor(p, role, acts[id], centre);
      cast.push(item);
      // Set the same dyes as the viewer. The armature will move independently
      // of the mesh transform, as in the full-room GLB.
      item.pose(lo, natural);
      const { mesh, bones, root } = item;
      const attr = mesh.geometry.attributes.color;
      for (let k = 0; k < attr.array.length; k++) attr.array[k] = Math.min(1, Math.max(0, attr.array[k]));
      const locked = holds
        .filter(h => h.guard === id || h.visitor === id)
        .map(h => ({ start: cue(h.start), end: cue(h.end) }));
      const part = bodyTracks(p, at, prefix, hi - lo, true, locked);
      root.rotation.set(0, yaw, 0);
      root.position.set(part.home.x - centre.x, 0, part.home.z - centre.z).applyAxisAngle(up, yaw);
      root.name = prefix + 'Rig';
      mesh.name = prefix + (role === 0 ? 'Visitor' : role === 1 ? 'Guard' : 'Row' + (role - 1));
      mesh.userData = {};
      for (const b of Object.values(bones)) b.name = prefix + b.name;
      firstFrame(bones, part.tracks, prefix);
      tracks.push(...part.tracks);
      scene.add(root, mesh);
    }
    scene.updateMatrixWorld(true);
    const clip = new AnimationClip('Catch', hi - lo, tracks);
    return await new GLTFExporter().parseAsync(scene, { animations: [clip], binary: true, trs: true });
  } finally {
    for (const item of cast) item.dispose();
  }
}
