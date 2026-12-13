# Full performance and arm transitions, v33

Local engine `01dabd3` with shared adapter `8351938`, 2026-12-13 KST.
These first measurements isolate the arm changes. See the
[left-crash follow-up](#left-crash-follow-up) for the selected layout and
final playback checks.
The [v32 reference](full-performance-v32.md) and this comparison used the
[recorded arrangement](../../public/demos/transparent-girl-1-provenance.json),
the same default layout and private stereo mix. Source timing, 1,720 hits,
contact targets and the two crashes and kick at the ending were preserved.
The [dense replay report](clearance-recovery.md#v33-follow-up) covers the
four scores and four physical profiles separately from shared rendering.

## Between strokes

At 84.293 s the right elbow moved 173.8 mm in about 0.52 ms while the
wrist moved less than 1 mm. Equivalent flexion choices on opposite sides
of the angular wrap selected opposite swivel limits. The new transition
returns toward the starting elbow plane at the tie, without playback history.
Re-evaluating the first 193 seconds at 960 Hz with v32 base tracks and
recomputed grip corrections reduced right elbow speed P99 from 5.161 to
3.595 m/s and samples over 20 m/s from 102 to 6. A wider 0.18 rad blend
raised posture flags from 870 to 916. The selected 0.12 rad blend gave
865 in this isolated test.

The [shared adapter](../../src/rig-shared.ts) also reserves elbow bend
for a lateral return near shoulder depth. In a fixed-motion trial the
unconditional adjustment increased post-count-in shaft separations under
12 mm from 135 to 150 samples. Fading the adjustment as the tips approach
kept this count at 135.

The complete comparison sampled both arms at 120 Hz over 23,254 times per
rig including pre-roll and tail. Each count below is an arm sample, so a
single movement can contribute several. Second differences use the norm
of the change between consecutive frame displacements.

| Measure, v32 → v33 | Preferred shared rig | All nine shared rigs |
| --- | ---: | ---: |
| Elbow over 4.8 m/s with wrist below 1.8 m/s | 101 → 0 | 883 → 1 |
| Elbow second difference over 20 mm | 1,325 → 293 | 11,135 → 2,289 |
| Wrist second difference over 20 mm | 237 → 248 | 2,063 → 2,069 |
| Tool rotation over 15° per step | 176 → 88 | 1,029 → 643 |
| Wrist swing over 60° | 38 → 19 | 377 → 184 |
| Maximum wrist swing | 74.32° → 64.50° | 82.54° → 73.02° |
| Elbow angle over 165° | 0 → 1 | 51 → 54 |

Forward and reverse numerical evaluation matched. Browser checks of
5,060 selected poses and 2,374 reverse samples found no order-dependent
bone changes. All 15,534 scheduled tip, shaft and sole contacts passed
the 1 mm test. Maximum marker error was below 0.00062 mm. A different
rig still missed the reference tip by 32.18 mm during a rebound at
76.292 s between contacts. These checks cannot certify skin clearance.

The right wrist on the preferred rig traveled 914 mm from 87.200 to
87.300 s despite endpoints only 51 mm apart. The reference wrist traveled
935 mm between endpoints 56 mm apart. Inspect the underlying physical
hand path between the 86.918 and 87.742 s hat strikes. Faster elbow
recovery alone leaves this detour in place.

## Preparation and playback

In paired fresh native processes on macOS arm64, applying only the static
query and clearance optimizations to v32 reduced construction from 146.18
to 134.88 s and user CPU from 137.20 to 125.88 s. Both used optimization
level 3 and 16 code generation units. All ten paired prepared buffers
matched byte for byte, including the 5,460,024-byte full song.

| Full candidates, seconds | v32 | v33 |
| --- | ---: | ---: |
| Node WASM construction and serialization, concurrent pair | 188.83 | 187.92 |
| Node WASM installation from prepared data | 6.01 | 8.55 |
| Production Chromium, first load after model and mix | 189.93 | 189.32 |
| Production Chromium, repeated selection | 0.72 | 2.52 |

Each value is a single observation under varying concurrent load. The
browser results show little change in first-use latency. Repeat selection
issued no second plan request. Chromium 156 looped 19.6–20.4 s, reached
203.867 s, reopened the saved project and switched characters in shared
mode with no extra planning. The browser and Node plans matched on all hits,
contact events, kit, hi-hat motion, MIDI hash, planner version and duration.

## Decoded review

The private full performance decoded to 6,116 H.264 frames at 1920 × 1080,
30 fps, with stereo 48 kHz AAC and the original ending. The mix begins at
sample 90,000 after the 0.5 s lead-in and 1.375 s offset. Nine comparison
windows through 200.8 s peaked at zero lag on both channels. Five decoded
views were inspected. The final subdivision budget change reproduced
identical pose hashes at all 6,116 video times and 744,100 reference times.

A separate silent 16 s comparison used the same rig and camera on both
sides, evaluating each version at 240 Hz and displaying 30 fps. It covered
84.293, 141.307, 153.225 and 87.240 s. All 480 frames decoded. The last
window deliberately shows the remaining detour. Private assets, recordings
and comparison files remain local.

## Left-crash follow-up

The following checks cover the anchor change in `46e43e9` and the
neighboring contact recovery in `9ddfca7`.

The right stick was 92–102 mm above the left at the previous backbeat,
measured at the intersection of their horizontal projections on the
preferred shared rig. Its tip was 298 mm from the crash versus 484 mm
for the left. Both hands passed the reach checks on the original kit.
Only the left passed the ordinary torso check at all three approach heights
in neutral facing. This took precedence over the existing groove role.

Forcing the right hand caused torso penetration. A bounded torso turn
cleared the local passage with the conservative grip but failed at other
crashes in the full score. Twelve nearby anchor placements were compared
with the same score and measured equipment. The selected
[default](../../shared/default-kit.json) brings the crash 60 mm inward,
30 mm toward the player and 10 mm higher. It keeps the same diameter,
tilt, articulation and stand model. No changes to timing, body dimensions,
manual hand choices or saved layouts are needed. The regression uses
an independently written phrase with both open and closed hats, a fill
and an explicit override. It failed at the groove crash on the old layout.

| MIDI seconds | Film seconds | Before | After | Lead-in |
| ---: | ---: | --- | --- | --- |
| 20.926 | 21.426 | Left | Left | Right floor tom 81 ms earlier |
| 23.520 | 24.020 | Left | Right | Open hat |
| 26.115 | 26.615 | Left | Right | Snare and open hat |
| 28.709 | 29.209 | Left | Right | Open hat |

The full score retained all 1,720 hit identities, timestamps, velocities,
articulations, kit piece IDs and hi-hat movement. Eighteen crash assignments
moved to the right. At 92.988039 s the simultaneous snare moved to the left.
The opening and closing dual crashes retain outward ownership. The new
layout also moves the first Studio Groove crash to the right.

To check which stick was on top, project each grip-to-tip segment onto
the horizontal plane. At each intersection, compare the two interpolated
heights. Over one beat on either side of each groove crash, sampled at
120 Hz on the preferred rig, the right stick was below the left at 113
of 165 intersections on the original v33 layout. It stayed above the left
at all 235 intersections on the selected layout, with at least 68.5 mm
of vertical separation. These are projected crossings, not collisions.

On the preferred rig at 120 Hz, summing 300 ms on either side of the
three groove crashes gives 3.379 → 0.379 m of left wrist travel and
1.741 → 2.240 m of right wrist travel. Peak wrist speed in those windows
fell from 5.49 to 3.10 m/s. At 87.200–87.300 s the earlier 914 mm right
wrist detour became 204 mm of travel between endpoints 202 mm apart.
At 960 Hz a left wrist speed spike remains near 107.415 s on the reference
rig. On the preferred rig the single remaining fast elbow sample with a
slow wrist occurred at 64.000 s. A separate layout exposed a rebound offset entering the snare just
before 191.496 s. Test that interpolation on customized layouts.

| Full score, v32 → final v33, 120 Hz | Preferred shared rig | Nine shared rigs |
| --- | ---: | ---: |
| Elbow over 4.8 m/s with wrist below 1.8 m/s | 101 → 1 | 883 → 7 |
| Elbow second difference over 20 mm | 1,325 → 252 | 11,135 → 1,884 |
| Wrist second difference over 20 mm | 237 → 166 | 2,063 → 1,386 |
| Wrist swing over 60° | 38 → 13 | 377 → 117 |
| Peak wrist swing | 74.32° → 67.18° | 82.54° → 73.87° |

Browser review covered 5,771 selected poses and 2,389 reverse samples.
All 15,534 planned contacts stayed within 1 mm, with maximum error below
0.00062 mm. Peak off-contact tip deviation on one rig was 14.83 mm.
The smaller spike count does not imply uniform improvement in every pose.

### Final replay and media

On the new layout, Interpretation initially had 21 equipment and 12
torso failures at 3,840 Hz. Clipping the search at the count-in boundary
allowed the return after the first crash chord to recover. Trying a
36 ms ramp first for adjacent torso overlaps cleared the remaining sample
at 7.918229 s. All four native scores then passed stick pair, equipment
and ordinary torso clearance at 960 and 3,840 Hz. At 3,840 Hz this covered
944,743 samples including 744,100 in the full performance. The reference
WASM full song also passed. Its minimum torso clearance was −0.501 µm,
within the 1 µm tolerance. The WASM posture flags decreased from 858
to 713 and advisory equipment overlaps from 109 to 31. Three advisory
body overlaps at impact remain. Clothing and skin clearance are unverified.

The four native preparations retained 4,200 source events, 2,048 hits
and 2,519 contact records with 31,682 repeatable forward and reverse poses.
The other 12 cases reused their fitted layouts. Replaying all 16 sets of
numeric tracks with the final recovery rules changed the corrections in
four cases. The [fitted counts and worst depths](clearance-recovery.md#v33-follow-up)
at 960 Hz were unchanged. A Seed-san equipment sample at 92.988542 s
became 0.011 mm deeper. Fitted stick crossings remain on B and Twist.

For the same numeric kit the rebuilt default reproduced the prepared
bytes. The last recovery change preserved all 744,100 reference poses,
6,116 concert poses and 480 comparison poses by SHA-256. A fresh scene
measurement changed 50 crash targets by at most 2.49 × 10⁻¹⁶ m, with
identical hit metadata and hand choices. This changed 14 rebound choices
and the equipment advisory count from 29 to 31. Use the exact measured
input when comparing solutions. The app worker's actual plan passed the
same 3,840 Hz sweep and supplied the final recordings.

With the updated kit, two fresh Chromium 156 development sessions took
150.66 and 141.76 s from demo selection to readiness with model and mix
loaded. The second session repeated selection in 0.69 s, looped
19.6–20.4 s, played through the ending, saved, reopened and switched
characters and back with a single plan request. The cold observations
include varying background workloads. They do not establish a fixed gain
or a production startup time. The final build passed 361 Rust tests,
Clippy, 389 browser-side unit tests, type checking and the web build.

The final full performance decoded at 1080p30 through 203.867 s with identical decoded
stereo audio to the synchronized review above. Six decoded views included
the last frame. The silent 16 s comparison uses matching camera views at
one quarter speed, with the original on the left. All four decoded impact
views showed the intended hands. The videos remain private.
