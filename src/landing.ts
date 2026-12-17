import { bindAttribute, bindStaticTranslations, bindText, getLocale, msg } from './i18n';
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
  importMidi(file: File): Promise<void>;
  restore(): void;
}

export function mountLanding({ app, stage, scene, notifications, initialize, cancelDemo, loadStudioDemo, importMidi, restore }: Preview) {
  const root = document.createElement('div');
  root.id = 'landing';
  root.innerHTML = landingTemplate;
  bindStaticTranslations(root);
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
    placeholder.replaceWith(stage);
    root.remove();
    app.hidden = false;
    restore();
    if (!importing) void openDemo();
    const url = new URL(location.href);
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

  midi.onchange = async () => {
    const file = midi.files?.[0];
    midi.value = '';
    if (!file || importing) return;
    const valid = file.size <= MAX_FILE_BYTES && /\.midi?$/i.test(file.name);
    byId('file-error').hidden = valid;
    if (!valid) return;
    importing = true;
    root.querySelector<HTMLElement>('.intro')!.inert = true;
    for (const button of root.querySelectorAll<HTMLButtonElement>('.enter')) button.disabled = true;
    bindText(byId('local-midi'), msg('Preparing MIDI…', 'MIDI 준비 중…'));
    cancelDemo();
    await ready;
    enter();
    try { await importMidi(file); }
    catch {
      notifications.post('performance', 'error', { title: msg('Could not open file. Choose MIDI again.', '파일을 열 수 없습니다. MIDI를 다시 선택하세요.') });
    }
  };
  return advance;
}
