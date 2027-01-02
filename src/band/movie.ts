import { exportVideo, probeExport } from '../export';
import { FPS, SAMPLE_RATE } from '../studio-time';
import { msg } from '../i18n';
import type { BandStage } from './stage';

// Pad only the fractional final frame. Do not leak the next cut's audio.
export function cutAudio(decoded: AudioBuffer, start: number, end: number) {
  if (
    decoded.sampleRate !== SAMPLE_RATE ||
    decoded.numberOfChannels > 2 ||
    !(start >= 0 && end > start && end <= decoded.duration + 0.05)
  ) {
    throw Error(msg('Check the length and channels of the recording.', '음원 길이와 채널 수를 확인하세요.'));
  }
  const frames = Math.ceil((end - start) * FPS);
  const first = Math.round(start * SAMPLE_RATE);
  const limit = Math.round(end * SAMPLE_RATE);
  const length = frames * (SAMPLE_RATE / FPS);
  const buffer = new AudioBuffer({ numberOfChannels: 2, sampleRate: SAMPLE_RATE, length });
  for (let channel = 0; channel < 2; channel++) {
    const source = decoded.getChannelData(channel % decoded.numberOfChannels);
    buffer.copyToChannel(source.subarray(first, limit), channel);
  }
  return buffer;
}

export async function studioMovie(
  stage: BandStage,
  mix: Blob,
  start: number,
  end: number,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
) {
  const [profile] = await probeExport(false, signal);
  signal.throwIfAborted();
  if (!profile)
    throw Error(
      msg(
        'Open in a browser with video and audio encoders or use band:render.',
        '영상과 소리 인코딩을 지원하는 브라우저에서 열거나 band:render를 사용하세요.',
      ),
    );
  const context = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  const decoded = await context.decodeAudioData(await mix.arrayBuffer());
  signal.throwIfAborted();
  const audio = cutAudio(decoded, start, end);
  const gl = stage.sceneCanvas.getContext('webgl2');
  let last = -1;
  return exportVideo({
    canvas: stage.canvas,
    clock: 'recording',
    plan: { duration: end - start },
    profile,
    audio,
    signal,
    renderFrame(seconds) {
      // A round trip across the two domains can land one ulp before
      // the boundary, showing the preceding shot on the first frame.
      stage.render(start + seconds + (seconds === 0 && start > 0 ? 1e-8 : 0));
      if (gl?.isContextLost())
        throw Error(
          msg('WebGL context lost. Reopen the studio.', '3D 화면 연결이 끊겼습니다. 스튜디오를 다시 열어 주세요.'),
        );
    },
    onProgress(fraction) {
      const n = Math.floor(fraction * 100);
      if (n !== last) onProgress(n);
      last = n;
    },
  });
}
