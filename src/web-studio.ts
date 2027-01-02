import './web-studio.css';
import { preferredTheme } from './studio-theme';
import engine from './wasm/drum_engine_bg.wasm?url';
import { supply } from './band/embedded';
import { selectGear } from './band/gear/catalog';
import { selectStageOrder, stageOrderCode } from './band/stage-order';
import type { Show } from './band/model';
import { sha256 } from './performance-source';
import { getLocale } from './i18n';

document.documentElement.dataset.theme = preferredTheme();
const base = import.meta.env.BASE_URL;
const studio = document.documentElement.dataset.studioWeb;
const gallery = studio === 'instruments';
document.documentElement.dataset.studio = gallery ? 'gallery' : studio;
const band = studio === 'band';
const params = new URLSearchParams(location.search);
const lang = (params.get('lang') ?? getLocale()) === 'ko' ? 'ko' : 'en';
const ko = lang === 'ko';
document.documentElement.lang = lang;
if (params.get('lang') !== lang) {
  params.set('lang', lang);
  history.replaceState(history.state, '', '?' + params + location.hash);
}

const splash = document.createElement('div');
splash.id = 'studio-splash';
splash.innerHTML = `<img src="${base}icons/headphones.png" width="44" height="44" alt="">
  <strong></strong><progress></progress><span role="status"></span>
  <a href="${base}?lang=${lang}">${ko ? '홈' : 'Home'}</a>`;
document.body.append(splash);
splash.querySelector('strong')!.textContent = gallery ? (ko ? '악기 갤러리' : 'Instrument Gallery') : document.title.split(' · ')[0];
const progress = splash.querySelector('progress')!;
const status = splash.querySelector('span')!;
status.textContent = ko ? '불러오는 중…' : 'Loading…';

async function download(url: string, expected?: string) {
  const response = await fetch(url, {
    cache: url.startsWith(base + 'sample/') ? 'no-cache' : 'default',
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw Error('Studio asset unavailable: ' + response.status);
  const data = new Uint8Array(await response.arrayBuffer());
  if (expected && await sha256(data) !== expected) throw Error('Mismatched studio build.');
  return data;
}

interface Sample {
  project: Show & { drumHash: string };
  actors: string[];
  notices: string;
  revision: string;
  pulses: unknown[];
}

async function openStudio() {
  const kit = base + 'models/innerscene-drum-kit.glb';
  const jobs: Promise<void>[] = [];
  function asset(id: string, url: string, digest?: string) {
    jobs.push(download(url, digest).then(data => supply(id, data)));
  }
  if (gallery) {
    asset('drums', kit);
    asset('engine', engine);
    asset('credits', base + 'licenses.txt');
  } else {
    const data = await download(base + 'sample/concert.json');
    const { project, actors, revision, notices, pulses }: Sample = JSON.parse(new TextDecoder().decode(data));
    const source = JSON.stringify(project);
    if (await sha256(new TextEncoder().encode(source)) !== revision) throw Error('Invalid sample revision.');
    supply('project', source);
    supply('gear-defaults', JSON.stringify(selectGear(project, new URLSearchParams())));
    supply('stage-order', stageOrderCode(selectStageOrder(project)));
    asset('mix', base + 'sample/mix.wav', project.audioHash);
    asset('wasm', engine, project.wasm);
    jobs.push(download(base + 'licenses.txt').then(file =>
      supply('notices', notices + '\n\n' + new TextDecoder().decode(file))));
    actors.forEach((id, slot) => {
      if (slot === 0 && !band) return;
      asset('actor' + slot, base + 'characters/' + encodeURIComponent(id) + '.vrm', project.models[slot]);
    });
    if (band) {
      document.querySelector<HTMLMetaElement>('meta[name="project-sha256"]')!.content = revision;
      asset('kit', kit, project.kitHash);
      asset('score-midi', base + 'sample/score.mid', project.midiSha256);
      asset('prepared', base + 'sample/drums.json', project.drumHash);
    } else {
      supply('opening-player', '1');
      supply('pulses', JSON.stringify(pulses));
    }
  }
  progress.max = jobs.length;
  progress.value = 0;
  await Promise.all(jobs.map(job => job.then(() => { progress.value++; })));
  if (gallery) await import('./band/gallery/main');
  else if (band) await import('./band/main');
  else await import('./strings/main');
  splash.remove();
}

openStudio().catch(error => {
  console.error(error);
  progress.remove();
  status.textContent = ko ? '불러오지 못했습니다.' : 'Could not open the studio.';
  const retry = document.createElement('button');
  retry.textContent = ko ? '다시 시도' : 'Retry';
  retry.onclick = () => location.reload();
  splash.insertBefore(retry, splash.querySelector('a'));
});
