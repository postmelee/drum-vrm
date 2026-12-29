import { bindText, msg, translate } from './i18n';
import { mountMatches } from './studio-matches';
import { mountSharedTiming } from './studio-shared-timing';
import { lookupTiming, syncKey, validatedTiming } from './sync-library';
import { manualRecordingClock, prepareFile, analyseRecording, analyseVideo, type AnalysisPreview } from './recording-analysis';
import { fitVideo, MAX_SYNC_POINTS, type SyncPoints } from './two-point-sync';
import { clockText, songAtOutput } from './studio-time';
import type { PerformancePlan } from './types';
import { videoId, scoreUrl } from './landing-links';
import type { NoticeAction } from './notification-store';
import { YouTubePreview, toOutput, type VideoSync } from './youtube-preview';
import type { StudioTransport } from './studio-transport';

// A refusal applies to this embed. Never rewrite the iframe origin or navigate
// away from a project just because a different local host might work.
function embedRestriction(code: number) {
  if (code === 153) return msg('YouTube could not identify this site (153). Check the referrer policy.',
    'YouTube가 사이트를 식별하지 못했습니다(153). 리퍼러 정책을 확인하세요.');
  if (code !== 101 && code !== 150) return;
  if (location.hostname === '127.0.0.1' || location.hostname === '[::1]') {
    return msg('YouTube blocked playback here ({0}). Save your project and try localhost.',
      '현재 주소에서 YouTube 재생이 제한됐습니다({0}). 프로젝트를 저장하고 localhost로 접속해 보세요.', code);
  }
  return msg('YouTube blocked embedded playback ({0}). Try another video.',
    'YouTube에서 외부 재생을 차단했습니다({0}). 다른 영상을 선택하세요.', code);
}

export function mountYouTube(audio: () => StudioTransport | null, plan: () => PerformancePlan | null,
  midiHash: () => string | undefined,
  refresh: () => void, collapse: () => void, warn: (message: string, action?: NoticeAction) => void, success: (message: string) => void,
  info: (message: string, action?: NoticeAction) => void, clearInfo?: () => void) {
  const firstHit = () => plan()?.hits[0]?.time;
  const field = (id: string) => document.querySelector<HTMLInputElement>('#youtube-' + id)!;
  const button = (id: string) => document.querySelector<HTMLButtonElement>('#youtube-' + id)!;
  const url = field('url'), offset = field('offset'), tempo = field('tempo');
  const dock = document.getElementById('youtube-dock')!;
  const settings = document.getElementById('youtube-sync')!;
  const loop = document.querySelector<HTMLButtonElement>('#loop')!;
  const volume = document.querySelector<HTMLInputElement>('#volume')!;
  let sync: VideoSync | undefined;
  let preview: YouTubePreview | undefined;
  let pausedWhenHidden = false;
  let pauseTimer: number | undefined;
  let pauseNotice = 0;
  function clearPause() {
    clearTimeout(pauseTimer);
    pauseTimer=undefined;
    if (pauseNotice) {
      pauseNotice=0;
      clearInfo?.();
    }
  }
  let noticeSequence=0;
  function offerResume(session:YouTubePreview, hidden:boolean) {
    // A tab can return before the iframe acknowledges our pause or seek.
    if (session!==preview || session.wantsPlayback || (!hidden && session.waiting) || document.hidden || dock.inert) return;
    const token=pauseNotice=++noticeSequence;
    const at=clockText(session.videoTime);
    const title=hidden
      ? msg('Tab hidden. YouTube paused at {0}.','탭이 가려져 YouTube가 {0}에 멈췄습니다.',at)
      : msg('YouTube player paused at {0}.','YouTube 플레이어가 {0}에 멈췄습니다.',at);
    info(title,{label:msg('Resume video','이어 재생'),run:()=>{
      if (token===pauseNotice && session===preview && !session.wantsPlayback && (hidden || !session.waiting)
        && !document.hidden && !dock.inert) session.play();
    }});
  }
  let prepared: AnalysisPreview | undefined;
  let continuous=false;
  const continuousButton=button('continuous');
  const defaultClock = {videoId:'',offsetSeconds:0,tempoPercent:100};
  let fileClock:VideoSync=defaultClock;
  function releaseRecording() {
    analysis?.abort();
    analysis=undefined;
    if (continuous) disconnect();
    prepared=undefined;
    fileClock=defaultClock;
    field('mp3').value='';
    field('recording').value='';
    refresh();
  }
  button('release').onclick=releaseRecording;
  button('load-mp3').onclick=()=>field('mp3').click();
  field('mp3').onchange=async()=>{
    const file=field('mp3').files?.[0];
    field('mp3').value='';
    const current=audio();
    if (!file || analysis || !current || button('load-mp3').disabled) return;
    const task=analysis=new AbortController();
    refresh();
    try {
      const score=plan(), video=sync;
      const loaded=await prepareFile(file,video?.videoId ?? '',task.signal);
      // A standalone recording can have a different intro or ending from
      // the video. Its fitted clock belongs only to this tab and this file.
      const localFit=!video && score && await analyseRecording(loaded,score,task.signal).catch(()=>null);
      if (task.signal.aborted || current!==audio() || video!==sync || score!==plan()) return;
      const resume=current.playing;
      fileClock=(localFit && score && validatedTiming('',localFit,score.duration)) || defaultClock;
      prepared=loaded;
      if (startRecording() && resume) resumeRecording();
      if (!video && score) {
        if (fileClock.points) success(msg('Auto-sync applied. Check the first and last hits.', '자동 보정했습니다. 처음과 끝 타격을 확인하세요.'));
        else warn(msg('No reliable match. Playing the MP3 without timing correction.', '일치하는 박자를 찾지 못해 MP3를 보정 없이 재생합니다.'));
      }
    } catch (error) {
      if (!task.signal.aborted) warn(typeof error==='string' ? error : msg('Choose a readable MP3.', '재생할 수 있는 MP3를 선택하세요.'));
    } finally {
      if (task===analysis) { analysis=undefined; refresh(); }
    }
  };
  function startRecording(position?:number) {
    const current=audio();
    if (!current || !prepared || prepared.recording.videoId!==(sync?.videoId ?? '')) return false;
    disconnect();
    continuous=true;
    current.useRecording({recording:prepared.recording,sync:sync ?? fileClock});
    if (position!==undefined) current.seek(position);
    refresh();
    return true;
  }
  function resumeRecording() {
    void audio()?.play().catch(() => warn(msg('Press Play to resume audio.', '재생을 눌러 음원을 다시 시작하세요.')));
  }
  // Editing anchors moves the join with the remaining studio mix. Rebuild
  // both scheduled nodes against the updated clock at the current position.
  function timingChanged() {
    if (continuous && audio()?.playing) resumeRecording();
    refresh();
  }
  if (continuousButton) continuousButton.onclick=()=>{
    const resume=audio()?.playing;
    if (startRecording() && resume) resumeRecording();
  };
  let analysis: AbortController | undefined;
  let beforeAnalysis: VideoSync | undefined;
  const shared=mountSharedTiming(()=>sync,midiHash,()=>plan()?.duration ?? 0,replaceTiming,refresh,warn,success);
  settings.addEventListener('input',()=>shared?.cancel());
  settings.addEventListener('click',()=>shared?.cancel());
  const storageKey = () => sync && syncKey(midiHash(),sync.videoId);
  function storeTiming(remove:boolean) {
    const key = storageKey();
    if (!key) return;
    try {
      if (remove) localStorage.removeItem(key);
      else if (sync?.points) localStorage.setItem(key,JSON.stringify(sync.points));
      else return;
    } catch {
      warn(msg('Browser storage unavailable. Save the project instead.', '브라우저에 저장할 수 없습니다. 프로젝트로 저장하세요.'));
      return;
    }
    refresh();
    success(remove ? msg('Saved timing removed','저장한 싱크를 삭제했습니다')
      : msg('Timing saved for this MIDI and video','이 MIDI와 영상의 싱크를 저장했습니다'));
  }
  button('remember').onclick = () => storeTiming(false);
  button('forget').onclick = () => storeTiming(true);

  const point = (key:string, kind:string) => document.querySelector<HTMLInputElement>(`#sync-${key}-${kind}`)!;
  const keys = ['a','b'];
  const matches = mountMatches(url, id => {
    disconnect();
    url.value = 'https://youtu.be/'+id;
    refresh();
    if (audio()) button('connect').click();
  },warn);

  function disconnect() {
    shared?.cancel();
    if (continuous) {
      audio()?.useRecording(undefined);
      continuous=false;
    }
    if (!preview) return;
    audio()?.usePreview(undefined);
    preview.dispose();
    preview = undefined;
    pausedWhenHidden = false;
    dock.hidden = true;
  }
  function restore(saved?: VideoSync, recording?:AnalysisPreview, fromCommunity=false) {
    fileClock=defaultClock;
    prepared=recording;
    shared?.reset();
    analysis?.abort();
    analysis = undefined;
    beforeAnalysis = undefined;
    disconnect();
    matches.clear();
    sync = saved ? {...saved} : undefined;
    if (fromCommunity && saved) shared?.applied({videoId:saved.videoId,offsetSeconds:0,tempoPercent:100});
    showTiming(sync);
    url.value = sync ? 'https://youtu.be/' + sync.videoId : '';
    url.setCustomValidity('');
  }
  function showTiming(saved?: VideoSync) {
    for (const [index,key] of keys.entries()) {
      const i = index ? (saved?.points?.length ?? 2)-1 : 0;
      point(key,'midi').value = String(saved?.points?.[i].midi ?? '');
      point(key,'video').value = String(saved?.points?.[i].video ?? '');
    }
    document.querySelector<HTMLDetailsElement>('#sync-points')!.open = !!saved?.points;
    offset.value = String(saved?.offsetSeconds ?? 0);
    tempo.value = String(saved?.tempoPercent ?? 100);
  }
  // Keep the reference held by the active preview clock.
  function replaceTiming(next: VideoSync, newAudio?: AnalysisPreview) {
    if (!sync) return;
    delete sync.points;
    Object.assign(sync,next);
    showTiming(sync);
    if (newAudio) {
      prepared=newAudio;
      if (continuous) {
        const playing=audio()?.playing;
        startRecording();
        if (playing) resumeRecording();
        return;
      }
    }
    timingChanged();
  }
  const recording = field('recording');
  button('analyse').onclick = () => {
    if (analysis) { analysis.abort(); analysis=undefined; refresh(); }
    else recording.click();
  };
  button('undo').onclick = () => {
    if (!beforeAnalysis) return;
    const prior = beforeAnalysis;
    beforeAnalysis=undefined;
    replaceTiming(prior);
  };
  const videoAnalysis=button('video-analysis');
  if (videoAnalysis) videoAnalysis.onclick=()=>void runAnalysis();
  recording.onchange = () => {
    const file=recording.files?.[0];
    recording.value='';
    if (file) void runAnalysis(file);
  };
  async function runAnalysis(file?:File) {
    const current=plan(), target=sync;
    if (!current || !target || analysis || button('analyse').disabled) return;
    const task = new AbortController();
    analysis=task;
    refresh();
    try {
      const loaded=file && await prepareFile(file,target.videoId,task.signal);
      const points=loaded ? await analyseRecording(loaded,current,task.signal)
        : import.meta.env.DEV && import.meta.env.VIDEO_ANALYSIS
          ? await analyseVideo(target.videoId,current,task.signal,prepared) : null;
      if (task.signal.aborted || plan()!==current || sync!==target) return;
      const next=validatedTiming(target.videoId,points,current.duration);
      if (!next) {
        warn(msg('No reliable match. Check the recording or use sync anchors.', '일치하는 박자를 찾기 어렵습니다. 음원을 확인하거나 기준점을 지정하세요.'));
        return;
      }
      beforeAnalysis=structuredClone(target);
      shared?.reset();
      replaceTiming(next,loaded);
      success(msg('Auto-sync applied. Check the first and last hits.', '자동 보정했습니다. 처음과 끝 타격을 확인하세요.'));
    } catch (error) {
      if (!task.signal.aborted) warn(typeof error==='string' ? error :
        msg('Audio analysis failed. Try another recording.', '음원 분석에 실패했습니다. 다른 파일을 선택하세요.'));
    } finally {
      if (task===analysis) { analysis=undefined; refresh(); }
    }
  };
  // A dropped recording updates or connects YouTube sync anchors when a video ID is paired,
  // or drives Web Audio directly when playing without a paired video.
  async function attachFile(file:File,signal:AbortSignal,firstAt?:number,preferredVideoId?:string,autoPlay=false) {
    const transport=audio(), score=plan();
    if (!score || !transport || analysis) throw msg('Finish the current operation first.', '진행 중인 작업을 먼저 마쳐 주세요.');
    const task=analysis=new AbortController();
    const combined=AbortSignal.any([signal,task.signal]);
    refresh();
    try {
      const activeSync=preview && sync ? sync : undefined;
      const pairedId=preferredVideoId && videoId('https://youtu.be/'+preferredVideoId);
      const targetVideoId=activeSync?.videoId || pairedId || videoId(url.value) || '';
      const loaded=await prepareFile(file,targetVideoId,combined);
      const points=firstAt===undefined ? await analyseRecording(loaded,score,combined) : null;
      combined.throwIfAborted();
      if (transport!==audio() || score!==plan() || !score.hits.length) throw Error('stale');
      const first=score.hits[0].time, duration=loaded.recording.buffer.duration;
      const clock=firstAt===undefined ? validatedTiming(targetVideoId,points,score.duration)
        : manualRecordingClock(first,firstAt,duration,targetVideoId);
      if (!clock) return {first,duration};
      if (targetVideoId) {
        if (activeSync && preview && sync===activeSync) {
          beforeAnalysis=structuredClone(activeSync);
          shared?.reset();
          replaceTiming(clock,loaded);
          if (autoPlay && !preview.playing) preview.play();
          return {anchors:points?.length ?? 0,youtubeSynced:true};
        }
        const wasPlaying=transport.playing;
        const position=transport.pause();
        if (analysis===task) analysis=undefined;
        restore(clock,loaded);
        transport.seek(position);
        connect(true);
        if (preview && (wasPlaying || autoPlay)) preview.play();
        return {anchors:points?.length ?? 0,youtubeSynced:true};
      }
      const position=transport.currentTime;
      const resume=transport.playing || autoPlay;
      restore(undefined,loaded);
      fileClock=clock;
      startRecording(position);
      if (resume && position<transport.buffer.duration) resumeRecording();
      return {anchors:points?.length ?? 0,youtubeSynced:false};
    } finally {
      if (analysis===task) analysis=undefined;
      refresh();
    }
  }
  function update(locked: boolean, allowPreview = false) {
    const importScore=document.querySelector<HTMLButtonElement>('#mcp-play');
    if (importScore) {
      importScore.hidden=!scoreUrl(url.value);
      importScore.disabled=locked;
    }
    if (locked && analysis) { analysis.abort(); analysis=undefined; }
    button('analyse').disabled = locked || !plan();
    if (videoAnalysis) videoAnalysis.disabled=locked || !plan() || !!analysis || videoId(url.value)!==sync?.videoId;
    bindText(button('analyse'),analysis ? msg('Cancel analysis','분석 취소') : msg('Auto-sync from audio…','음원으로 자동 보정…'));
    button('undo').hidden = !beforeAnalysis;
    button('undo').disabled = locked || !!analysis;
    const active = !!preview;
    // The temporary opening already has its final audio clock. Keep editing
    // locked until motion review finishes, but allow joining a video now.
    const playbackLocked = locked && !allowPreview;
    dock.inert = playbackLocked;
    if (playbackLocked && preview?.playing) preview.pause();
    locked ||= !!analysis;
    shared?.update(locked);
    settings.hidden = !sync;
    button('load-mp3').disabled=locked || !audio();
    button('release').hidden=!prepared;
    button('release').disabled=locked;
    if (continuousButton) {
      continuousButton.hidden=!prepared || continuous || videoId(url.value)!==sync?.videoId;
      continuousButton.disabled=locked;
    }
    const badge=document.getElementById('recording-badge');
    if (badge) badge.hidden=!continuous;
    button('stop').hidden = !active && !continuous;
    button('clear').hidden = !sync || active || continuous;
    url.disabled = locked || active || continuous;
    matches.update(locked);
    const count = sync?.points?.length ?? 0;
    const key = storageKey();
    let stored: string | null = null;
    try { if (key) stored = localStorage.getItem(key); } catch { /* Storage may be disabled. */ }
    button('remember').hidden = !key || count < 2 || stored === JSON.stringify(sync?.points);
    button('forget').hidden = stored === null;
    button('remember').disabled = button('forget').disabled = locked;
    const label = document.getElementById('sync-count')!;
    label.hidden = count <= 2;
    if (!label.hidden) bindText(label,msg('Variable tempo · {0} anchors','구간별 속도 보정 · 기준점 {0}개',String(count)));
    const add = document.querySelector<HTMLButtonElement>('#sync-add')!;
    add.hidden = count < 2;
    add.disabled = locked || count >= MAX_SYNC_POINTS;
    for (const key of keys) {
      point(key,'note').disabled = locked || firstHit() === undefined;
      point(key,'time').disabled = locked || !active;
      point(key,'midi').disabled = point(key,'video').disabled = locked;
    }
    document.querySelector<HTMLButtonElement>('#sync-apply')!.disabled = locked || !plan();
    button('connect').hidden = active;
    button('connect').disabled = playbackLocked || !!analysis || !audio();
    button('stop').disabled = playbackLocked;
    for (const id of ['clear','earlier','later']) button(id).disabled = locked;
    button('first').disabled = locked || !active || count > 2 || firstHit() === undefined;
    offset.disabled = locked;
    tempo.disabled = locked || count > 2;
    volume.disabled = active;
    if (active || continuous) loop.disabled = true;
  }
  url.oninput = () => { url.setCustomValidity(''); refresh(); };
  url.onkeydown = event => { if (event.key === 'Enter') {
    const importScore=document.querySelector<HTMLButtonElement>('#mcp-play');
    if (importScore && scoreUrl(url.value)) { importScore.click(); return; }
    if (!audio() || scoreUrl(url.value)) document.getElementById('song-find')!.click();
    else button('connect').click();
  } };
  function connect(automatic=false, retry=false) {
    const id = videoId(url.value), current = audio();
    if (!current) return;
    if (scoreUrl(url.value)) { document.getElementById('song-find')!.click(); return; }
    if (!id) {
      url.setCustomValidity(translate(msg('Enter a YouTube video link (https).', 'YouTube 영상 링크(https)를 입력하세요.')));
      url.reportValidity();
      return;
    }
    let findShared=false;
    if (id !== sync?.videoId) {
      const saved = lookupTiming(midiHash(),id,plan()?.duration ?? 0);
      restore(saved ?? {videoId:id, offsetSeconds:0, tempoPercent:100});
      if (saved) success(msg('Saved timing applied','저장된 싱크를 적용했습니다'));
      else findShared=true;
    }
    const switching=(continuous || automatic) && current.playing;
    if (continuous) disconnect();
    const settingsAtStart = sync!;
    const startPosition=current.currentTime;
    const recover = () => {
      const position = session.recoveryOutput(startPosition,current.buffer.duration);
      disconnect();
      audio()?.seek(position);
      refresh();
    };
    const switchToPrepared = (): boolean => {
      const transport = audio();
      if (session !== preview || !transport || !prepared || session.lastConfirmed === undefined) return false;
      const resume = session.resumeOnFailure && !document.hidden && !dock.inert;
      if (!startRecording(session.recoveryOutput(startPosition,transport.buffer.duration))) return false;
      if (resume) resumeRecording();
      return true;
    };
    const session: YouTubePreview = new YouTubePreview(settingsAtStart, code => {
      if (session!==preview) return;
      if (automatic && !prepared) {
        const resume=session.resumeOnFailure && !document.hidden && !dock.inert;
        recover();
        if (audio()!==current || videoId(url.value)!==id || sync!==settingsAtStart) return;
        // Only retry a transient startup failure, once, on the same song.
        if (resume && !retry && (code===0 || code===5) && session.lastConfirmed===undefined) {
          connect(true,true);
          preview?.play();
          return;
        }
        if (resume) void current.play().catch(()=>{});
        warn(embedRestriction(code) ?? msg('Could not connect YouTube. Use the studio drums or reconnect.', 'YouTube에 연결하지 못했습니다. 드럼만 듣거나 다시 연결하세요.'), {
          label:msg('Reconnect','다시 연결'),run:()=>{
            if (!preview && audio()===current && !button('connect').disabled && videoId(url.value)===id && sync===settingsAtStart) connect(true);
          },
        });
        return;
      }
      if (code === 5) {
        if (switchToPrepared()) {
          success(msg('YouTube error 5 · Switched to the prepared track','YouTube 오류 5 · 준비한 음원으로 전환했습니다'));
          return;
        }
        recover();
        warn(msg('YouTube playback failed (5). Returned to the last confirmed position.',
          'YouTube 재생 오류(5). 마지막으로 확인한 위치로 돌아왔습니다.'), {
          label:msg('Reconnect','다시 연결'),run:()=>{
            if (!preview && sync === settingsAtStart && videoId(url.value) === id) button('connect').click();
          },
        });
        return;
      }
      recover();
      warn(embedRestriction(code) ?? msg('YouTube unavailable ({0}). Check the link or connection.', 'YouTube 재생 불가({0}). 링크나 연결을 확인하세요.',String(code)),
        {label:msg('Resume with local audio','기존 소리로 이어 듣기'),run:()=>{
          if (!preview && !continuous && sync===settingsAtStart && audio()===current && !current.playing)
            document.querySelector<HTMLButtonElement>('#play')!.click();
        }});
    }, () => {
      if (session.resumeOnFailure && switchToPrepared()) {
        success(msg('Buffering · Switched to the prepared track', '버퍼링이 길어져 준비한 음원으로 전환했습니다'));
        return;
      }
      warn(msg('YouTube is still buffering. Wait or return to local audio.',
        'YouTube 버퍼링 중입니다. 기다리거나 기존 오디오로 돌아갈 수 있습니다.'), {
        label:msg('Use local audio','기존 오디오로 듣기'),run:()=>{
          if (session === preview && session.waiting && !button('stop').disabled) recover();
        },
      });
    }, () => {
      warn(msg('Press Play to start the video.', '재생을 눌러 영상을 시작하세요.'), {
        label:msg('Play','재생'),run:()=>{
          if (preview===session && !session.playing && !dock.inert) session.play();
        },
      });
    }, !!prepared);
    session.onActivity=clearPause;
    session.onPlayerPause=()=>{
      clearPause();
      // A brief state transition while the widget switches media can
      // resolve by itself. Never restart a possibly intentional pause.
      pauseTimer=window.setTimeout(()=>{
        pauseTimer=undefined;
        offerResume(session,false);
      },600);
    };
    session.onNaturalEnd = end => {
      if (session!==preview || audio()!==current || dock.inert || sync!==settingsAtStart) return;
      // Only an aligned performance that has passed its last anchor can
      // continue. A short clip or a user's WAV must never start a new mix.
      const lastAnchor=settingsAtStart.points?.at(-1);
      if (!lastAnchor || end < lastAnchor.video) return;
      const position=toOutput(end,settingsAtStart,current.buffer.duration);
      if (!current.hasRemainingDrums(position)) return;
      disconnect();
      current.seek(position);
      refresh();
      const blocked=()=>{
        if (audio()===current && !preview && sync===settingsAtStart)
          warn(msg('Press Play to resume audio.', '재생을 눌러 음원을 다시 시작하세요.'));
      };
      // The last video frame is already on stage. Do not wait for another
      // two animation frames before scheduling the remaining drums.
      void current.play(position,blocked,true).then(()=>{
        if (audio()===current && !preview && sync===settingsAtStart && current.playing)
          info(msg('Video ended. Finishing with studio drums.', '영상이 끝나 남은 부분은 드럼으로 연주합니다.'));
      },blocked);
    };
    preview = session;
    dock.hidden = false;
    dock.replaceChildren(preview.frame);
    current.usePreview(preview);
    if (switching) preview.play();
    if (findShared) void shared?.lookup();
    if (matchMedia('(max-width: 790px)').matches) collapse();
    refresh();
  };
  button('connect').onclick = () => connect();
  button('stop').onclick = () => { disconnect(); refresh(); };
  button('clear').onclick = () => { restore(); refresh(); };
  function setOffset(value: number) {
    if (!sync) return;
    const next = Math.round(Math.min(86400,Math.max(-360,value))*1000)/1000;
    if (sync.points && sync.points.length > 2) {
      const delta = next - sync.offsetSeconds;
      const shifted = sync.points.map(p=>({midi:p.midi,video:p.video+delta})) as SyncPoints;
      const fit = fitVideo(shifted,plan()?.duration);
      if (typeof fit === 'string') {
        offset.value = String(sync.offsetSeconds);
        warn(msg('This shift would move a sync anchor out of bounds.', '이동할 기준점이 영상 시각 범위를 벗어납니다.'));
        return;
      }
      Object.assign(sync,fit,{points:shifted});
      for (const key of keys) {
        const input = point(key,'video');
        if (Number.isFinite(input.valueAsNumber)) input.value = (input.valueAsNumber + delta).toFixed(3);
      }
    } else {
      delete sync.points;
      sync.offsetSeconds = next;
    }
    beforeAnalysis=undefined;
    shared?.reset();
    offset.value = String(sync.offsetSeconds);
    timingChanged();
  }
  offset.onchange = () => {
    if (sync) setOffset(Number.isFinite(offset.valueAsNumber) ? offset.valueAsNumber : sync.offsetSeconds);
  };
  tempo.onchange = () => {
    if (!sync) return;
    if (Number.isFinite(tempo.valueAsNumber) && tempo.checkValidity()) {
      beforeAnalysis=undefined;
      shared?.reset();
      delete sync.points;
      sync.tempoPercent = tempo.valueAsNumber;
    }
    tempo.value = String(sync.tempoPercent);
    timingChanged();
  };
  button('earlier').onclick = () => setOffset(offset.valueAsNumber - .1);
  button('later').onclick = () => setOffset(offset.valueAsNumber + .1);
  button('first').onclick = () => {
    if (preview && sync) setOffset(preview.videoTime - firstHit()! * 100 / sync.tempoPercent);
  };
  for (const key of keys) {
    point(key,'note').onclick = () => {
      const hits = plan()?.hits;
      if (!hits?.length) return;
      const time = songAtOutput(audio()?.pause() ?? 0);
      const hit = hits.reduce((a,b) => Math.abs(b.time-time) < Math.abs(a.time-time) ? b : a);
      point(key,'midi').value = hit.time.toFixed(3);
    };
    point(key,'time').onclick = () => {
      if (!preview) return;
      preview.pause();
      point(key,'video').value = preview.videoTime.toFixed(3);
    };
  }
  document.getElementById('sync-apply')!.onclick = () => applyPoints(false);
  document.getElementById('sync-add')!.onclick = () => applyPoints(true);
  function applyPoints(insert:boolean) {
    const current = plan();
    if (!sync || !current) return;
    let points = keys.map(key => ({midi:point(key,'midi').valueAsNumber,video:point(key,'video').valueAsNumber})) as SyncPoints;
    if (insert && sync.points) points = [...sync.points,points[0]].sort((a,b)=>a.midi-b.midi) as SyncPoints;
    const fit = fitVideo(points,current.duration);
    if (typeof fit === 'string') {
      warn({
        bounds:msg('Enter both video times and two MIDI times within this song.', '영상 시각 두 개와 곡 범위 안의 MIDI 시각 두 개를 입력하세요.'),
        order:msg('Keep anchors in order and at least a second apart in both columns.', '두 시각의 순서를 맞추고 각 기준점을 1초 이상 띄우세요.'),
        range:msg('Check the two hits. The resulting tempo or offset is out of range.', '두 타격을 확인하세요. 계산된 속도 또는 시작 시각이 범위를 벗어납니다.'),
      }[fit]);
      return;
    }
    beforeAnalysis=undefined;
    shared?.reset();
    Object.assign(sync,fit,{points});
    offset.value = String(fit.offsetSeconds);
    tempo.value = String(fit.tempoPercent);
    timingChanged();
    success(insert ? msg('Anchor added','싱크 기준점을 추가했습니다') : msg('Two-point sync applied','두 지점으로 싱크를 보정했습니다'));
  };
  function connectVideo(id: string, autoPlay = false) {
    if (!videoId('https://youtu.be/' + id) || !audio()) return false;
    url.value = 'https://youtu.be/' + id;
    url.setCustomValidity('');
    connect(true);
    if (autoPlay && preview) preview.play();
    return !!preview;
  }
  function hasSavedTiming(id: string) {
    return !!lookupTiming(midiHash(), id, plan()?.duration ?? 0);
  }
  document.addEventListener('visibilitychange', () => {
    if (!preview) return;
    if (document.hidden) {
      pausedWhenHidden = preview.wantsPlayback || pauseTimer!==undefined;
      preview.pause();
    } else if (pausedWhenHidden) {
      pausedWhenHidden = false;
      offerResume(preview,true);
    }
  });
  return {restore, update, attachFile, connectVideo, hasSavedTiming, disconnect, releaseRecording, startRecording,
    rememberTiming: () => storeTiming(false),
    findShared:shared?.findPair, attach: (transport: StudioTransport) => {
      if (continuous && prepared) transport.useRecording({recording:prepared.recording,sync:sync ?? fileClock});
      else transport.usePreview(preview);
    },
    get canRememberTiming() {
      const key = storageKey();
      if (!key || (sync?.points?.length ?? 0) < 2) return false;
      try { return localStorage.getItem(key) !== JSON.stringify(sync?.points); }
      catch { return false; }
    },
    get tabAudio() { return continuous; },
    get videoConnected() { return !!preview; },
    get videoId() { return sync?.videoId; },
    get hasSyncPoints() { return (sync?.points?.length ?? 0) >= 2 || (!!sync && (sync.offsetSeconds !== 0 || sync.tempoPercent !== 100)); },
    get preparedAudio() { return prepared; },
    get waiting() { return preview?.waiting ?? false; },
    get settings() { return sync; }};
}
