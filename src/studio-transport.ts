import { msg } from './i18n';
import type { YouTubePreview } from './youtube-preview';
import { recordingSchedule, type RecordingTrack, type SynthScore } from './recording-playback';
import { FPS } from './studio-time';

export interface LoopRange { readonly start: number; readonly end: number }

/** The output-time transport uses the same PCM as export and Web Audio as its clock. */
export class StudioTransport {
  private preview?: YouTubePreview;
  private track?: RecordingTrack;
  private schedule?: ReturnType<typeof recordingSchedule>;
  private tail?: AudioBufferSourceNode;

  useRecording(track?: RecordingTrack) {
    if (this.track === track) return;
    this.pause();
    this.track = track;
    if (track) {
      this.repeating = false;
      this.preview = undefined;
    }
  }

  usePreview(preview?: YouTubePreview) {
    if (this.preview === preview) return;
    const time = this.pause();
    this.preview = preview;
    if (preview) {
      this.repeating = false;
      this.track = undefined;
      preview.seek(time);
    }
  }

  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private offset = 0;
  private origin = 0;
  private elapsed = 0;
  private volume = 0.8;
  private generation = 0;
  private disposed = false;

  private range: LoopRange;
  private repeating = false;

  constructor(readonly buffer: AudioBuffer, private readonly synthScore?:SynthScore) {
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

  get playing(): boolean { return this.preview?.playing ?? (this.source !== null && this.context?.state === 'running'); }

  get currentTime(): number {
    if (this.preview) return this.preview.time(this.buffer.duration);
    if (!this.source || !this.context) return this.offset;
    let clock = this.context.currentTime;
    // The timestamp estimates audible output; do not subtract latency a second time.
    const stamp = this.context.getOutputTimestamp?.();
    if (stamp?.contextTime && stamp.performanceTime) {
      clock = Math.min(clock, stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000);
    } else if (stamp && this.context.outputLatency > 0) {
      clock -= this.context.outputLatency;
    }
    // Chrome's first audible timestamp can trail the startup estimate.
    // Clamp elapsed time before mapping it to a loop or a recording.
    const elapsed = this.elapsed = Math.max(this.elapsed, clock - this.origin);
    if (this.schedule) return this.schedule.position(elapsed);
    const time = this.offset + elapsed;
    const { start, end } = this.range;
    if (this.repeating && time >= end) return start + (time - end) % (end - start);
    return Math.min(this.buffer.duration, time);
  }

  async play(outputTime = this.currentTime, onAutoplayBlocked?:()=>void): Promise<void> {
    if (this.disposed) throw new Error(msg("The audio has already been disposed.", "오디오가 이미 정리되었습니다."));
    if (this.preview) return this.preview.play();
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
    if (onAutoplayBlocked) {
      // A new tab can leave resume() pending until a trusted interaction.
      // Do not let that stale promise start a second source after manual Play.
      let timer:ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          this.context.resume(),
          new Promise<void>(resolve=>{timer=setTimeout(resolve,800);}),
        ]);
      } catch (error) {
        if (!(error instanceof DOMException && error.name==='NotAllowedError')) throw error;
      } finally { clearTimeout(timer); }
      if (this.context.state!=='running') {
        if (generation===this.generation) onAutoplayBlocked();
        return;
      }
    } else await this.context.resume();
    if (this.disposed || generation !== this.generation) return;
    const source = this.context.createBufferSource();
    if (this.repeating) {
      const { start, end } = this.range;
      if (this.offset < start || this.offset >= end) this.offset = start;
      source.loopStart = start;
      source.loopEnd = end;
      source.loop = true;
    } else if (this.offset >= this.buffer.duration) this.offset = 0;
    this.schedule = this.track && recordingSchedule(this.track, this.buffer.duration, this.offset, this.synthScore);
    this.origin = this.context.currentTime + 0.02;
    this.elapsed = 0;
    this.source = source;
    const overlap=this.schedule?.overlap ?? 0;
    const transition=this.origin+(this.schedule?.length ?? 0);
    // Separate envelopes leave master volume changes independent of the join.
    const connect=(node:AudioBufferSourceNode, incoming:boolean)=>{
      if (!overlap) { node.connect(this.gain!); return; }
      const envelope=this.context!.createGain();
      envelope.gain.setValueAtTime(incoming ? 0 : 1,transition-overlap);
      envelope.gain.linearRampToValueAtTime(incoming ? 1 : 0,transition);
      node.connect(envelope);
      envelope.connect(this.gain!);
    };
    connect(source,false);
    if (this.schedule && this.track) {
      source.buffer = this.track.recording.buffer;
      if (this.schedule.join < this.buffer.duration) {
        this.tail = this.context.createBufferSource();
        this.tail.buffer = this.buffer;
        connect(this.tail,true);
        this.tail.start(transition-overlap,this.schedule.join-overlap);
      }
    } else source.buffer = this.buffer;
    const last = this.tail ?? source;
    last.onended = () => {
      if (this.source === source) {
        this.offset = this.buffer.duration;
        this.source = null;
        this.tail = undefined;
        this.schedule = undefined;
      }
      source.disconnect();
      if (last !== source) last.disconnect();
    };
    if (this.schedule) source.start(this.origin, this.schedule.start, this.schedule.length);
    else source.start(this.origin, this.offset);
  }

  pause(): number {
    const time = this.currentTime;
    this.preview?.pause();
    this.generation++;
    this.schedule = undefined;
    if (this.tail) {
      this.tail.onended = null;
      this.tail.stop();
      this.tail.disconnect();
      this.tail = undefined;
    }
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

  scrub(outputTime: number): void {
    if (this.preview) this.preview.scrub(outputTime);
    else this.seek(outputTime);
  }

  commitScrub(outputTime: number): void { this.preview?.commitScrub(outputTime); }

  seek(outputTime: number): void {
    if (this.preview) return this.preview.seek(outputTime);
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
    this.track = undefined;
    this.preview = undefined;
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
