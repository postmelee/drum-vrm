import { breaks } from './breaks.mjs';
import { steps } from './steps.mjs';
import { mosh } from './mosh.mjs';
export { makeRig, applyPose } from './rig.mjs';

// Both offline GLB export and the stage sample these curves before IK.
export const moves = Object.fromEntries([...breaks, ...steps, ...mosh].map(move => [move.name, move.pose]));
