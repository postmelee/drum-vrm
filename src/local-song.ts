import { scoreUrl, videoId } from './landing-links';
import type { EngineClient } from './engine';
import { validatedTiming } from './sync-library';

export const sandman = {videoId:'CD-E-LDc384',scoreId:'19',title:'Metallica – Enter Sandman'};

export function matchesSandman(link: string) {
  return videoId(link) === sandman.videoId ||
    scoreUrl(link)?.match(/-s(\d+)(?:t\d+)?\/?$/)?.[1] === sandman.scoreId;
}

type Song = { demo: Parameters<EngineClient['offerDemo']>[0]; midiSha256:string; videoId:string; points:unknown };

export async function getLocalSong(signal:AbortSignal) {
  const response=await fetch(import.meta.env.BASE_URL+'__song/enter-sandman',{
    method:'POST',headers:{'X-Drum-Local':'1'},signal,redirect:'error',
  });
  if (!response.ok) throw Error('Missing demo');
  const song:Song=await response.json();
  if (song.videoId!==sandman.videoId || !Array.isArray(song.demo.bytes)) throw Error('Wrong recording');
  return song;
}

export function songTiming(song:Song, hash:string|undefined, duration:number) {
  if (song.videoId===sandman.videoId && hash && song.midiSha256===hash)
    return validatedTiming(song.videoId,song.points,duration);
}
