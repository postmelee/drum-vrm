import type { SkinnedMesh } from 'three';

export interface PalmMeasurement {
  /** Closest distance from any hand triangle, including thumb and fingertips, in metres. */
  gap: number;
  /** Maximum intrusion along the visitor's upper chest +Z axis, in world metres. */
  penetration: number;
  /** Same checks limited to the palmar half of the metacarpals. */
  padGap: number;
  padPenetration: number;
  /** Closest point to the palm pad on the recipient, in world and recipient bind space. */
  point: [number, number, number];
  bind: [number, number, number];
  /** Number of distinct pad vertices less than or equal to 3 mm from the recipient. */
  patch: number;
}

/** Separation of two fixed skin points in metres. Create once at first load. */
export function trackPalm(
  catcherMesh: SkinnedMesh,
  visitorMesh: SkinnedMesh,
  side: 'left' | 'right',
  point: PalmMeasurement['point'],
): () => number;

export function auditPalms(
  catcherMesh: SkinnedMesh,
  visitorMesh: SkinnedMesh,
): {
  left: PalmMeasurement;
  right: PalmMeasurement;
};
