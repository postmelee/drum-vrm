import { bindText, msg } from './i18n';
import { outputAtSong } from './studio-time';
import type { StudioTransport } from './studio-transport';

// Keep external scripts in a separate loopback origin. Only the video ID goes into
// this frame. Never expose the studio document, files or character catalog.
export function followVideo(id: string, audio: StudioTransport, host: HTMLElement,
  offset: HTMLInputElement, help: HTMLElement) {
  if (!/^[\w-]{11}$/.test(id)) throw new Error('Invalid video ID');
  const frame = document.createElement('iframe');
  frame.title = 'YouTube';
  frame.sandbox.add('allow-scripts', 'allow-same-origin', 'allow-presentation');
  frame.allow = 'encrypted-media; fullscreen';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  const origin = import.meta.env.PLAYER_ORIGIN;
  frame.src = origin + '/#' + id;
  const unavailable = () => bindText(help, msg('If the player is unavailable, open the MIDI in Studio and add your WAV.',
    '플레이어를 사용할 수 없다면 스튜디오에서 MIDI를 열고 WAV를 추가하세요.'));
  const timer = window.setTimeout(unavailable, 10000);
  bindText(help, msg('Press play in YouTube. Adjust the start if the beats are off.',
    'YouTube에서 재생하세요. 박자가 어긋나면 시작 시각을 조절하세요.'));
  let videoTime = 0;
  function sync() {
    if (!offset.checkValidity() || !Number.isFinite(offset.valueAsNumber)) return;
    const t = Math.max(0, Math.min(audio.buffer.duration, outputAtSong(videoTime - offset.valueAsNumber)));
    if (t !== audio.currentTime) audio.seek(t);
  }
  function receive(event: MessageEvent) {
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    if (event.data?.error) { clearTimeout(timer); unavailable(); return; }
    if (!Number.isFinite(event.data?.time) || event.data.time < 0) return;
    clearTimeout(timer);
    videoTime = event.data.time;
    sync();
  }
  window.addEventListener('message', receive);
  offset.addEventListener('input', sync);
  host.replaceChildren(frame);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('message', receive);
    offset.removeEventListener('input', sync);
    frame.remove();
  };
}
