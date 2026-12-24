import { bindAttribute, bindText, msg } from './i18n';

// Cut points in the silent local clips, in the same order as the instructions.
const examples = {
  bookmark: { starts: [0, 3.8, 9.4, 14.6, 17] },
  midi: { starts: [0, 4] },
};

export function guideVideo(example: keyof typeof examples) {
  return `<div class="guide-movie" data-example="${example}">
    <button type="button" class="guide-screen">
      <video muted playsinline preload="none" width="960" height="600" aria-hidden="true"></video>
      <span class="movie-control">
        <span class="movie-icon" aria-hidden="true"></span>
        <span class="movie-label"></span>
        ${example === 'bookmark' ? '<span class="movie-platform">Songsterr</span>' : ''}
        <span class="movie-source" hidden>${msg('Local MIDI', '로컬 MIDI 연주')}</span>
        <span class="movie-time" aria-hidden="true"></span>
      </span>
    </button>
    <input class="movie-seek" type="range" min="0" value="0" step="0.1" disabled
      aria-label="${msg('Seek in example', '예시 영상 탐색')}">
  </div>`;
}

function clock(seconds: number) {
  return '0:' + String(Math.floor(seconds)).padStart(2, '0');
}

export function mountGuideVideo(dialog: HTMLDialogElement) {
  const movie = dialog.querySelector<HTMLElement>('.guide-movie')!;
  const example = movie.dataset.example as keyof typeof examples;
  const { starts } = examples[example];
  const screen = movie.querySelector<HTMLButtonElement>('.guide-screen')!;
  const video = movie.querySelector('video')!;
  const seek = movie.querySelector<HTMLInputElement>('.movie-seek')!;
  const time = movie.querySelector<HTMLElement>('.movie-time')!;
  const source = movie.querySelector<HTMLElement>('.movie-source')!;
  const platform = movie.querySelector<HTMLElement>('.movie-platform');
  const steps = [...dialog.querySelectorAll<HTMLButtonElement>('.guide-step')];
  const label = movie.querySelector<HTMLElement>('.movie-label')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let start = 0;
  let replay: number | undefined;

  function update() {
    const playing = !video.paused;
    const action = playing ? msg('Pause example', '예시 일시정지')
      : video.ended ? msg('Replay example', '예시 다시 보기') : msg('Play example', '예시 영상 보기');
    screen.classList.toggle('playing', playing);
    bindText(label, action);
    bindAttribute(screen, 'aria-label', action);
  }
  function progress() {
    if (!dialog.open || movie.hidden) return;
    // Seeking can report a time just before the requested frame.
    const now = Math.max(start, Math.round(video.currentTime * 100) / 100);
    source.hidden = example !== 'bookmark' || now < starts[starts.length - 1];
    if (platform) platform.hidden = !source.hidden;
    if (Number.isFinite(video.duration)) {
      seek.disabled = false;
      seek.max = String(video.duration);
      seek.value = String(now);
      time.textContent = clock(now - start) + ' / ' + clock(video.duration - start);
    }
    steps.forEach((button, i) => {
      const current = now >= starts[i] && now < (starts[i + 1] ?? Infinity);
      button.setAttribute('aria-current', current ? 'step' : 'false');
    });
  }
  function play(from?: number) {
    clearTimeout(replay);
    if (!dialog.open || movie.hidden) return;
    if (from !== undefined) video.currentTime = from;
    else if (video.ended) video.currentTime = start;
    progress();
    void video.play().catch(update);
  }
  function stop() {
    clearTimeout(replay);
    video.pause();
  }
  function visibility() {
    if (document.hidden) stop();
  }
  function setVisible(visible: boolean) {
    movie.hidden = !visible;
    steps.forEach(button => {
      button.disabled = !visible;
      if (!visible) button.removeAttribute('aria-current');
    });
  }
  video.onplay = video.onpause = update;
  video.ontimeupdate = video.onseeking = video.onseeked = video.onplaying = video.onloadedmetadata = progress;
  video.onended = () => {
    update();
    if (reduced.matches || document.hidden || !dialog.open) return;
    replay = window.setTimeout(() => play(start), 1500);
  };
  video.onerror = () => { stop(); setVisible(false); };
  screen.onclick = () => video.paused ? play() : stop();
  seek.oninput = () => {
    clearTimeout(replay);
    video.currentTime = seek.valueAsNumber;
    progress();
  };
  steps.forEach((button, i) => { button.onclick = () => play(starts[i]); });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    document.removeEventListener('visibilitychange', visibility);
    reduced.removeEventListener('change', stop);
    stop();
    if (video.readyState) video.currentTime = 0;
  });

  return (visible = true) => {
    setVisible(visible && !video.error);
    if (movie.hidden) return;
    document.addEventListener('visibilitychange', visibility);
    reduced.addEventListener('change', stop);
    if (!video.hasAttribute('src')) {
      video.muted = true;
      video.preload = 'auto';
      video.src = import.meta.env.BASE_URL + 'guides/' + example + '.mp4';
    }
    // Submitting a link hides the paste step, including on subsequent loops.
    start = starts[steps.findIndex(button => !button.closest('li')!.hidden)];
    seek.min = String(start);
    video.currentTime = start;
    update();
    progress();
    if (!reduced.matches && !document.hidden) play();
  };
}
