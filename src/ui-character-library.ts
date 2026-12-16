import { drawPreview } from './character-thumbnail';
import { HUB_MODELS, hubCredit, type HubModel, type HubPreset } from './character-library';
import { bindAttribute, bindText, msg, raw } from './i18n';
import type { LocalCharacterPreset } from './local-character-presets';
import { CHARACTER_PRESETS, type CharacterPreset } from './character-presets';

export function mountCharacterLibrary(
  use: (entry: HubPreset | LocalCharacterPreset | CharacterPreset) => void,
  save: (files: File[]) => void,
  remove: (entry: HubPreset) => void,
) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const select = el<HTMLSelectElement>('hub-model');
  const files = el<HTMLInputElement>('hub-files');
  const source = el<HTMLAnchorElement>('hub-source');
  const license = el<HTMLAnchorElement>('hub-license');
  const credit = el('hub-credit');
  const creditLink = credit.querySelector('a')!;
  const options = new Map<HubModel, HTMLOptionElement>();
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const model of HUB_MODELS) {
    const groupName = model.creator;
    let group = groups.get(groupName);
    if (!group) {
      group = document.createElement('optgroup');
      bindAttribute(group, 'label', groupName);
      groups.set(groupName, group);
      select.append(group);
    }
    const option = new Option(model.title, model.id);
    options.set(model, option);
    group.append(option);
  }

  select.value = HUB_MODELS.find(model => model.id === '6065850769869039752')!.id;
  const switches = Array.from(document.querySelectorAll<HTMLButtonElement>('.model-switch button'));
  const list = el('model-saved');
  const drop = el('hub-drop');
  const add = el<HTMLButtonElement>('hub-save');
  let page = 'model-builtins';
  let saved: readonly HubPreset[] = [], local: readonly LocalCharacterPreset[] = [];
  let current: { hash: string, model: HubModel } | undefined;
  const linked = (id: string) => saved.find(p => p.hub.id === id);
  const available = (id: string) => CHARACTER_PRESETS.find(p => p.sourceModelId === id)
    ?? linked(id) ?? local.find(p => p.hubId === id);
  function details() {
    const model = HUB_MODELS.find(m => m.id === select.value)!;
    source.href = model.source;
    license.hidden = !model.license;
    if (model.license) license.href = model.license;
    else license.removeAttribute('href');
    bindText(el('hub-meta'), raw(`VRM ${model.version} · ${(model.bytes / 1e6).toFixed(1)} MB`));
    const same = current?.model === model;
    const condition = model.creditRequired
      ? msg('Credit required', '출처 표기 필수')
      : msg('Personal, noncommercial use', '개인 비상업용');
    bindText(el('hub-terms'), same ? condition : msg('{0} · {1}', '{0} · {1}', hubCredit(model), condition));
    const ready = available(model.id);
    el('hub-state').hidden = !ready;
    bindText(el('hub-state'), linked(model.id) ? msg('✓ Saved','✓ 저장됨')
      : ready && 'format' in ready ? msg('✓ On device','✓ 이 컴퓨터') : msg('✓ Included','✓ 기본 제공'));
    const guide = !ready && page === 'hub-library';
    el('hub-guide').hidden = !guide;
    source.classList.toggle('primary',guide);
    bindText(source.querySelector('span')!,guide ? msg('1. Download on VRoid Hub ↗','1. VRoid Hub에서 다운로드 ↗')
      : msg('Source & terms ↗','출처 · 이용 조건 ↗'));
    bindText(label,guide
      ? msg('2. Connect downloaded VRM','2. 받은 VRM 연결') : msg('Connect Hub VRMs','Hub VRM 연결'));
    el('hub-use').hidden = same || !available(model.id);
    el('hub-remove').hidden = !linked(model.id);
  }
  function showSaved() {
    list.replaceChildren();
    if (page !== 'model-personal') return;
    for (const entry of saved) {
      const row = document.createElement('div');
      const pick = document.createElement('button');
      const avatar = document.createElement('span');
      avatar.setAttribute('aria-hidden','true');
      avatar.textContent = entry.hub.title[0];
      const name = document.createElement('span');
      name.textContent = entry.hub.title;
      pick.append(avatar,name);
      pick.setAttribute('aria-pressed', String(current?.hash === entry.sha256));
      pick.onclick = () => { if (current?.hash !== entry.sha256) use(entry); };
      const manage = document.createElement('button');
      bindText(manage,msg('Manage','관리'));
      bindAttribute(manage,'aria-label',msg('Manage {0}','{0} 관리',raw(entry.hub.title)));
      manage.onclick = () => { select.value=entry.hub.id; show('hub-library'); select.focus(); };
      row.append(pick,manage);
      list.append(row);
      void drawPreview(entry,avatar);
    }
  }
  function show(id: string) {
    if (id !== page) el('inspector').scrollTop = 0;
    page = id;
    for (const button of switches) {
      const panel = button.getAttribute('aria-controls')!;
      button.setAttribute('aria-pressed',String(panel===page));
      el(panel).hidden = panel!==page;
    }
    drop.hidden = page === 'model-builtins';
    details();
    showSaved();
  }
  for (const button of switches) button.onclick = () => show(button.getAttribute('aria-controls')!);
  for (const id of ['model-more','model-find']) el(id).onclick = () => {
    show('hub-library');
    select.focus();
  };
  const label = document.createElement('span');
  add.querySelector('[data-glyph]')!.append(label);
  select.onchange = details;
  el('hub-use').onclick = () => { const entry = available(select.value); if (entry) use(entry); };
  el('hub-remove').onclick = () => { const entry = linked(select.value); if (entry) remove(entry); };
  add.onclick = () => files.click();
  drop.ondragover = event => {
    event.preventDefault();
    if (!add.disabled) drop.classList.add('dragging');
  };
  drop.ondragleave = event => {
    if (!(event.relatedTarget instanceof Node && drop.contains(event.relatedTarget))) drop.classList.remove('dragging');
  };
  drop.ondrop = event => {
    event.preventDefault();
    drop.classList.remove('dragging');
    const selection = Array.from(event.dataTransfer?.files ?? []);
    if (!add.disabled && selection.length) save(selection);
  };
  files.onchange = () => {
    const selection = Array.from(files.files ?? []);
    files.value = '';
    if (selection.length) save(selection);
  };

  return (entries: readonly HubPreset[], privateEntries: readonly LocalCharacterPreset[], activeHash?: string) => {
    const added = entries.some(entry => !linked(entry.hub.id));
    const changed = activeHash !== current?.hash;
    saved = entries;
    local = privateEntries;
    const bundled = CHARACTER_PRESETS.find(p => p.sha256 === activeHash);
    const activeId = bundled?.sourceModelId ?? saved.find(p => p.sha256 === activeHash)?.hub.id ?? local.find(p => p.sha256 === activeHash)?.hubId;
    // Removing the browser copy keeps the rig and its credit on screen.
    const active = HUB_MODELS.find(m => m.id === activeId) ?? (current?.hash === activeHash ? current?.model : undefined);
    current = activeHash && active ? { hash: activeHash, model: active } : undefined;
    for (const [model, option] of options) {
      bindText(option, available(model.id) ? raw('✓ ' + model.title) : raw(model.title));
    }
    credit.hidden = !active || !!bundled;
    if (active) {
      if (changed) select.value = active.id;
      creditLink.href = active.source;
      bindText(creditLink, msg('{0} · {1} ↗', '{0} · {1} ↗', raw(active.title), hubCredit(active)));
    } else creditLink.removeAttribute('href');
    show(added && page !== 'model-builtins' ? 'model-personal' : page);
  };
}
