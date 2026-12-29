# Product requirements

**English** · [한국어](requirements.ko.md)

## Purpose

Turn an authored drum MIDI file into a reviewable 3D performance and an exported video.
The immediate quality target is a natural, reviewable browser performance synchronized
to the user’s WAV. The workflow is local file preparation, deterministic playback and
seeking, character/kit adjustment, and reproducible review. Video output remains
available; expanded production/interchange outputs follow this browser baseline. Rust owns musical events and
motion planning; WASM connects the browser; Three.js renders the selected rig.

This contract describes the checked-out implementation. Public availability is
tracked in the [project README](../README.md),
which identifies the deployed release separately from development work.

## Next version completion goal

Human playing motion is the primary quality goal. Review preparation, impact,
rebound, rest and re-entry at normal speed in context. Preserve the timing and
dynamics of the source. Check movement changes on independent full arrangements
and [recorded drummer performances](../docs/research/drummer-midi.md) across
tempos and meters. Use song timestamps to reproduce issues, never to choose
an engine correction.

Complete one performance from source to the final audio fade. Use the
[reviewed full song](../public/demos/transparent-girl-1-provenance.json)
and a matching, privately relinked DAW mix. Preserve the 1,720 arranged hits,
the paired count-in and the explicitly approved final chord. Require a
repeatable project, complete playback and seek checks, and review of the
rendered performance through the ending. The native skeleton and three public
profiles must also retain the three shorter regression scores. Assignment,
marker accuracy, interval clearance and the owner's visual review are separate
acceptance checks. The [work entrypoint](../docs/handoff.md) links the evidence.

## Studio direction and development principles

The long-term goal is a studio where musicians play their own MIDI parts on
one stage. While finishing the first song, prioritize the player's whole
phrase. Let the eyes prepare for a change of direction, the head respond to
accents and the arms settle between phrases. Check the sharp, neutral view
first. A small space and lighting preset and optional blur for video export
can proceed in parallel with body fit and first-load work. Each must preserve
the prepared performance, audio clock and access to a clear inspection view.

The local v0.4.0 candidate turns MIDI into a drum performance and an automatic
camera sequence that users can edit on the timeline. Review the full output
through the final fade before extending this workflow to an ensemble.

A separate [offline ensemble](architecture/band-stage.md) exercises these
principles with authored TAB and a recorded mix. Keep production integration
and DAW support as separate decisions.

1. Drive camera cuts and keyframes from the same song time as the drummer.
   Keep free orbit available for inspection. Editing a shot must leave prepared
   motion intact. Compare identical times during playback, seeking and export.
2. Add bass as a second independent performance. Give each track its own input,
   player and stage placement. Check that changing one part leaves the other
   intact. Extend to guitar and other instruments after that test.
3. Develop ensemble staging, lighting and direction. Later explore DAW track
   assignment, host transport and an embedded view. Host support and live MIDI
   with limited lookahead require separate design and validation.

Keep the studio responsible for project time, tempo, audio, stage and output.
Each instrument prepares its own musical interpretation and motion, evaluates
it at an absolute time, then applies it through a display adapter. A drummer's
limbs, kit and `PerformancePlan` belong to the drum engine. Introduce shared
abstractions when a second use demonstrates the need.

Prioritize accurate playing and fast preparation. Keep real kit proportions,
mounting directions, striking surfaces and pedal travel. Use simple meshes
and omit fine detail when it adds weight without clarifying how the kit works.
Keep decorations inside the checked collision geometry. Changes to supports
or contacts require new physical checks. Reuse the shared skeleton when
changing appearance.

**Make the common action simple.** Leave the performance, playback and position
in view. Show detailed editing when requested. Keep one clear control for each
action, labels and keyboard access in both languages, and a visible way to
recover from errors. Use [shared feedback](architecture/notifications.md)
and keep measurements in Analysis. New UI should reduce the steps to hear,
inspect or correct a passage.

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
planner assigns hits; playback and seeking use the piano roll and either synthesized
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

Exact limits and coordinate/time contracts belong in the
[engine](architecture/engine-contract.md), [rig](architecture/rig-contract.md)
and [audio/export](architecture/audio-export-contract.md) specifications.
They are engineering bounds, not promises of performance on every accepted input.

## Extension boundary

Arbitrary humanoid GLB mapping, controlled body-proportion
comparisons, measured anatomical joint limits, explicit
playing styles, physically coupled pedal techniques and expressive motion remain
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
