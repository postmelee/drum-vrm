import { afterEach, describe, expect, it, vi } from 'vitest';
import { StudioTransport } from '../src/studio-transport';
import { toOutput, toVideo, YouTubePreview } from '../src/youtube-preview';

const sync = {videoId: 'A12_b-34567', offsetSeconds: 3, tempoPercent: 125};
const origin = 'https://www.youtube.com';

function mount(hasBackup = false, site = 'https://studio.example') {
  const player = { postMessage: vi.fn() };
  const frame = {contentWindow: player, remove:vi.fn()};
  const host = new EventTarget();
  Object.assign(host, {setTimeout, setInterval});
  vi.stubGlobal('window',host);
  vi.stubGlobal('location',new URL(site));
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
  it.each(['http://localhost:5417','http://127.0.0.1:5417','https://studio.example'])('identifies the actual embedding origin %s', site=>{
    vi.useFakeTimers();
    const {preview}=mount(false,site);
    const url=new URL(preview.frame.src);
    expect(url.origin).toBe(origin);
    expect(url.searchParams.get('origin')).toBe(site);
    expect(preview.frame.referrerPolicy).toBe('strict-origin-when-cross-origin');
    preview.dispose();
  });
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


it('samples the middle of each displayed YouTube frame without moving the transport',()=>{
  vi.useFakeTimers();
  const {preview,transport,emit}=mount();
  transport.usePreview(preview);
  emit('onReady');
  emit('infoDelivery',{playerState:1,currentTime:0,duration:100});
  emit('infoDelivery',{playerState:1,currentTime:5,duration:100,playbackRate:.5});
  vi.advanceTimersByTime(100);
  const position=transport.currentTime;
  for(let i=0;i<100;i++)expect(transport.displayTime(16)).toBeCloseTo(position+.008*.5*1.25,7);
  expect(transport.displayTime(45)).toBeCloseTo(position+1/60*.5*1.25,7);
  expect(transport.displayTime(90)).toBe(position);
  expect(transport.displayTime(NaN)).toBe(position);
  expect(transport.currentTime).toBe(position);
  vi.advanceTimersByTime(400);
  expect(transport.displayTime(16)).toBe(transport.currentTime);
  emit('infoDelivery',{playerState:3,currentTime:6});
  expect(transport.displayTime(16)).toBe(transport.currentTime);
  emit('infoDelivery',{playerState:2,currentTime:6});
  expect(transport.displayTime(16)).toBe(transport.currentTime);
  emit('infoDelivery',{playerState:1,currentTime:7});
  transport.scrub(11);
  expect(transport.displayTime(16)).toBe(transport.currentTime);
  transport.commitScrub(11);
  expect(transport.displayTime(16)).toBe(transport.currentTime);
  preview.dispose();
});

it('maps a presentation interval across a variable tempo boundary at player speed',()=>{
  vi.useFakeTimers();
  const {preview,emit}=mount();
  Object.assign(preview.sync,{points:[{midi:0,video:0},{midi:3,video:3},{midi:5,video:7}]});
  emit('onReady');
  emit('infoDelivery',{currentTime:2.995,playerState:1,playbackRate:2});
  expect(preview.displayTime(90,10)).toBeCloseTo(3.5025,6);
  expect(preview.videoTime).toBeCloseTo(2.995,6);
  preview.pause();
  expect(preview.displayTime(90,10)).toBeCloseTo(3.495,6);
  preview.dispose();
});

it('follows a matched outro without moving the opening or clamping the studio early',()=>{
  vi.useFakeTimers();
  const {preview,emit,commands}=mount();
  const transport=new StudioTransport({duration:90} as AudioBuffer,
    {hits:[{time:0},{time:88}],controls:[{timeUs:88_250_000}]});
  Object.assign(preview.sync,{points:[{midi:0,video:2},{midi:10,video:12},{midi:88,video:90}]});
  transport.seek(89.5);
  transport.usePreview(preview);
  emit('initialDelivery',{duration:101,playerState:-1,currentTime:0});
  expect(preview.videoTime).toBeCloseTo(95.75);
  expect(transport.currentTime).toBeCloseTo(89.5);
  emit('onReady');
  emit('infoDelivery',{playerState:1,currentTime:0});
  expect(commands()).toContain('seekTo');
  emit('infoDelivery',{playerState:1,currentTime:95.75});
  expect(transport.currentTime).toBeCloseTo(89.5);
  expect(preview.recoveryOutput(0,90)).toBeCloseTo(89.5);
  for(const [video,output] of [[0,0],[2,.5],[90,88.5],[90.5,89],[95.75,89.5],[101,90]]) {
    emit('infoDelivery',{playerState:1,currentTime:video});
    expect(transport.currentTime).toBeCloseTo(output,7);
  }
  emit('onStateChange',0);
  expect(transport.currentTime).toBe(90);
  transport.seek(0);
  expect(preview.videoTime).toBe(0);
  preview.dispose();
});

it('keeps the original clock for short videos, unrelated endings and manual offsets',()=>{
  vi.useFakeTimers();
  const {preview,emit}=mount();
  const transport=new StudioTransport({duration:90} as AudioBuffer,{hits:[{time:88}]});
  transport.usePreview(preview);
  emit('onReady');
  emit('infoDelivery',{currentTime:0,playerState:1});
  emit('infoDelivery',{currentTime:95,playerState:1,duration:101});
  expect(transport.currentTime).toBe(90);
  Object.assign(preview.sync,{points:[{midi:0,video:2},{midi:10,video:12},{midi:88,video:90}]});
  emit('infoDelivery',{currentTime:95,playerState:1,duration:115});
  expect(transport.currentTime).toBe(90);
  emit('infoDelivery',{currentTime:87,playerState:1,duration:87});
  expect(transport.currentTime).toBeCloseTo(85.5);
  expect(transport.hasRemainingDrums(transport.currentTime)).toBe(true);
  emit('infoDelivery',{currentTime:95,playerState:1,duration:101});
  expect(transport.currentTime).toBeLessThan(90);
  delete preview.sync.points;
  expect(transport.currentTime).toBe(90);
  preview.dispose();
});

it.each([.5,1,2])('keeps one visible crossing through delayed reports at %sx',speed=>{
  vi.useFakeTimers();
  const {preview,emit}=mount();
  Object.assign(preview.sync,{points:[{midi:0,video:0},{midi:10,video:10},{midi:16,video:18}]});
  const start=10-.24*speed;
  emit('infoDelivery',{currentTime:start,playerState:1,playbackRate:speed,duration:70});
  const frames=[preview.displayTime(90,8)];
  for (let i=1;i<=125;i++) {
    vi.advanceTimersByTime(8);
    if (i===31 || i===65 || i===98) {
      const report=start+(i*.008-(i===31 ? .026 : 0))*speed;
      emit('infoDelivery',{currentTime:report,playerState:1});
      expect(preview.videoTime).toBeCloseTo(report,8);
      expect(preview.lastConfirmed).toBe(report);
    }
    frames.push(preview.displayTime(90,8));
  }
  let crossings=0;
  for(let i=1;i<frames.length;i++) {
    const step=toVideo(frames[i],preview.sync)-toVideo(frames[i-1],preview.sync);
    expect(step).toBeGreaterThanOrEqual(.008*speed*.85-1e-9);
    expect(step).toBeLessThanOrEqual(.008*speed*1.15+1e-9);
    if (frames[i-1]<10.5 && frames[i]>=10.5) crossings++;
  }
  expect(crossings).toBe(1);
  expect(Math.abs(toVideo(frames.at(-1)!,preview.sync)-preview.videoTime-.004*speed)).toBeLessThan(.003);
  vi.advanceTimersByTime(500);
  expect(preview.displayTime(90,8)).toBe(preview.time(90));
  preview.dispose();
});

it('discards presentation history on small seeks, buffering, rate changes and large jumps',()=>{
  vi.useFakeTimers();
  const {preview,emit}=mount();
  emit('onReady');
  emit('infoDelivery',{currentTime:10,playerState:1,duration:100});
  const draw=()=>preview.displayTime(90,10);
  const expected=(t:number)=>toOutput(t,preview.sync,90);
  draw();
  vi.advanceTimersByTime(10);
  preview.seek(expected(9.97));
  emit('infoDelivery',{currentTime:9.97,playerState:1});
  expect(draw()).toBeCloseTo(expected(9.975),8);
  vi.advanceTimersByTime(10);
  emit('infoDelivery',{currentTime:9.95,playerState:3});
  expect(draw()).toBeCloseTo(expected(9.95),8);
  emit('infoDelivery',{currentTime:9.94,playerState:1});
  expect(draw()).toBeCloseTo(expected(9.945),8);
  vi.advanceTimersByTime(10);
  emit('infoDelivery',{currentTime:9.92,playerState:1,playbackRate:.5});
  expect(draw()).toBeCloseTo(expected(9.9225),8);
  vi.advanceTimersByTime(10);
  emit('infoDelivery',{currentTime:8,playerState:1});
  expect(draw()).toBeCloseTo(expected(8.0025),8);
  preview.dispose();
});
