import models from './character-sources.json';
import { characterSettings, validateDefault } from './character-default';
import { msg, raw } from './i18n';
import { fileReference } from './project';
import { inspectVRM, MAX_VRM_BYTES } from './vrm-import';

// Public listing snapshots, never download endpoints or project-supplied URLs.
// A Hub ID cannot be represented exactly as a JavaScript number.
export type HubModel = typeof models[number] & { copyright?: string; license?: string };
export const HUB_MODELS: readonly HubModel[] = [
  {
    id: '6509103605779193270', title: 'Unity-chan · Sporty', creator: '氷音 (@hyoune_ds)',
    source: 'https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270',
    copyright: '© Unity Technologies Japan/UCL', license: 'https://unity3d.jp/unity-chan/license?lang=ja',
    bytes: 17551380, version: '0.0', redistribution: true, creditRequired: true, commercial: true, downloadable: true,
  },
  ...models,
];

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
    if (candidates.length !== 1 || file.size > MAX_VRM_BYTES || !/\.vrm$/i.test(file.name) || seen.has(model.id)) {
      throw new Error(msg('Choose one original VRM per listed model. Check {0}.',
        '목록에 있는 모델의 원본 VRM을 하나씩 선택하세요. {0} 파일을 확인하세요.', raw(file.name)));
    }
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
  await characterSettings('readwrite', store => {
    store.put(file, 'vrm:' + id);
    return store.put({ id, sha256 }, 'hub:' + id);
  });
}

export async function loadHubFile(preset: HubPreset): Promise<File> {
  const file = await characterSettings('readonly', store => store.get('vrm:' + preset.id));
  const saved = await validateDefault({ kind: 'vrm', sha256: preset.sha256, file }).catch(() => null);
  if (saved?.kind !== 'vrm' || saved.file.size !== preset.hub.bytes) {
    throw new Error(msg('Save this VRM again from the original file.', '원본 VRM을 다시 저장하세요.'));
  }
  return saved.file;
}

export async function removeHubFile(preset: HubPreset) {
  await characterSettings('readwrite', store => {
    store.delete('hub:' + preset.id);
    store.delete('vrm:' + preset.id);
    const choice = store.get('default');
    choice.onsuccess = () => {
      if (choice.result?.kind === 'preset' && choice.result.id === preset.id) store.delete('default');
    };
    return choice;
  });
}
