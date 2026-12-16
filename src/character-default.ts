import type { LocalCharacterPreset } from './local-character-presets';
import type { CharacterPreset } from './character-presets';
import { MAX_VRM_BYTES } from './vrm-import';
import { fileReference } from './project';

// Store a reference for a catalog entry. Only an explicit save of an imported
// VRM retains bytes. Never persist a file handle, URL, project or motion plan.
export type CharacterDefault =
  | { kind: 'native' }
  | { kind: 'preset'; id: string }
  | { kind: 'vrm'; sha256: string; file: File };

export class InvalidCharacterDefault extends Error {}

export async function copyVRMDefault(file: File, sha256: string): Promise<CharacterDefault> {
  const copy = new File([await file.arrayBuffer()], file.name);
  return validateDefault({ kind: 'vrm', file: copy, sha256 });
}

export async function validateDefault(value: unknown): Promise<CharacterDefault> {
  if (value && typeof value === 'object' && 'kind' in value) {
    if (value.kind === 'native') return { kind: 'native' };
    if (value.kind === 'preset' && 'id' in value && typeof value.id === 'string' && value.id.length > 0) {
      return { kind: 'preset', id: value.id };
    }
    if (value.kind === 'vrm' && 'file' in value && 'sha256' in value) {
      const { file, sha256 } = value;
      if (file instanceof File && file.size > 0 && file.size <= MAX_VRM_BYTES && /\.vrm$/i.test(file.name)
        && typeof sha256 === 'string' && (await fileReference('vrm', file)).sha256 === sha256) {
        return { kind: 'vrm', file, sha256 };
      }
    }
  }
  throw new InvalidCharacterDefault('Invalid saved character');
}

export function startupCharacter(saved: CharacterDefault | undefined, local: LocalCharacterPreset[],
  bundled: readonly CharacterPreset[]) {
  if (saved?.kind === 'native') return;
  if (saved?.kind === 'vrm') return saved.file;
  if (saved?.kind === 'preset') {
    const entry = [...bundled, ...local].find(p => p.id === saved.id);
    if (!entry || ('format' in entry && entry.format === 'fbx' && !entry.config)) throw new Error('Missing preset');
    return entry;
  }
  const preferred = local.filter(p => p.preferred);
  if (preferred.length > 1) throw new Error('Ambiguous preferred character');
  return preferred[0];
}

// A single transaction replaces the previous choice only on successful commit.
function preference(operation: 'read' | 'write', value?: CharacterDefault): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('drum-vrm-character', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('settings');
    open.onerror = () => reject(open.error);
    let blocked = false;
    open.onblocked = () => { blocked = true; reject(new Error('Character storage busy')); };
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (blocked) return;
        const tx = db.transaction('settings', operation === 'read' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('settings');
        const request = operation === 'read' ? store.get('default')
          : value ? store.put(value, 'default') : store.delete('default');
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

export async function readCharacterDefault() {
  const value = await preference('read');
  return value === undefined ? undefined : validateDefault(value);
}
export async function writeCharacterDefault(value?: CharacterDefault) {
  await preference('write', value);
}
