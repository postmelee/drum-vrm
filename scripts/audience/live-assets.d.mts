import type { SkinnedMesh } from 'three';
import type { Rig } from './floor-rig.mjs';
export function outfit(style: number): Rig & { mesh: SkinnedMesh };
export function skins(): Promise<Uint8Array[]>;
