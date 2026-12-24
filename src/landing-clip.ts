import { sameKitLayout } from './kit-calibration';
import type { DrumScene } from './scene';
import { songAtOutput } from './studio-time';
import { StudioTransport } from './studio-transport';
import { RIG_POSE_FLOATS, SAMPLE_RATE, outputDuration, type PerformancePlan, type RigProfile } from './types';

export interface LandingPerformance {
  transport: StudioTransport;
  draw(): void;
  dispose(): void;
}

interface Clip {
  version: number;
  fps: number;
  samples: number;
  plan: PerformancePlan;
  profile: RigProfile;
}

export function poseTrack(poses: Float32Array, fps: number, duration: number) {
  const frames = Math.ceil(fps * duration);
  if (fps !== 60 || frames <= 0 || poses.length !== frames * RIG_POSE_FLOATS || !poses.every(Number.isFinite)) {
    throw Error('Invalid Studio Groove motion');
  }
  return (seconds: number) => {
    const frame = Math.min(frames - 1, Math.max(0, Math.round(seconds * fps)));
    const start = frame * RIG_POSE_FLOATS;
    return { pose: poses.subarray(start, start + RIG_POSE_FLOATS), time: songAtOutput(frame / fps) };
  };
}

export async function loadLandingClip() {
  const signal = AbortSignal.timeout(5000);
  async function asset(name: string) {
    const response = await fetch(import.meta.env.BASE_URL + 'landing-static/' + name, { signal });
    if (!response.ok) throw Error('Studio Groove asset unavailable');
    return response;
  }
  const [clip, motion, audio] = await Promise.all([
    asset('clip.json').then(res => res.json() as Promise<Clip>),
    asset('motion.f32').then(res => res.arrayBuffer()),
    asset('drums.flac').then(res => res.arrayBuffer())
      .then(bytes => new OfflineAudioContext(2, 1, SAMPLE_RATE).decodeAudioData(bytes)),
  ]);
  if (clip.version !== 1 || audio.numberOfChannels !== 2 || audio.length !== clip.samples
      || audio.length !== Math.round(outputDuration(clip.plan) * SAMPLE_RATE)) throw Error('Invalid Studio Groove audio');
  const sample = poseTrack(new Float32Array(motion), clip.fps, audio.duration);
  return (scene: DrumScene): LandingPerformance | null => {
    if (JSON.stringify(clip.profile) !== JSON.stringify(scene.getRigProfile())
        || !sameKitLayout(clip.plan.kit, scene.getKitLayout())) return null;
    scene.setPlan(clip.plan);
    const transport = new StudioTransport(audio);
    let last = NaN;
    return {
      transport,
      draw() {
        const { pose, time } = sample(transport.currentTime);
        if (last === time) return;
        scene.applyPose(pose, time);
        last = time;
      },
      dispose() {
        transport.dispose();
        scene.clearPlan();
      },
    };
  };
}
