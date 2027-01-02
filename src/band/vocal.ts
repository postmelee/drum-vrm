import * as T from 'three';
import { PlayerRig, enableShadows } from './human';
import { beatAt, before, at, mix, ease, sat, type Show } from './model';
import { basis, v, type V } from './space';

function rod(a: V, b: V, r: number, color: number) {
  const mesh = new T.Mesh(
    new T.CylinderGeometry(r, r, a.distanceTo(b), 16),
    new T.MeshStandardMaterial({ color, metalness: 0.64, roughness: 0.34 }),
  );
  mesh.position.copy(a).lerp(b, 0.5);
  mesh.quaternion.setFromUnitVectors(v(0, 1, 0), b.clone().sub(a).normalize());
  return mesh;
}
export function microphone(rig: PlayerRig, base: V, grip: V, ball: V, boom: boolean) {
  const stand = new T.Group();
  stand.name = 'Vocal microphone';
  const joint = boom ? v(base.x, grip.y - 0.102, base.z) : grip;
  const sleeve = Math.min(joint.y * 0.81, 0.86);
  const dir = ball.clone().sub(grip).normalize();
  const collar = (d: number) => ball.clone().addScaledVector(dir, -d);
  stand.add(
    rod(base, v(base.x, sleeve, base.z), 0.011, 0x353435),
    rod(v(base.x, sleeve - 0.02, base.z), joint, 0.006, 0x999998),
    rod(v(base.x, sleeve - 0.04, base.z), v(base.x, sleeve + 0.006, base.z), 0.018, 0x15151a),
    rod(collar(0.18), ball, 0.018, 0x151517),
  );
  if (boom) {
    const arm = joint.clone().sub(grip).normalize();
    const back = (d: number) => joint.clone().addScaledVector(arm, d);
    stand.add(
      rod(grip, back(0.16), 0.007, 0x272832),
      rod(back(0.075), back(0.17), 0.018, 0x171719),
      rod(back(-0.027), back(0.027), 0.026, 0x414144),
      rod(collar(0.111), collar(0.141), 0.022, 0x15151a),
    );
  }
  for (let i = 0; i < 3; i++)
    stand.add(
      rod(
        v(base.x, 0.14, base.z),
        base.clone().add(v(0.24 * Math.sin(2.094 * i), 0, 0.24 * Math.cos(2.094 * i))),
        0.009,
        0x282626,
      ),
    );
  const weave = document.createElement('canvas');
  weave.width = weave.height = 64;
  const ctx = weave.getContext('2d')!;
  ctx.fillStyle = '#202021';
  ctx.fillRect(0, 0, 64, 64);
  for (const k of [-1, 1]) {
    ctx.beginPath();
    ctx.strokeStyle = k === 1 ? '#aeafb0' : '#88898b';
    ctx.lineWidth = 7;
    for (let j = -64; j <= 128; j += 24) {
      ctx.moveTo(0, j);
      ctx.lineTo(64, j + 64 * k);
    }
    ctx.stroke();
  }
  const cloth = new T.CanvasTexture(weave);
  cloth.wrapS = cloth.wrapT = T.RepeatWrapping;
  cloth.repeat.set(32, 16);
  const grill = new T.Mesh(
    new T.SphereGeometry(0.029, 36, 24),
    new T.MeshStandardMaterial({
      color: 0xc4c4be,
      map: cloth,
      bumpMap: cloth,
      bumpScale: 0.00045,
      metalness: 0.54,
      roughness: 0.41,
    }),
  );
  const band = new T.Mesh(
    new T.TorusGeometry(0.029, 0.0019, 8, 36),
    new T.MeshStandardMaterial({ color: 0x595e60, roughness: 0.33, metalness: 0.7 }),
  );
  band.quaternion.setFromUnitVectors(v(0, 0, 1), dir);
  band.position.copy(ball);
  stand.add(
    band,
    rod(collar(0.023), collar(0.041), 0.021, 0x18181d),
    rod(collar(0.04), collar(0.043), 0.019, 0x967453),
    rod(collar(0.116), collar(0.145), 0.021, 0x1c1c1f),
    rod(collar(0.177), collar(0.201), 0.012, 0x737879),
  );
  grill.name = 'Microphone grille';
  grill.position.copy(ball);
  stand.add(grill);
  const lead = new T.CatmullRomCurve3([
    collar(0.201),
    collar(0.253).add(v(0, -0.07, 0.012)),
    joint.clone().add(v(0.026, -0.103, 0.018)),
    v(base.x + 0.014, sleeve * 0.58, base.z + 0.015),
    base.clone().add(v(0.026, 0.052, 0.031)),
    base.clone().add(v(0.009, -0.013, 0.118)),
    v(base.x - 0.39, 0.005, base.z + 0.166),
    v(base.x - 1.12, 0.005, base.z + 0.103),
    v(base.x - 2.72, 0.005, base.z + 0.234),
  ]);
  stand.add(
    new T.Mesh(
      new T.TubeGeometry(lead, 96, 0.0036, 6, false),
      new T.MeshStandardMaterial({ color: 0x171516 }),
    ),
  );
  rig.root.add(stand);
  enableShadows(stand);
  return grill;
}

export function singer(scene: T.Scene, rig: PlayerRig, show: Show) {
  const y = rig.local(rig.head).y - rig.v0 - 0.084;
  const base = v(-0.046, 0.018, 0.35),
    grip = v(-0.035, y - 0.046, 0.328);
  const ball = v(0, y, 0.208);
  microphone(rig, base, grip, ball, false);
  // Gestures follow phrases. A long pause or a sustained line changes the
  // gesture without making every repetition a metronomic arm raise.
  const phrases: { time: number; end: number; high: number }[] = [];
  for (const n of show.voice) {
    const p = phrases.at(-1);
    if (!p || n.time - p.end > 0.48 || n.time - p.time > 5.5)
      phrases.push({ time: n.time, end: n.end, high: n.pitch });
    else {
      p.end = Math.max(p.end, n.end);
      p.high = Math.max(p.high, n.pitch);
    }
  }
  const peak = Math.max(...phrases.map(p => p.high)),
    low = Math.min(...phrases.map(p => p.high));
  scene.add(rig.root);
  function update(t: number, energy: number, accent: number) {
    const beat = beatAt(show, t);
    const i = before(show.voice, t, at);
    const a = show.voice[Math.max(0, i)],
      b = show.voice[Math.min(show.voice.length - 1, i + 1)];
    const voiced = i >= 0 ? ease((t - a.time + 0.028) / 0.065) * ease((a.end + 0.045 - t) / 0.08) : 0;
    const sing = voiced * sat(0.48 + (a.pitch - 50) * 0.019 + 0.16 * Math.cos(24 * (t - a.time)));
    const active =
      1 - ease(Math.min(Math.max(0, a.time - t, t - a.end), Math.max(0, b.time - t, t - b.end)) / 0.68);
    const lean = mix(0.38 + 0.25 * Math.sin(beat * 0.55), -0.16, active);
    const { phase } = rig.begin(t, beat, energy, accent, lean, sing, active);
    const sway = Math.sin(phase * 0.125 + rig.seed);
    rig.solve(
      rig.arms.right,
      grip.clone().add(v(-0.064, -0.01, -0.012)),
      v(-0.84, -1, 0),
      basis(v(-1, -0.1, 0.03), v(0, 1, 0.06)),
    );
    for (let j = 0; j <= 4; j++) {
      rig.digit(
        'right',
        j,
        grip.clone().add(v(0.009, 0.032 - j * 0.014, j === 0 ? -0.013 : 0.008)),
        v(0.44, -0.15, j === 0 ? -1 : 1),
      );
    }
    const arm = rig.arms.left;
    const root = rig.local(arm.a);
    const line = Math.max(0, before(phrases, t + 0.12, at)),
      phrase = phrases[line];
    const strength = (phrase.high - low) / Math.max(1, peak - low);
    const u = sat((t - phrase.time + 0.12) / (phrase.end - phrase.time + 0.12));
    const arch = Math.sin(u * Math.PI) ** 2;
    const gesture = arch * active * (0.58 + 0.34 * strength + 0.13 * energy);
    const reach = [
      v(0.48, 0.12, 0.99),
      v(0.07, -0.46, 0.37),
      v(0.87, 0.27, 0.62),
      v(0.15, -0.72, 0.34),
      v(-0.3, 0.04, 0.58),
    ][line % 5];
    const extent = rig.armLength * (0.91 + (0.052 - ([1, 3, 4].includes(line % 5) ? 0.29 : 0.03)) * gesture);
    const swing = v(0.22 + 0.13 * sway, -1, 0.18 + 0.08 * Math.cos(phase * 0.5))
      .lerp(reach, gesture)
      .normalize()
      .multiplyScalar(extent);
    const wrist = swing.clone().add(v(0.08, -0.09 * gesture, 0.11));
    rig.solve(arm, root.add(swing), v(0.48, -0.7, -0.78), basis(wrist, v(0.06, 0.5 * gesture, 1 - gesture)));
    for (let j = 0; j <= 4; j++) {
      const k = rig.local(rig.fingers.left[j].limb.a);
      const spread = (2 - j) * 0.004 * gesture;
      rig.digit(
        'left',
        j,
        k.addScaledVector(wrist, 0.096 + 0.023 * gesture).add(v(-0.024 + 0.017 * gesture, spread, 0.004)),
        v(1, -0.27, 0.2),
      );
    }
    rig.finish();
  }
  return {
    rig,
    update,
    active: (t: number) => {
      const i = before(show.voice, t, at);
      return i >= 0 && show.voice[i].end > t;
    },
  };
}
