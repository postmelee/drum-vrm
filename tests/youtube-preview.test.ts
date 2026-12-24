import { afterEach, describe, expect, it, vi } from 'vitest';
import { StudioTransport } from '../src/studio-transport';
import { toOutput, toVideo, YouTubePreview } from '../src/youtube-preview';

const sync = {videoId: 'A12_b-34567', offsetSeconds: 3, tempoPercent: 125};
const origin = 'https://www.youtube.com';

function mount(hasBackup = false) {
  const player = { postMessage: vi.fn() };
  const frame = {contentWindow: player, remove:vi.fn()};
  const host = new EventTarget();
  Object.assign(host, {setTimeout, setInterval});
  vi.stubGlobal('window',host);
  vi.stubGlobal('location',{origin:'https://studio.example'});
  vi.stubGlobal('document',{createElement:() => frame,hidden:false});
  const failed = vi.fn(), stalled = vi.fn(), blocked = vi.fn();
  const preview = new YouTubePreview({...sync}, failed,stalled,blocked,hasBackup);
  const transport = new StudioTransport({duration:90} as AudioBuffer);
  const emit = (event:string, info?:unknown, source:object = player, from = origin) =>
    host.dispatchEvent(Object.assign(new Event('message'),{source,origin:from,data:JSON.stringify({event,info})}));
  const commands = () => player.postMessage.mock.calls.map(([raw]) => JSON.parse(raw).func);
  return {preview,transport,emit,commands,failed,stalled,blocked};
}

afterEach(() => {vi.useRealTimers();vi.unstubAllGlobals();});

describe('YouTube preview clock', () => {
  it('preserves a reconnect position until a seek or an acknowledged player clock takes over',()=>{
    vi.useFakeTimers();
    const {preview,emit}=mount();
    expect(preview.recoveryOutput(59.11,90)).toBe(59.11);
    preview.seek(59.11);
    emit('initialDelivery',{playerState:-1,currentTime:0});
    expect(preview.recoveryOutput(59.11,90)).toBe(59.11);
    preview.seek(0);
    expect(preview.recoveryOutput(59.11,90)).toBe(0);
    emit('infoDelivery',{playerState:1,currentTime:0});
    emit('infoDelivery',{playerState:1,currentTime:11});
    expect(preview.recoveryOutput(59.11,90)).toBe(10.5);
    preview.dispose();
  });
  it('offers a prepared backup for a stalled seek only after playback starts', () => {
    vi.useFakeTimers();
    const {preview,emit,stalled}=mount(true);
    preview.play();
    emit('onReady');
    emit('onStateChange',3);
    vi.advanceTimersByTime(2000);
    expect(stalled).not.toHaveBeenCalled();
    emit('infoDelivery',{playerState:1,currentTime:4});
    preview.seek(10.5);
    emit('onStateChange',3);
    emit('onStateChange',-1);
    vi.advanceTimersByTime(1499);
    expect(stalled).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(stalled).toHaveBeenCalledOnce();
    expect(preview.lastConfirmed).toBe(4);
    expect(preview.recoveryTime).toBe(11);
    expect(preview.resumeOnFailure).toBe(true);
    emit('infoDelivery',{muted:true});
    expect(preview.resumeOnFailure).toBe(false);
    emit('infoDelivery',{muted:false});
    preview.pause();
    expect(preview.resumeOnFailure).toBe(false);
    preview.dispose();
  });
  it('offers manual playback once when autoplay is blocked',()=>{
    vi.useFakeTimers();
    const {preview,emit,blocked,commands}=mount();
    preview.play();
    emit('onReady');
    emit('onAutoplayBlocked');
    emit('onAutoplayBlocked');
    expect(blocked).toHaveBeenCalledOnce();
    expect(preview.playing).toBe(false);
    preview.play();
    expect(commands().filter(c=>c==='playVideo')).toHaveLength(2);
    preview.dispose();
  });
  it('round trips the output pre-roll and tempo and clips both boundaries', () => {
    expect(toOutput(3,sync,90)).toBe(.5);
    expect(toOutput(11,sync,90)).toBe(10.5);
    expect(toOutput(0,sync,90)).toBe(0);
    expect(toOutput(100,sync,90)).toBe(90);
    expect(toVideo(0,{...sync,offsetSeconds:-1})).toBe(0);
    for (const t of [0,.5,10,89]) expect(toOutput(toVideo(t,sync),sync,90)).toBeCloseTo(t);
  });
  it('waits for the player, follows video scrubbing and buffers without advancing local audio', async () => {
    vi.useFakeTimers();
    const {preview,transport,commands,emit} = mount();
    transport.seek(10.5);
    await transport.setLoop(true);
    transport.usePreview(preview);
    expect(transport.looping).toBe(false);
    await transport.play();
    emit('initialDelivery',{playerState:-1,currentTime:0});
    emit('onReady');
    expect(commands()).toContain('playVideo');
    expect(commands()).not.toContain('seekTo');
    emit('infoDelivery',{currentTime:0,playerState:1});
    expect(commands()).toContain('seekTo');
    emit('infoDelivery',{currentTime:11,playerState:1,playbackRate:.5});
    vi.advanceTimersByTime(200);
    expect(transport.currentTime).toBeCloseTo(10.625);
    emit('infoDelivery',{currentTime:20,playerState:3});
    vi.advanceTimersByTime(1000);
    expect(transport.currentTime).toBeCloseTo(21.75);
    emit('infoDelivery',{currentTime:5,playerState:2});
    expect(transport.currentTime).toBe(3);
    transport.seek(12);
    expect(commands().at(-1)).toBe('seekTo');
    transport.usePreview(undefined);
    expect(commands().at(-1)).toBe('pauseVideo');
    expect(transport.playing).toBe(false);
    expect(transport.currentTime).toBeCloseTo(12);
    preview.dispose();
  });
  it('previews rapid scrubbing locally, commits once and ignores stale or buffering timestamps', () => {
    vi.useFakeTimers();
    const {preview,emit,commands,stalled} = mount();
    emit('onReady');
    emit('infoDelivery',{playerState:1,currentTime:5});
    for (let t=20;t<60;t++) {preview.scrub(t);vi.advanceTimersByTime(10);}
    expect(commands()).not.toContain('seekTo');
    expect(preview.time(90)).toBeCloseTo(59);
    vi.advanceTimersByTime(220);
    expect(commands().filter(c=>c==='seekTo')).toHaveLength(1);
    emit('infoDelivery',{playerState:1,currentTime:5.2});
    expect(preview.time(90)).toBeCloseTo(59);
    emit('infoDelivery',{playerState:3,currentTime:49.8});
    vi.advanceTimersByTime(8100);
    expect(stalled).toHaveBeenCalledTimes(1);
    expect(preview.lastConfirmed).toBe(5);
    emit('infoDelivery',{playerState:1,currentTime:49.9});
    expect(preview.waiting).toBe(false);
    expect(preview.lastConfirmed).toBe(49.9);
    preview.commitScrub(59);
    expect(commands().filter(c=>c==='seekTo')).toHaveLength(1);
    preview.dispose();
  });
  it('keeps the intro, clamps a jump to the loaded duration and cancels outstanding work', () => {
    vi.useFakeTimers();
    const {preview,transport,emit,commands,stalled} = mount();
    transport.usePreview(preview);
    emit('onReady');
    emit('infoDelivery',{currentTime:0,playerState:1,duration:40});
    expect(commands()).not.toContain('seekTo');
    transport.scrub(80);
    transport.commitScrub(80);
    expect(preview.videoTime).toBeCloseTo(39.95);
    expect(commands().filter(c=>c==='seekTo')).toHaveLength(1);
    transport.scrub(7);
    preview.dispose();
    vi.advanceTimersByTime(10000);
    expect(stalled).not.toHaveBeenCalled();
    expect(commands().filter(c=>c==='seekTo')).toHaveLength(1);
  });
  it('maps irregular anchors in both directions including extrapolation',()=>{
    const settings = {...sync,points:[{midi:1,video:3},{midi:10,video:12},{midi:20,video:20}]} satisfies typeof sync & {points:import('../src/two-point-sync').SyncPoints};
    expect(toOutput(16,settings,120)).toBe(15.5);
    for (const t of [0,1,5,10.5,18,21,30]) expect(toOutput(toVideo(t,settings),settings,120)).toBeCloseTo(t);
  });
  it('rejects other senders and origins and releases listeners and timers', () => {
    vi.useFakeTimers();
    const {preview,failed,emit} = mount();
    emit('onError',150,{});
    emit('onError',150,undefined,'https://other.example');
    expect(failed).not.toHaveBeenCalled();
    emit('onError',150);
    expect(failed).toHaveBeenCalledWith(150);
    preview.dispose();
    emit('onError',101);
    vi.advanceTimersByTime(20000);
    expect(failed).toHaveBeenCalledTimes(1);
  });
});
