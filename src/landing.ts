import { mountLanguageControl } from './language-control';
import { mountGuideVideo } from './guide-video';
import { mcpEnabled } from './studio-link';
import { matchSong, type LinkedSong } from './song-catalog';
import { mountSongStart } from './song-start';
import { scoreUrl, videoId } from './landing-links';
import { matchesSandman, sandman } from './local-song';
import { bindAttribute, bindStaticTranslations, bindText, getLocale, msg, translate } from './i18n';
import { defaultCamera, desktopCenterY, desktopFit } from './landing-view';
import { updateLandingMask } from './landing-mask';
import { icon, landingTemplate, transportIcons } from './landing-template';
import type { DrumScene } from './scene';
import type { StudioTransport } from './studio-transport';
import type { NotificationStore } from './notification-store';
import { MAX_FILE_BYTES } from './types';
import './landing.css';

interface Preview {
  app: HTMLElement;
  stage: HTMLCanvasElement;
  scene: DrumScene;
  notifications: NotificationStore;
  initialize(): Promise<void>;
  cancelDemo(): void;
  loadStudioDemo(): Promise<StudioTransport | null>;
  playDemo(id: 'studio' | 'transparent-girl'): Promise<void>;
  catalog: Promise<LinkedSong[]>;
  liveEnabled(): boolean;
  openSong(link: string, other?:string): Promise<void>;
  importMidi(file: File): Promise<void>;
  restore(): void;
}

export function mountLanding({ app, stage, scene, notifications, initialize, cancelDemo, loadStudioDemo, importMidi, playDemo, catalog, liveEnabled, openSong, restore }: Preview) {
  const root = document.createElement('div');
  root.id = 'landing';
  root.innerHTML = landingTemplate;
  bindStaticTranslations(root);
  const stopLanguage = mountLanguageControl(root);
  document.body.prepend(root);
  const byId = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const placeholder = document.createComment('studio canvas');
  stage.replaceWith(placeholder);
  byId('orbit').append(stage);
  scene.setBackground('#000000');

  const zoom = byId<HTMLButtonElement>('closer');
  const recenter = byId<HTMLButtonElement>('recenter');
  const orbit = byId('orbit');
  const wide = matchMedia('(width > 760px)');
  const copy = root.querySelector<HTMLElement>('.hero-copy')!;
  const mask = () => {
    if (root.isConnected && wide.matches && orbit.closest('.hero')) {
      updateLandingMask(orbit, copy);
    }
  };
  const framing = () => {
    const centerX = Number(getComputedStyle(orbit).getPropertyValue('--focus-x')) || .5;
    const close = zoom.getAttribute('aria-pressed') === 'true';
    const aspect = orbit.clientWidth / Math.max(1, orbit.clientHeight);
    if (centerX > .5) {
      scene.setPreviewFraming({
        centerX, centerY: close ? .595 : desktopCenterY,
        zoom: close ? 1.75 * Math.min(1, aspect / 1.58) : desktopFit(aspect, orbit.clientHeight),
      });
    } else {
      scene.setPreviewFraming({
        centerX, centerY: close ? .55 : .405,
        zoom: Math.min(1, aspect / .84) * (close ? 1.75 : 1),
      });
    }
  };
  const layout = new ResizeObserver(() => { framing(); mask(); });
  const applyView = () => {
    scene.setPreviewFraming(null);
    scene.setViewState(defaultCamera(wide.matches), true);
    zoom.setAttribute('aria-pressed', 'false');
    framing();
  };
  wide.addEventListener('change', applyView);
  if (document.fonts.status === 'loading') void document.fonts.ready.then(mask);
  applyView();
  recenter.onclick = applyView;
  zoom.onclick = () => {
    zoom.setAttribute('aria-pressed', String(zoom.getAttribute('aria-pressed') !== 'true'));
    framing();
  };
  const links = [...root.querySelectorAll<HTMLAnchorElement>('.sections a')];
  const sections = links.map(link => byId(link.hash.slice(1)));
  const highlight = () => {
    const index = sections.filter(section => section.getBoundingClientRect().top <= innerHeight * .36).length - 1;
    links.forEach((link, i) => {
      if (i === Math.max(index, 0)) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  };
  window.addEventListener('scroll', highlight, { passive: true });
  window.addEventListener('resize', highlight);
  sections.find(section => location.hash === '#' + section.id)?.scrollIntoView({ behavior: 'instant' });
  highlight();

  // Draw the guide from this session's actual kit. No avatar pictures are
  // stored, and switching back to Studio uses the same renderer.
  const guide = new IntersectionObserver(entries => {
    if (!root.isConnected || !entries.some(entry => entry.isIntersecting)) return;
    guide.disconnect();
    const camera = scene.getViewState();
    scene.setPreviewFraming(null);
    try {
      for (const canvas of root.querySelectorAll<HTMLCanvasElement>('[data-shot]')) {
        const view = canvas.dataset.shot;
        const ratio = Math.min(devicePixelRatio || 1, 2);
        scene.resize(canvas.width / ratio, canvas.height / ratio);
        if (view === 'wide') scene.setViewState({
          view:'stage', position:[1.65,2.1,3.2], target:[-.12,.69,.39], fov:36, near:.05,
        });
        else if (view === 'front' || view === 'top' || view === 'player') scene.setCamera(view);
        scene.render();
        canvas.getContext('2d')?.drawImage(stage, 0, 0, canvas.width, canvas.height);
      }
    } finally {
      scene.resize();
      scene.setViewState(camera, true);
      framing();
      scene.render();
    }
  }, { rootMargin: '0px 0px -1px' });

  const toggle = byId<HTMLButtonElement>('landing-toggle'), sound = byId<HTMLButtonElement>('sound'), loading = byId('loading');
  const { Pause, Play, VolumeX, Volume2 } = transportIcons;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const concert = root.querySelector<HTMLVideoElement>('.concert')!;
  const visibility = new IntersectionObserver(([entry]) => {
    if (!root.isConnected) return;
    if (entry.intersectionRatio < .3) concert.pause();
    else if (concert.muted && !motion.matches) void concert.play().catch(() => {});
  }, { threshold: .3 });
  visibility.observe(concert);
  let running = !motion.matches, audible = false;
  let demo: StudioTransport | null = null;
  const setup = initialize();
  let liveDemo: Promise<StudioTransport | null> | undefined;
  const openDemo = () => liveDemo ??= setup.then(loadStudioDemo);
  let previous = 0;
  let importing = false;
  function updateButtons() {
    toggle.innerHTML = icon(running ? Pause : Play);
    sound.innerHTML = icon(audible ? Volume2 : VolumeX);
    bindAttribute(toggle, 'aria-label', running ? msg('Pause demo', '데모 일시정지') : msg('Play demo', '데모 재생'));
    bindAttribute(sound, 'aria-label', audible ? msg('Mute demo', '데모 음소거') : msg('Hear the drums', '드럼 소리 켜기'));
  }
  // Web Audio starts only on a user gesture. Until then advance the paused
  // transport in output seconds. Both paths sample that same output clock.
  function advance(now: number) {
    if (!demo) return;
    if (running && !audible && !document.hidden && previous) {
      demo.seek((demo.currentTime + (now - previous) / 1000) % demo.buffer.duration);
    }
    previous = document.hidden ? 0 : now;
  }
  async function playback(play: boolean, listen: boolean) {
    if (!demo) return;
    running = play;
    audible = listen;
    updateButtons();
    if (running && audible) {
      try { await demo.play(); }
      catch { audible = false; updateButtons(); enter(); notifications.post('audio', 'error',
        { title: msg('Could not start audio. Press Play to retry.', '소리를 켤 수 없습니다. 재생을 다시 누르세요.') }); }
    } else demo.pause();
  }
  toggle.onclick = () => void playback(!running, audible);
  sound.onclick = () => void playback(true, !audible);
  updateButtons();
  const stopMotion = () => {
    if (!motion.matches) return;
    concert.pause();
    running = false;
    void playback(false, audible);
    updateButtons();
  };
  motion.addEventListener('change', stopMotion);

  function releaseDemo() {
    demo?.pause();
    void demo?.setLoop(false);
    demo?.seek(0);
    demo = null;
  }
  const landingEvents = new AbortController();
  function enter() {
    if (!root.isConnected) return;
    visibility.disconnect();
    concert.pause();
    releaseDemo();
    layout.disconnect();
    wide.removeEventListener('change', applyView);
    guide.disconnect();
    scene.setPreviewFraming(null);
    window.removeEventListener('scroll', highlight);
    window.removeEventListener('resize', highlight);
    motion.removeEventListener('change', stopMotion);
    landingEvents.abort();
    root.querySelector<HTMLDialogElement>('.song-guide[open]')?.close();
    placeholder.replaceWith(stage);
    stopLanguage();
    root.remove();
    app.hidden = false;
    restore();
    if (!importing) void openDemo();
    const url = new URL(location.href);
    url.searchParams.delete('demo');
    url.searchParams.set('studio','1');
    url.searchParams.set('lang',getLocale());
    url.hash = '';
    history.replaceState(history.state, '', url);
    window.scrollTo(0, 0);
    document.getElementById('play')?.focus();
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('.enter')) button.onclick = enter;

  const midi = byId<HTMLInputElement>('midi');
  byId('local-midi').onclick = () => midi.click();
  const ready = setup.then(async () => {
    if (!root.isConnected) return;
    scene.setBackground('#000000');
    applyView();
    scene.render();
    layout.observe(orbit);
    layout.observe(copy);
    zoom.disabled = recenter.disabled = false;
    // Allow orbit and show the performer while the demo is still being planned.
    loading.hidden = true;
    guide.observe(byId('guide'));
    if (importing) return;
    const audio = await openDemo();
    if (!root.isConnected || importing) return;
    if (!audio) { enter(); return; }
    await audio.setLoop(true);
    notifications.invalidate('performance');
    demo = audio;
    toggle.disabled = sound.disabled = false;
  }).catch(enter);

  async function launch(action: () => Promise<void>) {
    if (importing || !root.isConnected) return;
    importing = true;
    root.inert = true;
    cancelDemo();
    await ready;
    enter();
    try { await action(); }
    catch {
      notifications.post('performance','error',{title:msg('Could not start the song. Open a MIDI file.', '곡을 준비할 수 없습니다. MIDI 파일을 열어 주세요.')});
    }
  }

  const local = import.meta.env.DEV && import.meta.env.LOCAL_SONGS;
  const forms = ['','import-'].filter(prefix=>byId(prefix+'song-form')).map(prefix=>({
    form: byId<HTMLFormElement>(prefix+'song-form'),
    link: byId<HTMLInputElement>(prefix+'song-link'),
    pair:byId(prefix+'pair'), youtube: byId(prefix+'youtube'), songsterr: byId(prefix+'songsterr'), go: byId(prefix+'go'),
  }));
  let songs: LinkedSong[] = [];
  let useVideo = true;
  const drafts = {youtube:'',songsterr:''};
  function updateForms(value: string, youtube: boolean) {
    useVideo = youtube;
    drafts[youtube ? 'youtube' : 'songsterr'] = value;
    const play = (mcpEnabled && !youtube) ||
      matchSong(songs,value) || (local && (matchesSandman(value) || (!liveEnabled() && !youtube)));
    for (const fields of forms) {
      fields.pair.hidden=!(liveEnabled() && videoId(drafts.youtube) && scoreUrl(drafts.songsterr));
      if (fields.link.value !== value) fields.link.value = value;
      fields.link.setCustomValidity('');
      fields.youtube.setAttribute('aria-pressed',String(youtube));
      fields.songsterr.setAttribute('aria-pressed',String(!youtube));
      fields.link.placeholder = youtube ? 'https://youtu.be/…' : 'https://songsterr.com/…';
      bindText(fields.go,play ? msg('Play','연주하기') : liveEnabled() && !import.meta.env.STUDIO_BETA ? msg('Try song','연주 시도') : youtube ? msg('Find tabs','악보 찾기') : msg('Find video','영상 찾기'));
    }
  }
  for (const {form,link,youtube,songsterr,pair} of forms) {
    pair.onclick=()=>{
      const video=videoId(drafts.youtube), score=scoreUrl(drafts.songsterr);
      if (liveEnabled() && video && score) void launch(()=>openSong(score,'https://youtu.be/'+video));
    };
    for (const button of [youtube,songsterr]) button.onclick=()=>{
      updateForms(button===youtube ? drafts.youtube : drafts.songsterr,button===youtube);
      link.focus();
      link.select();
    };
    link.oninput=()=>updateForms(link.value,videoId(link.value) ? true : scoreUrl(link.value) ? false : useVideo);
    form.onsubmit=event=>{
      event.preventDefault();
      const id = videoId(link.value);
      const url = id ? 'https://youtu.be/'+id : scoreUrl(link.value);
      if (url) void launch(()=>openSong(url));
      else {
        link.setCustomValidity(translate(msg('Paste a YouTube or Songsterr song link.', 'YouTube 또는 Songsterr 곡 링크를 붙여 넣으세요.')));
        link.reportValidity();
      }
    };
  }
  if (import.meta.env.BOOKMARK_STUDY) {
    const form=byId<HTMLFormElement>('start-song');
    const starter=mountSongStart(form);
    form.onsubmit=e=>{ e.preventDefault(); void starter.submit(); };
    const openGuide = () => {
      if (location.hash !== '#bookmark-guide' || form.querySelector('dialog[open]')) return;
      byId('import').scrollIntoView({behavior:'instant'});
      byId('import-songsterr').click();
      starter.help();
    };
    window.addEventListener('hashchange', openGuide, { signal: landingEvents.signal });
    openGuide();
  } else {
    const guide=root.querySelector<HTMLDialogElement>('.song-guide')!;
    const showVideo=mountGuideVideo(guide);
    root.querySelector<HTMLButtonElement>('.song-help')!.onclick=()=>{
      guide.showModal();
      showVideo();
      guide.scrollTop=0;
    };
    guide.querySelector<HTMLButtonElement>('.help-close')!.onclick=()=>guide.close();
  }
  updateForms('', !import.meta.env.STUDIO_BETA);
  void catalog.then(entries=>{
    if (!root.isConnected) return;
    songs = entries;
    if (forms.length) updateForms(forms[0].link.value,useVideo);
    if (!import.meta.env.BOOKMARK_STUDY && byId('link-help') && (local || songs.length))
      bindText(byId('link-help'),msg('Play a listed song with just a link. For other songs, find the score or video and open your drum MIDI.', '등록된 곡은 링크만으로 바로 연주할 수 있어요. 다른 곡은 악보나 영상을 찾고 드럼 MIDI를 열어 보세요.'));
    if (!import.meta.env.BOOKMARK_STUDY && byId('link-help') && mcpEnabled)
      bindText(byId('link-help'),msg('Paste a tab you created on Songsterr to sync it with the recording. For other songs, open a drum MIDI.', 'Songsterr에서 직접 만든 악보를 넣으면 원곡을 찾아 싱크를 맞춥니다. 다른 곡은 드럼 MIDI 파일을 여세요.'));
    else if (!import.meta.env.BOOKMARK_STUDY && byId('link-help') && liveEnabled())
      bindText(byId('link-help'),msg('Paste a link to play. If the score is unavailable, try an estimated part from the recording. For a specific pair, paste one link in each tab.', '링크를 넣으면 악보를 찾고, 없으면 음원에서 드럼을 추정합니다. 두 링크를 함께 쓰려면 각 탭에 하나씩 넣으세요.'));
    const list = root.querySelector('.demo-list');
    if (list) for (const song of songs) {
      const url = 'https://youtu.be/'+song.videoId;
      if (local && matchesSandman(url)) continue;
      const button = document.createElement('button');
      button.textContent = song.title;
      button.insertAdjacentHTML('beforeend',icon(transportIcons.Play));
      button.onclick = ()=>void launch(()=>openSong(url));
      list.append(button);
    }
  });
  if (byId('groove-play')) {
    if (local) byId('song-play').onclick=()=>void launch(()=>openSong('https://youtu.be/'+sandman.videoId));
    byId('groove-play').onclick=()=>void launch(()=>playDemo('studio'));
    byId('transparent-play').onclick=()=>void launch(()=>playDemo('transparent-girl'));
  }

  async function openMidi(file?:File) {
    if (!file || importing) return;
    const valid = file.size <= MAX_FILE_BYTES && /\.midi?$/i.test(file.name);
    byId('file-error').hidden = valid;
    if (!valid) return;
    await launch(()=>importMidi(file));
  }
  midi.onchange=()=>{
    void openMidi(midi.files?.[0]);
    midi.value='';
  };
  const zone=byId('import');
  zone.ondragover=event=>{
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    zone.classList.add('midi-over');
  };
  zone.ondragleave=event=>{
    if (!(event.relatedTarget instanceof Node && zone.contains(event.relatedTarget))) zone.classList.remove('midi-over');
  };
  zone.ondrop=event=>{
    zone.classList.remove('midi-over');
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    void openMidi(event.dataTransfer.files[0]);
  };
  return advance;
}
