import { at, before, ease, mix, sat, type TabPart } from './model';

type Balance = { time: number; side: number };
function transfer(points: Balance[], t: number) {
  const i = before(points, t, at);
  if (i < 0) return 0;
  const a = points[i],
    b = points[i + 1];
  return b ? mix(a.side, b.side, ease((t - a.time) / (b.time - a.time))) : a.side;
}

const pulse = (age: number, rise: number, release: number) => 1 - ease(age < 0 ? -age / rise : age / release);

// Plan an exchange of weight at musical landmarks. A rest returns the
// centre of mass between the feet. The hands can subdivide the pulse
// much faster than the legs can reasonably change support.
export function phrasing(part: TabPart, seed: number) {
  const bass = part.kind === 'bass';
  const steps: Balance[] = [];
  let side = Math.cos(seed) > 0 ? 1 : -1;
  let last = -Infinity,
    beat = -Infinity;
  const cues = part.frames.map((f, i) => {
    const prev = part.frames[i - 1];
    const gap = prev ? f.time - prev.end : Infinity;
    const entry = ease((gap - 0.13) / 0.57);
    const leap = prev ? f.position - prev.position : 0;
    const watch = Math.max(entry * 0.75, ease((Math.abs(leap) - 0.45) / 4.2));
    const on = 1 - ease(2.3 * Math.abs(f.beat - Math.round(f.beat)));
    const strong = on * (1 - ease(Math.abs(((f.beat + 1) % 2) - 1)));
    const spread = f.notes.length / part.strings;
    const length = ease((f.end - f.time) / 0.62);
    const mute = f.notes.some(n => n.palm);
    const attack =
      (f.pick ? 1 : 0.24) *
      (mute ? 0.75 : 1) *
      Math.min(1, 0.14 + 0.26 * on + 0.18 * strong + 0.15 * length + 0.34 * entry + 0.29 * spread);
    if (entry > 0.9 && (!prev || f.time - prev.end > 1.42)) {
      if (prev) steps.push({ time: prev.end + 0.56, side: 0 });
      steps.push({ time: f.time - 0.63, side: 0 });
    }
    if (
      f.time - last > 0.87 &&
      (entry > 0.6 || (f.beat - beat >= 2 && (strong > 0.8 || watch > 0.5 || f.beat - beat >= 3.5)))
    ) {
      if (Math.abs(leap) >= 4) side = Math.sign(leap) * -1;
      else side *= -1;
      steps.push({ time: f.time + 0.12, side: side * (0.39 + 0.27 * attack + 0.13 * watch + 0.14 * length) });
      beat = f.beat;
      last = f.time;
    }
    return {
      time: f.time,
      entry,
      watch,
      attack,
      strum: spread * (mute ? 0.36 : 1) * Math.sign(f.pick),
      reach: Math.tanh(-leap / 3),
    };
  });
  steps.push({ time: part.frames.at(-1)!.end + 0.84, side: 0 });
  return (t: number, beat: number, weight: number) => {
    let load = 0,
      impulse = 0,
      settle = 0,
      attention = 0,
      reach = 0,
      strum = 0,
      entry = 0;
    for (let j = before(cues, t + 0.76, at); j >= 0 && cues[j].time > t - 1.04; j--) {
      const c = cues[j];
      const age = t - c.time;
      const accent = c.attack;
      load += accent * pulse(age + 0.065, 0.43, 0.55);
      impulse += accent * pulse(age - 0.024, 0.16, 0.24);
      settle += accent * pulse(age - 0.171, 0.19, 0.31);
      strum += c.strum * pulse(age - 0.039, 0.145, 0.256);
      entry += c.entry * pulse(age - 0.062, 0.42, 0.55);
      attention += c.watch * pulse(age + 0.14, 0.48, 0.72);
      reach += c.reach * pulse(age + 0.015, 0.35, 0.49);
    }
    const phase = beat * 2 * Math.PI - 0.25 + seed * 0.23;
    const intensity = Math.tanh(load);
    const beatMotion = Math.cos(phase - 0.57) * (0.19 + 0.44 * intensity);
    const kick = Math.tanh(impulse) - 0.62 * Math.tanh(settle);
    const stress = Math.tanh(strum);
    const lean = Math.tanh(reach);
    const start = Math.tanh(entry);
    const attentionLevel = Math.tanh(attention);
    const breath = Math.sin(t * 1.94 + seed + 0.45 * Math.sin(t * 0.76 + seed));
    const balance = transfer(steps, t);
    const lag = transfer(steps, t - 0.092);
    const sway = balance * 0.045 + lean * 0.009 + 0.009 * Math.sin(phase / 12 + seed);
    const swayBack = lag * 0.043 + 0.009 * Math.sin((phase - 0.71) / 12 + seed);
    const drive = (bass ? 0.88 : 1) * (0.85 * intensity + 0.15 * weight);
    const bounce = 0.009 * beatMotion - 0.009 * kick - 0.005 * start - 0.003 * stress;
    const lower = bounce + 0.004 * breath - 0.005 * intensity * Math.sin(0.5 * phase + seed);
    const nod =
      0.035 * Math.cos(0.5 * phase - seed) +
      (0.032 + 0.055 * drive) * Math.cos(phase + 0.36) +
      0.097 * kick +
      0.054 * start;
    const glance = sat(
      0.27 +
        0.22 * Math.sin(beat * 0.38 + seed) +
        0.13 * Math.sin(beat * 0.157 - seed) +
        0.59 * attentionLevel +
        0.13 * weight,
    );
    return {
      sway,
      lower,
      drive,
      glance,
      nod,
      kick,
      stress,
      lean,
      start,
      breath,
      balance,
      // Strap and headstock lag behind the hips. Carry the shoulder
      // through wider strokes and give the neck room to recoil.
      boardX: swayBack + 0.005 * lean,
      boardY: 0.77 * lower + 0.005 * Math.sin(0.5 * phase + seed - 0.57) - 0.007 * stress,
      boardZ: 0.006 * breath + 0.004 * drive - 0.003 * lean,
      pitch: 0.048 * lag + 0.026 * lean - 0.025 * stress + 0.021 * start + 0.009 * beatMotion,
      yaw: 0.046 * lag + 0.018 * stress - 0.024 * lean,
      slant: 0.019 * breath - 0.014 * start,
    };
  };
}

export type Phrasing = ReturnType<ReturnType<typeof phrasing>>;
