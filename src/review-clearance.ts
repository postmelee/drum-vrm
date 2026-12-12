/** Numeric classification of geometry reconstructed from packed f32 poses.
 * Keep raw signed measurements; this is not a planner/contact safety margin. */
export const POSE_CLEARANCE_TOLERANCE_METERS = 1e-6;

// A clear browser sample cannot erase a failure at a refined planner time.
export const MOTION_BLOCKERS: ReadonlySet<string> = new Set([
  'POSTURE_LIMIT', 'CONTACT_PITCH_LIMIT', 'COUNT_IN_GESTURE_UNAVAILABLE',
  'TOOL_EQUIPMENT_PATH_CLEARANCE', 'TOOL_PAIR_PATH_CLEARANCE', 'UPPER_BODY_PATH_CLEARANCE',
]);

export function inspectedClearancePassed(clearance: unknown): clearance is number {
  return typeof clearance === 'number' && Number.isFinite(clearance)
    && clearance >= -POSE_CLEARANCE_TOLERANCE_METERS;
}
