import { expect, it, vi } from 'vitest';
import { takeVideoChoice } from '../src/song-start';

const score='https://www.songsterr.com/a/wsa/a-test-drum-tab-s212';
const id='abc1234-567';
function recent(data:object) {
  let value:string|null=JSON.stringify({id,until:2000,...data});
  return {getItem:()=>value,removeItem:vi.fn(()=>{value=null;})};
}
it('offers the last selected video once for the right score including a track suffix',()=>{
  const storage=recent({score});
  expect(takeVideoChoice(score+'0','A','Test',storage,1000)).toBeUndefined();
  expect(takeVideoChoice(score+'t4','A','Test',storage,1000)).toBe(id);
  expect(takeVideoChoice(score,'A','Test',storage,1000)).toBeUndefined();
});
it('checks a search choice against the actual artist and song',()=>{
  const storage=recent({name:'Ramones – Blitzkrieg Bop (Official Audio)'});
  expect(takeVideoChoice(score,'Other','Blitzkrieg Bop',storage,1000)).toBeUndefined();
  expect(takeVideoChoice(score,'The Ramones','Blitzkrieg Bop',storage,1000)).toBe(id);
});
it('ignores a stale, corrupt or invalid choice',()=>{
  for (const storage of [recent({score,until:1000}),recent({score,until:99999999}),recent({score,id:'bad'}),
      {getItem:()=>'{',removeItem:vi.fn()}]) {
    expect(takeVideoChoice(score,'A','Test',storage,1000)).toBeUndefined();
  }
});
