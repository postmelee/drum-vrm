import { mapSyncTime, type SyncPoints } from './two-point-sync';
import { outputAtSong, songAtOutput } from './studio-time';

export interface VideoSync {
  videoId: string;
  offsetSeconds: number;
  tempoPercent: number;
  points?: SyncPoints;
}

// Offset is the time in the recording that corresponds to MIDI tick zero.
// Changing tempo scales the animation only. Leave source events and audio intact.
export const toOutput = (seconds: number, sync: VideoSync, duration: number) =>
  Math.min(duration, Math.max(0, outputAtSong(sync.points && sync.points.length > 2
    ? mapSyncTime(seconds,sync.points,'video') : (seconds - sync.offsetSeconds) * sync.tempoPercent / 100)));
export const toVideo = (output: number, sync: VideoSync) =>
  Math.max(0, sync.points && sync.points.length > 2
    ? mapSyncTime(songAtOutput(output),sync.points,'midi') : sync.offsetSeconds + songAtOutput(output) * 100 / sync.tempoPercent);

const origin = 'https://www.youtube.com';

// Use the cross-origin embed's widget messages directly. This keeps remote
// scripts outside the document holding the user's project and browser storage.
export class YouTubePreview {
  readonly frame = document.createElement('iframe');
  private ready = false;
  private state = -1;
  private seconds = 0;
  private stamp = 0;
  private speed = 1;
  private pending?: number;
  private duration = Infinity;
  private scrubTimer?: number;
  private stallTimer?: number;
  private acknowledged?: number;
  private seeking?: number;
  private seekStamp = 0;
  private requestedPlay = false;
  private intent = false;
  private muted = false;
  private started = false;
  private readonly handshake: number;
  private readonly timeout: number;
  private closed = false;

  constructor(readonly sync: VideoSync, private failed: (code: number) => void,
    private stalled?: () => void, private blocked?: () => void, private hasBackup = false) {
    const url = new URL('/embed/' + sync.videoId, origin);
    url.search = new URLSearchParams({enablejsapi:'1', playsinline:'1', origin:location.origin}).toString();
    this.frame.title = 'YouTube';
    this.frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    this.frame.referrerPolicy = 'strict-origin-when-cross-origin';
    this.frame.src = url.href;
    window.addEventListener('message', this.receive);
    this.handshake = window.setInterval(() => this.send({event:'listening'}), 250);
    this.timeout = window.setTimeout(() => failed(0), 15000);
  }

  private send(data: object) {
    this.frame.contentWindow?.postMessage(JSON.stringify({id:1, channel:'widget', ...data}), origin);
  }
  private command(func: string, ...args: unknown[]) {
    this.send({event:'command', func, args});
  }
  private receive = (event: MessageEvent) => {
    if (this.closed || event.source !== this.frame.contentWindow || event.origin !== origin || typeof event.data !== 'string') return;
    let data;
    try { data = JSON.parse(event.data); } catch { return; }
    if (data?.event === 'onError') return this.failed(Number(data.info));
    if (data?.event === 'onReady' && !this.ready) {
      this.ready = true;
      this.stopTimers();
      for (const name of ['onError','onStateChange','onAutoplayBlocked']) this.command('addEventListener', name);
      if (this.requestedPlay) this.command('playVideo');
      return;
    }
    if (data?.event === 'onAutoplayBlocked' && this.requestedPlay) {
      this.requestedPlay = false;
      this.intent = false;
      this.blocked?.();
    }
    const info = data?.event === 'onStateChange' ? { playerState:data.info }
      : ['initialDelivery','infoDelivery'].includes(data?.event) ? data.info : null;
    if (!info) return;
    if (typeof info.muted === 'boolean') this.muted = info.muted;
    if (Number.isFinite(info.duration) && info.duration > 0) {
      this.duration = info.duration;
      if (this.pending !== undefined) this.pending = this.limit(this.pending);
    }
    const timestamp = Number.isFinite(info.currentTime) && info.currentTime >= 0;
    if (!timestamp && !Number.isInteger(info.playerState) && !Number.isFinite(info.playbackRate)) return;
    // Do not treat a buffering report or a pre-seek time as a completed jump.
    const next = Number.isInteger(info.playerState) ? info.playerState : this.state;
    // Accept a subsequent seek made in YouTube's own controls as authoritative.
    const stale = this.seeking !== undefined && timestamp && performance.now()-this.seekStamp < 1200
      && Math.abs(info.currentTime - this.seeking) > 1.5;
    if (timestamp && !stale) {
      this.seconds = info.currentTime;
      if ((next === 1 || next === 2) && this.started) {
        this.acknowledged = this.seconds;
        this.seeking = undefined;
        this.clearStall();
      }
    } else if (this.state === 1 && this.seeking === undefined) {
      this.seconds = this.clockTime();
    }
    this.stamp = performance.now();
    if (Number.isInteger(info.playerState)) {
      if (next===1) this.intent=true;
      if (next===2 || next===0) this.intent=false;
      const previous = this.state;
      this.state = info.playerState;
      // Initial state deliveries precede onReady. Keep clicks queued through
      // that handshake and let Pause cancel playback during buffering.
      if (this.ready && (this.state === 1 || this.state === 0 || this.state === 2 ||
        (this.state === -1 && previous === 3))) this.requestedPlay = false;
      if (this.state === 3 && previous === 1) this.requestedPlay = true;
      if (this.state === 3) this.watchStall();
      if (this.state === 0) { this.clearStall(); this.seeking = undefined; }
      if (this.state === 1 && !this.started) {
        this.started = true;
        this.clearStall();
        this.acknowledged = this.seconds;
        const target = this.pending;
        this.pending = undefined;
        if (target !== undefined && Math.abs(this.seconds - target) > .15) this.move(target);
      }
      if (this.state === 1 && document.hidden) this.pause();
    }
    if (Number.isFinite(info.playbackRate) && info.playbackRate > 0) this.speed = info.playbackRate;
  };

  get playing() { return this.state === 1 || this.requestedPlay; }
  // Smooth the player's sparse reports, but never free-run through buffering.
  get videoTime() { return this.pending ?? this.seeking ?? this.clockTime(); }
  get resumeOnFailure() { return this.intent && !this.muted; }
  get recoveryTime() { return this.pending ?? this.seeking ?? this.acknowledged ?? 0; }
  recoveryOutput(previous:number,duration:number) {
    if (this.pending!==undefined && this.acknowledged===undefined) {
      // Preserve the output clock exactly when a reconnect fails before its first seek.
      if (this.pending===this.target(previous)) return previous;
    }
    const time=this.pending ?? this.seeking ?? this.acknowledged;
    return time===undefined ? previous : toOutput(time,this.sync,duration);
  }
  get lastConfirmed() { return this.acknowledged; }
  get waiting() { return this.state === 3 || this.seeking !== undefined; }
  private limit(seconds:number) { return Math.max(0, Math.min(seconds, this.duration - .05)); }
  private target(output: number) {
    // Preserve a video intro when connecting at the start or pressing Reset.
    return output <= 0 ? 0 : this.limit(toVideo(output, this.sync));
  }
  private clockTime() {
    return this.seconds + (this.state === 1 ? Math.min(.5, (performance.now() - this.stamp) / 1000) * this.speed : 0);
  }
  time(duration: number) { return toOutput(this.videoTime, this.sync, duration); }
  private move(seconds: number) {
    // A seek before the first play can start a cued video or prevent startup.
    // Retain the precise seek until the player can accept it.
    if (!this.started) {
      this.pending = seconds;
      return;
    }
    this.seeking = seconds;
    this.seekStamp = performance.now();
    this.watchStall();
    this.command('seekTo', seconds, true);
  }
  // Range input can fire every pointer frame. Move the model immediately,
  // but let the player request only the final position after a short pause.
  scrub(output: number) {
    clearTimeout(this.scrubTimer);
    this.pending = this.target(output);
    this.scrubTimer = window.setTimeout(() => this.seek(output), 220);
  }
  commitScrub(output: number) {
    if (this.scrubTimer !== undefined) this.seek(output);
  }
  seek(output: number) {
    clearTimeout(this.scrubTimer);
    this.scrubTimer = undefined;
    this.pending = undefined;
    const seconds = this.target(output);
    if (this.seeking !== undefined && Math.abs(this.seeking - seconds) < .01) return;
    this.move(seconds);
  }
  private watchStall() {
    if (this.stallTimer !== undefined) return;
    this.stallTimer = window.setTimeout(() => {
      if (!this.closed && this.waiting) this.stalled?.();
    }, this.hasBackup && this.started ? 1500 : 8000);
  }
  private clearStall() {
    clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
  }
  play() {
    this.intent=true;
    this.requestedPlay = true;
    if (this.ready) this.command('playVideo');
  }
  pause() {
    this.intent=false;
    this.requestedPlay = false;
    if (this.ready) this.command('pauseVideo');
  }
  private stopTimers() {
    clearInterval(this.handshake);
    clearTimeout(this.timeout);
  }
  dispose() {
    this.closed = true;
    clearTimeout(this.scrubTimer);
    this.clearStall();
    this.stopTimers();
    window.removeEventListener('message', this.receive);
    this.frame.remove();
  }
}
