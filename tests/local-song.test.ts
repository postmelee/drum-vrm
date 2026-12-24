import { describe, expect, it } from 'vitest';
import { matchesSandman, songTiming } from '../src/local-song';

describe('calibrated local song', () => {
  it('accepts the paired video and score, including share URLs and track selectors', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=CD-E-LDc384&t=18',
      'https://youtu.be/CD-E-LDc384?si=abc',
      'https://music.youtube.com/watch?v=CD-E-LDc384',
      'https://www.songsterr.com/a/wsa/metallica-enter-sandman-tab-s19',
      'https://songsterr.com/a/wsa/metallica-enter-sandman-drum-tab-s19t3/?x=2',
    ]) expect(matchesSandman(url)).toBe(true);
  });
  it('does not infer timing from similar recordings, revisions or host names', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=CHIWNDAwTqQ',
      'https://www.songsterr.com/a/wsa/metallica-enter-sandman-official-drum-tab-s3787442',
      'https://www.songsterr.com/a/wsa/metallica-enter-sandman-tab-s190',
      'https://youtube.com.invalid/watch?v=CD-E-LDc384',
      'https://www.songsterr.com@example.org/a/wsa/test-s19',
    ]) expect(matchesSandman(url)).toBe(false);
  });
  it('checks file identity and timing before applying the map', () => {
    const song={videoId:'CD-E-LDc384',midiSha256:'a'.repeat(64),
      demo:{settings:'',prepared:'',midiHash:'',bytes:[]},
      points:Array.from({length:32},(_,i)=>({midi:i*5,video:i*5+1}))};
    expect(songTiming(song,song.midiSha256,160)?.points).toEqual(song.points);
    expect(songTiming(song,undefined,160)).toBeUndefined();
    expect(songTiming(song,'b'.repeat(64),160)).toBeUndefined();
    expect(songTiming(song,song.midiSha256,60)).toBeUndefined();
    expect(songTiming({...song,videoId:'CHIWNDAwTqQ'},song.midiSha256,160)).toBeUndefined();
  });
});
