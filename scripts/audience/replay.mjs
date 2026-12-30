import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { contactCamera, contactFrame } from '../../src/band/crowd/contact-camera.ts';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { listeners } from '../../src/band/crowd/people.ts';
import { framingZoom, replaySeconds, replayOffset, selectImpacts } from '../../src/band/crowd/replay-plan.ts';
import { floorY } from '../../src/band/crowd/room.ts';
import { loadFloor } from './load-floor.mjs';
import { makeRig, applyPose } from './rig.mjs';

import { planVisits } from './visit-samples.mjs';

function pairStudy(options, fps, duration, cues, paths) {
  const people = listeners();
  const plan = contactCamera(cues, paths, people.length);
  const pairs = selectImpacts(options.replay, plan.events, duration);
  const acts = choreograph(people, cues, paths),
    rig = makeRig();
  const camera = new PerspectiveCamera(45, 16 / 9, 0.025, 60);
  const matrix = new Matrix4(),
    size = new Vector3(),
    point = new Vector3();
  const metadata = pairs.map(pair => {
    const { a, b, time, hit, speed } = pair;
    const heads = [[], []],
      masks = [[], []],
      limits = [];
    const ids = [a, b];
    for (let k = 0; k < fps * replaySeconds; k++) {
      const t = time + replayOffset(k, fps);
      const { eye, aim, fov } = contactFrame(plan, t);
      camera.position.copy(eye);
      camera.lookAt(aim);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      let limit = 1;
      for (const [side, id] of ids.entries()) {
        const { mark, pose } = acts[id](t);
        const scale = people[id].scale;
        applyPose(rig, pose);
        matrix.makeRotationY(mark.yaw).scale(size.setScalar(scale)).setPosition(mark.x, floorY, mark.z);
        masks[side].push((pose.feet[0][1] < 0.001 ? 1 : 0) | (pose.feet[1][1] < 0.001 ? 2 : 0));
        for (const key of ['Head', 'LeftFoot', 'RightFoot']) {
          point.setFromMatrixPosition(rig.bones[key].matrixWorld).applyMatrix4(matrix);
          if (key === 'Head') {
            point.y += 0.315 * scale;
            heads[side].push(point.toArray());
          } else point.y -= 0.095 * scale;
          point.project(camera);
          // The concert half of the 1920 x 1080 reference layout crops
          // 958 x 776 from a full-width camera. Reserve an inner margin.
          limit = Math.min(limit, 0.6 / Math.abs(point.x), 0.86 / Math.abs(point.y));
        }
      }
      limits.push(limit);
    }
    const other = ids.map(id =>
      cues.impacts[id]
        .filter(h => !ids.includes(h.other) && h.time > time && h.time < time + 1.2)
        .map(h => h.time - time),
    );
    return {
      a,
      b,
      time,
      speed,
      x: hit.x,
      z: hit.z,
      around: [],
      heads,
      masks,
      other,
      zoom: framingZoom(limits, fps),
    };
  });
  return {
    duration: replaySeconds * pairs.length,
    report: {
      rate: 1 / 3,
      subjects: metadata.map(({ a, b, time, zoom, other }) => ({ a, b, time, minZoom: Math.min(...zoom), other })),
    },
    metadata,
    entry: 'replay-canvas.mjs',
  };
}

export function planReplay(name, options, fps) {
  if (
    options.view != null ||
    options.cuts != null ||
    options.duration != null ||
    Number(options.start) !== 0 ||
    options['audit-only'] ||
    options['motion-blur']
  )
    throw Error('Render --replay or --visits separately from camera, trim, audit and motion blur options.');
  const lang = options['replay-lang'] ?? 'ko';
  if (!['en', 'ko'].includes(lang)) throw Error('Use en or ko for --replay-lang.');
  const { duration, cues, paths } = loadFloor(name);
  const study =
    options.visits != null
      ? planVisits(options.visits, fps, duration, cues, paths)
      : pairStudy(options, fps, duration, cues, paths);
  return {
    frames: study.frames,
    duration: study.duration,
    report: { lang, ...study.report },
    async install(page) {
      const result = await build({
        configFile: false,
        publicDir: false,
        build: {
          write: false,
          target: 'es2022',
          lib: {
            entry: fileURLToPath(new URL(study.entry, import.meta.url)),
            formats: ['iife'],
            name: 'PitReplay',
          },
        },
      });
      const code = [result]
        .flat()
        .flatMap(r => r.output)
        .find(o => o.isEntry).code;
      await page.addScriptTag({ content: code });
      await page.evaluate(data => window.PitReplay.install(data), {
        enc: Buffer.from(paths.buffer, paths.byteOffset, paths.byteLength).toString('base64'),
        metadata: study.metadata,
        lang,
        fps,
        height: Number(options.height),
      });
    },
  };
}
