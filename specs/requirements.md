# Product requirements

**English** · [한국어](requirements.ko.md)

## Purpose

Turn an authored drum MIDI part into a 3D performance that a musician can inspect, synchronize with a recording, edit, reopen and export in the browser. Rust interprets the music and plans motion. WASM connects that engine to the browser. Three.js displays the selected rig.

The [ensemble studios](architecture/overview.md#one-stage-for-independent-parts) extend this workflow to a band. Our long-term goal is for musicians to direct a concert from the score, revise any one part and finish a video without rebuilding the other performances.

These requirements describe the checked-out source and its quality goals. The [quick start](../README.md) explains the workflow. See [release records](../docs/approval.md) for what was published.

## How to judge a complete performance

Review natural playing at normal speed, from preparation through the final decay. A gesture should make sense in context. Watch the eyes anticipate a turn, the shoulders and trunk follow a reach, the wrist and stick respond to dynamics, and the arms settle before re-entry. Keep a sharp, neutral view available when judging motion.

| Question | What to compare |
| --- | --- |
| Did the musical intent survive? | Trace source events through interpretation and assignment. Distinguish source timing and velocity from explicit edits, count-ins and the mapping to recorded audio. Report infeasible hits. |
| Does movement hold up across inputs? | Compare independent full arrangements and [recorded performances](../docs/research/drummer-midi.md) at different tempos and meters. Inspect short transfers and rests on the reference skeleton and contrasting body types. |
| Is the kit playable? | Check stick and sole contacts, support through pedal travel, posture and clearance between hits. Inspect visible bodies, garments and equipment separately from geometric estimates. |
| Can the musician finish and return? | Save, relink and reopen the same setup. Compare playback, out-of-order seeks and decoded export at the entrance, a busy phrase and the ending. Check the sound and the image. |

Keep assignment, measured contact accuracy, interval clearance and the owner’s visual review as separate findings. [Regression cases](../docs/verification/performance-cases.md) identify specific arrangements, profiles and reproduction times. Use those details to reproduce faults. Never select an engine correction by song, timestamp or avatar identity.

## Invariants

| ID | Required behavior |
| --- | --- |
| INV01 | Preserve original event identity, track, tick, note, velocity and musical time through planning. Never shift a strike to disguise a motion failure. |
| INV02 | Let users select tracks and channels. Do not assume every drum part is on MIDI channel 10. |
| INV03 | Report unsupported or infeasible events. Supported events that cannot be assigned retain their musical data and synthesized sound. |
| INV04 | Evaluate a given absolute song time consistently during playback, arbitrary seeking and fixed-frame export. |
| INV05 | Keep performance intent separate from a renderer or avatar. Use measured semantic body dimensions, not avatar-name-specific animation branches. |
| INV06 | Fit seat and targets without stretching bones. Measure actual attached tool contacts; near-zero contact error alone does not prove natural motion or absence of collision. |
| INV07 | Keep visual instrument appearance and hit feedback separate from musical targets and audio. Deliberate layout changes update related targets together. |
| INV08 | Process uploaded MIDI, WAV, drum GLB, VRM and FBX/selected textures locally in the browser. Do not commit user files, private models or conversation originals. |
| INV09 | Report export failures; do not silently turn an audio export into a silent success. A silent video is an explicit choice. |
| INV10 | Keep source code, research, motion data, weights, models and sound assets under their respective rights. |

## Implemented workflow boundary

The application accepts SMF MIDI with explicit GM/Logic mapping and optional count-in/
hi-hat interpretation, preserving source evidence under the
[MIDI interpretation contract](architecture/midi-interpretation.md). A bounded phrase
planner assigns hits. Playback and seeking use the piano roll and either synthesized
drums or a local WAV aligned to the same export clock.

The shared semantic humanoid path serves the built-in skeleton and imported VRM 0.0/1.0 and mapped FBX
characters, with target-dependent neutral wrists and instrument-relative ready poses.
The default [shared skeleton](architecture/rig-contract.md#shared-skeleton)
reuses a prepared song when only the visible character changes. Fitted mode plans
against the selected body. Both preserve source times and actual bone lengths.
Seat/contact calibration and explicit static kit fitting can be retained in a
[local project](architecture/project-format.md), with exact external files relinked. Drum bodies
can be replaced while retaining common hardware. Output uses fixed-frame browser
encoding and a runtime codec check.

Camera cuts and keyframes share song time with the drummer. Free orbit supports inspection. Editing a shot leaves the prepared motion intact. Applied performance corrections and camera edits can be saved with the project. Exact recovery requires the matching engine binary, compatible rig measurements and the original referenced files. Linked video and tab audio are preview sources. The export uses the selected performance audio or explicit silence.

Exact limits and coordinate/time contracts belong in the
[engine](architecture/engine-contract.md), [rig](architecture/rig-contract.md)
and [audio/export](architecture/audio-export-contract.md) specifications.
They are engineering bounds, not promises of performance on every accepted input.

## Studio direction and development principles

The studio owns project time, tempo, audio, stage, camera and output. The drum engine owns limb assignment, the kit and `PerformancePlan`. Each instrument interprets its own input, prepares motion, evaluates it at an absolute time and applies it through a display adapter. Introduce shared abstractions when a second use demonstrates the need.

Prioritize accurate playing and fast preparation. Keep real kit proportions,
mounting directions, striking surfaces and pedal travel. Use simple meshes
and omit fine detail when it adds weight without clarifying how the kit works.
Keep decorations inside the checked collision geometry. Changes to supports
or contacts require new physical checks. Reuse the shared skeleton when
changing appearance.

**Make the common action simple.** Leave the performance, playback and position
in view. Show detailed editing when requested. Keep one clear control for each
action, labels and keyboard access in every supported language, and a visible way to
recover from errors. Use [shared feedback](architecture/notifications.md)
and keep measurements in Analysis. New UI should reduce the steps to hear,
inspect or correct a passage.

### Local ensemble and direction

The [web example](../docs/band.md#try-it-in-your-browser) supports editing a prepared performance. Local tools prepare the user’s own scores and recordings.

[Band Studio](architecture/band-stage.md) stages a Guitar Pro arrangement against a recording. It accepts corrected [drums](architecture/drum-part.md) and [guitar or bass](architecture/band-strings.md) by part. A vocal line can animate a guitarist at the microphone or a separate singer. Playback uses the recorded mix. The solo drum app remains usable on its own.

Our next goal is to resume an entire show. Imagine revising the bass fingering tomorrow, then rendering the same shot. The drum edits, recording map, cast, gear, stage order and camera edits should survive. Reopening needs to identify incompatible inputs before changing the current performance. Check this on contrasting arrangements, including an out-of-order seek and the final audio decay.

The proposed project would refer to the original media and models by content, retain compatible part revisions, lighting, crowd, playhead and export settings, and record the engine version. Musicians should be able to relink files after moving them. A later goal is to prepare the take and choose the cast in a graphical interface.

Independent vocal editing, more instruments, DAW transport and live MIDI with limited lookahead are longer-term design questions. See [how the studios share a stage](architecture/overview.md#one-stage-for-independent-parts).

## Extension boundary

Arbitrary humanoid GLB mapping, controlled body-proportion
comparisons, measured anatomical joint limits, explicit
playing styles, physically coupled pedal techniques and further expressive motion remain
separate issue scopes. The existing right-hand-hi-hat/left-hand-snare preference is
not a full crossed-arm style or collision solver.

The technique/expression design preserves music, fitting, technique and expression
as separate concerns. See [ADR 0006](../docs/decisions/0006-technique-and-expression-foundation.md).
Its proposed 0–100 movement control and complete heel-up/down mechanics are not
implemented controls.

## Acceptance ownership

Each implementation issue states observable completion criteria, test cases and
remaining limitations. Verification records identify the tested commit, environment,
executed checks and untested scope. A completed PR is not proof of a public deployment.

Historical U/P/A identifiers and the original MVP scope are preserved in the
[requirements baseline](https://github.com/postmelee/drum-vrm/blob/66951cd69015e43cfe132a6ba61545b175a25412/docs/product-requirements.md).
They are not a second mutable list of current issue status.
