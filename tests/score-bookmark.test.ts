import { expect, it, vi } from 'vitest';
import { bookmarkedScore, scoreBookmark, takeBookmark, convertBookmark } from '../src/score-bookmark';

it('consumes legacy and Studio fragments once and preserves the locale',()=>{
  const part={url:'https://www.songsterr.com/a/wsa/test-s10t1',meta:{songId:10}};
  for(const suffix of ['&demo=1','&studio=1']) {
    const address=new URL('https://example.org/drum-vrm/?lang=ko'+suffix+'#drum-part='+encodeURIComponent(JSON.stringify(part)));
    const replace=vi.fn();
    expect(takeBookmark(address,replace)).toEqual(part);
    expect(address.href).toBe('https://example.org/drum-vrm/?lang=ko&studio=1');
    expect(takeBookmark(address,replace)).toBeUndefined();
    expect(replace).toHaveBeenCalledOnce();
  }
  const address=new URL('https://example.org/#bookmark-guide');
  const replace=vi.fn();
  expect(takeBookmark(address,replace)).toBeUndefined();
  expect(replace).not.toHaveBeenCalled();
  address.hash='#drum-part=%ZZ';
  expect(takeBookmark(address,replace)).toBeNull();
  expect(address.hash).toBe('');
});

it('terminates an in-flight bookmark conversion when cancelled',async()=>{
  const terminate=vi.fn();
  vi.stubGlobal('Worker',class {terminate=terminate;postMessage(){}});
  try {
    const controller=new AbortController();
    const part=convertBookmark({url:'https://www.songsterr.com/a/wsa/test-s10t1',meta:{}},controller.signal);
    controller.abort();
    await expect(part).rejects.toMatchObject({name:'AbortError'});
    expect(terminate).toHaveBeenCalledOnce();
  } finally { vi.unstubAllGlobals(); }
});

it('accepts a bookmarked public drum track without forwarding unrelated fields',()=>{
  const url='https://www.songsterr.com/a/wsa/test-s10t1';
  const fragment=(fields:object)=>'#drum-part='+encodeURIComponent(JSON.stringify(fields));
  expect(bookmarkedScore(fragment({url,meta:{songId:10},extra:1}))).toEqual({url,meta:{songId:10}});
  expect(bookmarkedScore(fragment({url:url+'?secret=x',meta:{}}))).toBeUndefined();
  expect(bookmarkedScore(fragment({url,meta:{restricted:true}}))).toBeUndefined();
  expect(bookmarkedScore('#drum-part=%ZZ')).toBeUndefined();
  expect(bookmarkedScore('#drum-part='+'a'.repeat(32768))).toBeUndefined();
});

it('creates a standalone bookmark with a fixed return address',()=>{
  const href=scoreBookmark(new URL('https://example.org/drum-vrm/'),'Try again');
  expect(href.startsWith('javascript:')).toBe(true);
  expect(decodeURIComponent(href)).toContain('https://example.org/drum-vrm/#drum-part=');
});
