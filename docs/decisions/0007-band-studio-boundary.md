# 0007. Drum Studio and Band Studio

**Status** Implemented for local band work, 2026-12-31 UTC.
Extends [0001](0001-engine-and-rig-boundary.md) and
[0003](0003-minimal-studio-and-models.md). The public release process is unchanged.

## Decision

Keep one source repository, two independently built studios and one shared
performance runtime. A musician correcting a kick or a stick path can use
Drum Studio directly. A musician staging a song can use Band Studio directly.
Neither workflow requires opening the other editor.

| Owner | Inputs and responsibilities | Output |
| --- | --- | --- |
| [Drum Studio](../../src/main.ts) | MIDI, drum mapping and edits, calibrated rig, kit and solo camera | Versioned [drum project](../../src/project.ts), [drum part](../../src/drum-part.ts) and solo export |
| [Band Studio](../../src/band/main.ts) | Guitar Pro, recording, optional matching MIDI, vocals, cast, gear, stage order, crowd and concert cuts | [Private take and standalone HTML](../../scripts/band-studio.mjs), shot edits and concert export |
| Shared runtime | Rust drum planning, WASM evaluation, humanoid calibration, kit contact, time mapping, focus and encoding | Prepared data and repeatable poses at a supplied song time |
| String parts | [Fret planning](../../crates/fret-engine/src/lib.rs), string motion, picking and contact geometry | One playing track per TAB part |

## Boundary in this tree

1. [Preparation](../../scripts/band-prepare.mjs) owns the match between the
   score, recording, clock map, drummer and engine revision. The studio
   builder checks the hashes and packages private assets locally. The
   regular web build has its own entry point and public asset directory.
2. The [band drum adapter](../../src/band/drummer.ts) accepts the prepared
   drum performance, WASM bytes, rig profile, VRM, kit and model. It attaches
   the calibrated drummer to the render surface, fits the equipment and
   exposes the plan, diagnostics and an absolute-time track. The current
   `DrumScene` still supplies the shared renderer and scene. This is an
   in-process boundary, with no separately versioned binary interface.
3. [Band staging](../../src/band/stage.ts) maps output time to song time
   once and evaluates the ensemble through [StudioStage](../../src/studio-stage.ts).
   Only Band Studio chooses the room, stage positions and shot sequence.
   Moving a player preserves the score part, instrument, fingers and close-up
   camera target. The slot controls stance and the amp destination.
4. Keep the current drum project schema, private band take and cut list
   independent. A cut list carries camera choices. Browser layout overrides
   live in the URL. A reproducible offline build embeds its resolved order.
   A change to a music or rig contract requires a new prepared take and
   separate checks in each affected studio.

## Alternatives and when to revisit

A single editor would have to reconcile solo corrections and calibration
with multi-part alignment, camera cuts and private packaging. Splitting
repositories today would force coordinated releases of WASM, measured kit
geometry, rig calibration and the prepared plan even for a one-line contact
fix. Both approaches would expand the failure surface for the current work.

The [drum part](../../specs/architecture/drum-part.md) is the first interchange
contract. The user can also supply a saved project. Both enter through the
same validated data conversion. The band owns the recording map. Solo WAV
and camera edits stay with the solo project. The [regression exercise](../../tests/band-drum-part.test.ts)
is independent of the owner's recordings.

Guitar and bass already share authored string and fret assignments, hand
measurements, neck geometry, pose solving and pick contacts. Keep technique
choices, tuning ranges and regression examples instrument-specific in the
shared string modules. A separate string editor becomes useful when players
need to audition and save TAB corrections outside a full performance. Give
both instruments one editor and a versioned part contract first. Split the
repository only if the editor needs independent releases and consumers can
verify a stable interchange without a matching checkout.

Consider packaging the runtime independently when the studios actually need
different release schedules, a consumer can load and evaluate a versioned
part without importing either editor, and compatibility tests cover the
supported versions. Repository ownership can then follow that boundary.
There is no file migration or distribution change in this decision.

See the [band contract](../../specs/architecture/band-stage.md) and
[local playback checks](../verification/band-playing-fit.md).
