# Architecture overview

**English** · [한국어](overview.ko.md)

## Boundaries

The Rust engine is independent of Three.js objects and source model mesh names.
Its versioned performance plan separates source evidence, mapping, intent and controls
under the [MIDI interpretation contract](midi-interpretation.md).
The browser adapter measures a body's semantic joints, supplies a numeric profile,
and applies the evaluated pose to its own scene graph.

```mermaid
flowchart TB
  M[MIDI bytes and selection] --> W[Analysis worker]
  W --> P[PerformancePlan]
  A[Measured humanoid adapter] --> R[RigProfile]
  P --> E[Rust evaluator in WASM]
  R --> E
  E --> B[Absolute-time pose]
  B --> A
  A --> S[Three.js scene]
  P --> Y[Synthesis worker]
  Y --> C[Selected PCM and audio clock]
  WAV[Local WAV and offset] --> C
  C --> S
  S --> X[Fixed-frame export]
  C --> X
```

| Area | Implementation entry | Responsibility |
| --- | --- | --- |
| Parsing/planning | [Rust engine](../../crates/drum-engine/src/lib.rs) | SMF inspection, normalized events, assignment, deterministic evaluation |
| Browser engine | [engine.ts](../../src/engine.ts), [worker](../../src/engine.worker.ts) | Prepare off the UI thread; rebuild the evaluator from validated plan/profile data |
| Humanoid | [rig-humanoid.ts](../../src/rig-humanoid.ts), [rig-vrm.ts](../../src/rig-vrm.ts) | Shared semantic bones, normalized/raw conversion and attached tool measurements |
| Layout/appearance | [kit-calibration.ts](../../src/kit-calibration.ts), [hardware](../../src/kit-hardware.ts), [library](../../src/model-library.ts) | Keep contact layout separate from replaceable drum bodies |
| Rendering/UI | [scene.ts](../../src/scene.ts), [main.ts](../../src/main.ts), [timeline.ts](../../src/timeline.ts) | Scene, controls and tempo/meter-based preview |
| Interface language | [i18n.ts](../../src/i18n.ts) | English/Korean labels and explicit language selection; separate from performance data |
| Sound/transport | [synthesis.ts](../../src/synthesis.ts), [wav.ts](../../src/wav.ts), [audio.ts](../../src/audio.ts) | Synthesized or aligned WAV PCM and shared playback/export clock |
| Encoding | [export.ts](../../src/export.ts) | Actual codec probe, fixed frame times, mux, cancellation and cleanup |

## Studio and instruments

Following the [studio direction](../requirements.md#studio-direction-and-development-principles),
the [transport](../../src/studio-transport.ts) supplies audio output time and the
[clock module](../../src/studio-time.ts) converts output seconds and video frame
indices to song seconds. The [stage](../../src/studio-stage.ts) passes the same
song time to each track's evaluator and display adapter, then draws once.
Playback, seeking and export use the same track path. Orbiting a paused scene
can draw without evaluating a new pose.

There is one connected track today, the drums. MIDI interpretation and expensive
motion preparation run outside the frame path. The stage interface is independent
of the drum pose buffer and kit. The current camera transitions serve inspection.
Authored shots and ensemble tracks are future work.

[Head and eye movement](../../src/performer-gesture.ts) reads assigned hand
targets and dynamics in song time. Simultaneous hands share a weighted
destination. The head leads by 70 ms and eyes by 145 ms, blending within
600 and 360 ms respectively. Strong hits and phrase entries take priority,
with at least 360 ms between nods. A subtle breathing motion continues
through rests. Each blink favors quieter moments 2.8 to 4.72 seconds ahead.
These values are artistic defaults.

An available neck takes 34% of the added rotation. The head takes the rest.
Supported VRMs receive fresh gaze and blink values on every evaluation.
Shoulders, tools, feet, camera and physical motion stay fixed for a given
pose. The Character panel can disable this default for new sessions.
Reduced motion and kit editing suppress the gestures. Seeking needs no
accumulated state.

The [space preset](../../src/studio-environment.ts) belongs to the renderer.
**Clean** keeps the original neutral lights and solid background. **Studio**
adds a warm key, a cool rim, a floor tinted by the chosen background and
a procedural rug. The **Lighting** control scales scene lights from 0 to 150%
(default 100%). Unlit surfaces and the background retain their own colors.

At 100% Studio uses a hemisphere at 1.25, a front-side key at 1.85 and a
rear fill at 1.15. [Legacy MToon](../../src/vrm-materials.ts) surfaces that
received a missing shade texture on import can have identical light and
shade inputs. Only when texture sources and colors match, Studio scales
their linear shade color by 0.08, uses a shift of 0.03 and toony factor
of 0.2, and bypasses tone mapping on those surfaces. This leaves outlines,
expression-bound materials and explicit shade maps intact. Switching to
Clean restores the captured material values. The adapter makes these
changes on adoption or space changes, outside pose evaluation.

For an active FBX, **Character → Material** switches between the original
file settings, matte lighting and texture only. The last mode ignores
lights. This changes the project's existing `fbx.materialMode` and invalidates
exported video. Presets and remembered import settings stay unchanged.

The first Studio selection creates two planes and one 768 × 640 texture.
The renderer bakes soft contact shadows onto the rug from the accepted kit
geometry and refreshes them when that geometry changes. They cover equipment
on the rug and stay fixed during a performance. This avoids a live shadow pass.
The floor stays outside camera framing bounds, picking and calibration.
Preview and export share the setting. Changing space or light leaves the
current camera, pose and prepared plan intact.

While the app is busy before the first plan, draw the stationary preview
at most once per 100 ms. Orbit changes and resize reset this wait. Camera
transitions, playback, export and the plan sampling rate remain independent.

The latest validated worker result can also serve a repeated demo or
**Apply settings** request. Compare a private copy of the MIDI bytes and
the entire selection, profile and layout. Field order is irrelevant, while
array order matters. Even a hit on this cache installs a separately validated
WASM candidate. Replacing the file through a fresh import, cancelling or
closing the tab clears reuse. This does not accelerate a cold start. See
[project restoration](project-format.md) for its separate identity checks.

## State changes

Changing the planning profile or calibrated contacts requires rebuilding the body-dependent
plan/evaluator while retaining original source events. Seat and target changes must
not leave a partially applied body/plan pair. Invalidate stale rendered downloads
when their underlying scene or plan is changed.

Appearance replacement does not change original hit timing, target positions or
synthesized sound. Intentional layout calibration changes kit contacts and the
corresponding event targets together. The [rig contract](rig-contract.md) defines
that boundary.

## Interface language

The interface defaults to English and stores the selected language as the optional
`drum-language` browser preference. `?lang=en` and `?lang=ko` take precedence over
that preference. The toolbar switch updates the interface and the URL without reloading
the app, reimporting files, replanning motion or changing the playback position.
Language affects interface text and accessibility labels; it does not translate
user-supplied file names, track names or model metadata. MIDI source events,
performance timing, numeric settings and asset provenance stay unchanged.

## Compatibility paths

`Performance.from_json_with_profile()` and `evaluate_rig_at()` are the current
orientation-capable path. The older `from_json()`/`evaluate_at()` primitive path is
retained for compatibility and comparisons. Their buffer lengths differ; see the
[engine contract](engine-contract.md).

## Interface information hierarchy

Panels and import dialogs separate editable controls, concise live state, and
on-demand explanation. `ui-help.ts` supplies the same keyboard-accessible native
`details/summary` help component to static templates and dynamic dialogs. Help
must not contain required controls or blocking errors. One short description may
sit beside a control; technical limits and common operating guidance belong in
help. Model metadata/terms remain accessible in their own disclosure.

Completion messages use the existing dismissible notification; pending/error
states remain beside their action. Diagnostics show a localized code-based
summary, with the full original diagnostic, source context and seek action in
expandable details. Unknown codes keep their full explanation. This hierarchy
applies to every model and source, without model-specific visibility rules.

## Runtime environment

The web build uses single-threaded WASM and workers without requiring cross-origin
isolation. Vite's base is `/drum-vrm/`; generated WASM lives in `src/wasm/`, and the
production output is `dist/`. These are source/build responsibilities, not evidence
that a particular commit has been published.

[Audio/export](audio-export-contract.md) defines the shared time axis. Historical
MVP architecture and measurements remain in the [original architecture record](https://github.com/postmelee/drum-vrm/blob/66951cd69015e43cfe132a6ba61545b175a25412/docs/architecture.md).
