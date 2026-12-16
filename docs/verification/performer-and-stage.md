# Human motion, stage and first preparation in v55

Local checks on 2026-12-17 against [v54](wrist-lift.md) at `1d86abb`.
The scope spans [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#20](https://github.com/postmelee/drum-vrm/issues/20),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and the existing
[#16 export path](https://github.com/postmelee/drum-vrm/issues/16).
Pages and the release archive are unchanged. The WASM SHA-256 is
`999b48b50ed5b22ff92f1cb0f427b80e48929a6b8c83fc766f12518ea718cab4`.
Keep the original build for an existing project. A new engine hash requires
preparing the original MIDI again.

## Entering a snare roll

The [arm planner](../../crates/drum-engine/src/arm_continuity.rs) looks for
a fast alternating entry from a tom to three center strokes on one snare.
The first snare can coincide with a hard direction change in the other arm.
Use the remaining phrase budget to ease that elbow while retaining the wrist
and tip targets. Preserve the existing physical, posture and effort checks.
Apply the same correction during preparation and transfer restoration.

In Transparent Girl 1, the first snare is at 56.516919 s. The table shows
the maximum change between successive displacement vectors in millimeters
at 120 Hz within 12 samples of the closest frame. The last row reports the
largest value over nine attachments. The two columns use the same window.

| Profile | Left elbow, v54 → v55 | Left wrist, v54 → v55 |
| --- | ---: | ---: |
| Common | 15.185 → 6.304 | 6.866 → 6.866 |
| Jungle Pocket | 22.838 → 14.331 | 14.638 → 14.638 |
| Nine profiles | 22.838 → 14.331 | 15.172 → 15.172 |

A separate movement still dominates the common elbow peak over ±250 ms.
A trial on the right cross-body hat near 98.233 s made the elbow worse and
was discarded. Keep this transfer and the left elbow around 60.536 s in
Tunnel open for review. See [fit, sleeves and VRM eyes](performer-fit.md)
for actual skin measurements and changes in other bodies.

## Gesture and song checks

The [gesture evaluator](../../src/performer-gesture.ts) reads assigned
destinations. Its direction and accent weights are authored heuristics.
We evaluated every song in both directions at 120 Hz, including the
pre-roll and tail. All 77,094 gesture evaluations in each direction
matched. The counts below refer to requested eyelid closures, before
checking the model's expression support.

| Score | Hits | Contact events | 120 Hz poses | Blinks | 3,840 Hz checks |
| --- | ---: | ---: | ---: | ---: | ---: |
| Transparent Girl 1 | 1,720 | 2,135 | 23,254 | 52 | 744,100 |
| Andromeda | 677 | 939 | 17,892 | 39 | 572,545 |
| Tunnel | 978 | 1,368 | 15,828 | 34 | 506,470 |
| Drummer 5, 5/8 | 1,641 | 1,875 | 20,120 | 45 | 643,826 |

All 5,016 hits were assigned. Every hit and all 6,317 contact events
matched v54, as did the plan diagnostics. Across the 2,466,941 dense
WASM samples no stick pair, physical stick against equipment or upper body
core distance went below −1 µm. These narrow checks do not establish full
arm or clothing clearance. The demo still flags 166 equipment proxy samples
(up to 25 mm), 649 posture samples and three body proxy impacts (up to
0.6 mm). Keep these warnings visible.

On the demo, the additional head yaw ranged from −9.70° to +10.54°.
The pitch ranged from −1.08° to +11.66° before adding torso and accent
motion. We used the preferred local VRM first, checking shuffled head
matrices, eyes and unchanged contact markers at eight study poses. A
separate 7 s, 210-frame comparison showed the head gesture on the native
rig with an original test mannequin, identical arms and no blur. Both
audio and video decoded through the end. The fixture is private and the
mannequin is absent from the app. A normal-speed owner review of the
entire song with the preferred rig is still needed.

## Browser selection to Play

The test used an M4 Pro with headless Chromium on Vite. The browser
reported 12 logical processors and 16 GB. Both versions used five workers
per grip and the same browser source with the respective WASM module.
Each trial used a fresh profile. The preferred shared Jungle Pocket model
and corresponding WAV were already loaded with a +1.375 s offset and the
ending retained. Require four successive 1.25 s CPU samples above 65% idle
before selecting the demo. Measure through Play and Save becoming enabled.
Trial order was v55, v54, v54, v55, v55, v54.

| Engine | First selections in seconds | Mean | Mean worker reply | Remaining |
| --- | --- | ---: | ---: | ---: |
| v54 | 25.461, 24.591, 24.538 | 24.863 | 21.428 | 3.436 |
| v55 | 24.544, 24.182, 24.160 | 24.295 | 20.889 | 3.406 |

The mean decreased by 0.568 s. The ranges overlap. Three trials on one
device do not establish a speedup across machines. The graph now reuses
shaft axes and the result of a pair comparison. The final pass shares
one hand solve between posture and Float32 clearance inspection, retaining
the fallback and failure counts. No limits or sampling rates were relaxed.

In all six runs the parallel result matched the corresponding serial
prepared bytes. The v55 demo SHA-256 was
`1d9215b85b0b9b8fe42ab36c1d93d66af16e7f9fca6289991e0c2b50e22fbee8`.
Playback after a seek to 203.4 s stopped at 203.867 s. Re-selecting the
demo in v55 took 0.161–0.164 s with no second planning request.

## Presentation and verification

The procedural rug and floor added two draw calls and one texture in a
kit-only view. The first Studio switch took 13.4 ms in one local trial.
Returning to Clean reproduced the original image byte for byte. In both
languages, a fresh browser loaded a study project, requested its original
MIDI and restored Studio, 108% lighting, background, gestures and blur.
The Character and Export panels fit their 316 px inner width at 1320 × 870.
The production build contained the expected nine VRMs and one reviewed
MIDI, with no WAV, FBX or private video files.

A 16-note study produced two 1280 × 720 VP9/Opus files of 80 frames at
30 fps. Decoding both gave identical PCM hashes, with and without blur.
A white moving bar measured 38, 38, 102, 38, 38 in the five exposed
locations, compared with 0, 0, 255, 0, 0 in the sharp output. A stationary
gray field stayed at 128. The next frame carried no trail. The mode costs
five evaluations per frame. Full-song export time remains unmeasured.

The release-mode Rust library suite passed 467 tests. Formatting and
Clippy with warnings denied passed. The WASM build, type check, production
web build and 519 Vitest checks in 59 files passed. Original inputs, raw
profiles, captures and benchmark results stayed local.
