import './drum-comparison.css';
import { notes, type compareDrums } from './adtof';
import { unpackComparison } from './comparison-audio';
import type { AnalysisPreview } from './recording-analysis';
import { ONSET_RATE } from './recording-sync';
import { bindStaticTranslations, bindText, msg } from './i18n';
import type { NotificationStore } from './notification-store';

const songs=[
  {id:'13E6FwNDptg', artist:'Number Girl', title:'Young Girl Seventeen Sexually Knowing'},
  {id:'CD-E-LDc384', artist:'Metallica', title:'Enter Sandman'},
];
const methods=['baseline','adtof'] as const;
type Method=typeof methods[number];
type Result=ReturnType<typeof compareDrums>;

async function analyze(id:string,signal:AbortSignal) {
  for (let attempt=0;attempt<3;attempt++) {
    const response=await fetch(import.meta.env.BASE_URL+'__compare_drums',{
      method:'POST',mode:'same-origin',cache:'no-store',credentials:'omit',redirect:'error',signal,
      headers:{'X-Drum-Local':'1','X-Video-Id':id,'X-Drum-Preview':attempt<2?'1':'0'},
    });
    if (response.ok) return unpackComparison(await response.arrayBuffer(),Number(response.headers.get('X-Drum-Feature-Bytes')),id);
    if (response.status!==502) break;
  }
  throw Error('Analysis unavailable');
}

export function mountComparison(panel:HTMLElement,notifications:NotificationStore,studio:{
  state:()=>{generation:number;locked:boolean;midi:Uint8Array|null;video:boolean;tab:boolean;hasRecording:boolean};
  load:(midi:Uint8Array,name:string,id:string,sameSong:boolean,start:number,signal:AbortSignal,preview?:AnalysisPreview)=>Promise<void>;
  toggleAudio:(kind:'tab'|'video')=>void;
}) {
  const root=document.createElement('div');
  root.id='drum-comparison';
  const baseline=msg('Current estimator','기존 추정기');
  const labels=[msg('Total hits','총 타격'),msg('Kick','킥'),msg('Snare','스네어'),msg('Toms','탐'),msg('Hi-hat','하이햇'),msg('Cymbals','심벌')];
  root.innerHTML=`
    <h3 class="section-first">${msg('Compare drum estimates','드럼 추정 비교')}<span>${msg('Local','로컬')}</span></h3>
    <label for="compare-song">${msg('Recording','비교할 곡')}</label>
    <select id="compare-song">${songs.map(song=>`<option value="${song.id}">${song.artist} · ${song.title}</option>`).join('')}</select>
    <div class="compare-row">
      <button id="compare-baseline">${baseline}</button><button id="compare-adtof">ADTOF</button>
    </div>
    <div id="compare-results" hidden>
      <table><thead><tr><th>${msg('Hits','타격 수')}</th><th>${baseline}</th><th>ADTOF</th></tr></thead>
        <tbody>${labels.map(label=>`<tr><th scope="row">${label}</th><td></td><td></td></tr>`).join('')}</tbody>
      </table>
      <label class="check"><input type="checkbox" id="compare-playable" checked/>${msg('Adapt ADTOF for two hands','ADTOF 양손 연주 보정')}</label>
      <details id="compare-changes"><summary></summary><ul></ul></details>
      <div class="compare-row"><button id="compare-recording"></button><button id="compare-audio"></button></div>
    </div>
    <details><summary>${msg('How to compare','비교 방법')}</summary>
      <p>${msg('Choose a song and an estimator to play. Playback starts just before the first ADTOF hit. Reset to hear the intro. Switch estimators at the same position. Switching replaces the current MIDI and any edits.','곡과 추정기를 선택하면 ADTOF의 첫 타격 직전부터 재생합니다. 처음으로 돌아가면 도입부도 들을 수 있습니다. 추정기를 바꾸면 같은 위치에서 비교할 수 있습니다. 전환하면 현재 MIDI와 편집 내용이 교체됩니다.')}</p>
      <p>${msg('The current estimator covers kick, snare and hi-hat. ADTOF adds one tom and one cymbal sound. Counts do not measure accuracy.','기존 추정기는 킥, 스네어, 하이햇을 구분합니다. ADTOF는 탐과 심벌을 각 한 종류씩 추가합니다. 타격 수는 정확도를 뜻하지 않습니다.')}</p>
      <p>${msg('Adaptation uses the hi-hat pedal during three-hand collisions, then skips the weakest excess estimate if necessary. Uncheck to play the raw detections. Tab audio uses the same recording as analysis. Remove it under YouTube preview.','세 손이 필요한 구간은 하이햇 페달을 우선 사용하고, 그래도 겹치면 가장 약한 추정 타격을 제외합니다. 체크를 해제하면 원본 추정을 들을 수 있습니다. 분석에 사용한 탭 음원은 YouTube 미리듣기에서 지울 수 있습니다.')}</p>
    </details>
    <a href="https://huggingface.co/thebluescreen/adtof-drums-onnx/blob/d0e809bb1c1b6fe8a4a00c576852117a0636ab5a/NOTICE.md" target="_blank" rel="noopener">ADTOF · Zehren et al. · thebluescreen · CC BY-NC-SA 4.0</a>`;
  panel.prepend(root);
  bindStaticTranslations(root);
  const select=root.querySelector('select')!;
  if (new URLSearchParams(location.search).get('song')==='sandman') select.selectedIndex=1;
  const results=root.querySelector<HTMLElement>('#compare-results')!;
  const toggle=root.querySelector<HTMLButtonElement>('#compare-audio')!;
  const recording=root.querySelector<HTMLButtonElement>('#compare-recording')!;
  const adapt=root.querySelector<HTMLInputElement>('#compare-playable')!;
  const changes=root.querySelector<HTMLDetailsElement>('#compare-changes')!;
  const buttons=methods.map(method=>root.querySelector<HTMLButtonElement>('#compare-'+method)!);
  let cached:{id:string;data:Result}|undefined;
  function current() { return cached?.id===select.value ? cached.data : undefined; }
  function belongs(data:Result,midi:Uint8Array|null) {
    return data.adtof.midi===midi || data.playable.midi===midi || data.baseline.midi===midi;
  }
  function showChanges(data:Result) {
    const pedal=data.changes.filter(change=>change.action==='pedal').length;
    bindText(changes.querySelector('summary')!,msg('Pedal {0} · Skipped {1}','페달 전환 {0}개 · 제외 {1}개',pedal,data.changes.length-pedal));
    changes.querySelector('ul')!.replaceChildren(...data.changes.map(change=>{
      const item=document.createElement('li');
      const time=(change.tick/ONSET_RATE).toFixed(2);
      const instrument=labels[notes.findIndex(note=>note===change.note)+1];
      bindText(item,change.action==='pedal' ? msg('{0} s · Hi-hat pedal','{0}초 · 하이햇 페달',time)
        : msg('{0} s · Skipped {1}','{0}초 · {1} 제외',time,instrument));
      return item;
    }));
  }
  let pending=false;
  function update() {
    const {locked,midi,video,tab,hasRecording}=studio.state();
    const data=current();
    const active=data && belongs(data,midi) ? (data.baseline.midi===midi?'baseline':'adtof') : undefined;
    if (active==='adtof' && !pending) adapt.checked=data?.playable.midi===midi;
    select.disabled=pending || locked;
    buttons.forEach((button,i)=>{
      button.disabled=select.disabled;
      button.setAttribute('aria-pressed',String(methods[i]===active));
    });
    results.hidden=!data;
    toggle.disabled=select.disabled || !active;
    adapt.disabled=select.disabled || !data?.changes.length;
    changes.hidden=!data?.changes.length || !adapt.checked;
    recording.disabled=toggle.disabled || !hasRecording;
    const drums=msg('Drums only','드럼만 듣기');
    bindText(recording,tab ? drums : msg('Play tab audio','탭 음원으로 듣기'));
    bindText(toggle,video ? drums : msg('YouTube video','YouTube 영상 보기'));
    if (data) root.querySelectorAll('td').forEach((cell,i)=>{
      const method=methods[i%2];
      const track=method==='adtof' && adapt.checked ? data.playable : data[method];
      cell.textContent=String(track.counts[Math.floor(i/2)]);
      cell.classList.toggle('selected',active===method);
    });
  }
  async function play(method:Method) {
    const {generation,locked,midi}=studio.state();
    if (pending || locked) return;
    pending=true;
    update();
    const song=songs[select.selectedIndex];
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    window.addEventListener('pagehide',cancel);
    try {
      let data=current();
      let preview:AnalysisPreview|undefined;
      if (!data || !belongs(data,midi)) {
        notifications.begin('local-song',{title:msg('Analyzing both drum tracks…','두 추정기로 분석 중…'),action:{label:msg('Cancel','취소'),run:cancel}});
        ({data,preview}=await analyze(song.id,controller.signal));
        if (controller.signal.aborted) return;
        cached={id:song.id,data};
        showChanges(data);
        notifications.invalidate('local-song');
      }
      const state=studio.state();
      if (controller.signal.aborted || generation!==state.generation || state.locked) return;
      const same=belongs(data,midi);
      if (!same && !preview) notifications.post('conversion','warning',{
        title:msg('Tab audio unavailable. Reload to retry, or use drums or YouTube.',
          '탭 음원을 가져오지 못했습니다. 새로고침하거나 드럼 또는 YouTube로 재생하세요.'),
      });
      const track=method==='adtof' && adapt.checked ? data.playable : data[method];
      const name=method==='baseline'?'Baseline':adapt.checked?'ADTOF':'ADTOF raw';
      await studio.load(track.midi,`${song.artist} - ${song.title} [${name}].mid`,song.id,same,data.start,controller.signal,preview);
    } catch {
      if (!controller.signal.aborted) notifications.post('conversion','warning',{
        title:msg('Could not compare tracks. Check the local model and recording, then retry.','비교할 수 없습니다. 로컬 모델과 원곡 연결을 확인하고 다시 시도하세요.'),
      });
    } finally {
      window.removeEventListener('pagehide',cancel);
      notifications.invalidate('local-song');
      pending=false;
      update();
    }
  }
  select.onchange=update;
  buttons.forEach((button,i)=>button.onclick=()=>void play(methods[i]));
  adapt.onchange=()=>{
    const data=current(),midi=studio.state().midi;
    if (data && (data.adtof.midi===midi || data.playable.midi===midi)) void play('adtof');
    else update();
  };
  toggle.onclick=()=>studio.toggleAudio('video');
  recording.onclick=()=>studio.toggleAudio('tab');
  update();
  return update;
}
