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
    el('hub-use').hidden = same || !available(model.id);
    el('hub-remove').hidden = !linked(model.id);
  }
  select.onchange = details;
  el('hub-use').onclick = () => { const entry = available(select.value); if (entry) use(entry); };
  el('hub-remove').onclick = () => { const entry = linked(select.value); if (entry) remove(entry); };
  el('hub-save').onclick = () => files.click();
  files.onchange = () => {
    const selection = Array.from(files.files ?? []);
    files.value = '';
    if (selection.length) save(selection);
  };

  return (entries: readonly HubPreset[], privateEntries: readonly LocalCharacterPreset[], activeHash?: string) => {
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
      select.value = active.id;
      creditLink.href = active.source;
      bindText(creditLink, msg('{0} · {1} ↗', '{0} · {1} ↗', raw(active.title), hubCredit(active)));
    } else creditLink.removeAttribute('href');
    details();
  };
}
