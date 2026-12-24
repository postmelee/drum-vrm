import models from './character-sources.json';
import sporty from '../public/characters/unity-chan-sporty-provenance.json';
import { characterSettings, validateDefault } from './character-default';
import { CHARACTER_PRESETS, loadCharacterPreset, type CharacterPreset } from './character-presets';
import { msg, raw } from './i18n';
import { fileReference } from './project';
import { inspectVRM, MAX_VRM_BYTES } from './vrm-import';

// Public listing snapshots, never download endpoints or project-supplied URLs.
// A Hub ID cannot be represented exactly as a JavaScript number.
export type HubModel = typeof models[number] & { copyright?: string; license?: string };
export const HUB_MODELS: readonly HubModel[] = [
  {
    id: sporty.sourceModelId, title: sporty.title, creator: sporty.creator, source: sporty.source,
    copyright: sporty.copyright, license: sporty.licenseUrl, bytes: sporty.bytes, version: '0.0',
    redistribution: true, creditRequired: sporty.creditRequired, commercial: true, downloadable: true,
  },
  ...models,
];

export function orderHubPresets(entries: readonly HubPreset[]): HubPreset[] {
  const byId = new Map(entries.map(entry => [entry.hub.id,entry]));
  return HUB_MODELS.flatMap(model => byId.get(model.id) ?? []);
}

export interface HubPreset {
  id: string;
  hub: HubModel;
  sha256: string;
}

export function hubCredit(model: HubModel) {
  return model.copyright
    ? `${model.creator} · ${model.copyright}`
    : msg('Converted by {0}', '{0} 변환', raw(model.creator));
}

// The size is a lookup hint, not proof of authorship. Only accept unambiguous
// matches with the expected embedded terms. Hash the user's own copy on save.
export function hubFileMatches(files: readonly File[]) {
  const seen = new Set<string>();
  return files.map(file => {
    const candidates = HUB_MODELS.filter(model => model.bytes === file.size && model.downloadable);
    const model = candidates[0];
    if (candidates.length !== 1 || file.size > MAX_VRM_BYTES || !/\.vrm$/i.test(file.name)) {
      throw new Error(msg('{0} does not match a recommendation. Try My models → Import VRM / ZIP / FBX.',
        '{0}은 추천 원본과 다릅니다. 내 모델 → VRM / ZIP / FBX 불러오기를 사용하세요.', raw(file.name)));
    }
    if (seen.has(model.id)) throw new Error(msg('Select only one copy of {0}.','{0} 파일은 하나만 선택하세요.',raw(model.title)));
    seen.add(model.id);
    return { model, file };
  });
}

export function matchesListing(model: HubModel, version: string, meta: Record<string, unknown>) {
  if (version !== model.version || meta.licenseName !== 'Other' || typeof meta.otherLicenseUrl !== 'string') return false;
  let url: URL;
  try { url = new URL(meta.otherLicenseUrl); } catch { return false; }
  const terms = url.searchParams;
  return url.origin === 'https://hub.vroid.com' && url.pathname === '/license' && terms.get('version') === '1'
    && terms.get('redistribution') === (model.redistribution ? 'allow' : 'disallow')
    && terms.get('credit') === (model.creditRequired ? 'necessary' : 'unnecessary')
    && terms.get('personal_commercial_use') === (model.commercial ? 'profit' : 'disallow')
    && terms.get('corporate_commercial_use') === (model.commercial ? 'allow' : 'disallow');
}

export async function prepareHubFile(model: HubModel, file: File) {
  if (hubFileMatches([file])[0].model.id !== model.id) throw new Error(msg('Check the selected model.', '선택한 모델을 확인하세요.'));
  const bytes = await file.arrayBuffer();
  const info = inspectVRM(bytes);
  if (!matchesListing(model, info.version, info.rawMeta)) {
    throw new Error(msg('The VRM version or terms differ from {0}. Try a normal import instead.',
      '{0}의 VRM 버전 또는 이용 조건이 다릅니다. 일반 불러오기를 이용하세요.', raw(model.title)));
  }
  // A disk-backed File can become unreadable if its original is moved.
  const copy = new File([bytes], file.name, { type: 'model/gltf-binary' });
  const { sha256 } = await fileReference('vrm', copy);
  const published = CHARACTER_PRESETS.find(p => p.sourceModelId === model.id);
  if (published && published.sha256 !== sha256) {
    throw new Error(msg('This file differs from the bundled {0}. Use a normal import instead.',
      '기본 제공하는 {0}과 다른 파일입니다. 일반 불러오기를 이용하세요.', raw(model.title)));
  }
  return { preset: { id: 'hub-' + model.id, hub: model, sha256 }, file: copy };
}

// Keep the small index separate. Starting the studio never deserializes all VRMs.
export async function readHubPresets(): Promise<HubPreset[]> {
  const rows: unknown[] = await characterSettings('readonly', store => store.getAll(IDBKeyRange.bound('hub:', 'hub;')));
  return HUB_MODELS.flatMap(hub => {
    const id = 'hub-' + hub.id;
    const match = rows.find(row => row && typeof row === 'object' && 'id' in row && row.id === id);
    if (!match || typeof match !== 'object' || !('sha256' in match)
      || typeof match.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(match.sha256)) return [];
    return [{ id, hub, sha256: match.sha256 }];
  });
}

export async function saveHubFile({ preset, file }: Awaited<ReturnType<typeof prepareHubFile>>) {
  const { id, sha256 } = preset;
  // Check and write together so a second tab cannot replace a saved file.
  const previous = await characterSettings('readwrite', store => {
    const existing = store.get('hub:' + id);
    existing.onsuccess = () => {
      if (existing.result !== undefined && existing.result?.sha256 !== sha256) return;
      store.put(file, 'vrm:' + id);
      store.put({ id, sha256 }, 'hub:' + id);
    };
    return existing;
  });
  if (previous !== undefined && previous?.sha256 !== sha256) {
    throw new Error(msg('Remove the existing copy of {0} before saving a different file.',
      '다른 파일을 저장하려면 먼저 기존 {0} 사본을 삭제하세요.', raw(preset.hub.title)));
  }
}

export async function loadHubFile(preset: HubPreset): Promise<File> {
  const file = await characterSettings('readonly', store => store.get('vrm:' + preset.id));
  const saved = await validateDefault({ kind: 'vrm', sha256: preset.sha256, file }).catch(() => null);
  if (saved?.kind !== 'vrm' || saved.file.size !== preset.hub.bytes) {
    throw new Error(msg('Save this VRM again from the original file.', '원본 VRM을 다시 저장하세요.'));
  }
  return saved.file;
}

export async function loadBundledFile(preset: CharacterPreset, saved: readonly HubPreset[], signal?: AbortSignal) {
  signal?.throwIfAborted();
  const copy = saved.find(p => p.hub.id === preset.sourceModelId && p.sha256 === preset.sha256);
  if (copy) {
    const file = await loadHubFile(copy).catch(() => null);
    signal?.throwIfAborted();
    if (file) return file;
  }
  return loadCharacterPreset(preset.id, signal);
}

export async function removeHubFile(preset: HubPreset) {
  await characterSettings('readwrite', store => {
    store.delete('hub:' + preset.id);
    store.delete('vrm:' + preset.id);
    store.delete('portrait:' + preset.id);
    const choice = store.get('default');
    choice.onsuccess = () => {
      if (choice.result?.kind === 'preset' && choice.result.id === preset.id) store.delete('default');
    };
    return choice;
  });
}
