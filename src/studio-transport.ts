import { msg } from './i18n';
import type { YouTubePreview } from './youtube-preview';
import { recordingSchedule, type RecordingTrack, type SynthScore } from './recording-playback';
import { FPS, PRE_ROLL } from './studio-time';

// The studio plays a complete mix. Let the device buffer it for sustained
// playback. Live stroke feedback has its own low-latency context.
export function createPlaybackContext(sampleRate: number) {
  return new AudioContext({ sampleRate, latencyHint: 'playback' });
}

// Present the prepared stage before we anchor Web Audio. A background tab
// may not receive animation frames, so never make playback depend on them.
function presentStage(context: AudioContext) {
  return new Promise<void>(resolve => {
    let frame: number;
    const finish = () => {
      clearTimeout(timeout);
      cancelAnimationFrame(frame);
      resolve();
    };
    // A resumed device can still be opening its output stream. Wait for
    // one clock tick as well as a paint, with a bound for stalled devices.
    const initial = context.currentTime;
    const afterPaint = () => {
      if (context.currentTime > initial || context.state !== 'running') finish();
      else frame = requestAnimationFrame(afterPaint);
    };
    const timeout = setTimeout(finish, 350);
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(afterPaint); });
  });
}

// A live output timestamp includes device buffering. A zero timestamp while
// the stream is opening is not a latency measurement.
function audibleTime(context: AudioContext) {
  const now = context.currentTime;
  const stamp = context.getOutputTimestamp?.();
  if (!stamp?.contextTime || !stamp.performanceTime) return undefined;
  const age = (performance.now() - stamp.performanceTime) / 1000;
  return Math.min(now, stamp.contextTime + age);
}

// Schedule only the remaining silent lead-in. The hardware queue is already
// playing silence and covers the first part of our output timeline. Never
// advance past a nonzero sample, even if the synth gains a count-in later.
function queuedSilence(context: AudioContext, buffer: AudioBuffer, when: number) {
  const audible = audibleTime(context);
  if (audible === undefined) return 0;
  const frames = Math.floor((when - audible) * buffer.sampleRate);
  if (!(frames > 0 && frames < Math.min(PRE_ROLL, buffer.duration) * buffer.sampleRate)) return 0;
  const samples = new Float32Array(frames);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    buffer.copyFromChannel(samples, ch);
    if (samples.some(value => value !== 0)) return 0;
  }
  return frames / buffer.sampleRate;
}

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
      preview.setScore(this.buffer.duration,this.synthScore);
      preview.seek(time);
    }
  }

  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private offset = 0;
  private origin = 0;
  private elapsed = 0;
  private drain?: ReturnType<typeof setTimeout>;
  private volume = 0.8;
  private generation = 0;
  private disposed = false;

  private range: LoopRange;
  private repeating = false;

  constructor(readonly buffer: AudioBuffer, private readonly synthScore?:SynthScore, primed?: AudioContext) {
    this.context = primed ?? null;
    this.range = { start: 0, end: buffer.duration };
  }

  get externalClock() { return !!this.track || !!this.preview; }
  get loopRange(): LoopRange { return this.range; }
  get looping(): boolean { return this.repeating; }

  hasRemainingDrums(position: number) {
    const last = this.synthScore?.hits.at(-1);
    return !!last && position > 0 && position <= last.time + PRE_ROLL && position < this.buffer.duration;
  }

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

  displayTime(frameMs:number) {
    return this.preview?.displayTime(this.buffer.duration,frameMs) ?? this.currentTime;
  }

  get currentTime(): number {
    if (this.preview) return this.preview.time(this.buffer.duration);
    if (!this.source || !this.context) return this.offset;
    const clock = audibleTime(this.context)
      ?? this.context.currentTime - (typeof this.context.getOutputTimestamp === "function" ? this.context.outputLatency || 0 : 0);
    // Chrome's first audible timestamp can trail the startup estimate.
    // Clamp elapsed time before mapping it to a loop or a recording.
    const elapsed = this.elapsed = Math.max(this.elapsed, clock - this.origin);
    if (this.schedule) return this.schedule.position(elapsed);
    const time = this.offset + elapsed;
    const { start, end } = this.range;
    if (this.repeating && time >= end) return start + (time - end) % (end - start);
    return Math.min(this.buffer.duration, time);
  }

  async play(outputTime = this.currentTime, onAutoplayBlocked?:()=>void, stageReady=false): Promise<void> {
    if (this.disposed) throw new Error(msg("The audio has already been disposed.", "오디오가 이미 정리되었습니다."));
    if (this.preview) return this.preview.play();
    this.pause();
    this.offset = Math.max(0, Math.min(this.buffer.duration, outputTime));
    this.context ??= createPlaybackContext(this.buffer.sampleRate);
    if (!this.gain) {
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
    const schedule = this.track && recordingSchedule(this.track, this.buffer.duration, this.offset, this.synthScore);
    // Assigning a full-length PCM buffer may synchronously acquire a copy.
    // Do that before scheduling the start, or the target time can be in the past.
    source.buffer = schedule && this.track ? this.track.recording.buffer : this.buffer;
    const tail = schedule && schedule.join < this.buffer.duration ? this.context.createBufferSource() : undefined;
    if (tail) tail.buffer = this.buffer;
    if (onAutoplayBlocked && !stageReady && typeof requestAnimationFrame === 'function' && !document.hidden) {
      await presentStage(this.context);
      if (this.disposed || generation !== this.generation || this.context.state !== 'running') return;
    }
    this.schedule = schedule;
    // Reserve at least one normal device block for the start commands.
    const ahead = Math.max(.02, Math.min(.1, this.context.baseLatency || 0));
    const when = this.context.currentTime + ahead;
    const lead = onAutoplayBlocked && this.synthScore && !this.track && !this.repeating && this.offset === 0
      ? queuedSilence(this.context, this.buffer, when) : 0;
    this.origin = when - lead;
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
    if (schedule && tail) {
      this.tail = tail;
      connect(tail,true);
      tail.start(transition-overlap,schedule.join-overlap);
    }
    const last = tail ?? source;
    const finish = () => {
      if (this.source === source) {
        this.offset = this.buffer.duration;
        this.source = null;
        this.tail = undefined;
        this.schedule = undefined;
      }
      source.disconnect();
      if (last !== source) last.disconnect();
    };
    last.onended = () => {
      // 'ended' means rendered, while the device can still have the last
      // part queued. Let the visible clock reach the same output endpoint.
      if (this.source === source && this.context) {
        // The recording's final rest can run at a different rate from the
        // score. Drain in output-device seconds, including any synth tail.
        const end = schedule ? transition + (this.buffer.duration - schedule.join)
          : this.origin + (this.buffer.duration - this.offset);
        const heard = audibleTime(this.context);
        const remaining = heard === undefined ? this.context.outputLatency || 0 : end - heard;
        if (remaining > 0 && remaining <= PRE_ROLL) {
          this.drain = setTimeout(finish, remaining * 1000);
          return;
        }
      }
      finish();
    };
    if (this.schedule) source.start(this.origin, this.schedule.start, this.schedule.length);
    else source.start(when, this.offset + lead);
  }

  pause(): number {
    const time = this.currentTime;
    this.preview?.pause();
    this.generation++;
    clearTimeout(this.drain);
    this.drain = undefined;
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
