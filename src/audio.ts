import { WORKER_MESSAGES } from './worker-messages';
import { CYMBAL_CHOKE_SECONDS, isCymbalChoke, outputAtSong } from './studio-time';
export { StudioTransport as DrumAudio } from './studio-transport';
import { outputDuration, SAMPLE_RATE, type Hit, type Instrument, type PerformancePlan } from './types';

export interface SynthPcm {
  channels: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];
  sampleRate: number;
  duration: number;
}

/** Audio and video share output time zero; the MIDI itself keeps its original time. */
export const hitSampleIndex = (songTime: number, sampleRate = SAMPLE_RATE): number =>
  Math.round(outputAtSong(songTime) * sampleRate);

const voices: Record<Instrument, { seconds: number; pan: number; gain: number; frequency: number }> = {
  kick: { seconds: 0.45, pan: 0, gain: 0.85, frequency: 52 },
  snare: { seconds: 0.24, pan: -0.1, gain: 0.56, frequency: 180 },
  hihat: { seconds: 0.085, pan: -0.5, gain: 0.23, frequency: 6200 },
  openHat: { seconds: 0.5, pan: -0.5, gain: 0.27, frequency: 6200 },
  pedalHat: { seconds: 0.13, pan: -0.5, gain: 0.22, frequency: 4600 },
  tomHigh: { seconds: 0.36, pan: -0.3, gain: 0.65, frequency: 205 },
  tomMid: { seconds: 0.42, pan: 0.2, gain: 0.65, frequency: 160 },
  tomLow: { seconds: 0.5, pan: 0.55, gain: 0.65, frequency: 115 },
  crash: { seconds: 1.2, pan: -0.65, gain: 0.32, frequency: 3400 },
  ride: { seconds: 0.75, pan: 0.65, gain: 0.26, frequency: 4200 },
};

// A fixed integer PRNG per source event avoids random state depending on playback/seek order.
function noiseFor(hit: Hit): () => number {
  let state = ((hit.id + 1) * 2654435761 ^ (hit.note << 12) ^ (hit.track << 4)) >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2147483648 - 1;
  };
}

// A choke damps the ringing plate too, including earlier strikes on that
// piece. Walk the sorted plan backward so even a dense roll is linear.
function cymbalStops(hits: readonly Hit[], sampleRate: number) {
  const stopByPiece = new Map<string, number>();
  const stops = new Map<Hit, number>();
  for (let end = hits.length; end > 0;) {
    let start = end - 1;
    while (start > 0 && hits[start - 1].time === hits[end - 1].time) start--;
    // Register the entire chord first. Same-tick event order cannot change damping.
    for (let i = start; i < end; i++) {
      const hit = hits[i];
      if (isCymbalChoke(hit.articulation)) {
        stopByPiece.set(hit.pieceId ?? hit.instrument, hitSampleIndex(hit.time + CYMBAL_CHOKE_SECONDS, sampleRate));
      }
    }
    for (let i = start; i < end; i++) {
      const hit = hits[i];
      const stop = stopByPiece.get(hit.pieceId ?? hit.instrument);
      if (stop !== undefined) stops.set(hit, stop);
    }
    end = start;
  }
  return stops;
}

/** Original procedural drum synthesis. No samples, soundfonts, or downloaded assets. */
export function synthesizePcm(plan: PerformancePlan, sampleRate = SAMPLE_RATE): SynthPcm {
  if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000) {
    throw new Error(WORKER_MESSAGES.audioSampleRate);
  }
  const duration = outputDuration(plan);
  const length = Math.round(duration * sampleRate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const stops = cymbalStops(plan.hits, sampleRate);
  const hatClosures = [...plan.hits.filter(hit=>hit.instrument==='hihat'||hit.instrument==='pedalHat').map(hit=>hit.time),...(plan.controls??[]).map(control=>control.timeUs/1e6)].sort((a,b)=>a-b);
  for (const hit of plan.hits) {
    if (!Number.isFinite(hit.time) || hit.time < 0 || hit.velocity <= 0) continue;
    const voice = voices[hit.instrument];
    if (!voice) continue;
    const start = hitSampleIndex(hit.time, sampleRate);
    const decaySeconds = hit.instrument === 'openHat' && hit.articulation === 'halfOpen' ? 0.24 : voice.seconds;
    let count = Math.min(Math.ceil(decaySeconds * sampleRate), (stops.get(hit) ?? length) - start, length - start);
    if(hit.instrument==='openHat'){
      let low=0,high=hatClosures.length;
      while(low<high){const mid=(low+high)>>>1;if(hatClosures[mid]<hit.time)low=mid+1;else high=mid;}
      // Quantize absolute event times once, just as for strike onsets. Rounding
      // the onset and separately ceiling a duration can leak one sample past
      // the source close event at non-integral sample times.
      if(low<hatClosures.length)count=Math.min(count,hitSampleIndex(hatClosures[low],sampleRate)-start);
    }
    count = Math.max(0,count);
    const random = noiseFor(hit);
    const velocity = Math.min(1, hit.velocity / 127);
    const level = voice.gain * Math.pow(velocity, 1.25);
    const pan = hit.pieceId==='crashRight'?Math.abs(voice.pan):voice.pan;
    const leftGain = Math.cos((pan + 1) * Math.PI / 4) * level;
    const rightGain = Math.sin((pan + 1) * Math.PI / 4) * level;
    let previousNoise = 0;
    for (let i = 0; i < count; i++) {
      const time = i / sampleRate;
      const noise = random();
      const brightNoise = (noise - previousNoise) * 0.5;
      previousNoise = noise;
      let sample: number;
      if (hit.instrument === 'kick') {
        const phase = 2 * Math.PI * (voice.frequency * time + 95 * 0.025 * (1 - Math.exp(-time / 0.025)));
        sample = Math.sin(phase) * Math.exp(-time * 12) + noise * Math.exp(-time * 500) * 0.25;
      } else if (hit.instrument === 'snare') {
        sample = brightNoise * Math.exp(-time * 22) * 1.4
          + Math.sin(2 * Math.PI * voice.frequency * time) * Math.exp(-time * 35) * 0.45;
      } else if (hit.instrument.startsWith('tom')) {
        const phase = 2 * Math.PI * (voice.frequency * time + 35 * 0.035 * (1 - Math.exp(-time / 0.035)));
        sample = Math.sin(phase) * Math.exp(-time * 11)
          + brightNoise * Math.exp(-time * 150) * 0.2;
      } else {
        const metallic = (Math.sin(2 * Math.PI * voice.frequency * time)
          + Math.sin(2 * Math.PI * voice.frequency * 1.417 * time)) * 0.15;
        sample = (brightNoise * 1.5 + metallic) * Math.exp(-time * 5.5 / decaySeconds);
      }
      // Tiny fixed attack and terminal fade prevent clicks without moving the onset.
      sample *= Math.min(1, (i + 1) / (sampleRate * 0.0006))
        * Math.min(1, (count - i) / (sampleRate * 0.008));
      left[start + i] += sample * leftGain;
      right[start + i] += sample * rightGain;
    }
  }
  // An instantaneous limiter preserves event timing and handles simultaneous hits.
  for (let i = 0; i < length; i++) {
    left[i] = Math.tanh(left[i]);
    right[i] = Math.tanh(right[i]);
  }
  return { channels: [left, right], sampleRate, duration: length / sampleRate };
}

export function synthesize(plan: PerformancePlan, sampleRate = SAMPLE_RATE): AudioBuffer {
  const pcm = synthesizePcm(plan, sampleRate);
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: pcm.channels[0].length, sampleRate });
  buffer.copyToChannel(pcm.channels[0], 0);
  buffer.copyToChannel(pcm.channels[1], 1);
  return buffer;
}
