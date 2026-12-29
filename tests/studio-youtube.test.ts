import { afterEach, expect, it, vi } from 'vitest';
import { setLocale, translate } from '../src/i18n';
import * as recordings from '../src/recording-analysis';
import type { PerformancePlan } from '../src/types';
import { mountYouTube } from '../src/studio-youtube';
import { StudioTransport } from '../src/studio-transport';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setLocale('en', {persist:false,updateUrl:false});
});

// Exercise iframe messages through the real preview and transport. Only the
// widget and the final start of local PCM are simulated.
function setup(score:PerformancePlan|null=null, wav=false) {
  vi.useFakeTimers();
  const host = Object.assign(new EventTarget(), {setTimeout, setInterval});
  const elements = new Map<string, HTMLElement>();
  function element(id:string) {
    if (!elements.has(id)) elements.set(id, Object.assign(new EventTarget(), {
      value:'', replaceChildren() {}, setCustomValidity() {}, removeAttribute() {},
    }) as unknown as HTMLElement);
    return elements.get(id)!;
  }
  const frames:{postMessage:ReturnType<typeof vi.fn>}[] = [];
  const doc = Object.assign(new EventTarget(), {
    hidden:false, getElementById:element,
    querySelector:(selector:string) => element(selector.slice(1)),
    createElement:() => {
      const contentWindow = {postMessage:vi.fn()};
      frames.push(contentWindow);
      return {contentWindow, remove() {}};
    },
  });
  vi.stubGlobal('document',doc);
  vi.stubGlobal('window',host);
  vi.stubGlobal('location',{origin:'https://studio.example'});
  vi.stubGlobal('matchMedia',() => ({matches:false}));
  const transport = new StudioTransport({duration:250} as AudioBuffer,wav ? undefined : score ?? undefined);
  const warn = vi.fn(), info = vi.fn(), clearInfo=vi.fn();
  const studio = mountYouTube(() => transport, () => score, () => undefined,
    () => studio.update(!score,true), vi.fn(), warn, vi.fn(), info, clearInfo);
  const emit = (frame:number,event:string,info?:unknown) =>
    host.dispatchEvent(Object.assign(new Event('message'),{
      source:frames[frame], origin:'https://www.youtube.com', data:JSON.stringify({event,info}),
    }));
  return {studio,transport,element,doc,frames,emit,warn,info,clearInfo};
}

it('keeps the video clock active while the opening locks editing',async()=>{
  const {studio,transport,element,emit} = setup();
  studio.connectVideo('A12_b-34567');
  await transport.play();
  emit(0,'onReady');
  emit(0,'onStateChange',1);
  emit(0,'infoDelivery',{currentTime:0,playerState:1});
  emit(0,'infoDelivery',{currentTime:2,playerState:1});
  studio.update(true,true);
  expect(element('youtube-dock').inert).toBe(false);
  expect((element('youtube-offset') as HTMLInputElement).disabled).toBe(true);
  expect(transport.playing).toBe(true);
  expect(transport.currentTime).toBeCloseTo(2.5);
  studio.disconnect();
});

it.each([0,5])('retries startup failure %i once and then resumes local audio',async code=>{
  const {studio,transport,frames,emit,warn} = setup();
  studio.connectVideo('A12_b-34567');
  await transport.play();
  const resume = vi.spyOn(transport,'play').mockResolvedValue();
  if (code) emit(0,'onError',code);
  else vi.advanceTimersByTime(15000);
  expect(frames).toHaveLength(2);
  emit(0,'onError',5);
  expect(resume).not.toHaveBeenCalled();
  emit(1,'onError',5);
  expect(frames).toHaveLength(2);
  expect(resume).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenCalledOnce();
});

it.each(['pause','hide'])('does not restart after %s during startup',async action=>{
  const {studio,transport,frames,doc,emit} = setup();
  studio.connectVideo('A12_b-34567');
  await transport.play();
  if (action==='pause') transport.pause();
  else doc.hidden=true;
  const resume=vi.spyOn(transport,'play').mockResolvedValue();
  emit(0,'onError',5);
  expect(frames).toHaveLength(1);
  expect(resume).not.toHaveBeenCalled();
});

it.each(['matched','no fit','cancel'])('keeps a standalone MP3 clock local to the active song (%s)',async outcome=>{
  const {studio,transport,element,warn}=setup({duration:200,hits:[]} as unknown as PerformancePlan);
  const source={recording:{videoId:'',buffer:{duration:220} as AudioBuffer,delay:0}};
  vi.spyOn(recordings,'prepareFile').mockResolvedValue(source);
  const fit=vi.spyOn(recordings,'analyseRecording').mockResolvedValue(outcome==='matched'
    ? [{midi:1,video:3},{midi:191,video:193}] : null);
  const attach=vi.spyOn(transport,'useRecording');
  const input=element('youtube-mp3');
  Object.assign(input,{files:[new File(['audio'],'local.mp3')]});
  const pending=input.onchange!(new Event('change'));
  if(outcome==='cancel')studio.releaseRecording();
  await pending;
  expect(studio.settings).toBeUndefined();
  expect(studio.tabAudio).toBe(outcome!=='cancel');
  if(outcome==='cancel'){
    expect(attach).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  } else {
    expect(fit).toHaveBeenCalledOnce();
    expect(attach.mock.calls[0][0]?.sync.offsetSeconds).toBe(outcome==='matched'?2:0);
    expect(warn).toHaveBeenCalledTimes(outcome==='matched'?0:1);
  }
});

it.each([
  ['http://127.0.0.1:5565',150,'localhost'],
  ['http://[::1]:5417',101,'localhost'],
  ['http://localhost:5417',150,'another video'],
  ['https://studio.example',101,'another video'],
  ['https://studio.example',153,'referrer'],
] as const)('identifies an embed refusal on %s (%i) without retrying', async (origin,code,hint)=>{
  const {studio,transport,frames,emit,warn}=setup();
  vi.stubGlobal('location',new URL(origin));
  studio.connectVideo('A12_b-34567');
  await transport.play();
  const resume=vi.spyOn(transport,'play').mockResolvedValue();
  emit(0,'onError',code);
  expect(frames).toHaveLength(1);
  expect(resume).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenCalledOnce();
  const [message,action]=warn.mock.calls[0];
  expect(message).toContain(String(code));
  expect(message).toContain(hint);
  expect(action.label).toBe('Reconnect');
  if(hint!=='localhost') expect(message).not.toContain('localhost');
  expect(location.origin).toBe(origin);
});

it.each(['en','ko','ja'] as const)('preserves a manual connection’s sync and position on 150 (%s)',locale=>{
  setLocale(locale,{persist:false,updateUrl:false});
  const {studio,transport,element,emit,warn}=setup();
  vi.stubGlobal('location',new URL('http://127.0.0.1:5417'));
  const sync={videoId:'A12_b-34567',offsetSeconds:3,tempoPercent:112};
  studio.restore(sync);
  transport.seek(18);
  const connect=element('youtube-connect');
  connect.onclick!(new Event('click') as PointerEvent);
  emit(0,'onError',150);
  const [message,action]=warn.mock.calls[0];
  expect(translate(message)).toMatch(/150.*localhost/);
  if(locale!=='en')expect(translate(message)).not.toBe(message);
  expect(action.label).toBe('Resume with local audio');
  expect(studio.settings).toEqual(sync);
  expect(transport.playing).toBe(false);
  expect(transport.currentTime).toBeCloseTo(18);
});

it.each(['playing','paused','replaced'])('explains a hidden-tab pause only on return (%s)',async state=>{
  const {studio,transport,frames,doc,emit,info,warn}=setup();
  studio.connectVideo('A12_b-34567');
  await transport.play();
  emit(0,'onReady');
  emit(0,'infoDelivery',{currentTime:9,playerState:1});
  if(state==='paused')emit(0,'onStateChange',2);
  doc.hidden=true;
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(info).not.toHaveBeenCalled();
  expect(JSON.parse(frames[0].postMessage.mock.lastCall![0]).func).toBe('pauseVideo');
  emit(0,'onStateChange',2);
  if(state==='replaced')studio.restore();
  doc.hidden=false;
  doc.dispatchEvent(new Event('visibilitychange'));
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(info).toHaveBeenCalledTimes(state==='playing'?1:0);
  expect(warn).not.toHaveBeenCalled();
  expect(transport.playing).toBe(false);
  expect(frames[0].postMessage.mock.calls.filter(([raw])=>JSON.parse(raw).func==='playVideo')).toHaveLength(1);
  studio.disconnect();
});


it.each(['normal','zero timestamp','muted','zero volume','hidden','paused','seeking','short clip','outro','WAV','unmatched','no clock','blocked'])(
  'handles an embedded ending once without shifting the score (%s)',async mode=>{
    const score={duration:249,hits:[{time:1},{time:244}]} as PerformancePlan;
    const {studio,transport,element,doc,emit,warn}=setup(score,mode==='WAV');
    const points=[{midi:1,video:4},{midi:120,video:123},{midi:230,video:232}] as const;
    const sync={videoId:'A12_b-34567',offsetSeconds:3,tempoPercent:100};
    if(mode!=='unmatched') Object.assign(sync,{points});
    studio.restore(sync);
    studio.connectVideo(sync.videoId);
    await transport.play();
    emit(0,'onReady');
    const duration=mode==='short clip'?180:mode==='outro'?255:240;
    emit(0,'infoDelivery',{playerState:1,currentTime:0,duration});
    emit(0,'infoDelivery',{playerState:1,currentTime:duration-(mode==='no clock'?10:.2),
      muted:mode==='muted',volume:mode==='zero volume'?0:80});
    if(mode==='hidden')doc.hidden=true;
    if(mode==='paused')transport.pause();
    if(mode==='seeking')transport.seek(0);
    const play=vi.spyOn(transport,'play').mockImplementation(async(_,blocked)=>{
      if(mode==='blocked')blocked?.();
    });
    if(mode==='zero timestamp')emit(0,'infoDelivery',{playerState:0,currentTime:0});
    else emit(0,'onStateChange',0);
    emit(0,'onStateChange',0);
    const resume=['normal','zero timestamp','blocked'].includes(mode);
    expect(play).toHaveBeenCalledTimes(resume?1:0);
    if(resume){
      expect(element('youtube-dock').hidden).toBe(true);
      expect(transport.currentTime).toBeCloseTo(230+8*110/109+.5);
      expect(play.mock.calls[0][0]).toBe(transport.currentTime);
      expect(studio.settings).toEqual(sync);
    }
    expect(warn).toHaveBeenCalledTimes(mode==='blocked'?1:0);
    studio.disconnect();
  });


it.each(['en','ko','ja'] as const)('reports a player pause once with a guarded resume action in %s',async locale=>{
  setLocale(locale,{persist:false,updateUrl:false});
  const {studio,transport,frames,emit,info,clearInfo}=setup();
  studio.connectVideo('A12_b-34567');
  await transport.play();
  emit(0,'onReady');
  emit(0,'infoDelivery',{currentTime:0,playerState:1});
  emit(0,'infoDelivery',{currentTime:45,playerState:1});
  emit(0,'onStateChange',2);
  emit(0,'infoDelivery',{currentTime:45.9,playerState:2});
  await vi.advanceTimersByTimeAsync(599);
  expect(info).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(info).toHaveBeenCalledOnce();
  const [title,action]=info.mock.calls[0];
  expect(translate(title)).toContain('00:45');
  if (locale!=='en') {
    expect(translate(title)).not.toBe(title);
    expect(translate(action.label)).not.toBe(action.label);
  }
  expect(transport.playing).toBe(false);
  expect(transport.currentTime).toBeCloseTo(46.4);
  const plays=()=>frames[0].postMessage.mock.calls.filter(([raw])=>JSON.parse(raw).func==='playVideo').length;
  expect(plays()).toBe(1);
  action.run();
  expect(clearInfo).toHaveBeenCalledOnce();
  expect(plays()).toBe(2);
  emit(0,'infoDelivery',{currentTime:47,playerState:1});
  emit(0,'onStateChange',2);
  await vi.advanceTimersByTimeAsync(750);
  action.run();
  expect(plays()).toBe(2);
  studio.disconnect();
  info.mock.calls[1][1].run();
  expect(plays()).toBe(2);
});

it.each(['studio','transient','seek','scrub','disconnect','ended','hidden'])(
  'does not confuse %s with an ongoing player pause',async kind=>{
    const {studio,transport,emit,doc,info}=setup();
    studio.connectVideo('A12_b-34567');
    await transport.play();
    emit(0,'onReady');
    emit(0,'infoDelivery',{currentTime:0,playerState:1});
    emit(0,'infoDelivery',{currentTime:120,playerState:1});
    if(kind==='studio')transport.pause();
    if(kind==='seek')transport.seek(42);
    if(kind==='scrub')transport.scrub(42);
    emit(0,'infoDelivery',{currentTime:kind==='seek'?41.5:120,playerState:2});
    if(kind==='transient')emit(0,'onStateChange',1);
    if(kind==='ended')emit(0,'onStateChange',0);
    if(kind==='disconnect')studio.disconnect();
    if(kind==='hidden'){
      doc.hidden=true;
      doc.dispatchEvent(new Event('visibilitychange'));
    }
    await vi.advanceTimersByTimeAsync(1000);
    expect(info).not.toHaveBeenCalled();
    if(kind==='hidden'){
      doc.hidden=false;
      doc.dispatchEvent(new Event('visibilitychange'));
      expect(info).toHaveBeenCalledOnce();
      expect(info.mock.calls[0][0]).toMatch(/hidden.*02:00/);
      expect(transport.playing).toBe(false);
    }
    studio.disconnect();
  });
