# Hat transfers, isolated strokes and roll exits in v47

Local comparison on 2026-12-16 with [v46 at f3d3909](phrase-transfers.md)
for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65).
The rebuilt v47 WASM SHA-256 is
`7bff8f3df97c750996924079f59598a7767bcbc3fbdd4d8bf16f89f404126b8b`.
See the [recording sources](../research/drummer-midi.md) and
[planning rules](../../specs/architecture/engine-contract.md).
The human takes supply timing and dynamics. The engine infers the hands
and poses. Times below identify reproduction points only.

## Changes across the phrase

For each source onset, compare the incoming and outgoing velocity vectors
using WASM poses one 256th of a second to either side. The norm of the
difference measures sudden changes of speed or direction in m/s.

| Hit | Elbow change v46 → v47 | Wrist change v46 → v47 |
| --- | ---: | ---: |
| Tunnel, left hat at 58.285656 s | 0.783 → 2.172 | 0.931 → 2.730 |
| Tunnel, right hand at the same time | 0.380 → 0.702 | 0.399 → 0.455 |
| Tunnel, left crash at 66.428505 s | 4.476 → 1.357 | 6.136 → 1.409 |
| Andromeda, left crash at 19.200 s | 3.017 → 3.017 | 3.385 → 3.385 |
| Andromeda, left snare at 69 s | 5.545 → 0.918 | 1.019 → 0.820 |
| Human 5/8 take, right snare at 6.390426 s | 0.327 → 0.327 | 0.475 → 0.475 |

Tunnel retains the early release of the right hand. Two final hat
contacts changed sector after comparing left arm clearance and travel
to the next head. The left wrist turns more sharply at 58.286 s.
Across the song the worst wrist change fell from 6.136 to 3.297 m/s
and the elbow peak at 59.357 s fell from 5.434 to 4.010 m/s. The 95th
percentile rose from 1.808 to 2.030 for elbows and fell from 2.190 to
2.045 for wrists.

The following largest distances between adjacent samples at 3,840 Hz
cover a quarter second on each side of each hit. These catch jumps
between impacts. A 10 mm step in 0.26 ms still calls for investigation.

| Tunnel window | Left elbow step in mm | Right elbow step in mm |
| --- | ---: | ---: |
| 52.286 s | 6.11 → 5.67 | 74.40 → 1.35 |
| 58.286 s | 18.61 → 5.61 | 7.18 → 10.01 |
| 66.429 s | 22.32 → 0.76 | 0.26 → 0.26 |

An isolated constraint on forearm rotation can reverse elbow motion
at contact. Easing into and out of that minimum keeps the angle at the
hit. Applying this to shared strokes caused four native core failures
near 83.656 s in Andromeda, reaching 8.82 mm. The selected rule excludes
nearby opposite-hand strokes and rapid returns. The highest remaining
elbow change in Andromeda is 5.412 m/s at 107.7 s. The wrist peak fell
from 5.917 to 4.042 m/s. All contact targets in that song stayed fixed.

Five targets in the 5/8 take turn toward a following side stick on the
same snare. Within 250 ms of 130.809 s the right elbow peak speed fell
from 4.921 to 3.710 m/s and the left from 3.030 to 2.899. The wider
520 ms window reveals a faster left wrist, from 1.460 to 3.034 m/s.
Near 33.197 s the right elbow peak within 250 ms rose from 2.364 to
2.672 m/s. The take's 95th percentile elbow change rose from 1.247 to
1.256 m/s. Review the following stroke along with the exit.

## Whole songs

The three independent songs retained 2,915 assignments and the nine
human takes retained 2,580 assignments and 2,919 CC4 events. All twelve
assignment hashes matched v46. The 120 Hz runs checked 46,979 and
36,151 samples respectively. Neither had a failed stick pair, stick to
equipment or upper-body core gap. The native four-score by four-profile
matrix passed those checks across 8,192 hits and 3,778,972 samples.

The WASM scans below used 3,840 Hz with 0.001 mm tolerance for those
three gaps. The last three columns are separate diagnostics covering
joint limits and wider proxy geometry. Their warnings remain actionable.

| Input | Samples | Failed gaps | Posture v46 → v47 | Equipment | Body or stick |
| --- | ---: | ---: | ---: | ---: | ---: |
| Andromeda | 572,545 | 0 | 56 → 56 | 5 → 5 | 0 → 0 |
| Tunnel | 506,470 | 0 | 205 → 145 | 46 → 49 | 2 → 2 |
| 5/8 | 643,826 | 0 | 102 → 102 | 0 → 0 | 36 → 36 |
| Transparent Girl 1 | 744,100 | 0 | 661 → 661 | 172 → 172 | 3 → 3 |

The private comparison shows Jungle Pocket in shared mode from the
same camera, v46 on the left and v47 on the right. Tunnel's two
transitions, the Andromeda snare and the 5/8 exit each play for one
source second at quarter speed and two seconds at normal speed. The
silent 1,536 × 740 video has 720 frames at 30 fps. Decoded frames from
all four scenes were checked.

## Shared rig

The 1,720-hit Transparent Girl 1 preparation matched v46 except for
the planner version and checksum. The 23,254 sampled source poses
matched byte for byte. The [rig](../../specs/architecture/rig-contract.md)
shares low cross-body reach across the torso and clavicles and allows
more wrist correction on wide profiles. Of 11,763 hand impacts on nine
rigs, negative sleeve clearance estimates fell from 600 to 194 and
negative wrist estimates from three to zero. Jungle Pocket stayed at
zero. The remaining estimates were on Aston Machan Casual (25), Gold
Ship Race (75, previously 478) and Happy Meek (94). Maximum depth
remained 27.92 mm on Gold Ship at 185.951 s. These measurements use
fitted shapes. Loose fabric and skin can still intersect.

Over 209,286 frames at 120 Hz, position second differences above 20 mm
rose from 426 to 427 at the elbows and 713 to 729 at the wrists.
Peak elbow speed rose from 7.694 to 7.731 m/s and peak wrist speed held
at 7.193 m/s. All 15,534 contact markers passed, with maximum error
below 0.000724 mm. Reverse bone checks matched exactly. Each rig
retained 153 central and four edge rimshots.

## First playback

Within a solver round, repeated probes of exactly the same parameters
reuse the motion cost of a full evaluation. An equipment query checks
the previous nearest body first and recomputes the current distances.
Both grip candidates and the receiver's validation remain enabled.

Fresh Chromium profiles on the M4 Pro reported 12 logical processors
and a 16 GB memory hint. The first three columns of times start at
demo selection with Jungle Pocket and the private mix already loaded.
Play and project save must both be enabled. Re-selection starts a
separate timer. Both runs reached 203.866 s with the mix at +1.375 s
and produced the same prepared bytes as the parallel validation run.

| Run | Inspection returned | Plan returned | Play enabled | After plan | Re-selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 0.031 s | 36.137 s | 39.896 s | 3.759 s | 0.138 s |
| B | 0.025 s | 36.046 s | 39.800 s | 3.754 s | 0.156 s |

The [v46 runs](phrase-transfers.md#time-to-play) took 40.870 and
40.906 s. Both idle v47 runs fell just below 40 s. A concurrent check
took 46.614 s. Measure planner work and evaluator installation separately
to increase the margin under load.

Formatting, Clippy with warnings denied, 431 Rust release tests,
the WASM rebuild, TypeScript, the web build and 459 tests in 54 web
test files passed. These results concern the local branch only.
