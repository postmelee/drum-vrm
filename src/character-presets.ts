import { msg } from './i18n';
import avatarA from '../public/characters/avatar-sample-a-provenance.json';
import avatarB from '../public/characters/avatar-sample-b-provenance.json';
import avatarC from '../public/characters/avatar-sample-c-provenance.json';
import vita from '../public/characters/avatar-beta-3-provenance.json';
import victoria from '../public/characters/avatar-beta-4-provenance.json';
import godette from '../public/characters/godette-provenance.json';
import seed from '../public/characters/seed-san-provenance.json';
import twist from '../public/characters/twist-provenance.json';
import jungle from '../public/characters/jungle-pocket-provenance.json';
import sporty from '../public/characters/unity-chan-sporty-provenance.json';
import { MAX_VRM_BYTES } from './vrm-import';

export interface CharacterPreset {
  id: string;
  title: string;
  creator: string;
  file: string;
  bytes: number;
  sha256: string;
  source: string;
  license: string;
  licenseUrl: string;
  licenseFile: string;
  sourceModelId?: string;
  credit: string;
  creditRequired: boolean;
  label: string;
  provenanceFile: string;
}

/** Distribution metadata is owned by the reviewed asset records, not UI labels. */
export const LANDING_CHARACTER: CharacterPreset = {
  ...jungle, label: msg('Jungle Pocket', '정글 포켓'), provenanceFile: 'jungle-pocket-provenance.json',
};
export const CHARACTER_PRESETS: readonly CharacterPreset[] = [
  { ...avatarB, label: avatarB.title, provenanceFile: 'avatar-sample-b-provenance.json' },
  { ...seed, label: seed.title, provenanceFile: 'seed-san-provenance.json' },
  { ...twist, label: msg('Twist sample', 'Twist 샘플'), provenanceFile: 'twist-provenance.json' },
  { ...godette, label: godette.title, provenanceFile: 'godette-provenance.json' },
  { ...avatarA, label: avatarA.title, provenanceFile: 'avatar-sample-a-provenance.json' },
  { ...avatarC, label: avatarC.title, provenanceFile: 'avatar-sample-c-provenance.json' },
  { ...vita, label: vita.embeddedMetadata.title, provenanceFile: 'avatar-beta-3-provenance.json' },
  { ...victoria, label: victoria.embeddedMetadata.title, provenanceFile: 'avatar-beta-4-provenance.json' },
  { ...sporty, label: sporty.title, provenanceFile: 'unity-chan-sporty-provenance.json' },
  LANDING_CHARACTER,
];

export function characterAssetUrl(file: string, baseUrl = import.meta.env.BASE_URL): string {
  return `${baseUrl.replace(/\/?$/, '/')}characters/${file}`;
}

/** Downloads use the same importer and selected motion mode as local files. */
export async function loadCharacterPreset(
  id: string,
  signal?: AbortSignal,
  baseUrl = import.meta.env.BASE_URL,
  fetcher: typeof fetch = fetch,
): Promise<File> {
  const preset = CHARACTER_PRESETS.find(entry => entry.id === id);
  if (!preset) throw new Error(msg('Unknown character preset.', '알 수 없는 캐릭터 프리셋입니다.'));
  signal?.throwIfAborted();
  const response = await fetcher(characterAssetUrl(preset.file, baseUrl), { signal });
  if (!response.ok) throw new Error(msg('Could not download the character ({0}). Please try again.', '캐릭터를 내려받지 못했습니다 ({0}). 다시 시도해 주세요.', response.status));
  const bytes = await response.arrayBuffer();
  signal?.throwIfAborted();
  if (bytes.byteLength !== preset.bytes || bytes.byteLength > MAX_VRM_BYTES) throw new Error(msg('The character file size does not match. Reload and try again.', '캐릭터 파일 크기가 일치하지 않습니다. 새로고침 후 다시 시도해 주세요.'));
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), value => value.toString(16).padStart(2, '0')).join('');
  signal?.throwIfAborted();
  if (hash !== preset.sha256) throw new Error(msg('The character differs from the verified original. Reload and try again.', '캐릭터가 검증된 원본과 다릅니다. 새로고침 후 다시 시도해 주세요.'));
  return new File([bytes], preset.file, { type: 'model/gltf-binary' });
}
