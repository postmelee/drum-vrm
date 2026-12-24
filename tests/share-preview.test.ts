import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('serves the same large preview to social crawlers without running the app', () => {
  const html=readFileSync('index.html','utf8');
  const meta=new Map([...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)"/g)]
    .map(([,key,value])=>[key,value]));
  const url=new URL(meta.get('og:image')!);
  expect(url.href).toBe('https://postmelee.github.io/drum-vrm/drum-vrm-social.png');
  expect(meta.get('twitter:image')).toBe(url.href);
  expect(meta.get('twitter:card')).toBe('summary_large_image');
  expect(meta.get('og:image:alt')).toBeTruthy();
  expect(meta.get('twitter:image:alt')).toBe(meta.get('og:image:alt'));
  const png=readFileSync('public/drum-vrm-social.png');
  expect(png.toString('hex',0,8)).toBe('89504e470d0a1a0a');
  const dimensions=[png.readUInt32BE(16),png.readUInt32BE(20)];
  expect(dimensions).toEqual([1200,630]);
  expect(dimensions.map(String)).toEqual([meta.get('og:image:width'),meta.get('og:image:height')]);
});
