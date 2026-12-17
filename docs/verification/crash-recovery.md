# Hi-hat release, crash recovery and shared wrists in v50

Local review on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18)
and [#23](https://github.com/postmelee/drum-vrm/issues/23). Compare the
[v49 baseline](hat-release-and-roll-wrists.md) from the checkout at
`96f8a74` with v50. The local v49 WASM SHA-256 was
`0e67fa2f182be8c652614dc2e2fd0cd8b17acb066780ef5bb3afefd64540150b`.
The v50 engine and production web build both used
`2d063c3d99184777747d661b70565d0e277c6805482cb41d92fe19e475ed55e9`.
Pages and release downloads have not changed.

## Moving the arm around the kit

At the simultaneous hat and snare before the crash in Andromeda, the
torso correction moved the wrist and the entire stick. Removing that
correction reduced speed but left the upper arm inside the torso. The
[clearance search](../../crates/drum-engine/src/clearance_arc.rs) now
tries swivelling the elbow first. The [arm solver](../../crates/drum-engine/src/arm_continuity.rs)
guides the elbow through the transfer and the way back. It can use
different amounts of the available motion at adjacent constraints.
The [movement contract](../../specs/architecture/performance-expression.md#stroke-articulation)
defines the musical conditions, search limits and fallback.

Three checks changed the implementation.

- Two valid 960 Hz poles could interpolate a few micrometres inward.
  That crossed the boundary for the shoulder attachment. The first
  candidate had 42 negative core samples in Andromeda and 97 in
  Transparent Girl 1 at 3,840 Hz. Keep an outward reserve both when
  fitting and when solving the actual time.
- A swivel across impact consumed the interval needed to clear the
  equipment on the next stroke. Seed-san had five failed samples up to
  0.300 mm deep at 31.305 s. End the new swivel at the contact.
- At 108 s a posture constraint 90 ms after impact rejected a wrist
  correction that had already ended. A tip-only crash with unchanged
  pitch now checks the actual 80 ms envelope during guided recovery.
  The entire return continues to receive the ordinary path checks.

## Direction and speed

Use a half-second window about the listed song time. Round the ends
outward on the song clock. At 120 Hz take the peak norm of the difference
between two consecutive displacement vectors. At 3,840 Hz measure the
largest single displacement. Values below are millimetres. Recompute
shared poses with contact response and the preferred Jungle Pocket profile.

| Right elbow | Common 120 Hz, v49 → v50 | Shared 120 Hz, v49 → v50 | Common step, v49 → v50 | Shared step, v49 → v50 |
| --- | ---: | ---: | ---: | ---: |
| Andromeda 107.700 s | 17.98 → 4.02 | 9.19 → 3.22 | 0.668 → 0.286 | 0.557 → 0.213 |
| Andromeda 108.000 s | 17.98 → 4.80 | 9.19 → 8.62 | 5.843 → 0.725 | 1.141 → 0.633 |
| Transparent Girl 1 26.115 s | 19.36 → 4.97 | 6.77 → 5.32 | 7.238 → 0.287 | 2.117 → 0.305 |
| Transparent Girl 1 31.304 s | 42.78 → 4.99 | 10.20 → 6.34 | 2.972 → 0.426 | 1.180 → 0.309 |
| Transparent Girl 1 36.493 s | 33.15 → 9.23 | 12.14 → 9.12 | 3.044 → 0.845 | 0.922 → 0.427 |
| Tunnel 58.286 s | 16.80 → 16.80 | 14.19 → 13.53 | 1.495 → 1.495 | 1.132 → 1.125 |

At 107.700 s the peak right wrist speed at 3,840 Hz fell from 2.736
to 1.666 m/s on the common rig and from 2.734 to 1.682 m/s in shared
mode. The 120 Hz wrist change fell from 11.51 to 9.91 mm and from
11.20 to 7.87 mm respectively. Compare incoming and outgoing velocities
over 1/256 s on either side of the hit. Their difference fell from
0.639 to 0.127 m/s and from 0.651 to 0.147 m/s. At 108 s it remained
0.351 and 0.695 m/s after the envelope fix.

The 108.175 s window still includes a sharper shared change near the
ride approach. The right elbow rose from 22.10 to 22.38 mm and the
wrist from 26.96 to 26.99 mm. The common elbow step at 69.471 s in
Andromeda remains 13.465 mm. The shared right elbow at 52.286 s in
Tunnel rose from 17.56 to 19.79 mm. Its left elbow at 58.286 s fell
from 42.38 to 41.56 mm. The common right elbow change in the demo near
69.3 s remains 38.15 mm.

## Individual builds and sleeves

The [shared attachment](../../src/rig-shared.ts) can now make room for
a lower crossing as the opposite hand returns. The [clavicle and trunk](../../src/rig-shoulder.ts)
also accommodate flared cuffs. At tight wrist angles the [elbow](../../src/rig-elbow.ts)
turns the forearm toward the hand. All controls use the measured profile
and score time. The common plan is reused.

On Transparent Girl 1, nine profiles at 23,254 frames each gave
418,572 arm samples. Peak wrist bend fell from 65.257° to 59.187°.
Samples above 60° fell from nine to zero. Elbow changes over 20 mm
fell from 444 to 401. Wrist changes over 20 mm rose from 730 to 737,
including a peak increase from 28.38 to 30.08 mm around 181.45 s on
Tamamo Cross Festival. Peak elbow and wrist speeds fell from 7.731
and 7.193 to 7.515 and 7.144 m/s. Stick approaches under 12 mm after
song zero remained at 55.

Negative sleeve estimates across both arms fell from 15,258 to 13,775.
The 11,763 striking-hand samples had no negative estimates in either
version. The minimum increased from 0.029 to 0.203 mm and samples below
2 mm fell from 42 to 21. On Jungle Pocket, other songs still show
negative estimates at 61 of 402 hand contacts in Andromeda, 30 of 588
in Tunnel and one of 1,037 in the human 5/8 take.

For surface checks, load the original VRM and FBX files and pose the
actual skinned meshes in Node. Classify each vertex by the nearest
semantic bone of its influences. Require at least 65% of its weight
in one region and all three vertices in that region. Check direct
triangle crossings between forearm and torso at 120 Hz within 125 ms
of each hit and include the exact hit. The counts below cover the
right forearm, with 31 samples per cell.

| Profile | 31.628 s crossings, v49 → v50 | 86.918 s crossings, v49 → v50 |
| --- | ---: | ---: |
| Jungle Pocket | 0 → 0 | 5 → 5 |
| Aston Machan · Casual | 4 → 0 | 21 → 2 |
| Happy Meek | 0 → 0 | 0 → 0 |

At both exact hits Aston Machan went from a crossing to a gap of
12.314 and 0.406 mm respectively. The remaining crossings occur at
86.867 and 86.875 s. Jungle Pocket still crosses at 86.850–86.883 s.
These samples omit mixed-region seams and cloth dynamics. Numeric
checks cannot establish how the entire performance looks at normal speed.

All nine rigs preserved 153 central and four edge rimshots each. All
15,534 non-beater contact markers were within 1 mm, with a maximum
error below 0.000685 mm. The maximum measured arm bone position error
was below 0.000239 mm. The final demo plan, all 120 Hz poses and all
event poses matched the files used for these marker and surface checks
byte for byte.

## Coverage

Use the [recorded inputs](../research/drummer-midi.md) with
[the MIDI runner](../../scripts/drummer-midi.mjs) in quick, full and
songs modes. Three independent scores with 2,915 hits and nine human
takes with 2,580 hits and 2,919 CC4 messages kept their assignment
hashes. Every hit was assigned. The three physical gap checks passed
at 120 Hz across 46,979 song and 36,151 human samples. Five inputs
retain posture blockers, including two shorter human fills.

The four dense WASM runs retained all 5,016 hit times, assignments
and targets. Common and shared forward and reverse evaluation matched
at 120 Hz. Common pose buffers matched v49 exactly for Tunnel and the
5/8 take. Only right arm and tool fields changed in 99 of 17,893
Andromeda frames and 315 of 23,254 demo frames.

| Input | 3,840 Hz samples | Failed gaps | Posture v49 → v50 | Equipment proxy | Body or stick proxy |
| --- | ---: | ---: | ---: | ---: | ---: |
| Andromeda | 572,545 | 0 | 61 → 56 | 5 | 0 |
| Tunnel | 506,470 | 0 | 143 → 143 | 49 | 2 |
| Human 5/8 | 643,826 | 0 | 104 → 104 | 0 | 36 |
| Transparent Girl 1 | 744,100 | 0 | 663 → 663 | 172 | 3 |

Stick pairs, physical sticks against equipment and the ordinary torso
core passed with 0.001 mm tolerance. The native four-score, four-profile
matrix passed 3,778,972 samples at the same rate. Posture limits and
broader estimates for arms, garments and supports remain separate.
Formatting, Clippy with warnings denied, 445 Rust release tests, a fresh
WASM build, type checking, a production web build and 489 web tests in
56 files passed.

## First preparation

In a separate native refit of the demo, [hand curve fitting](../../crates/drum-engine/src/physical_hand_path.rs)
reused the shoulder-to-tip frame and the [optimizer](../../crates/drum-engine/src/phase_optimizer.rs)
bounded trial queries. Frame constructions fell from 13,341,594 to
1,590,510. Full signed equipment queries fell from 6,939,942 to
4,111,960 with another 2,466,272 capped queries. Of 228,349 rejected
trials, 133,108 failed on a single previously binding sample.
All 1,494 native curve segments matched byte for byte in the isolated
comparison. Full signed distances remain available for motion projection.

On an M4 Pro, run Transparent Girl 1 in four fresh Node 24.15.0
processes in v49, v50, v50, v49 order. Run the production TypeScript
engine, grip and equipment workers with Node worker threads and browser
hints of 12 logical processors and 16 GB. Compile WASM before timing.
Start at worker creation for MIDI inspection and end after
`Performance.from_prepared_json`. Times are in seconds.

| Run | Inspection | Planning | Installation | Total |
| --- | ---: | ---: | ---: | ---: |
| v49 first | 0.049 | 32.069 | 3.703 | 35.821 |
| v50 first | 0.040 | 32.111 | 3.806 | 35.958 |
| v50 second | 0.044 | 31.711 | 3.758 | 35.513 |
| v49 second | 0.048 | 31.985 | 3.686 | 35.718 |

All runs produced 1,720 hits and 1,496 identical physical hand segments.
Only the planner version and checksum changed in the prepared payload.
The mean fell from 35.770 to 35.735 s. The difference is smaller than
the variation between runs. Planning averaged 32.027 and 31.911 s,
and installation averaged 3.694 and 3.782 s. This comparison excludes
the UI, character and audio.

### Browser selection to Play

Use fresh headless Chromium profiles with 12 logical processors and a
16 GB memory hint. Start the current Vite development app on loopback
with Jungle Pocket selected in shared mode and the local WAV already
loaded at +1.375 s. Start the timer at demo selection. Stop when both
Play and Save are enabled. Inspection, plan return and Play are
cumulative seconds. Measure re-selection separately. Run v50 twice
then repeat with just the WASM response replaced by the v49 binary.
Both versions use identical JavaScript bindings. For the idle comparison,
require four successive 1.25 s intervals above 80% CPU idle before
selection. The second v49 run started under load after 20 s of waiting.
Keep that result separate and allow up to 80 s for an idle repeat.

| WASM | Inspection | Plan return | Play | After plan | Re-selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| v50 first | 0.041 | 29.673 | 33.315 | 3.642 | 0.160 |
| v50 second | 0.039 | 30.123 | 33.821 | 3.698 | 0.147 |
| v49 first | 0.040 | 31.266 | 35.009 | 3.743 | 0.150 |
| v49 under load | 0.033 | 33.066 | 36.750 | 3.684 | 0.149 |
| v49 idle repeat | 0.035 | 31.268 | 34.953 | 3.685 | 0.161 |

The idle mean to Play fell from 34.981 s to 33.568 s. Most of the
1.413 s difference occurred before the plan returned. With only two
idle trials per version, fixed run order and little difference in the
Node comparison, treat this as a local browser result. All five runs
matched the prepared bytes from Node for their version, reached the
203.866 s audio ending after seeking to 203.4 s and reused the plan
on re-selection. Initial preparation still spends about 30 s in the
worker and a further 3.7 s before playback becomes available.
