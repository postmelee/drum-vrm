import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
import { convertBookmarkPayload } from '../src/bookmark.worker';
import { landingTemplate } from '../src/landing-template';
import { manualRecordingClock } from '../src/recording-analysis';
import { bookmarkedScore, scoreBookmark, takeBookmark, convertBookmark } from '../src/score-bookmark';
import { matchingVideo } from '../src/song-matches';
import { studioTemplate } from '../src/studio-template';
import { CDN_BASE_URL, CDN_BASE_URL_2 } from '../src/songsterr-converter/tab-meta';
import { initSync, inspect_midi, plan_midi } from '../src/wasm/drum_engine.js';

it('consumes legacy and Studio fragments once and preserves the locale', () => {
  const part = { url: 'https://www.songsterr.com/a/wsa/test-s10t1', meta: { songId: 10 } };
  for (const suffix of ['&demo=1', '&studio=1']) {
    const address = new URL('https://example.org/drum-vrm/?lang=ko' + suffix + '#drum-part=' + encodeURIComponent(JSON.stringify(part)));
    const replace = vi.fn();
    expect(takeBookmark(address, replace)).toEqual(part);
    expect(address.href).toBe('https://example.org/drum-vrm/?lang=ko&studio=1');
    expect(takeBookmark(address, replace)).toBeUndefined();
    expect(replace).toHaveBeenCalledOnce();
  }
  const address = new URL('https://example.org/#bookmark-guide');
  const replace = vi.fn();
  expect(takeBookmark(address, replace)).toBeUndefined();
  expect(replace).not.toHaveBeenCalled();
  address.hash = '#drum-part=%ZZ';
  expect(takeBookmark(address, replace)).toBeNull();
  expect(address.hash).toBe('');
});

it('terminates an in-flight bookmark conversion when cancelled', async () => {
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class { terminate = terminate; postMessage() {} });
  try {
    const controller = new AbortController();
    const part = convertBookmark({ url: 'https://www.songsterr.com/a/wsa/test-s10t1', meta: {} }, controller.signal);
    controller.abort();
    await expect(part).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminate).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('accepts a bookmarked public drum track without forwarding unrelated fields', () => {
  const url = 'https://www.songsterr.com/a/wsa/test-s10t1';
  const fragment = (fields: object) => '#drum-part=' + encodeURIComponent(JSON.stringify(fields));
  expect(bookmarkedScore(fragment({ url, meta: { songId: 10 }, extra: 1 }))).toEqual({ url, meta: { songId: 10 } });
  expect(bookmarkedScore(fragment({ url: url + '?secret=x', meta: {} }))).toBeUndefined();
  expect(bookmarkedScore(fragment({ url, meta: { restricted: true } }))).toBeUndefined();
  expect(bookmarkedScore('#drum-part=%ZZ')).toBeUndefined();
  expect(bookmarkedScore('#drum-part=' + 'a'.repeat(32768))).toBeUndefined();
});

it('creates a standalone bookmark with a fixed return address', () => {
  const href = scoreBookmark(new URL('https://example.org/drum-vrm/'), 'Try again');
  expect(href.startsWith('javascript:')).toBe(true);
  expect(decodeURIComponent(href)).toContain('https://example.org/drum-vrm/#drum-part=');
});

it('ships bookmark registration, tutorial video and precision audio sync controls without external downloader links', () => {
  expect(landingTemplate).toContain('id="start-song"');
  expect(landingTemplate).toContain('id="score-bookmark"');
  expect(landingTemplate).toContain('data-example="bookmark"');
  expect(landingTemplate).not.toContain('data-example="midi"');
  expect(landingTemplate).not.toContain('songsterr-downloader.com');
  expect(studioTemplate).toContain('id="studio-link"');
  expect(studioTemplate).toContain('id="studio-score-bookmark"');
  expect(studioTemplate).toContain('id="add-recording"');
  expect(studioTemplate).not.toContain('songsterr-downloader.com');
});

it('matches known videos by score ID or unambiguous artist and title and preserves manual sync video IDs', () => {
  expect(matchingVideo('https://www.songsterr.com/a/wsa/metallica-enter-sandman-drum-tab-s19t8')).toBe('CD-E-LDc384');
  expect(matchingVideo('https://www.songsterr.com/a/wsa/custom-tab-s999999', 'AC/DC', 'Back In Black')).toBe('pAgnJDJN4VA');
  expect(matchingVideo('https://www.songsterr.com/a/wsa/unknown-s999999', 'Unknown', 'Untested Song')).toBeUndefined();
  expect(manualRecordingClock(0.5, 1.75, 120, 'CD-E-LDc384')).toEqual({
    videoId: 'CD-E-LDc384',
    offsetSeconds: 1.25,
    tempoPercent: 100,
  });
});

it('extracts a linked YouTube video ID from Songsterr DOM or state when present', () => {
  const pageUrl = 'https://www.songsterr.com/a/wsa/number-girl-omoide-in-my-head-drum-tab-s500t2';
  const readerSource = readFileSync('chrome-extension/score.js', 'utf8');
  const readScoreFn = readerSource.slice(readerSource.indexOf('function readScore('));
  const baseSong = {
    title: 'Omoide in my Head',
    artist: 'NUMBER GIRL',
    songId: 500,
    image: 'omoide',
    revisionId: 9,
    tracks: [{ partId: 2, instrumentId: 1024, isDrums: true, title: 'Drums' }],
  };

  const fromState = structuredClone(
    runInNewContext('(' + readScoreFn + ')(expected, null, document, true)', {
      location: new URL(pageUrl),
      expected: pageUrl,
      document: {
        querySelector: () => ({
          textContent: JSON.stringify({
            meta: { current: baseSong },
            videoPoints: [
              { videoId: 'BACKING1234', feature: 'backing', status: 'done' },
              { videoId: 'FULLMIX5678', feature: null, status: 'done' },
            ],
          }),
        }),
      },
    }),
  );
  expect(fromState.meta.video).toBe('FULLMIX5678');

  const fromDom = structuredClone(
    runInNewContext('(' + readScoreFn + ')(expected, null, document, true)', {
      location: new URL(pageUrl),
      expected: pageUrl,
      document: {
        querySelector: () => ({ textContent: JSON.stringify({ meta: { current: baseSong } }) }),
        querySelectorAll: (selector: string) =>
          selector.includes('ytimg.com/vi')
            ? [{ getAttribute: (attr: string) => (attr === 'src' ? 'https://i.ytimg.com/vi/DOMVID_9012/hqdefault.jpg' : '') }]
            : [],
      },
    }),
  );
  expect(fromDom.meta.video).toBe('DOMVID_9012');
});

it('reads a Songsterr drum state, converts revision JSON with CDN fallback and plans hits in WASM', async () => {
  const pageUrl = 'https://www.songsterr.com/a/wsa/drum-vrm-study-drum-tab-s123';
  const stateJson = JSON.stringify({
    meta: {
      current: {
        title: 'Bookmark Study',
        artist: 'Drum VRM',
        songId: 123,
        image: 'study',
        revisionId: 7,
        account: 'private-ignored',
        tracks: [
          { partId: 0, instrumentId: 25, title: 'Guitar' },
          { partId: 2, instrumentId: 1024, isDrums: true, name: 'Kit | Drums', title: 'Drums' },
        ],
      },
    },
  });
  const doc = {
    querySelector(selector: string) {
      expect(selector).toBe('script#state');
      return { textContent: stateJson };
    },
  };
  const readerSource = readFileSync('chrome-extension/score.js', 'utf8');
  const readScoreFn = readerSource.slice(readerSource.indexOf('function readScore('));
  const handoff = structuredClone(
    runInNewContext('(' + readScoreFn + ')(expected, null, document, true)', {
      location: new URL(pageUrl),
      document: doc,
      expected: pageUrl,
    }),
  );
  expect(handoff.url).toBe(pageUrl + 't2');

  const revision = {
    instrumentId: 1024,
    measures: [
      {
        signature: [4, 4],
        voices: [
          {
            beats: [
              { duration: [1, 128], type: 128, notes: [{ fret: 38, string: 0 }] },
              { duration: [1, 128], type: 128, notes: [{ fret: 38, string: 0 }] },
              { duration: [1, 64], type: 64, notes: [{ fret: 42, string: 0 }] },
              { duration: [7, 32], type: 8, notes: [{ fret: 36, string: 0 }] },
              { duration: [3, 4], type: 2, notes: [{ fret: 38, string: 0 }] },
            ],
          },
        ],
      },
      {
        signature: [4, 4],
        voices: [
          {
            beats: [
              { duration: [1, 4], type: 4, notes: [{ fret: 92, string: 0 }] },
              { duration: [1, 4], type: 4, notes: [{ fret: 97, string: 0 }] },
              { duration: [1, 4], type: 4, notes: [{ fret: 38, string: 0 }] },
              { duration: [1, 4], type: 4, notes: [{ fret: 49, string: 0 }] },
            ],
          },
        ],
      },
    ],
    automations: { tempo: [{ measure: 0, bpm: 120, position: 0, type: 4 }] },
  };

  const seenUrls: string[] = [];
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const target = String(input);
    seenUrls.push(target);
    if (target.startsWith(CDN_BASE_URL + '/')) return new Response('Not Found', { status: 404 });
    if (target === `${CDN_BASE_URL_2}/123/7/study/2.json`) {
      return new Response(JSON.stringify(revision), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(null, { status: 403 });
  });

  try {
    const converted = await convertBookmarkPayload(handoff);
    expect(seenUrls).toEqual([
      `${CDN_BASE_URL}/123/7/study/2.json`,
      `${CDN_BASE_URL_2}/123/7/study/2.json`,
    ]);
    expect('bytes' in converted && converted.bytes).toBeTruthy();
    if (!('bytes' in converted) || !converted.bytes) throw new Error('Expected MIDI bytes');
    expect(converted.warnings).toBe(0);
    expect(converted.artist).toBe('Drum VRM');
    expect(converted.title).toBe('Bookmark Study');

    initSync({ module: readFileSync('src/wasm/drum_engine_bg.wasm') });
    const info = JSON.parse(inspect_midi(converted.bytes));
    expect(info.mappingAnalysis.selected).toBe('songsterrDownloader');
    const plan = JSON.parse(
      plan_midi(
        converted.bytes,
        JSON.stringify({
          tracks: info.suggestedTracks,
          channel: info.suggestedChannel,
          mappingProfile: info.mappingAnalysis.selected,
        }),
      ),
    );
    expect(plan.hits.length).toBe(9);
    expect(plan.hits[1].timeUs).toBe(15625);
    expect(plan.hits[5].articulation).toBe('halfOpen');
    expect(plan.hits[6].articulation).toBe('crashChoke');

    const rejected = await convertBookmarkPayload({
      url: handoff.url,
      meta: { ...handoff.meta, tracks: [{ partId: 2, instrumentId: 25, isDrums: false }] },
    });
    expect(rejected).toEqual({ error: 'metadata' });
  } finally {
    vi.unstubAllGlobals();
  }
});
