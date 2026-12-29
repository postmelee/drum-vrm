import { scoreUrl } from './landing-links';
import { msg } from './i18n';
import { MAX_FILE_BYTES } from './types';

export async function requestDrums(url: string, signal: AbortSignal) {
  const response = await fetch(import.meta.env.BASE_URL + '__songsterr', {
    method: 'POST', mode: 'same-origin', redirect: 'error', credentials: 'omit', cache: 'no-store',
    headers: { 'X-Drum-Local': '1', 'X-Songsterr-Tab': url },
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  });
  return convertedMidi(response);
}

export async function convertedMidi(response: Response) {
  if (!response.ok) throw new Error(await response.text());
  if (response.headers.get('content-type') !== 'audio/midi') throw new Error('setup');
  const name = decodeURIComponent(response.headers.get('x-midi-name') || 'Drums');
  const warnings = Number(response.headers.get('x-conversion-warnings'));
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error('large');
  if (bytes.byteLength < 14 || new DataView(bytes).getUint32(0) !== 0x4d546864) throw new Error('invalid');
  return { file: new File([bytes], name + '.mid', { type: 'audio/midi' }), warnings };
}

export function songsterrError(error: unknown) {
  const code = error instanceof Error ? (error.name === 'TimeoutError' ? 'timeout' : error.message) : '';
  switch (code) {
    case 'ownTabOnly': return msg('Songsterr only shares notes for tabs created by your account.', 'Songsterr는 이 계정에서 직접 만든 악보의 음표만 제공합니다.');
    case 'login': return msg('Reconnect your Songsterr account and try again.', 'Songsterr 계정을 다시 연결해 주세요.');
    case 'limited': return msg('Songsterr request limit reached. Try later.', 'Songsterr 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.');
    case 'notation': return msg('Unsupported notation. Open a MIDI for this score.', '아직 지원하지 않는 악보 표기입니다. MIDI 파일을 열어 주세요.');
    case 'metadata': return msg('Could not verify the Songsterr score format. Try a drum MIDI file.', 'Songsterr 악보 형식을 확인하지 못했습니다. 드럼 MIDI 파일을 열어 주세요.');
    case 'wrongSong': return msg('Songsterr returned a different song. Check the score link.', 'Songsterr가 다른 곡을 반환했습니다. 악보 링크를 확인해 주세요.');
    case 'coverage': return msg('Some measures are missing. Retry the drum track link.', '일부 마디를 받지 못했습니다. 드럼 트랙 링크로 다시 시도하세요.');
    case 'revision': return msg('Score changed while loading. Retry the link.', '불러오는 동안 악보가 변경됐습니다. 링크를 다시 시도하세요.');
    case 'unavailable': return msg('Cannot reach Songsterr. Try again later.', 'Songsterr에서 악보를 가져올 수 없습니다. 잠시 후 다시 시도하세요.');
    case 'handoff': return msg('Open the score and click Drum VRM Connect again.', '악보를 열고 Drum VRM Connect를 다시 누르세요.');
    case 'noDrums': return msg('Choose a song with a drum part.', '드럼 파트가 있는 곡을 선택하세요.');
    case 'chooseDrums': return msg('Multiple drum parts. Copy a specific drum track link.', '드럼 파트가 여러 개입니다. 원하는 드럼 트랙 링크를 복사하세요.');
    case 'blocked': return msg('Songsterr denied access. Use a MIDI file you can export.', 'Songsterr에서 접근을 거절했습니다. 내보내기 권한이 있는 MIDI 파일을 여세요.');
    case 'timeout': return msg('The request timed out. Try again later.', '요청 시간이 초과됐습니다. 잠시 후 다시 시도하세요.');
    case 'busy': return import.meta.env.STUDIO_BETA ? msg('Server busy. Try again shortly.', '서버가 바쁩니다. 잠시 후 다시 시도하세요.') : msg('Another tab is converting a score. Try again shortly.', '다른 탭에서 악보를 변환하고 있습니다. 잠시 후 다시 시도하세요.');
    case 'setup': return import.meta.env.DEV
      ? msg('Run node scripts/prepare-songsterr.mjs to install the local converter.', 'node scripts/prepare-songsterr.mjs로 로컬 변환기를 설치하세요.')
      : msg('Could not start the score converter. Reload and try again.', '악보 변환기를 시작하지 못했습니다. 새로고침 후 다시 시도해 주세요.');
    case 'large': return msg('This arrangement is too large. Open a shorter MIDI.', '악보가 너무 큽니다. 더 짧은 MIDI를 여세요.');
    default: return msg('Check the Songsterr tab link or open a local MIDI.', 'Songsterr 악보 링크를 확인하거나 로컬 MIDI를 여세요.');
  }
}

// No host permissions or persistent account tokens. The extension releases a
// message only to the tab it just opened on the dedicated loopback origin.
export async function connectedDrums(signal: AbortSignal) {
  const match = /^#connect=([a-p]{32})\.([0-9a-f-]{36})$/.exec(location.hash);
  history.replaceState(history.state, '', location.pathname + location.search);
  const runtime = (window as Window & { chrome?: { runtime?: {
    sendMessage(id: string, message: { type: string; token: string }): Promise<unknown>;
  } } }).chrome?.runtime;
  if (!match || !runtime) throw new Error('handoff');
  const packet = await runtime.sendMessage(match[1], { type: 'take-score', token: match[2] }).catch(() => undefined);
  if (!packet || typeof packet !== 'object') throw new Error('handoff');
  const score='url' in packet && typeof packet.url==='string' ? scoreUrl(packet.url) : undefined;
  const converted=await convertedMidi(await fetch(import.meta.env.BASE_URL + '__connect', {
    method: 'POST', mode: 'same-origin', redirect: 'error', credentials: 'omit', cache: 'no-store',
    headers: { 'X-Drum-Local': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(packet), signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  }));
  return {...converted,score};
}
