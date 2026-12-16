# Wrist lift and elbow continuity in v54

Local comparison on 2026-12-17 for [#18](https://github.com/postmelee/drum-vrm/issues/18)
and [#23](https://github.com/postmelee/drum-vrm/issues/23). The
[v53 baseline](hat-rebound.md) at `f83542c` used WASM SHA-256
`09cd2d67b1c9b1b0d5a53abc5df5b9544c2f305d1e7dd345fdb4b5f20132b682`.
The v54 motion comparison and nine-rig tests used
`7c4ee2b816a02c60b92fb96440472ae4e9198c02e29e13fb0d3aa89adbe8a1f3`.
After extending the equipment and curve split to five workers per grip,
the local production bundle used
`4ead8ec615eb1c9a4240a9f40c884feceb6381959f757d1c4af78cad814ced96`.
The UI, Pages and the downloadable release are unchanged.

## Wrist rebound

During a return from the low tom to the open hat, the planner could
drop a forearm lift in one sample while keeping the elbow and shaft
orientation almost fixed. The previous path search charged for the
wrist distance but allowed the abrupt change. The same switch appeared
before three different paired snare and hat hits in Transparent Girl 1.

An early trial limited the extra wrist speed to 0.60 m/s. The three
turns improved, but the right hand then forced the left hand off the
rim at 70.041980 s. The central rimshot count fell from 153 to 152.
The [final search](../../crates/drum-engine/src/rebound_path.rs)
allows free motion up to 2.5 m/s. Above that speed, it tests how much
the wrist velocity vector differs from the underlying stroke when
entering, changing or leaving an independent lift. This also catches
reversals at equal speeds. See the [movement rules](../../specs/architecture/performance-expression.md#movement-between-hits).
Preparation and restoration use the same rule.

Use the [previous protocol](hat-rebound.md#count-in-and-cymbal-returns).
Over ±250 ms, measure the peak change in successive displacement vectors
at 120 Hz, in mm. This turn measure includes both speed and direction.
Values for nine rigs are maxima across the shared profiles.

| Right wrist | Common, v53 → v54 | Jungle Pocket | Nine rigs |
| --- | ---: | ---: | ---: |
| 175.950 s | 66.199 → 16.422 | 67.413 → 20.376 | 67.450 → 21.131 |
| 59.250 s | 62.248 → 21.367 | 61.594 → 18.887 | 61.626 → 19.351 |
| 170.710 s | 61.233 → 21.069 | 61.102 → 20.872 | 61.140 → 21.390 |

At 175.950 s the maximum speed on Jungle Pocket fell from 7.014 to
3.945 m/s. The largest step at 3,840 Hz fell from 1.924 to 1.159 mm.

## Elbow and grip

A short snare-to-tom reach could switch between coarse elbow angles.
Refine earlier as the tip moves inward and ease the point where the
two possible elbow angles meet after selecting a grip. A separate
problem affected the handoff between a rebound and the normal route.
At a neutral knot the evaluator returned the live elbow, while the
adjacent interpolation used a stored elbow from before refinement.
The new interpolation follows the live elbow on the neutral side
and solves both bone lengths again. No score, time or avatar name
selects a correction.

At 3,840 Hz, record the largest 3D displacement in one sample within
±250 ms. For each common joint step over 3 mm, bisect the interval
16 times following the larger half. Count a jump if the last displacement
still exceeds 0.05 mm. This test misses smaller discontinuities and
does not measure how quickly a continuous path reverses.

| Elbow step in mm | Common, v53 → v54 | Jungle Pocket |
| --- | ---: | ---: |
| Transparent Girl 1 left, 56.315 s | 9.574 → 2.022 | 3.546 → 1.607 |
| Transparent Girl 1 right, 98.233 s | 6.603 → 5.647 | 1.730 → 1.500 |
| Andromeda right, 139.658 s | 7.691 → 0.571 | 1.643 → 0.291 |
| Tunnel right, 128 s | 5.568 → 0.486 | 1.749 → 0.343 |

The larger time window still exposes a faster change of direction.
On Jungle Pocket the left elbow turn within 50 ms of 56.315 s fell
from 10.824 to 8.588 mm. Within 250 ms it rose from 17.935 to 22.838 mm
on the following roll. At 98.233 s all nine shared rigs turn faster.
On Jungle Pocket the right elbow turn rose from 16.773 to 21.279 mm
and the right wrist turn from 19.926 to 24.981 mm. On the common rig
the elbow turn rose from 17.657 to 19.242 mm. Two experiments fading
the neutral elbow correction sooner raised it further to 20.32 and
25.56 mm. Neither experiment was retained.

Two native profiles exposed a separate issue. Near 95.496 and 143.131 s
the elbow crossed just inside the shoulder plane. A stick correction
already occupied the interval and blocked the usual torso repair.
The [additional swivel](../../crates/drum-engine/src/clearance_arc.rs)
rotates only the elbow about the final shoulder-to-wrist line. The
torso test, contact times and segment lengths remain unchanged.

## Repeated hats and other transitions

Use the [v53 definition](hat-rebound.md#repeated-strokes) for hats and the
same four scores. Large common elbow jumps fell from 93 to 16. Between
successive open or closed hats on one hand, the count fell from 38 to two.
Both are in Andromeda, at 4.016 and 55.316 s. The largest remaining elbow
jump is 8.969 mm on the left at 60.536 s in Tunnel. The single wrist jump
remains on the left in Andromeda at 103.149 s.

Rechecking the old 93 elbow positions at finer resolution still finds
40 steps over 0.05 mm there, including smaller steps below the 3 mm
screening threshold. At 56.315 s the old 9.768 mm jump leaves 0.305 mm.
At 98.234 s it falls below 0.001 mm. The fast continuous step at
98.250 s still merits review. The right hand has just moved from the
low tom to a paired open hat and snare attack.

Across 25,326 repeated hat samples the count of common elbow turns over
20 mm fell from 140 to 139. Jungle Pocket stayed at two. The wrist
counts stayed at 80 and 30 respectively. Removing short position jumps
had little effect on most turns at normal playback rates.

## Shared rig and garment checks

An initial version moved the left tip closer to the other tip on the
way to the rimshot at 70.041980 s. Tamamo Cross Festival exceeded 60°
of wrist bend for three frames. The [shared wrist fit](../../src/rig-wrist.ts)
uses the space between the shafts on far reaches when both hands have
time before and after contact. In the 69.78–70.15 s window at 3,840 Hz,
that wrist's maximum fell from 63.613° to 59.560° on the same v54 engine.
Its peak step stayed at 0.927 mm and the elbow step rose from 0.424
to 0.484 mm. With only this fit change, 103 of 209,286 regular poses
changed. All 15,534 poses sampled at non-beater contacts matched exactly.

Across nine shared rigs at 120 Hz the maximum wrist bend stayed at
59.185° between v53 and v54. Wrist turns over 20 mm fell from 620 to 439
and elbow turns from 272 to 251. Peak wrist speed fell from 7.023 to
6.977 m/s. Peak elbow speed rose from 6.177 to 6.499 m/s. Hand turns
over 15° rose from 376 to 377. At 181.450 s the left wrist turn stayed
at 17.834 mm on Jungle Pocket but increased by 4.237 mm on Tamamo Cross
Festival. The right wrist turn near 69.940 s on Jungle Pocket fell
from 45.229 to 29.330 mm.

The [v53 sleeve test](hat-rebound.md#shared-fit-and-sleeves) found
11,741 negative sleeve estimates in 418,572 arm samples, down from
11,873. None occurred at the 11,763 hand strikes. Actual right sleeve
triangles remained clear in all 279 poses per window around 86.918 and
181.450 s. At 70.041980 s the right side was clear in all 279 poses.
On the left, Agnes Tachyon still had 40 intersecting triangle pairs
in one pose at 70.033333 s, also present in v53. At impact the minimum
gap on that sleeve was 7.459 mm. These checks cover selected surfaces
and intervals. They do not establish clearance for every outfit or
replace a full visual review.

The common rig and all nine shared rigs retained all 153 central and
four edge rimshots. The 15,534 contact markers stayed within 0.000696 mm
and bone position errors below 0.000239 mm. The 115 close stick pairs
at 120 Hz had at least 2.361 mm of mesh clearance.

## Preparation and verification

The engine reuses the torso gap calculation for proximity and penetration
on the 240 Hz grid. It uses a conservative lower bound to skip distances
that cannot affect either test. Technique and snare hoop checks evaluate
the two hands with the same rounding and previous strokes as full playback.
Grip transfers stop early when the minimum torso gap and peak elbow lift
can no longer improve the current best score. Repeated grips retain their
separate palm preference score.

Andromeda, Tunnel, the human 5/8 take and Transparent Girl 1 retained
the same 5,016 hit times, limbs, targets and physical hand segments.
Of 6,317 contact events, one changed. The right open hat at 176.134955 s
uses the shoulder of the stick instead of the tip. Posture warnings
stayed at 56, 145 and 104 in the first three scores. The demo fell
from 660 to 649 affected samples, with 525 arm and 217 palm violations
that can overlap.

Forward and reverse evaluation matched for 77,095 common and 263,127
shared frames. At 3,840 Hz all 2,466,941 WASM samples and 3,778,972
samples on four native profiles and four scores passed stick pair,
equipment and torso core checks at the existing 0.001 mm tolerance.
The [MIDI runner](../../scripts/drummer-midi.mjs) preserved assignments
on three independent songs and nine human takes. All 5,495 hits were
assigned. With 2,919 CC4 events and 83,130 samples, no physical gap
checks failed. Five inputs still have posture blockers.

Rust formatting, Clippy with warnings denied, 464 release tests, the
WASM rebuild, 501 web tests, type checking and production bundling
passed. The production WASM matched the measured hash. With both three
and five workers per grip under Node 24.15.0 the 5/8 plan matched serial bytes
for 1,641 hits and 1,012 physical hand segments. Its SHA-256 was
`757b0c5088bdd50229c28d356c317ffaa76c6663cdac8d14872b3c0e7445eb27`.

## Browser selection to Play

Repeat the [v53 protocol](hat-rebound.md#browser-selection-to-play) on
the same M4 Pro using fresh headless Chromium profiles on Vite. The
browser reports 12 logical processors and 16 GB memory. It uses four
workers per grip. Load Jungle Pocket in shared mode and the local mix
at +1.375 s first. Start timing at demo selection and stop when both
Play and Save are enabled. The measurements exclude asset loading.

The previous idle protocol required four consecutive 1.25 s intervals
above 80% CPU idle. The preliminary trial timed out before starting
under that condition. For the comparison below, wait for four intervals
above 55% before each selection. Run v54, v53, v53, v54, v54, v53
in that order, with the same current browser code and the matching
WASM served locally. The two generated JavaScript wrappers were identical.
Do not compare these times directly with the earlier idle mean of 24.940 s.

| Engine | First selection, s | Mean, s | Mean to worker reply, s | Mean after reply, s |
| --- | --- | ---: | ---: | ---: |
| v53 | 25.344, 25.473, 25.010 | 25.276 | 21.899 | 3.376 |
| v54 | 25.325, 25.260, 25.125 | 25.237 | 21.845 | 3.391 |

The 0.039 s difference is smaller than the run-to-run variation.
All three four-worker v54 trials exceeded 25 s. Repeating the selection took
0.143–0.155 s with no second planning request. Each run reached the
203.866 s audio ending after seeking to 203.4 s. Each browser result
matched the corresponding serial planner byte for byte. With 1,720 hits
and 1,496 physical hand segments the v54 demo SHA-256 was
`f0f112ab6e6b4955761d836eb654a9aa861ba62071524d95f96b282c2a8f58fb`.

### Five workers per grip

Two exploratory trials took 24.483 and 24.337 s. The
[scheduler](../../src/equipment-slices.ts) now uses this split only
with at least 12 logical processors and 16 GB reported memory.
Both grips together can use ten equipment workers. The same workers
compute hand curves. This leaves two processors available on the test
system and adds two independent WASM memories. The hit range, smaller
device budgets and serial fallback stay unchanged.

After this scheduler change, all four WASM scores produced identical
serial plans, contact events and sampled joint positions to the earlier
v54 build. The dense WASM checks, forward and reverse seeks, independent
MIDI assignments and automated test suites passed again. The native
matrix and garment checks above were run before the scheduler change.

The final browser trials took **24.254, 24.874 and 24.748 s**, averaging
24.625 s. The worker reply took 21.216 s on average. The remaining
3.409 s included main-thread restoration and UI readiness. Re-selecting
the demo took 0.145–0.151 s. Each run started ten equipment workers,
matched the serial bytes and reached the audio ending.

The 25 s target held on these three runs. There was only 0.126 s of
margin in the slowest. These runs followed the four-worker comparison
and started with 66–83% CPU idle. Background load varied. The observed
0.65 s difference from v53 cannot be attributed entirely to the worker
count. The low twenties remain a goal. Profile the work after the worker
reply before considering further concurrency or increasing memory use.
