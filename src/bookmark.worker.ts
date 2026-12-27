import { parseSelectedSong, buildRevisionJsonUrl, CDN_BASE_URL, CDN_BASE_URL_2 } from './songsterr-converter/tab-meta';
import { SongsterrToAlphaTabConverter } from './songsterr-converter/converter';
import type { SongsterrRevisionTrackPayload } from './songsterr-converter/types';
import { scoreUrl } from './landing-links';

async function fetchRevisionResponse(args: { songId: number; revisionId: number; image: string; partId: number }) {
  for (const [index, cdnBaseUrl] of [CDN_BASE_URL, CDN_BASE_URL_2].entries()) {
    const response = await fetch(buildRevisionJsonUrl({ ...args, cdnBaseUrl }), {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (response.ok && response.body) return response;
    await response.body?.cancel().catch(() => {});
    if (index === 0 && (response.status === 403 || response.status === 404)) continue;
    throw new Error([401, 403, 429].includes(response.status) ? 'blocked' : 'unavailable');
  }
  throw new Error('unavailable');
}

export async function convertBookmarkPayload(data: { url?: unknown; meta?: unknown }) {
  let stage = 'metadata';
  try {
    const meta = parseSelectedSong(data?.meta);
    const [part] = meta.tracks;
    if (
      meta.tracks.length !== 1 ||
      !(part.isDrums || part.instrumentId === 1024) ||
      typeof data?.url !== 'string' ||
      scoreUrl(data.url) !== data.url ||
      !data.url.endsWith('-s' + meta.songId + 't' + part.partId)
    ) {
      throw new Error('metadata');
    }
    stage = 'unavailable';
    const response = await fetchRevisionResponse({
      songId: meta.songId,
      revisionId: meta.revisionId,
      image: meta.image,
      partId: part.partId,
    });
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if ((size += value.length) > 8 * 1024 * 1024) {
        await reader.cancel().catch(() => {});
        stage = 'large';
        throw new Error('large');
      }
      text += decoder.decode(value, { stream: true });
    }
    stage = 'notation';
    const revision = JSON.parse(text + decoder.decode()) as SongsterrRevisionTrackPayload;
    if (
      !Array.isArray(revision?.measures) ||
      !revision.measures.length ||
      revision.measures.length > 1024 ||
      (revision.instrumentId != null && revision.instrumentId !== part.instrumentId)
    ) {
      throw new Error('notation');
    }
    const result = new SongsterrToAlphaTabConverter().toMidi(
      { meta, revisions: [{ trackMeta: part, revision }] },
      { separateTracks: true },
    );
    if (result.data.length > 10 * 1024 * 1024) {
      stage = 'large';
      throw new Error('large');
    }
    return { bytes: result.data, artist: meta.artist, title: meta.title, warnings: result.warnings.length };
  } catch (err) {
    const code = err instanceof Error && ['blocked', 'unavailable', 'large', 'notation', 'metadata'].includes(err.message)
      ? err.message
      : stage;
    return { error: code };
  }
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = async ({ data }) => {
    // Ignore alphaTab internal worker command messages if any are dispatched.
    if (data && typeof data === 'object' && 'cmd' in data && typeof data.cmd === 'string' && data.cmd.startsWith('alphaTab.')) return;
    self.postMessage(await convertBookmarkPayload(data));
  };
}
