import { bindText, msg } from './i18n';
import { listVRMs, type Entry } from './vrm-archive';
import { MAX_VRM_INPUT, MAX_VRM_BYTES } from './vrm-compact';

export function characterFiles(files: File[]) {
  return { models: files.filter(file => /\.(vrm|fbx)$/i.test(file.name) || (!file.webkitRelativePath && /\.zip$/i.test(file.name))), images: files.filter(file => /\.(png|jpe?g)$/i.test(file.name)) };
}
/** Directory paths distinguish models; never silently choose the first one. */
export function chooseCharacterFile<T extends {name:string;webkitRelativePath?:string}>(models: T[]): Promise<T | null> {
  if (models.length === 1) return Promise.resolve(models[0]);
  if (!models.length) return Promise.resolve(null);
  return new Promise(resolve => {
    const focus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = document.createElement('dialog'); dialog.className = 'fbx-setup';
    const heading = document.createElement('h2'); heading.id = 'choose-character-title'; bindText(heading, msg('Choose a character', '캐릭터 선택')); dialog.setAttribute('aria-labelledby', heading.id);
    const label = document.createElement('label'); const caption = document.createElement('span'); bindText(caption, msg('Character file', '캐릭터 파일')); label.append(caption);
    const select = document.createElement('select');
    models.forEach((file, index) => { const option = document.createElement('option'); option.value = String(index); option.textContent = file.webkitRelativePath || file.name; select.append(option); }); label.append(select);
    const actions = document.createElement('div'); actions.className = 'button-row';
    const cancel = document.createElement('button'), next = document.createElement('button'); bindText(cancel, msg('Cancel', '취소')); bindText(next, msg('Continue', '계속'));
    const finish = (file: T | null) => { dialog.close(); dialog.remove(); focus?.focus(); resolve(file); };
    cancel.onclick = () => finish(null); next.onclick = () => finish(models[Number(select.value)]); dialog.oncancel = event => { event.preventDefault(); finish(null); };
    actions.append(cancel, next); dialog.append(heading, label, actions); document.body.append(dialog); dialog.showModal(); select.focus();
  });
}

export async function prepareCharacterFile(file:File, signal?:AbortSignal) {
  const archiveError=()=>new Error(msg('Choose an unencrypted ZIP up to 1 GiB, or extract the VRM first.', '암호가 없는 1 GiB 이하 ZIP을 선택하거나 VRM을 먼저 압축 해제하세요.'));
  const compactError=()=>new Error(msg('Could not optimize this VRM. Export a version under 50 MiB with fewer shapes or smaller textures.', '자동 최적화가 어렵습니다. 표정 수나 텍스처 크기를 줄여 50 MiB 이하로 내보내세요.'));
  let entry:Entry|undefined;
  if (/\.zip$/i.test(file.name)) {
    const entries=await listVRMs(file).catch(()=>{throw archiveError();});
    signal?.throwIfAborted();
    if (!entries.length) throw new Error(msg('No VRM in the ZIP. Extract FBX files before importing.', 'ZIP에 VRM이 없습니다. FBX는 압축을 풀고 불러오세요.'));
    entry=await chooseCharacterFile(entries)??undefined;
    if (!entry) return null;
  } else if (!/\.vrm$/i.test(file.name) || file.size<=MAX_VRM_BYTES) return {file,size:file.size};

  const size=entry?.size??file.size;
  if (size>MAX_VRM_INPUT) throw new Error(msg('Choose a VRM up to 256 MiB.', '256 MiB 이하의 VRM을 선택하세요.'));
  signal?.throwIfAborted();
  const worker=new Worker(new URL('./vrm-prepare.worker.ts',import.meta.url),{type:'module'});
  let abort:()=>void=()=>{};
  try {
    const bytes=await new Promise<ArrayBuffer>((resolve,reject)=>{
      abort=()=>reject(signal?.reason);
      signal?.addEventListener('abort',abort,{once:true});
      worker.onerror=()=>reject(compactError());
      worker.onmessage=({data})=>data.bytes ? resolve(data.bytes) : reject(data.error==='archive'?archiveError():compactError());
      worker.postMessage({file,entry});
    });
    return {file:new File([bytes],entry?.name??file.name),size};
  } finally {
    signal?.removeEventListener('abort',abort);
    worker.terminate();
  }
}
