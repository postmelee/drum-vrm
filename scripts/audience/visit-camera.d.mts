import type { PerspectiveCamera } from 'three';

export function visitView(camera: PerspectiveCamera, target: number[], turn: number, zoom: number): void;
export function visitArc(
  track: number[][],
  heads: number[][],
  partner: number[][],
  lead: number,
  fps: number,
  direction: number,
): { turn: number[]; zoom: number; score: number; margin: number };
