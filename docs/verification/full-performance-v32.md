# Full performance with a shared character, v32

Local candidate based on `618fb24`, 2026-12-13 KST. This supplements the
[engine replay](clearance-recovery.md#v32-follow-up) with measured geometry,
retargeting, playback and decoded media. The review used the
[recorded arrangement](../../public/demos/transparent-girl-1-provenance.json)
and the same private stereo mix as the [previous studio run](studio-motion.md).
It keeps the source times and 1,720 arranged hits, including the final
two crashes and kick. Neither the private assets nor the video are distributed.

## Kit and display

The [holder reference](../research/drum-hardware.md) informed the mounting
direction. On the Studio kit two parallel 115 mm posts support equal
79.2 mm outward arms. Body, pedal and mechanism geometry matched the old
kit. The mount and its clearance geometry changed together. Recessing
each shell cap by 4 mm removed the radial depth conflict at its head
without changing the measured contact plane. The visual checks included
the front, rear, top and player views.

The isolated Three.js kit view at 940 × 630 went from 57,756 to 42,776
triangles and from 128 to 112 draw calls. Removing the last two decorative
lines per cymbal saved 1,024 of those triangles and eight calls. Front,
player, full kit and holder close-up PNGs matched byte for byte across
that last simplification. This measures the kit alone, excluding the avatar.

The [shared adapter](../../src/rig-shared.ts) uses the uncorrected wrist
height to reserve elbow bend during a high rebound. It adds no per-character
planning pass. Each private rig received the same prepared reference poses.
Measurements below use both hands at 1,726 scheduled tip, shaft or sole
contacts per rig, as in the [v31 comparison](clearance-recovery.md#shared-character-motion).

| Metric, v31 → v32 | Preferred rig | All nine rigs |
| --- | ---: | ---: |
| Wrist swing over 0.60 rad | 915 → 896 | 5,230 → 5,033 |
| Wrist swing over 60° | 1 → 0 | 12 → 4 |
| Peak wrist swing | 71.58° → 58.20° | 76.22° → 66.74° |
| Upper arm elevation P95 | 92.26° → 92.09° | 86.02° → 85.94° |
| Elbow interior angle under 60° | 117 → 117 | 626 → 629 |

All 15,534 scheduled contacts were within 1 mm, with maximum error below
0.00062 mm. Reverse replay of every 41st sample matched. On the preferred
rig the left wrist at 147.833693 s improved from 71.58° to 53.40°.
These observations include the other hand even when it is between strokes.
They do not establish continuous clearance, skin contact or natural movement.

A separate 240 Hz comparison over the first 193 MIDI seconds held v32
motion fixed and toggled the high-wrist adjustment on the preferred rig.
Samples over 60° fell from 160 to 72. Peak wrist swing near 147 s fell
from 75.18° to 62.44°. The full sweep still reached 74.32° at 153.225 s.
Elbow speed P95 fell from 1.954 to 1.932 m/s, with a remaining peak of
18.71 m/s at 141.308 s. Contact-time maxima understate these peaks.

## Preparation and playback

A paired native comparison on macOS arm64 applied just the preparation
optimizations to v31. Two fresh processes ran concurrently at optimization
level 3 with 16 code generation units. Preparing the reference motion took
178.09 s before and 156.17 s after. User CPU time was 164.30 and 143.99 s.
The two grip passes spent 60.79 and 41.05 s respectively on hand path
corrections. All ten paired prepared buffers matched byte for byte, including
the full song (5,460,469 bytes). This isolates the cost change from the new
hardware and motion decisions.

Chromium 156 used fresh profiles with the preferred local character. The
clock starts at demo selection after loading the model and mix. Each value
is a single observation under concurrent load, using the
[v31 measurements](clearance-recovery.md#browser-playback-and-defaults) for comparison.

| Environment | First request, v31 → v32 | Repeat, v31 → v32 |
| --- | ---: | ---: |
| Local development | 230.63 → 186.81 s | 9.57 → 0.64 s |
| Local production build, saved VRM | 205.81 → 189.93 s | 1.01 → 0.72 s |

The v31 development timing predates live evaluator reuse. In separate
Node runs the full v32 WASM preparation took 211.53 and 234.85 s, against
233.26 s for v31. This variability rules out a fixed percentage improvement
across runtimes. Both v32 runs produced identical prepared buffers.

The browser repeat re-inspected MIDI but issued no new plan request. Playback looped
19.6–20.4 s and reached the end after a seek. Reopening with the original
assets reproduced the plan, kit, profile, selection, motion mode, audio
settings and playhead. Switching away from the preferred model and back
did not request a new plan.

## Private media review

An isolated capture used the same WASM evaluator, shared adapter, kit and
stage with the preferred local VRM. The camera cuts, studio lighting, teal
finish and blinks were specific to this video. They do not add a camera
editor or change the public app. A replay with the final clearance budget
matched all 6,116 captured reference poses byte for byte. The production
project and capture plan matched on hits, contact events, kit, hi-hat
motion, planner version, MIDI hash and duration.

The MP4 includes a 0.5 s pre-roll and +1.375 s mix offset. The 48 kHz
stereo WAV starts at sample 90,000 and runs to its end. FFmpeg decoded
6,116 H.264 frames at 1920 × 1080, 30 fps and 203.866667 s total. The
AAC was decoded and compared with the original using 16,384-sample windows
at 1, 8, 17.95, 40.31, 60, 96.5, 150, 190 and 200.8 WAV seconds.
Both channels showed zero additional sample lag at every point. Decoded
frames were inspected at the opening, during playing, on the final crash
and at the end of the mix. This checks the chosen audio placement and
delivery timing. It is not a perceptual assessment of every strike.

## Checks

The release suite passed 353 Rust tests. Vitest passed 388 tests in
47 files and the Node suite passed 14. Formatting, Clippy with warnings
denied, type checking, WASM, web build and documentation checks passed.
The final kit adjustment removed invisible decorative lines after the
playback and video runs. The resulting build passed the same 40-file
check for private catalog identifiers and assets. No deployment was made.
