import { imageKey, validateFBXConfig, type FBXConfig } from './fbx-config.ts';
import { msg } from './i18n.ts';

interface LocalAsset { name: string; sha256: string }
export interface LocalCharacterPreset extends LocalAsset {
  id: string;
  label: string;
  format: 'vrm' | 'fbx';
  preferred?: true;
  hubId?: string;
  images: LocalAsset[];
  config?: FBXConfig;
}

// Shared by the dev server and the browser. No filesystem path or URL is
// accepted from the catalog. Assets live under their digest, independent of name.
export const LOCAL_CATALOG_ROUTE = '__local_characters';
export const LOCAL_ASSET_LIMIT = 50 * 1024 * 1024;
const hashPattern = /^[a-f0-9]{64}$/;
function invalid(): never {
  throw new Error(msg('Invalid local character preset.', '로컬 캐릭터 프리셋이 올바르지 않습니다.'));
}
function asset(value: unknown, extension: RegExp): LocalAsset {
  if (!value || typeof value !== 'object') return invalid();
  const { name, sha256 } = value as Partial<LocalAsset>;
  if (typeof name !== 'string' || name.length > 512 || /[\\/:\x00-\x1f]/.test(name) || !extension.test(name)
    || typeof sha256 !== 'string' || !hashPattern.test(sha256)) return invalid();
  return { name, sha256 };
}
export function parseLocalPreset(value: unknown): LocalCharacterPreset {
  const model = asset(value, /\.(vrm|fbx)$/i);
  const { label, images = [], config, preferred, hubId } = value as Partial<LocalCharacterPreset>;
  const format = /\.vrm$/i.test(model.name) ? 'vrm' : 'fbx';
  if (hubId !== undefined && (format !== 'vrm' || typeof hubId !== 'string' || !/^\d{1,20}$/.test(hubId))) return invalid();
  if (preferred !== undefined && (preferred !== true || (format === 'fbx' && !config))) return invalid();
  if (typeof label !== 'string' || !label.trim() || label.length > 128 || /[\x00-\x1f]/.test(label)
    || !Array.isArray(images) || images.length > 64 || (format === 'vrm' && (images.length || config !== undefined))) return invalid();
  const companions = images.map(value => asset(value, /\.(png|jpe?g)$/i));
  const names = new Set(companions.map(image => imageKey(image.name)));
  const mapping = config === undefined ? undefined : validateFBXConfig(config);
  if (names.size !== companions.length || (mapping && Object.values(mapping.textures).some(name => !names.has(name)))) return invalid();
  return { ...model, id: `private-${model.sha256}`, label: label.trim(), format, images: companions, config: mapping,
    ...(preferred ? { preferred } : {}), ...(hubId ? { hubId } : {}) };
}

function request(suffix: string, signal?: AbortSignal) {
  return fetch(`${import.meta.env.BASE_URL}${LOCAL_CATALOG_ROUTE}${suffix}`, {
    method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
    headers: { 'X-Drum-Local': '1' }, signal,
  });
}
export async function listLocalCharacterPresets(signal?: AbortSignal): Promise<LocalCharacterPreset[]> {
  if (!import.meta.env.DEV) return [];
  const response = await request('', signal);
  if (response.status === 404 || response.status === 403) return [];
  if (!response.ok) return invalid();
  const data: unknown = await response.json();
  if (!Array.isArray(data)) return invalid();
  return data.map(parseLocalPreset);
}

export async function loadLocalCharacterPreset(preset: LocalCharacterPreset, signal?: AbortSignal):
Promise<{ file: File; images: File[]; config?: FBXConfig }> {
  if (!import.meta.env.DEV) return invalid();
  const model = parseLocalPreset(preset);
  async function read(part: LocalAsset, budget: number) {
    signal?.throwIfAborted();
    const response = await request('/' + part.sha256, signal);
    const size = Number(response.headers.get('Content-Length'));
    if (!response.ok || !Number.isSafeInteger(size) || size < 1 || size > budget) return invalid();
    const bytes = await response.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    signal?.throwIfAborted();
    if (bytes.byteLength !== size || Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('') !== part.sha256) {
      throw new Error(msg('The local character file has changed.', '로컬 캐릭터 파일이 변경되었습니다.'));
    }
    return new File([bytes], part.name);
  }
  const file = await read(model, LOCAL_ASSET_LIMIT), images: File[] = [];
  let remaining = LOCAL_ASSET_LIMIT;
  for (const image of model.images) {
    const part = await read(image, remaining);
    images.push(part); remaining -= part.size;
  }
  return { file, images, config: model.config };
}
