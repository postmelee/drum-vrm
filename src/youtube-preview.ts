import { closingRest, scoreEnding, toOutput, toVideo, type SynthScore, type VideoSync } from './media-clock';
export { toOutput, toVideo, type VideoSync } from './media-clock';

const origin = 'https://www.youtube.com';

// Use the cross-origin embed's widget messages directly. This keeps remote
// scripts outside the document holding the user's project and browser storage.
export class YouTubePreview {
  readonly frame = document.createElement('iframe');
  private ready = false;
  private state = -1;
  private seconds = 0;
  private stamp = 0;
  private displayed?: {at:number; video:number};
  private speed = 1;
  private pendingOutput?: number;
  private ending?: ReturnType<typeof scoreEnding>;
  private outputDuration=0;

  private duration = Infinity;
  private scrubTimer?: number;
  private stallTimer?: number;
  private acknowledged?: number;
  private seeking?: number;
  private seekStamp = 0;
  private requestedPlay = false;
  private intent = false;
  private muted = false;
  private silent = false;
  onPlayerPause?: () => void;
  onActivity?: () => void;
  onNaturalEnd?: (videoTime: number) => void;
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

  setScore(duration:number, score?:SynthScore) {
    this.outputDuration=duration;
    this.ending=score && scoreEnding(score);
  }

  // Store the requested score position until the player reports the
  // duration. A seek into a trailing rest may need a different target.
  private get pending() {
    return this.pendingOutput===undefined ? undefined : this.target(this.pendingOutput);
  }

  private get rest() {
    return closingRest(this.ending,this.sync,this.outputDuration,this.duration,'player');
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
    if (Number.isFinite(info.volume)) this.silent = info.volume === 0;
    if (Number.isFinite(info.duration) && info.duration > 0) {
      this.duration = info.duration;
    }
    const timestamp = Number.isFinite(info.currentTime) && info.currentTime >= 0;
    if (!timestamp && !Number.isInteger(info.playerState) && !Number.isFinite(info.playbackRate)) return;
    // Do not treat a buffering report or a pre-seek time as a completed jump.
    const next = Number.isInteger(info.playerState) ? info.playerState : this.state;
    if (next!==1 || this.state!==1 || (info.playbackRate>0 && info.playbackRate!==this.speed))
      this.displayed=undefined;
    // The iframe may also pause through its own controls or the browser.
    // A pause acknowledgement after our own command or seek is expected.
    const playerPause = next===2 && this.intent && this.started && (this.state===1 || this.state===3)
      && this.seeking===undefined && this.pending===undefined;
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
      const previous = this.state;
      // An ended event can omit the final time, or report zero. Require a
      // recent running sample near the known end, not a seek or an idle player.
      const finished = next===0 && previous===1 && this.intent && this.seeking===undefined
        && this.pending===undefined && this.acknowledged!==undefined && this.acknowledged>0
        && Math.abs(this.duration-this.acknowledged)<=1;
      if (next===1) this.intent=true;
      if (next===2 || next===0) this.intent=false;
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
        this.pendingOutput = undefined;
        if (target !== undefined && Math.abs(this.seconds - target) > .15) this.move(target);
      }
      if (this.state === 1 && document.hidden) this.pause();
      if (previous===2 && next!==2) this.onActivity?.();
      if (playerPause) this.onPlayerPause?.();
      if (finished) {
        this.seconds=this.duration;
        if (!document.hidden && !this.muted && !this.silent) this.onNaturalEnd?.(this.duration);
      }
    }
    if (Number.isFinite(info.playbackRate) && info.playbackRate > 0) this.speed = info.playbackRate;
  };

  get playing() { return this.state === 1 || this.requestedPlay; }
  // Smooth the player's sparse reports, but never free-run through buffering.
  get videoTime() { return this.pending ?? this.seeking ?? this.clockTime(); }
  get wantsPlayback() { return this.intent; }
  get resumeOnFailure() { return this.intent && !this.muted; }
  get recoveryTime() { return this.pending ?? this.seeking ?? this.acknowledged ?? 0; }
  recoveryOutput(previous:number,duration:number) {
    if (this.pending!==undefined && this.acknowledged===undefined) {
      // Preserve the output clock exactly when a reconnect fails before its first seek.
      if (this.pending===this.target(previous)) return previous;
    }
    const time=this.pending ?? this.seeking ?? this.acknowledged;
    return time===undefined ? previous : toOutput(time,this.sync,duration,this.rest);
  }
  get lastConfirmed() { return this.acknowledged; }
  get waiting() { return this.state === 3 || this.seeking !== undefined; }
  private limit(seconds:number) { return Math.max(0, Math.min(seconds, this.duration - .05)); }
  private target(output: number) {
    // Preserve a video intro when connecting at the start or pressing Reset.
    return output <= 0 ? 0 : this.limit(toVideo(output,this.sync,this.rest));
  }
  private clockTime(ahead=0,now=performance.now()) {
    return this.seconds + (this.state === 1 ? Math.min(.5, (now - this.stamp) / 1000 + ahead) * this.speed : 0);
  }
  time(duration: number) { return toOutput(this.videoTime,this.sync,duration,this.rest); }
  // The displayed pose is held until the next paint. Sample its midpoint
  // in video seconds, then map through the current segment. No transport
  // offset and no lead on pause, seeking, buffering or dropped frames.
  displayTime(duration:number, frameMs:number) {
    if (this.state!==1 || !this.intent || this.pending!==undefined || this.seeking!==undefined
      || this.acknowledged===undefined || !(frameMs>0 && frameMs<=50)) {
      this.displayed=undefined;
      return this.time(duration);
    }
    const ahead=Math.min(frameMs/2,1000/60)/1000;
    const now=performance.now();
    let video=this.clockTime(ahead,now);
    const previous=this.displayed;
    if (previous) {
      // A delayed message resets the extrapolation origin. Spread small
      // corrections across paints instead of crossing a strike twice.
      // Work in video time, before mapping through variable-tempo anchors.
      const elapsed=(now-previous.at)/1000;
      const step=elapsed*this.speed;
      const expected=previous.video+step;
      const delta=video-expected;
      if (elapsed>0 && elapsed<=.05 && Math.abs(delta)<=.08*this.speed) {
        const limit=step*.15;
        // A time constant keeps the correction independent of refresh rate.
        const correction=delta*(1-Math.exp(-elapsed/.18));
        video=expected+Math.max(-limit,Math.min(correction,limit));
      }
    }
    video=Math.min(video,this.duration,this.seconds+.5*this.speed);
    this.displayed={at:now,video};
    return toOutput(video,this.sync,duration,this.rest);
  }
  private move(seconds: number) {
    this.displayed=undefined;
    this.seeking = seconds;
    this.seekStamp = performance.now();
    this.watchStall();
    this.command('seekTo', seconds, true);
  }
  // Range input can fire every pointer frame. Move the model immediately,
  // but let the player request only the final position after a short pause.
  scrub(output: number) {
    this.displayed=undefined;
    this.onActivity?.();
    clearTimeout(this.scrubTimer);
    this.pendingOutput = output;
    this.scrubTimer = window.setTimeout(() => this.seek(output), 220);
  }
  commitScrub(output: number) {
    if (this.scrubTimer !== undefined) this.seek(output);
  }
  seek(output: number) {
    this.displayed=undefined;
    this.onActivity?.();
    clearTimeout(this.scrubTimer);
    this.scrubTimer = undefined;
    if (!this.started) {
      this.pendingOutput=output;
      return;
    }
    this.pendingOutput=undefined;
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
    this.onActivity?.();
    this.intent=true;
    this.requestedPlay = true;
    if (this.ready) this.command('playVideo');
  }
  pause() {
    this.displayed=undefined;
    this.onActivity?.();
    this.intent=false;
    this.requestedPlay = false;
    if (this.ready) this.command('pauseVideo');
  }
  private stopTimers() {
    clearInterval(this.handshake);
    clearTimeout(this.timeout);
  }
  dispose() {
    this.onActivity?.();
    this.closed = true;
    clearTimeout(this.scrubTimer);
    this.clearStall();
    this.stopTimers();
    window.removeEventListener('message', this.receive);
    this.frame.remove();
  }
}
