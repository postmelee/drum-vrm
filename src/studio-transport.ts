import { msg } from './i18n';
import { FPS } from './studio-time';

export interface LoopRange { readonly start: number; readonly end: number }

/** The output-time transport uses the same PCM as export and Web Audio as its clock. */
export class StudioTransport {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private offset = 0;
  private origin = 0;
  private volume = 0.8;
  private generation = 0;
  private disposed = false;

  private range: LoopRange;
  private repeating = false;

  constructor(readonly buffer: AudioBuffer) {
    this.range = { start: 0, end: buffer.duration };
  }

  get loopRange(): LoopRange { return this.range; }
  get looping(): boolean { return this.repeating; }

  /** Preview only. Web Audio wraps the samples even if the UI thread stalls.
   * Capture the audible time against the old interval before changing it. */
  async setLoop(enabled: boolean, range: LoopRange = this.range) {
    const { start, end } = range;
    if (!(start >= 0 && end <= this.buffer.duration && end >= start + 1 / FPS)) {
      throw new RangeError(msg('Set the end at least one frame after the start.', '끝점을 시작점보다 한 프레임 이상 뒤에 설정하세요.'));
    }
    const resume = this.playing;
    if (resume) this.pause();
    this.range = { start, end };
    this.repeating = enabled;
    if (resume) await this.play();
  }

  get playing(): boolean { return this.source !== null && this.context?.state === 'running'; }

  get currentTime(): number {
    if (!this.source || !this.context) return this.offset;
    let clock = this.context.currentTime;
    // The timestamp estimates audible output; do not subtract latency a second time.
    const stamp = this.context.getOutputTimestamp?.();
    if (stamp?.contextTime && stamp.performanceTime) {
      clock = Math.min(clock, stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000);
    }
    const time = this.offset + Math.max(0, clock - this.origin);
    const { start, end } = this.range;
    if (this.repeating && time >= end) return start + (time - end) % (end - start);
    return Math.min(this.buffer.duration, time);
  }

  async play(outputTime = this.currentTime): Promise<void> {
    if (this.disposed) throw new Error(msg("The audio has already been disposed.", "오디오가 이미 정리되었습니다."));
    this.pause();
    this.offset = Math.max(0, Math.min(this.buffer.duration, outputTime));
    if (!this.context) {
      this.context = new AudioContext({ sampleRate: this.buffer.sampleRate, latencyHint: 'interactive' });
      this.gain = this.context.createGain();
      this.gain.gain.value = this.volume;
      this.gain.connect(this.context.destination);
      this.context.onstatechange = () => {
        if (this.source && this.context?.state !== 'running') this.pause();
      };
    }
    const generation = ++this.generation;
    await this.context.resume();
    if (this.disposed || generation !== this.generation) return;
    const source = this.context.createBufferSource();
    source.buffer = this.buffer;
    if (this.repeating) {
      const { start, end } = this.range;
      if (this.offset < start || this.offset >= end) this.offset = start;
      source.loopStart = start;
      source.loopEnd = end;
      source.loop = true;
    } else if (this.offset >= this.buffer.duration) this.offset = 0;
    source.connect(this.gain!);
    this.origin = this.context.currentTime + 0.02;
    this.source = source;
    source.onended = () => {
      if (this.source === source) {
        this.offset = this.buffer.duration;
        this.source = null;
      }
      source.disconnect();
    };
    source.start(this.origin, this.offset);
  }

  pause(): number {
    const time = this.currentTime;
    this.generation++;
    if (this.source) {
      const previous = this.source;
      this.source = null;
      previous.onended = null;
      previous.stop();
      previous.disconnect();
    }
    this.offset = time;
    return time;
  }

  seek(outputTime: number): void {
    const wasPlaying = this.playing;
    this.pause();
    this.offset = Math.max(0, Math.min(this.buffer.duration, outputTime));
    if (wasPlaying && this.offset < this.buffer.duration) void this.play(this.offset);
  }

  setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.gain && this.context) this.gain.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.015);
  }

  dispose(): void {
    this.pause();
    this.disposed = true;
    this.gain?.disconnect();
    if (this.context) {
      this.context.onstatechange = null;
      void this.context.close();
    }
    this.context = null;
    this.gain = null;
  }
}
