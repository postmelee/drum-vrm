# Shoulder crossings, rimshot recovery and preparation in v52

Local comparison on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18)
and [#23](https://github.com/postmelee/drum-vrm/issues/23). The
[v51 baseline](solo-crash-and-wrist-return.md) at `e13da7a` used WASM SHA-256
`43f4ab472342a22efa458ce918d79921d7aade82fa0c930fa963edfd01bd4c78`.
The v52 checks and production bundle used
`3403bbdfe2aa1f1d21a737e258c05611d66b27d56ce3840d7eb897ae0478737f`.
Pages at `faf021d` and the downloadable release are unchanged.

## Elbow movement across the shoulder

In Andromeda the right elbow correction switched from −0.24 rad to zero
as the tip passed the shoulder. The wrist and stick were moving continuously.
In Tunnel the subsequent clearance correction also moved the tip.
The [hand solver](../../crates/drum-engine/src/hand_solver.rs) now fades the
pivot according to tip position, palm direction and space beside the torso,
after selecting the grip and rebound. It accounts for the final right elbow
rotation when finding the arc that keeps the wrist within range.
See the [movement rules](../../specs/architecture/performance-expression.md#movement-between-hits).
No rule selects a score, timestamp or character by name.

Measure the largest right elbow displacement between consecutive samples
at 3,840 Hz in a window of ±250 ms, rounding both ends outward. For a
common joint step above 3 mm, bisect up to 16 times, following the larger
half. Count a jump if the remaining displacement exceeds 0.05 mm. The
threshold excludes smaller discontinuities. For example, a 2.052 mm
step near 28.820 s in Andromeda still warrants review.

| Score and center | Common step, mm | Jungle Pocket step, mm | Common jumps |
| --- | ---: | ---: | ---: |
| Andromeda 28.966 s | 49.996 → 2.576 | 10.389 → 0.824 | 16 → 0 |
| Tunnel 100.823 s | 65.029 → 0.901 | 9.294 → 0.988 | 7 → 0 |
| Transparent Girl 1 106.846 s | 49.127 → 0.725 | 4.325 → 0.505 | 7 → 0 |

Across all four full scores the count fell from 1,321 to 762 for the two
elbows and stayed at three for the wrists. Elbow jumps above 10 mm fell
from 342 to 55, above 20 mm from 25 to one and above 30 mm from 16 to zero.
The largest remaining jump is 21.902 mm at the first tom near 10.102 s in
the demo. Of the remaining jumps, 730 involve the right elbow. Consecutive
hi-hat strokes account for 634, including 381 changes between open and
closed hats. The solo crash around 69.471 s in Andromeda stayed clear of
counted jumps. The 5/8 take has a new 2.670 mm residual near 110.458 s.

Measure turns separately at 120 Hz using the largest norm of the change
between consecutive displacement vectors, in mm. A smaller high-rate
step can still accompany a sharper turn. Keep the regressions below in
the next comparison.

| Score and center | Rig and joint | Change at 120 Hz, mm |
| --- | --- | ---: |
| Andromeda 38.566 s | Common right elbow | 17.891 → 25.817 |
| Andromeda 108.175 s | Jungle Pocket right elbow | 8.621 → 8.621 |
| Tunnel 52.286 s | Jungle Pocket left elbow / wrist | 14.513 → 17.130 / 21.167 → 21.777 |
| Tunnel 58.286 s | Jungle Pocket left elbow / wrist | 14.493 → 17.110 / 21.143 → 21.755 |
| Tunnel 58.286 s | Common right elbow | 16.801 → 22.039 |
| Demo 86.769 s | Jungle Pocket right wrist | 20.460 → 13.900 |
| Demo 108.166 s | Jungle Pocket right wrist | 10.964 → 13.549 |
| Demo 181.450 s | Jungle Pocket left wrist | 17.846 → 17.834 |
| Demo 184.897 s | Jungle Pocket right wrist | 14.186 → 18.061 |

## Rimshots and sleeves

The [rimshot correction](../../src/rig-snare.ts) could turn off abruptly
as the shaft taper lost clearance above the head. Ease out the pitch
support and retain the impact tolerance. Around 86.769 s the Jungle Pocket
right wrist step fell from 6.491 to 1.412 mm and the elbow step from
4.721 to 1.356 mm at 3,840 Hz. The [shared rig](../../src/rig-shared.ts)
uses the measured cuff and chest dimensions to carry shoulder movement
through the next impact and early rebound.

Check skinned right forearm and torso triangles with all three vertices
dominated by their respective bone groups. At 86.918 s, take 31 poses
per profile at 120 Hz over ±125 ms. Across nine profiles, five crossings
on Gold Ship Race fell to zero. All 279 poses were clear. Minimum gaps
were 2.397 mm on Gold Ship Race, 1.347 mm on Aston Machan Casual and
11.665 mm on Jungle Pocket. Finer local sampling on the first two profiles
gave 2.329 and 1.233 mm. Mixed seams and cloth dynamics are excluded.

Over 418,572 arm samples in the full demo, turns over 20 mm fell from
304 to 294 for elbows and 646 to 640 for wrists. Elbow bends below 60°
rose from 3,907 to 3,912. Wrist bend peaked at 59.185° with none over 60°.
Negative sleeve estimates fell from 13,588 to 13,584 with none at the
11,763 hand strikes. Jungle Pocket still had negative estimates at 61 of
402 strikes in Andromeda, 30 of 588 in Tunnel and one of 1,037 in 5/8.
These estimates do not establish mesh intersections. The measurements
cover selected surfaces and poses without a full visual review.

All nine profiles retained 153 central and four edge rimshots. All 15,534
non-beater markers were within 0.000696 mm and arm bone position errors
were below 0.000239 mm. The 124 close stick pairs at 120 Hz retained at
least 2.361 mm between meshes. At 3,840 Hz within 62.5 ms of 181.466667 s,
the minimum gap across 4,329 pairs was 4.051 mm between tapered stick
surfaces. For the 162 closest pairs the minimum between rendered
triangles was 4.057 mm. Both values are rounded to three decimal places.

## Regression coverage

The four WASM scores kept 5,016 hits, times, limb assignments and targets.
Six of 6,317 contacts shifted from tip to stick shoulder. These were
Andromeda open hats at 4.5, 88.5, 93.3 and 98.1 s and demo right crashes
at 108.233947 and 184.973027 s. The physical hand segments matched v51.
Forward and reverse evaluations matched for 77,095 common and 263,127
shared frames. At 3,840 Hz all 2,466,941 samples passed stick pair,
stick to equipment and torso core checks with a 0.001 mm tolerance.
The native four-score, four-profile matrix passed 3,778,972 samples.

Posture warnings stayed at 56 for Andromeda, 104 for 5/8 and 663 for
the demo. Tunnel rose from 143 to 145 affected samples. Palm warnings
rose from 64 to 66 and arm warnings stayed at 110, with some overlap.
Equipment and body proxy diagnostics remain visible.

The [MIDI runner](../../scripts/drummer-midi.mjs) retained all assignment
hashes on three independent songs and nine human takes. Across 5,495 hits,
2,919 CC4 messages and 83,130 samples there were no unassigned hits or
failed physical gap checks. Five inputs still have posture blockers.
Rust formatting, Clippy with warnings denied, 454 release tests, a fresh
WASM build, type checking, production bundling and 497 web tests passed.

## Browser selection to Play

[Stick pair repairs](../../crates/drum-engine/src/tool_pair_path.rs)
copy only controls reachable under the pitch and lift rate limits, with
the adjacent anchors and interpolation margins. The search budget is
unchanged. Splitting additional swivel work between workers competed with
the two grips for CPU time, so that experiment was dropped.

Repeat the [v51 protocol](solo-crash-and-wrist-return.md#browser-selection-to-play)
in fresh headless Chromium profiles on the idle M4 Pro, reporting 12
logical processors and 16 GB memory, with four workers per grip on Vite.
Load Jungle Pocket in shared mode and the local mix at +1.375 s before
selecting the demo. The first three times are cumulative seconds from
selection until both Play and Save are enabled. Asset loading is excluded.

| Trial | Inspection | Plan return | Play | After plan | Re-selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| First | 0.054 | 25.632 | 29.091 | 3.459 | 0.153 |
| Second | 0.041 | 25.648 | 29.089 | 3.441 | 0.155 |
| Third | 0.038 | 25.561 | 29.006 | 3.445 | 0.161 |

Mean time fell from 29.706 to 29.062 s, a reduction of 0.644 s (2.2%).
All three trials were under 30 s and above 25 s. These separate runs
on one idle machine cannot predict performance under load or on fewer cores.
Each run reached the 203.866 s audio ending after seeking to 203.4 s
and reused the plan on re-selection. All 1,720 hits and 1,496 physical
hand segments yielded identical serial and parallel bytes with SHA-256
`1e7c7ae0e3ce1533c693629bdcae3f47556a7100a41ca9a8eab3a7f201275244`.
Node 24.15.0 with eight logical processors and an 8 GB memory hint used
three workers per grip on 5/8. Serial and parallel outputs agreed for
1,641 hits and 1,012 physical hand segments with SHA-256
`7fe535479017e9fa182514af19dd9ab6e045e2177e69195917b209c463b9521a`.
