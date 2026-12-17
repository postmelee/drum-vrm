# Wrist bend between strokes on the 5/8 take

Local checks on 2026-12-17 compared [v55](performer-fit.md) at `b830dd8`
with `phrase-beam-8-beat-horizon-24-posture-v56` for [#18](https://github.com/postmelee/drum-vrm/issues/18)
and [#23](https://github.com/postmelee/drum-vrm/issues/23). SHA-256 values for the final local build and prepared JSON files follow.

- WASM `7e559f5e2568f7a68e8b4b9d4f7430ba146bf94cc1bbd672057fb4f3a323fc5b`
- Drummer 5, 5/8 `81411b81eef911f7e9be31bbb0e8eb907a1a06fd7fe98ceefe062aa045411f85`
- Andromeda `4e71ba153d3d57581e5bb00acfc46e371aa522a1cc21c7cf25d44832741db5e9`
- Tunnel `135176aef7024be72aac4d108193811ab8b09290564bee41dc24d12c23567f33`
- Transparent Girl 1 `f79634d017aca0556d228314a9907e31584ca056d6beee0713413804e71c99f1`

## What caused the bend

The [drummer 5 merengue take](../research/drummer-midi.md) supplies performed
MIDI timing and dynamics. The engine generates the poses. In v55 all 1,089
arm samples over 60° occurred between that hand's strikes. The nearest strike
on the same hand was a snare side stick in 1,078 samples and a low tom in 11.
At 119.458 s on Tamamo Cross Festival a folded left arm constrained even the
best forearm direction to a 79.84° bend. Moving only the elbow could not fix it.

The [shared fit](../../src/rig-wrist.ts) lets the low hand rotate around its
fixed tip while the other hand plays, provided the shafts diverge. It eases
out before the hand's own hit. The elbow then comes down by rotating the arm
and stick around the shoulder-to-tip line, preserving the new wrist angle.
The [fit contract](../../specs/architecture/rig-contract.md) uses the measured
arm and grip geometry without a song, time or model lookup.

## Across four scores

We checked both arms on nine shared profiles starting with Jungle Pocket.
A turn measures the difference between successive displacement vectors at 120 Hz.
We reused the three independent scores' fit results after matching the final build's prepared plans, strike records and 120 Hz pose buffers byte for byte.

| Score | Elbow turns over 20 mm, v55 → v56 | Wrist turns over 20 mm | Wrist bend over 60° |
| --- | ---: | ---: | ---: |
| Drummer 5, 5/8 | 270 → 269 | 255 → 255 | 1,089 → 0 |
| Transparent Girl 1 | 248 → 239 | 439 → 439 | 0 → 0 |
| Andromeda | 108 → 107 | 550 → 551 | 1 → 1 |
| Tunnel | 496 → 497 | 677 → 677 | 16 → 16 |

The common 120 Hz buffers on Andromeda and the 5/8 take were identical
between versions. Tunnel changed seven poses at 60.550–60.600 s. Across
nine profiles at 60.525–60.625 s peak elbow turn fell from 22.16 to 21.54 mm
and peak wrist turn rose from 17.62 to 18.06 mm.

All 20,120 poses per profile on the 5/8 take matched on reverse evaluation.
Peak wrist bend across the 362,160 arm samples fell from 79.844° to 59.533°.
Elbows above shoulder height fell from 2,129 to 2,089 samples. Peak upper
arm elevation from vertical down fell from 106.60° to 104.98°. On Transparent
Girl 1 peak wrist bend fell from 59.185° to 59.089°. At 98.125–98.333 s elbow turns over 20 mm fell from nine to one and wrist turns stayed at ten.
In that window peak elbow turn fell from 24.23 to 20.78 mm and peak wrist turn from 26.25 to 22.86 mm.

We also sampled both Tamamo wrists at 3,840 Hz over half-second windows on
the 5/8 take. The table gives the larger bend across the two hands.

| Window center | Peak in v55 | Peak in v56 |
| --- | ---: | ---: |
| 10.80 s | 77.009° | 57.105° |
| 32.15 s | 66.531° | 56.406° |
| 33.20 s | 47.481° | 44.936° |
| 50.73 s | 78.139° | 53.199° |
| 119.45 s | 79.850° | 58.940° |
| 165.52 s | 66.609° | 56.156° |
| 166.70 s | 67.549° | 59.533° |

The last return needs further work. Across all profiles at 120 Hz peak wrist
speed rose from 4.350 to 4.492 m/s and grip rotations over 15° per step rose
from 91 to 92. The extra rotation was 16.49° on Tamamo's right hand at
166.700 s. In that dense window the largest wrist step grew from 0.838 to
1.194 mm while the largest elbow step fell from 0.771 to 0.693 mm.

## Contact and sleeves

All 1,641 times, instruments and limb assignments on the 5/8 take matched.
At response strength 0.65 all 14,769 attached contact markers stayed within
0.000304 mm of their targets. All 15,534 on Transparent Girl 1 stayed within
0.000696 mm. The reference and every attached model retained one central
rimshot on the take and 153 central plus four edge rimshots on the demo.

We checked [skinned forearms against the torso](hat-rebound.md#shared-fit-and-sleeves)
with gestures enabled at 120 Hz within ±125 ms. The first low return
correction added one left sleeve intersection at 10.80 s on Agnes Tachyon.
Reducing the turn for close tips with moderate bend restored the v55 counts
below. Each cell counts poses with intersecting triangles on that side.

| 5/8 center | Poses checked | Left, both versions | Right, both versions |
| --- | ---: | ---: | ---: |
| 10.80 s | 279 | 6 | 47 |
| 33.20 s | 270 | 0 | 0 |
| 50.73 s | 270 | 0 | 5 |
| 119.45 s | 279 | 0 | 0 |
| 166.70 s | 279 | 0 | 11 |

Over the whole take negative geometric clearance estimates fell from 43,706
to 43,637. Eleven of 9,333 hand strikes still had a negative estimate.
These estimates alone cannot establish mesh contact. The demo checks around
70.041980, 86.918364 and 181.450000 s each retained zero intersections across
279 poses. This test excludes mixed seams, cloth dynamics and times outside
the selected windows.
