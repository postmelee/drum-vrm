import { bindStaticTranslations, bindText, msg, raw, translate } from './i18n';
import { videoId } from './landing-links';
import { bookmarkReadyKey } from './song-start';
import { matchingVideo, videoSearch } from './song-matches';
import type { BookmarkPart } from './score-bookmark';
import type { StudioTransport } from './studio-transport';
import type { mountYouTube } from './studio-youtube';
import type { NotificationStore } from './notification-store';

type ArrivalAudio = Pick<
  ReturnType<typeof mountYouTube>,
  | 'attachFile'
  | 'canRememberTiming'
  | 'connectVideo'
  | 'hasSavedTiming'
  | 'hasSyncPoints'
  | 'releaseRecording'
  | 'rememberTiming'
  | 'tabAudio'
  | 'videoConnected'
  | 'videoId'
>;

type DockMode = 'closed' | 'loading' | 'ready' | 'dock';

export function mountArrival(
  root: HTMLElement,
  midi: () => Uint8Array | null,
  current: () => StudioTransport | null,
  notifications: NotificationStore,
  audio: ArrivalAudio,
  cancel: () => void,
) {
  const stage = root.querySelector<HTMLElement>('#stage-view')!;
  const dock = document.createElement('aside');
  dock.id = 'sync-dock';
  dock.className = 'sync-dock';
  dock.hidden = true;
  dock.setAttribute('aria-label', msg('Enjoy with YouTube', 'YouTube와 함께 연주'));
  dock.innerHTML = `
    <div id="sync-dock-header-load" class="sync-dock-top" hidden>
      <span id="sync-dock-source" class="source-label">${msg('Songsterr tab', 'Songsterr 악보')}</span>
      <button type="button" id="sync-dock-cancel" class="sync-dock-cancel">${msg('Cancel', '취소')}</button>
    </div>
    <div id="sync-dock-header-idle" class="sync-dock-head" hidden>
      <strong id="sync-dock-heading">${msg('Enjoy with YouTube', 'YouTube와 함께 연주')}</strong>
      <button type="button" id="sync-dock-close" aria-label="${msg('Close', '닫기')}">×</button>
    </div>
    <div id="sync-dock-meta" class="sync-dock-meta" hidden>
      <h2 id="sync-dock-title" dir="auto"></h2>
      <p id="sync-dock-artist" dir="auto"></p>
    </div>
    <div id="sync-dock-progress" class="sync-dock-progress" hidden>
      <p id="sync-dock-status" role="status"></p>
      <div class="load-line"></div>
    </div>
    <button type="button" id="sync-dock-watch" class="primary sync-dock-watch" hidden>${msg('Start playing', '연주 시작하기')}</button>
    <div id="sync-dock-video" class="sync-dock-video" hidden>
      <span id="sync-dock-video-url" class="sync-dock-video-url" dir="ltr"></span>
      <div class="sync-dock-video-actions">
        <a id="sync-dock-open" class="arrival-link-btn" target="_blank" rel="noreferrer noopener">${msg('Open ↗', '열기 ↗')}</a>
        <button type="button" id="sync-dock-copy" class="arrival-link-btn">${msg('Copy link', '링크 복사')}</button>
      </div>
    </div>
    <div id="sync-dock-input-row" class="sync-dock-url" hidden>
      <input id="sync-dock-url" type="url" inputmode="url" dir="ltr" autocomplete="off"
        placeholder="https://youtu.be/…" aria-label="${msg('YouTube video URL', 'YouTube 영상 링크')}">
      <button type="button" id="sync-dock-link">${msg('Link', '연결')}</button>
    </div>
    <a id="sync-dock-search" class="sync-dock-search" target="_blank" rel="noreferrer noopener" hidden>${msg('Search YouTube ↗', 'YouTube에서 검색 ↗')}</a>
    <div id="sync-dock-manual" class="sync-dock-manual" hidden>
      <label>${msg('First drum hit in the audio (s)', '음원의 첫 드럼 타격 시각(초)')}
        <input id="sync-dock-offset" type="number" min="0" step="any" required>
      </label>
      <button type="button" id="sync-dock-align" class="primary">${msg('Align first hit', '첫 타격에 맞춰 듣기')}</button>
    </div>
    <button type="button" id="sync-dock-drop" class="sync-dock-drop"
      aria-label="${msg('Drop MP3, WAV, M4A or FLAC audio to sync and play with YouTube', 'MP3, WAV, M4A, FLAC 음원을 끌어 놓아 YouTube와 싱크 재생')}">
      <span id="sync-dock-drop-label">${msg('Drop MP3 · WAV → Sync play', 'MP3 · WAV 드롭 → 싱크 재생')}</span>
    </button>
    <button type="button" id="sync-dock-clear-queue" class="arrival-clear-queue" hidden>${msg('Clear attached audio', '첨부 취소')}</button>
    <button type="button" id="sync-dock-drums" class="sync-dock-drums" hidden>${msg('Remove audio and return to drums', '음원 빼고 드럼만 듣기')}</button>
    <input id="arrival-file" type="file" accept=".mp3,.wav,.flac,.m4a,audio/*" hidden>`;
  bindStaticTranslations(dock);
  stage.append(dock);

  const el = <T extends HTMLElement = HTMLElement>(name: string) => dock.querySelector<T>('#sync-dock-' + name)!;
  const trigger = root.querySelector<HTMLButtonElement>('#add-recording')!;
  const file = dock.querySelector<HTMLInputElement>('#arrival-file')!;
  const headerLoad = el('header-load');
  const headerIdle = el('header-idle');
  const heading = el('heading');
  const sourceLabel = el('source');
  const metaBox = el('meta');
  const titleEl = el('title');
  const artistEl = el('artist');
  const progressBox = el('progress');
  const statusEl = el('status');
  const watchBtn = el<HTMLButtonElement>('watch');
  const videoRow = el('video');
  const videoUrlEl = el('video-url');
  const openLink = el<HTMLAnchorElement>('open');
  const copyBtn = el<HTMLButtonElement>('copy');
  const inputRow = el('input-row');
  const urlInput = el<HTMLInputElement>('url');
  const linkBtn = el<HTMLButtonElement>('link');
  const searchLink = el<HTMLAnchorElement>('search');
  const manualBox = el('manual');
  const offsetInput = el<HTMLInputElement>('offset');
  const alignBtn = el<HTMLButtonElement>('align');
  const dropBtn = el<HTMLButtonElement>('drop');
  const dropLabel = el('drop-label');
  const clearQueueBtn = el<HTMLButtonElement>('clear-queue');
  const drumsBtn = el<HTMLButtonElement>('drums');

  let copyTimer: number | undefined;
  let selected: WeakRef<Uint8Array> | undefined;
  let retry: File | undefined;
  let queuedFile: File | undefined;
  let queuedVideo: string | undefined;
  let pending: AbortController | undefined;
  let mode: DockMode = 'closed';
  let dockWanted = false;
  let dockDismissed = false;
  let manualOpen = false;
  let currentQuery = '';
  let knownVideo: string | undefined;

  const isLoading = () => mode === 'loading';
  const currentVideoId = () => audio.videoId || queuedVideo || knownVideo;

  async function copyUrlToClipboard(url: string) {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const temp = document.createElement('textarea');
      temp.value = url;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      root.append(temp);
      temp.select();
      document.execCommand('copy');
      temp.remove();
    }
    clearTimeout(copyTimer);
    bindText(copyBtn, msg('Copied ✓', '복사됨 ✓'));
    copyTimer = window.setTimeout(() => bindText(copyBtn, msg('Copy link', '링크 복사')), 1600);
  }

  function render(locked = false) {
    const active = !!selected && selected.deref() === midi();
    const loading = isLoading();
    const autoDock = active && dockWanted && !dockDismissed && !audio.videoConnected && !audio.tabAudio;
    const visible = loading || mode === 'ready' || (active && (manualOpen || retry !== undefined || autoDock));
    dock.hidden = !visible;
    if (!visible) return;

    headerLoad.hidden = !loading;
    headerIdle.hidden = loading;
    metaBox.hidden = !(loading || mode === 'ready');
    progressBox.hidden = !loading;
    watchBtn.hidden = mode !== 'ready';

    if (!loading) {
      bindText(
        heading,
        audio.tabAudio
          ? msg('Audio options', '원곡 설정')
          : audio.videoConnected
            ? msg('Precise waveform sync', '정밀 파형 분석 · 원곡 싱크')
            : msg('Enjoy with YouTube', 'YouTube와 함께 연주'),
      );
    }

    const vid = currentVideoId();
    videoRow.hidden = !vid;
    if (vid) {
      videoUrlEl.textContent = 'youtu.be/' + vid;
      openLink.href = 'https://youtu.be/' + vid;
    }
    inputRow.hidden = Boolean(vid) || audio.videoConnected;
    searchLink.hidden = Boolean(vid) || !currentQuery;
    if (!searchLink.hidden) searchLink.href = videoSearch(currentQuery);

    manualBox.hidden = loading || !retry;
    drumsBtn.hidden = loading || !audio.tabAudio;

    dropBtn.disabled = (!loading && locked) || !!pending;
    if (loading && queuedFile) {
      dropBtn.classList.add('queued');
      bindText(dropLabel, msg('✓ {0} · Queued for sync', '✓ {0} · 자동 싱크 대기', raw(queuedFile.name.slice(0, 56))));
      clearQueueBtn.hidden = false;
    } else {
      dropBtn.classList.remove('queued');
      clearQueueBtn.hidden = true;
      bindText(
        dropLabel,
        pending
          ? msg('Syncing…', '싱크 맞춤 중…')
          : loading
            ? msg('+ Drop MP3 · WAV to sync (optional)', '+ MP3 · WAV 드롭하여 싱크 (선택)')
            : msg('Drop MP3 · WAV → Sync play', 'MP3 · WAV 드롭 → 싱크 재생'),
      );
    }
  }

  function resetLoadSession() {
    queuedFile = undefined;
    queuedVideo = undefined;
    clearTimeout(copyTimer);
    bindText(copyBtn, msg('Copy link', '링크 복사'));
  }

  el('cancel').onclick = () => {
    retry = undefined;
    manualOpen = false;
    resetLoadSession();
    if (isLoading()) cancel();
    mode = 'closed';
    update(false);
  };

  el('close').onclick = () => {
    retry = undefined;
    manualOpen = false;
    if (mode === 'ready') mode = 'dock';
    dockDismissed = true;
    update(false);
  };

  copyBtn.onclick = () => {
    const vid = currentVideoId();
    if (vid) void copyUrlToClipboard('https://youtu.be/' + vid);
  };

  clearQueueBtn.onclick = () => {
    queuedFile = undefined;
    render();
  };

  function begin(part: BookmarkPart, initialVideo?: string) {
    resetLoadSession();
    retry = undefined;
    manualOpen = false;
    dockWanted = true;
    dockDismissed = false;
    mode = 'loading';
    bindText(sourceLabel, msg('Songsterr tab', 'Songsterr 악보'));
    const { artist, title } = part.meta;
    const cleanTitle = typeof title === 'string' ? title.slice(0, 240) : 'Songsterr';
    const cleanArtist = typeof artist === 'string' ? artist.slice(0, 240) : '';
    const tabVideo = typeof part.meta.video === 'string' && /^[\w-]{11}$/.test(part.meta.video) ? part.meta.video : undefined;
    currentQuery = [cleanArtist, cleanTitle].filter(Boolean).join(' – ');
    knownVideo = initialVideo ?? tabVideo ?? matchingVideo(part.url, cleanArtist, cleanTitle);
    bindText(titleEl, raw(cleanTitle));
    bindText(artistEl, raw(cleanArtist));
    bindText(statusEl, msg('Opening tab…', '악보 불러오는 중…'));
    render();
  }

  function beginMidi(filename: string, initialVideo?: string) {
    resetLoadSession();
    retry = undefined;
    manualOpen = false;
    dockWanted = true;
    dockDismissed = false;
    mode = 'loading';
    bindText(sourceLabel, msg('Drum MIDI', '드럼 MIDI'));
    const stem = filename.replace(/\.midi?$/i, '').slice(0, 240);
    const parts = stem.split(/\s+[–-]\s+/, 2);
    const cleanArtist = parts.length === 2 ? parts[0].trim() : '';
    const cleanTitle = (parts.length === 2 ? parts[1] : stem).trim() || filename.slice(0, 240);
    currentQuery = [cleanArtist, cleanTitle].filter(Boolean).join(' – ');
    knownVideo = initialVideo ?? matchingVideo('', cleanArtist, cleanTitle);
    bindText(titleEl, raw(cleanTitle));
    bindText(artistEl, raw(cleanArtist));
    bindText(statusEl, msg('Preparing drums…', '드럼 준비 중…'));
    render();
  }

  function preparing() {
    bindText(statusEl, msg('Preparing drums…', '드럼 준비 중…'));
  }

  function finish() {
    resetLoadSession();
    mode = selected?.deref() === midi() && midi() ? 'dock' : 'closed';
    update(false);
  }

  function takeQueuedVideo() {
    const id = queuedVideo;
    queuedVideo = undefined;
    return id;
  }

  async function completeLoad(data: Uint8Array, name: string, preferredVideo?: string): Promise<{ syncedAudio: boolean }> {
    selected = new WeakRef(data);
    mode = 'dock';
    if (preferredVideo) knownVideo = preferredVideo;
    if (!currentQuery) currentQuery = name.replace(/\.midi?$/i, '');
    const toSync = queuedFile;
    queuedFile = undefined;
    if (toSync) {
      const synced = await apply(toSync, undefined, false);
      return { syncedAudio: synced };
    }
    update(false);
    return { syncedAudio: false };
  }

  function ready(part: BookmarkPart, transport: StudioTransport, video?: string) {
    selected = new WeakRef(midi()!);
    const { artist, title } = part.meta;
    currentQuery = [artist, title].filter(Boolean).join(' – ');
    knownVideo = video ?? knownVideo ?? matchingVideo(part.url, artist, title);
    try { localStorage.setItem(bookmarkReadyKey, '1'); } catch { /* optional */ }
    mode = transport.playing || retry ? 'dock' : 'ready';
    update(false);
  }

  function finishMidi() {
    mode = 'dock';
    update(false);
  }

  watchBtn.onclick = () => {
    mode = 'dock';
    update(false);
    if (midi() === selected?.deref() && !current()?.playing) {
      root.querySelector<HTMLButtonElement>('#play')!.click();
    }
  };

  trigger.onclick = () => {
    if (!dock.hidden) {
      manualOpen = false;
      dockDismissed = true;
      update(false);
      return;
    }
    dockDismissed = false;
    manualOpen = audio.videoConnected || audio.tabAudio || !dockWanted;
    update(false);
  };

  function submitVideoLink() {
    const id = videoId(urlInput.value);
    if (!id) {
      urlInput.setCustomValidity(translate(msg('Enter a YouTube video link (https).', 'YouTube 영상 링크(https)를 입력하세요.')));
      urlInput.reportValidity();
      return;
    }
    urlInput.setCustomValidity('');
    urlInput.value = '';
    knownVideo = id;
    if (isLoading()) {
      queuedVideo = id;
      render();
      return;
    }
    const urlField = document.querySelector<HTMLInputElement>('#youtube-url');
    if (urlField) {
      urlField.value = 'https://youtu.be/' + id;
      urlField.dispatchEvent(new Event('input'));
    }
    if (audio.hasSavedTiming(id)) {
      manualOpen = false;
      audio.connectVideo(id, true);
    }
    update(false);
  }

  linkBtn.onclick = submitVideoLink;
  urlInput.oninput = () => urlInput.setCustomValidity('');
  urlInput.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      submitVideoLink();
    }
  };

  drumsBtn.onclick = () => {
    const playing = current()?.playing;
    manualOpen = false;
    audio.releaseRecording();
    update(false);
    if (playing) root.querySelector<HTMLButtonElement>('#play')!.click();
  };

  alignBtn.onclick = () => {
    if (retry && offsetInput.reportValidity()) void apply(retry, offsetInput.valueAsNumber, true);
  };

  dropBtn.onclick = () => file.click();
  file.onchange = () => {
    const picked = file.files?.[0];
    file.value = '';
    if (picked) handleAudioSelection(picked);
  };

  function handleAudioSelection(recording: File) {
    if (!/\.(mp3|wav|flac|m4a)$/i.test(recording.name)) {
      notifications.post('audio', 'warning', {
        title: msg('Choose MP3, WAV, M4A or FLAC', 'MP3, WAV, M4A 또는 FLAC 파일을 선택하세요.'),
      });
      return;
    }
    if (isLoading()) {
      queuedFile = recording;
      render();
      return;
    }
    void apply(recording, undefined, true);
  }

  async function apply(recording: File, firstAt?: number, autoPlay = true): Promise<boolean> {
    if (!selected || selected.deref() !== midi() || pending || trigger.disabled) return false;
    const task = (pending = new AbortController());
    const notice = notifications.begin('audio', {
      title: msg('Matching audio to the drums…', '드럼에 음원을 맞추고 있어요…'),
      action: { label: msg('Cancel', '취소'), run: () => task.abort() },
    });
    retry = undefined;
    update(false);
    try {
      const result = await audio.attachFile(recording, task.signal, firstAt, currentVideoId(), autoPlay);
      if (task.signal.aborted) return false;
      if (result.anchors === undefined) {
        notifications.invalidate('audio');
        retry = recording;
        manualOpen = true;
        offsetInput.max = String(result.duration - 0.001);
        offsetInput.value = String(Math.min(Number(offsetInput.max), Number(result.first.toFixed(3))));
        update(false);
        offsetInput.focus();
        offsetInput.select();
        return false;
      }
      manualOpen = false;
      const saveAction =
        result.youtubeSynced && audio.canRememberTiming
          ? { label: msg('Save sync', '이 싱크 저장'), run: () => audio.rememberTiming() }
          : undefined;
      notifications.finish(notice, 'success', {
        title: result.youtubeSynced
          ? result.anchors
            ? msg('YouTube synced from waveform · {0} anchors', 'YouTube 파형 싱크 완료 · 기준점 {0}개', result.anchors)
            : msg('YouTube aligned to first drum hit', '첫 드럼 타격에 YouTube를 맞췄어요')
          : result.anchors
            ? msg('Recording synced · {0} anchors', '원곡 싱크 완료 · 기준점 {0}개', result.anchors)
            : msg('First drum hit aligned', '첫 드럼 타격에 맞췄어요'),
        action: saveAction,
      });
      return true;
    } catch (e) {
      if (!task.signal.aborted) {
        notifications.finish(notice, 'warning', {
          title: typeof e === 'string' ? e : msg('Could not match the recording. Choose the same version.', '음원을 맞추지 못했어요. 같은 버전의 곡을 선택하세요.'),
          action: { label: msg('Choose audio', '음원 선택'), run: () => file.click() },
        });
      }
      return false;
    } finally {
      if (task.signal.aborted) notifications.invalidate('audio');
      if (pending === task) pending = undefined;
      update(false);
    }
  }

  function update(locked: boolean) {
    const active = !!selected && selected.deref() === midi();
    if (!active && !isLoading()) {
      manualOpen = false;
      retry = undefined;
    }
    render(locked);
    const dockVisible = !dock.hidden;
    trigger.hidden = !active || (dockVisible && !audio.videoConnected && !audio.tabAudio);
    if (!trigger.hidden) {
      bindText(
        trigger,
        audio.tabAudio
          ? msg('Audio options', '원곡 설정')
          : audio.videoConnected
            ? msg('Precise sync · MP3/WAV', '정밀 싱크 · MP3/WAV')
            : msg('YouTube sync', 'YouTube 싱크'),
      );
    }
    trigger.disabled = locked || !!pending;
    if (!isLoading() && (!active || locked)) pending?.abort();
  }

  for (const zone of [stage, dock]) {
    zone.ondragover = e => {
      if (!e.dataTransfer?.types.includes('Files') || (!isLoading() && !selected?.deref())) return;
      e.preventDefault();
      e.stopPropagation();
      if (isLoading() || !trigger.disabled) zone.classList.add('audio-over');
    };
    zone.ondragleave = e => {
      if (!(e.relatedTarget instanceof Node) || !zone.contains(e.relatedTarget)) zone.classList.remove('audio-over');
    };
    zone.ondrop = e => {
      zone.classList.remove('audio-over');
      stage.classList.remove('audio-over');
      if (!isLoading() && !selected?.deref()) return;
      e.preventDefault();
      e.stopPropagation();
      const dropped = e.dataTransfer?.files[0];
      if (dropped) handleAudioSelection(dropped);
    };
  }

  window.addEventListener('pagehide', () => {
    retry = undefined;
    manualOpen = false;
    resetLoadSession();
    pending?.abort();
    file.value = '';
  });

  function localMidi(data: Uint8Array, name: string) {
    if (isLoading()) return;
    selected = new WeakRef(data);
    dockWanted = false;
    manualOpen = false;
    mode = 'dock';
    const stem = name.replace(/\.midi?$/i, '');
    const parts = stem.split(/\s+[–-]\s+/, 2);
    const cleanArtist = parts.length === 2 ? parts[0].trim() : '';
    const cleanTitle = (parts.length === 2 ? parts[1] : stem).trim() || name;
    currentQuery = [cleanArtist, cleanTitle].filter(Boolean).join(' – ');
    knownVideo = audio.videoId ?? matchingVideo('', cleanArtist, cleanTitle);
    bindText(titleEl, raw(cleanTitle));
    bindText(artistEl, raw(cleanArtist));
    update(false);
  }

  return {
    begin,
    beginMidi,
    completeLoad,
    finish,
    finishMidi,
    localMidi,
    preparing,
    ready,
    takeQueuedVideo,
    update,
  };
}
