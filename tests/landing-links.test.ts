import { expect, it } from 'vitest';
import { scoreUrl, searchUrl, videoId } from '../src/landing-links';

it('extracts a single video without forwarding share tokens', () => {
  for (const url of ['youtu.be/Ab_cd-12345?si=private', 'music.youtube.com/watch?v=Ab_cd-12345&list=abc',
    'www.youtube.com/shorts/Ab_cd-12345', 'm.youtube.com/live/Ab_cd-12345']) {
    expect(videoId('https://' + url)).toBe('Ab_cd-12345');
  }
  for (const url of ['https://www.youtube.com.example.org/watch?v=Ab_cd-12345', 'http://youtu.be/Ab_cd-12345',
    'https://youtu.be/abc', 'https://youtu.be/Ab_cd-12345/foo', 'https://youtube.com/playlist?list=Ab_cd-12345']) {
    expect(videoId(url)).toBeUndefined();
  }
});

it('opens only Songsterr tab paths and keeps edited searches in one query field', () => {
  const url = 'https://www.songsterr.com/a/wsa/example-drum-tab-s123t4';
  expect(scoreUrl(url + '?open=1#share')).toBe(url);
  expect(scoreUrl(url.slice(0, -2))).toBe(url.slice(0, -2));
  expect(scoreUrl('https://www.songsterr.com/login')).toBeUndefined();
  expect(scoreUrl(url.replace('.com', '.com@example.org'))).toBeUndefined();
  expect(scoreUrl(url.replace('.com', '.com:3000'))).toBeUndefined();
  expect(scoreUrl('javascript:alert(1)')).toBeUndefined();
  expect([...new URL(searchUrl('가수 & song?x=1')).searchParams]).toEqual([['pattern', '가수 & song?x=1']]);
});
