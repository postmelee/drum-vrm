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
  'attachFile' | 'connectVideo' | 'hasSyncPoints' | 'releaseRecording' | 'tabAudio' | 'videoConnected' | 'videoId'
>;

export function mountArrival(
  root: HTMLElement,
  midi: () => Uint8Array | null,
  current: () => StudioTransport | null,
  notifications: NotificationStore,
  audio: ArrivalAudio,
  cancel: () => void,
) {
  const dialog = document.createElement('dialog');
  dialog.id = 'arrival';
  dialog.setAttribute('aria-labelledby', 'arrival-title');
  dialog.innerHTML = `
    <button id="arrival-dismiss" aria-label="${msg('Close', '닫기')}" hidden>×</button>
    <div class="source-label">${msg('Opened from your Songsterr bookmark', 'Songsterr 북마크에서 열었어요')}</div>
    <h2 id="arrival-title" dir="auto"></h2>
    <p id="arrival-artist" dir="auto"></p>
    <div id="arrival-loading">
      <p role="status"></p><div class="load-line"></div>
      <button id="arrival-cancel">${msg('Cancel', '취소')}</button>
    </div>
    <div id="arrival-ready" hidden>
      <p aria-live="polite"></p>
      <button class="primary" id="arrival-watch"></button>
      <button id="arrival-help">${msg('Precise sync · Attach MP3/WAV', '정밀 싱크 · MP3/WAV 첨부')}</button>
    </div>
    <div id="arrival-audio" hidden>
      <h3>${msg('Precise waveform sync', '정밀 파형 분석 · 원곡 싱크')}</h3>
      <p id="arrival-guide"></p>
      <div id="arrival-youtube-row" class="arrival-youtube" hidden>
        <input id="arrival-youtube" type="url" inputmode="url" dir="ltr" autocomplete="off"
          placeholder="https://youtu.be/…" aria-label="${msg('YouTube video URL', 'YouTube 영상 링크')}">
        <button type="button" id="arrival-connect">${msg('Play with YouTube', 'YouTube와 재생')}</button>
      </div>
      <a id="arrival-reference" target="_blank" rel="noreferrer noopener"></a>
      <div id="arrival-manual" hidden>
        <p>${msg('Could not match the beat automatically. Enter the time of the first drum hit in your file, or choose a different recording.', '박자를 자동으로 맞추지 못했어요. 파일에서 첫 드럼 소리가 나는 시각을 입력하거나 다른 음원을 선택하세요.')}</p>
        <label>${msg('First drum hit in the audio (s)', '음원의 첫 드럼 타격 시각(초)')}
          <input id="arrival-offset" type="number" min="0" step="any" required>
        </label>
        <button id="arrival-align" class="primary">${msg('Align first hit', '첫 타격에 맞춰 듣기')}</button>
      </div>
      <button id="arrival-drop">
        <strong>${msg('Drop MP3 or WAV here, or click to choose', 'MP3 · WAV 음원을 끌어 놓거나 클릭해서 선택')}</strong>
        <small>MP3 · WAV · M4A · FLAC · 100 MiB</small>
        <small>${msg('12 seconds to 7 minutes', '12초~7분')}</small>
      </button>
      <input id="arrival-file" type="file" accept=".mp3,.wav,.flac,.m4a,audio/*" hidden>
      <small>${msg('Auto-sync runs in this tab. Audio stays out of saved projects and exports.', '이 탭에서만 자동으로 박자를 맞춥니다. 프로젝트와 내보낸 영상에는 음원이 포함되지 않아요.')}</small>
      <button id="arrival-drums" hidden>${msg('Remove audio and return to drums', '음원 빼고 드럼만 듣기')}</button>
      <button id="arrival-close">${msg('Back to the performance', '연주 화면으로')}</button>
    </div>`;
  bindStaticTranslations(dialog);
  root.append(dialog);
  const get = <T extends HTMLElement = HTMLElement>(name: string) => dialog.querySelector<T>('#arrival-' + name)!;
  const trigger = root.querySelector<HTMLButtonElement>('#add-recording')!;
  const watch = get<HTMLButtonElement>('watch');
  const help = get('help');
  const drop = get<HTMLButtonElement>('drop');
  const file = get<HTMLInputElement>('file');
  const offset = get<HTMLInputElement>('offset');
  const ytInput = get<HTMLInputElement>('youtube');
  const ytRow = get('youtube-row');
  let selected: WeakRef<Uint8Array> | undefined;
  let retry: File | undefined;
  let pending: AbortController | undefined;
  let loading = false;
  let currentQuery = '';
  let knownVideo: string | undefined;

  function syncReference() {
    const activeVideo = audio.videoId || knownVideo;
    const reference = get<HTMLAnchorElement>('reference');
    reference.hidden = !activeVideo && !currentQuery;
    if (!reference.hidden) {
      reference.href = activeVideo ? 'https://youtu.be/' + activeVideo : videoSearch(currentQuery);
      bindText(
        reference,
        activeVideo
          ? msg('Check the video on YouTube ↗', 'YouTube에서 영상 확인 ↗')
          : msg('Find the recording on YouTube ↗', 'YouTube에서 원곡 찾기 ↗'),
      );
    }
    ytRow.hidden = audio.videoConnected;
    bindText(
      get('guide'),
      audio.videoConnected
        ? msg(
            'Drop a converted MP3 or WAV of this song. Studio analyzes the waveform for more accurate beat and tempo sync with YouTube.',
            '변환한 MP3나 WAV 음원을 끌어 놓으세요. 파형을 분석해 YouTube 영상과 더 정확한 박자·속도로 맞춰 연주합니다.',
          )
        : msg(
            'Choose a recording that matches the version on your tab. Studio will align the drums automatically.',
            '악보와 같은 버전의 음원 파일을 넣으면 드럼과 박자를 자동으로 맞춰요.',
          ),
    );
  }

  function show(page: 'loading' | 'ready' | 'audio') {
    for (const name of ['loading', 'ready', 'audio']) get(name).hidden = name !== page;
    get('dismiss').hidden = page === 'loading';
    if (page === 'audio') {
      syncReference();
      get('drums').hidden = !audio.tabAudio;
      get('manual').hidden = !retry;
      ytInput.setCustomValidity('');
      bindText(drop.querySelector('strong')!, msg('Drop MP3 or WAV here, or click to choose', 'MP3 · WAV 음원을 끌어 놓거나 클릭해서 선택'));
    }
    if (!dialog.open) dialog.showModal();
    (page === 'ready' ? watch : page === 'audio' ? drop : get('cancel')).focus();
  }

  function close() {
    retry = undefined;
    if (loading) cancel();
    loading = false;
    dialog.close();
  }

  dialog.oncancel = e => {
    e.preventDefault();
    close();
  };
  get('dismiss').onclick = get('cancel').onclick = close;
  get('close').onclick = close;

  function begin(part: BookmarkPart) {
    dialog.querySelector<HTMLElement>('.source-label')!.hidden = false;
    loading = true;
    const { artist, title } = part.meta;
    const cleanTitle = typeof title === 'string' ? title.slice(0, 240) : 'Songsterr';
    const cleanArtist = typeof artist === 'string' ? artist.slice(0, 240) : '';
    currentQuery = [cleanArtist, cleanTitle].filter(Boolean).join(' – ');
    knownVideo = matchingVideo(part.url, cleanArtist, cleanTitle);
    bindText(get('title'), raw(cleanTitle));
    bindText(get('artist'), raw(cleanArtist));
    bindText(get('loading').querySelector('p')!, msg('Opening the drum tab…', '북마크에서 드럼 악보를 불러오고 있어요…'));
    show('loading');
  }

  function preparing() {
    bindText(get('loading').querySelector('p')!, msg('Preparing the drum performance…', '드럼 소리와 연주 동작을 준비하고 있어요…'));
  }

  function finish() {
    loading = false;
    dialog.close();
  }

  function ready(part: BookmarkPart, transport: StudioTransport, video?: string) {
    selected = new WeakRef(midi()!);
    loading = false;
    const { artist, title } = part.meta;
    currentQuery = [artist, title].filter(Boolean).join(' – ');
    knownVideo = video ?? matchingVideo(part.url, artist, title);
    try { localStorage.setItem(bookmarkReadyKey, '1'); } catch { /* optional */ }
    syncReference();
    update(false);

    if (transport.playing) {
      finish();
      if (!audio.hasSyncPoints) {
        notifications.post('audio', 'info', {
          title: audio.videoConnected
            ? msg(
                'Playing with YouTube. Attach MP3 or WAV for more accurate beat analysis.',
                'YouTube 영상과 함께 재생 중이에요. MP3나 WAV를 첨부하면 파형 분석으로 더 정확하게 연주해요.',
              )
            : msg(
                'Playing drums. Connect YouTube or attach MP3/WAV for precise beat sync.',
                '드럼을 재생 중이에요. YouTube를 연결하거나 MP3·WAV를 첨부해 원곡과 정밀하게 맞춰 보세요.',
              ),
          action: { label: msg('Attach MP3 / WAV', 'MP3 · WAV 첨부'), run: () => show('audio') },
        });
      }
      return;
    }

    bindText(
      get('ready').querySelector('p')!,
      audio.videoConnected
        ? msg(
            'Ready to play with YouTube. Attach MP3 or WAV anytime for precise beat analysis.',
            'YouTube 영상과 함께 연주할 준비가 됐어요. MP3나 WAV를 첨부하면 파형 분석으로 더 정확하게 맞춰요.',
          )
        : msg('Your performance is ready.', '연주 준비가 완료됐어요.'),
    );
    bindText(watch, msg('Start playing', '연주 시작하기'));
    show('ready');
  }

  watch.onclick = () => {
    close();
    if (midi() === selected?.deref() && !current()?.playing) root.querySelector<HTMLButtonElement>('#play')!.click();
  };
  help.onclick = trigger.onclick = () => show('audio');

  function linkYouTube() {
    const id = videoId(ytInput.value);
    if (!id) {
      ytInput.setCustomValidity(translate(msg('Enter a YouTube video link (https).', 'YouTube 영상 링크(https)를 입력하세요.')));
      ytInput.reportValidity();
      return;
    }
    ytInput.setCustomValidity('');
    if (audio.connectVideo(id, true)) {
      knownVideo = id;
      ytInput.value = '';
      close();
      if (!audio.hasSyncPoints) {
        notifications.post('audio', 'info', {
          title: msg(
            'Playing with YouTube. Attach MP3 or WAV for more accurate beat analysis.',
            'YouTube 영상과 함께 재생 중이에요. MP3나 WAV를 첨부하면 파형 분석으로 더 정확하게 연주해요.',
          ),
          action: { label: msg('Attach MP3 / WAV', 'MP3 · WAV 첨부'), run: () => show('audio') },
        });
      }
    }
  }
  get('connect').onclick = linkYouTube;
  ytInput.oninput = () => ytInput.setCustomValidity('');
  ytInput.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      linkYouTube();
    }
  };

  get('drums').onclick = () => {
    const playing = current()?.playing;
    close();
    audio.releaseRecording();
    if (playing) root.querySelector<HTMLButtonElement>('#play')!.click();
  };
  get('align').onclick = () => {
    if (retry && offset.reportValidity()) void apply(retry, offset.valueAsNumber);
  };
  drop.onclick = () => file.click();
  file.onchange = () => {
    const picked = file.files?.[0];
    file.value = '';
    if (picked) void apply(picked);
  };

  async function apply(recording: File, firstAt?: number) {
    if (!selected || selected.deref() !== midi() || pending || trigger.disabled) return;
    show('audio');
    if (!/\.(mp3|wav|flac|m4a)$/i.test(recording.name)) {
      bindText(drop.querySelector('strong')!, msg('Choose MP3, WAV, M4A or FLAC', 'MP3, WAV, M4A 또는 FLAC 파일을 선택하세요.'));
      return;
    }
    const task = (pending = new AbortController());
    const notice = notifications.begin('audio', {
      title: msg('Matching audio to the drums…', '드럼에 음원을 맞추고 있어요…'),
      action: { label: msg('Cancel', '취소'), run: () => task.abort() },
    });
    close();
    trigger.disabled = true;
    try {
      const result = await audio.attachFile(recording, task.signal, firstAt);
      if (task.signal.aborted) return;
      if (result.anchors === undefined) {
        notifications.invalidate('audio');
        retry = recording;
        offset.max = String(result.duration - 0.001);
        offset.value = String(Math.min(Number(offset.max), Number(result.first.toFixed(3))));
        show('audio');
        offset.focus();
        offset.select();
        return;
      }
      notifications.finish(notice, 'success', {
        title: result.youtubeSynced
          ? result.anchors
            ? msg('YouTube synced from waveform · {0} anchors', '파형 분석으로 YouTube 정밀 싱크 완료 · 기준점 {0}개', result.anchors)
            : msg('YouTube aligned to first drum hit', '첫 드럼 타격에 YouTube를 맞췄어요')
          : result.anchors
            ? msg('Recording synced · {0} anchors', '원곡 싱크 완료 · 기준점 {0}개', result.anchors)
            : msg('First drum hit aligned', '첫 드럼 타격에 맞췄어요'),
      });
    } catch (e) {
      if (!task.signal.aborted) {
        notifications.finish(notice, 'warning', {
          title: typeof e === 'string' ? e : msg('Could not match the recording. Choose the same version.', '음원을 맞추지 못했어요. 같은 버전의 곡을 선택하세요.'),
          action: { label: msg('Choose audio', '음원 선택'), run: () => trigger.click() },
        });
      }
    } finally {
      if (task.signal.aborted) notifications.invalidate('audio');
      if (pending === task) {
        pending = undefined;
        trigger.disabled = false;
      }
    }
  }

  function update(locked: boolean) {
    trigger.hidden = !selected || selected.deref() !== midi();
    if (!trigger.hidden) {
      bindText(
        trigger,
        audio.tabAudio
          ? msg('Audio options', '원곡 설정')
          : msg('Precise sync · MP3/WAV', '정밀 싱크 · MP3/WAV'),
      );
    }
    trigger.disabled = locked || !!pending;
    if (trigger.hidden || locked) pending?.abort();
  }

  const stage = root.querySelector<HTMLElement>('#stage-view')!;
  for (const zone of [stage, dialog]) {
    zone.ondragover = e => {
      if (!e.dataTransfer?.types.includes('Files') || trigger.hidden) return;
      e.preventDefault();
      if (!trigger.disabled) zone.classList.add('audio-over');
    };
    zone.ondragleave = e => {
      if (!(e.relatedTarget instanceof Node) || !zone.contains(e.relatedTarget)) zone.classList.remove('audio-over');
    };
    zone.ondrop = e => {
      zone.classList.remove('audio-over');
      e.preventDefault();
      const dropped = e.dataTransfer?.files[0];
      if (dropped && !trigger.hidden) void apply(dropped);
    };
  }
  window.addEventListener('pagehide', () => {
    retry = undefined;
    pending?.abort();
    file.value = '';
  });

  function localMidi(data: Uint8Array, name: string) {
    if (loading) return;
    selected = new WeakRef(data);
    dialog.querySelector<HTMLElement>('.source-label')!.hidden = true;
    currentQuery = name.replace(/\.midi?$/i, '');
    knownVideo = undefined;
    bindText(get('title'), raw(name));
    bindText(get('artist'), '');
    update(false);
  }
  return { begin, preparing, ready, finish, update, localMidi };
}
