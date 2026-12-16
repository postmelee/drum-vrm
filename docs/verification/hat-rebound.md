# Repeated hats, elbow turns and sleeve clearance in v53

Local comparison on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18)
and [#23](https://github.com/postmelee/drum-vrm/issues/23). The
[v52 baseline](shoulder-crossings.md) at `b68e55d` used WASM SHA-256
`3403bbdfe2aa1f1d21a737e258c05611d66b27d56ce3840d7eb897ae0478737f`.
The v53 tests and production bundle used
`09cd2d67b1c9b1b0d5a53abc5df5b9544c2f305d1e7dd345fdb4b5f20132b682`.
Pages and the downloadable release are unchanged.

## Repeated strokes

When the right hand reached across to the hat, the elbow could stay near
the shoulder plane. The coarse swivel search then switched between angles
0.08 rad apart during a single rebound. The [solver](../../crates/drum-engine/src/hand_solver.rs)
now refines a deep inward reach even with the elbow close to the shoulder.
It keeps the existing angle range, grip choice and contact constraints.

Apply the [v52 jump test](shoulder-crossings.md#elbow-movement-across-the-shoulder)
to both arms on Andromeda, Tunnel, the human 5/8 take and Transparent Girl 1.
For each common joint step over 3 mm at 3,840 Hz, follow the larger half
for 16 bisections. Count a jump if the final step still exceeds 0.05 mm.
Classify the interval between consecutive open or closed hats on one hand
as repeated hats. All counts are joint events, independent of MIDI count.

| Common skeleton | v52 | v53 |
| --- | ---: | ---: |
| Repeated hats, Andromeda elbow | 348 | 14 |
| Repeated hats, Tunnel elbow | 286 | 24 |
| Repeated hats, largest jump | 11.639 mm | 7.666 mm |
| All elbow jumps | 762 | 93 |
| Elbow jumps over 10 mm | 55 | 0 |
| Wrist jumps | 3 | 1 |

The fresh scan found 38 hat jumps at different times. Replaying the
original 634 hat intervals at their final resolution (about 4 ns) gave
a maximum of 0.3574 mm, with 461 still above 0.05 mm. The initial 3 mm
filter excludes small discontinuities. The largest remaining elbow jump
was 9.768 mm on the left snare-to-tom transfer at 56.315 s in the demo.
Two new right elbow jumps of 6.515 and 6.568 mm occurred near 98.233 s.

## Count-in and cymbal returns

The first tom followed a count-in whose vertical reference plane switched
abruptly to the tilted head. The [forearm](../../crates/drum-engine/src/forearm_roll.rs)
now blends both planes along with the grip. The [elbow guide](../../crates/drum-engine/src/arm_continuity.rs)
also covers paired hat releases and ranks crash returns to ride or hat
by the severity of the elbow turn, within the existing phrase budget.
See the [movement rules](../../specs/architecture/performance-expression.md#movement-between-hits).
Each rule uses posture and stroke geometry across scores and profiles.

Measure the largest 3D step between consecutive samples at 3,840 Hz
within ±250 ms of the listed time. All values below are in mm.

| Transparent Girl 1 | Common step | Jungle Pocket step |
| --- | ---: | ---: |
| 10.102 s, left elbow | 21.813 → 0.547 | 9.559 → 0.543 |
| 10.102 s, left wrist | 11.486 → 0.606 | 10.771 → 0.589 |
| 100.701 s, right elbow | 16.470 → 0.527 | 3.446 → 0.423 |

For a turn, measure the largest change between consecutive displacement
vectors at 120 Hz in the same window. This includes speed and direction.

| Score and center | Common right elbow | Jungle Pocket right elbow | Jungle Pocket left elbow / wrist |
| --- | ---: | ---: | ---: |
| Andromeda 38.566 s | 25.817 → 9.490 | 9.602 → 8.973 | 5.250 → 5.250 / 6.326 → 6.326 |
| Tunnel 52.286 s | 16.728 → 11.160 | 16.164 → 15.466 | 17.130 → 13.705 / 21.777 → 19.486 |
| Tunnel 58.286 s | 22.039 → 13.343 | 13.423 → 13.354 | 17.110 → 13.694 / 21.755 → 19.501 |
| Demo 100.701 s | 36.350 → 6.754 | 9.758 → 8.597 | 6.935 → 6.935 / 8.109 → 8.109 |

Across 25,326 repeated-hat samples, elbow turns above 20 mm fell from 157
to 140 on the common rig and from three to two on Jungle Pocket. The
common wrist count stayed at 80 and Jungle Pocket rose from 29 to 30.

## Shared fit and sleeves

The [shared fit](../../src/rig-shared.ts) now allows for lateral reach.
When one arm descends to a paired strike, the lower stick pivots around
its tip ahead of the hit to make room for the sleeve. Check skinned right
forearm and torso triangles with at least 65% weight from the respective
bone group at every vertex. Use 31 poses per profile over ±125 ms at
120 Hz. The results exclude mixed seams and cloth dynamics.

| Demo center | Intersecting poses across nine profiles | Jungle Pocket | Minimum gap across profiles |
| --- | ---: | ---: | ---: |
| 181.450 s | 118 → 0 of 279 | 19 → 0, 16.113 mm | Gold Ship Race, 3.592 mm |
| 86.918 s | 0 → 0 of 279 | 0 → 0, 11.665 mm | Aston Machan Casual, 1.347 mm |

In 418,572 arm samples from the full demo, negative sleeve estimates
fell from 13,584 to 11,873 with none at the 11,763 hand strikes.
These estimates describe proximity. Actual mesh checks cover the selected
surfaces and windows above. No full visual review was performed.

Elbow turns above 20 mm fell from 294 to 272 and wrist turns from 640
to 620. Peak wrist bend stayed at 59.185° and peak wrist speed fell
from 7.144 to 7.023 m/s. Hand turns over 15° rose from 374 to 376.
The worst wrist turn, on Aston Machan Casual at 175.950 s, rose from
66.257 to 67.450 mm. On the common rig, the [rebound path](../../crates/drum-engine/src/rebound_path.rs)
switches from choice 136 to 106 between 175.933 and 175.942 s. That
removes the 60 mm forearm lift term before scaling and normalization.
The same transition occurs at 59.250 s.
At 181.450 s the Jungle Pocket left wrist stayed at 17.834 mm while
the right rose from 17.910 to 19.256 mm.

All nine profiles retained 153 central and four edge rimshots. All
15,534 non-beater markers were within 0.000696 mm and arm bone position
errors stayed below 0.000239 mm. The 115 close stick pairs at 120 Hz
kept at least 2.361 mm between meshes. Of the 162 closest pairs selected
at 3,840 Hz within 62.5 ms of 181.466667 s, the minimum was 4.057 mm.

## Regression coverage

The four WASM scores preserved 5,016 hits with times, limbs and targets,
all 6,317 contact events and the physical hand segments. Forward and
reverse poses matched for 77,095 common and 263,127 shared frames.
All 2,466,941 samples at 3,840 Hz passed stick pair, stick to equipment
and torso core checks with the existing 0.001 mm tolerance.
Posture warnings stayed at 56 in Andromeda, 145 in Tunnel and 104 in
5/8. The demo fell from 663 to 660. Equipment and body estimates remain
visible in diagnostics.

A preliminary native run found two new upper arm overlaps on Seed-san
around 92.958 s, reaching 0.055 mm. An elbow just inside the shoulder
plane could start clear and drift into the torso between guide knots.
The guide now checks actual wrist bend and the packed arm against the
torso at any requested time. The final four-profile, four-score native
matrix passed all 3,778,972 samples.

The [MIDI runner](../../scripts/drummer-midi.mjs) retained the assignment
hashes on three independent songs and nine human takes. Across 5,495
hits, 2,919 CC4 messages and 83,130 samples there were no unassigned hits
or failed physical gap checks. Five inputs retain posture blockers.
Rust formatting, Clippy with warnings denied, 460 release tests, a fresh
WASM build, type checking, production bundling and 499 web tests passed.

## Browser selection to Play

Reuse contact checks at identical torso angles, share fixed grip terms
across swivel candidates and read adjacent transition scores together.
Arm guides still inspect negative clearance and preserve positive stick
pair margins. The search retains the same candidate order and tie rules.

Repeat the [v52 protocol](shoulder-crossings.md#browser-selection-to-play)
with fresh headless Chromium profiles on an idle M4 Pro reporting 12
logical processors and 16 GB memory, using four workers per grip on Vite.
Load Jungle Pocket in shared mode and the local mix at +1.375 s first.
Time the demo selection until both Play and Save are enabled. This
excludes asset loading. Times are in seconds.

| Trial | Inspection | Plan return | Play | After plan | Re-selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| First | 0.038 | 21.611 | 24.968 | 3.357 | 0.158 |
| Second | 0.042 | 21.598 | 24.953 | 3.355 | 0.158 |
| Third | 0.044 | 21.551 | 24.898 | 3.347 | 0.159 |

Mean time fell from 29.062 to 24.940 s, a reduction of 4.122 s (14.2%).
All three final trials were under 25 s. The slowest had only 32 ms to
spare. A preliminary build before the final grip and graph optimizations
took 25.002–25.189 s. These runs on one idle machine leave little margin
for other workloads, fewer cores or a different browser.

Each run seeks to 203.4 s, plays through the 203.866 s audio ending
and re-selects the demo to check reuse. The 1,720 hits and 1,496 physical
hand segments yielded identical serial and parallel bytes with SHA-256
`1a7c00733a4fe9ccec6991b171f43cac6c8f85bdb97fb7b0459c701490089084`.
Node 24.15.0 with eight logical processors and an 8 GB memory hint used
three workers per grip on 5/8. The 1,641 hits and 1,012 physical hand
segments matched the serial output with SHA-256
`1e8a2b9d3ae1772cd8f0a1fa08450eb43591877656b7e3a3a4fa2ab414ea04fc`.
