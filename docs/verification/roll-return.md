# Wrist release and sleeve clearance on the 5/8 take

Local checks on 2026-12-17 for [#18](https://github.com/postmelee/drum-vrm/issues/18)
and [#23](https://github.com/postmelee/drum-vrm/issues/23) compared
[v56](roll-fit.md) at `050c984` with `phrase-beam-8-beat-horizon-24-posture-v57`.
The [drummer 5 merengue performance](../research/drummer-midi.md) supplies
MIDI timing and dynamics. All reported limb motion is generated.

## Why the return snapped

At 166.70 s the right wrist returns from a low tom while the other hand
finishes on the snare. The shoulder-to-tip distance passes through the range
where a folded wrist gets extra relief. Releasing that turn too quickly
also rotates the elbow because the whole arm settles about the shoulder-to-tip
line. When the source shafts are far apart, the [shared fit](../../specs/architecture/rig-contract.md)
now spreads the release over more tip travel. A trial driven by bend alone
increased the largest wrist step near 119.45 s from 0.336 to 0.665 mm at
3,840 Hz. Using shaft spacing restored 0.336 mm there.

The 120 Hz common pose buffer on this take was byte-identical. The following
maxima use both arms on Tamamo Cross Festival at 166.450–166.950 s.
The second difference is the length of the change in displacement from one
step to the next. It serves as an acceleration indicator at fixed sample rate.

| 120 Hz return | v56 | v57 |
| --- | ---: | ---: |
| Wrist speed | 4.492 m/s | 2.930 m/s |
| Wrist second difference | 24.256 mm | 17.344 mm |
| Grip rotation per step | 16.49° | 8.44° |
| Elbow second difference | 25.283 mm | 25.335 mm |

At 3,840 Hz in the half-second window centred at 166.70 s the peak wrist step
fell from 1.194 to 0.943 mm and the elbow step rose from 0.693 to 0.695 mm.
Peak wrist bend was 59.532°. No bend exceeded 60° in this or the six other
windows centred at 10.80, 32.15, 33.20, 50.73, 119.45 and 165.52 s. Their
peak bends and wrist and elbow steps matched v56 in all six.

## Across nine shared profiles

Counts below sum both arms at 120 Hz, starting with Jungle Pocket in shared
mode. The common pose buffers for Andromeda and Tunnel matched v56. The demo
also includes changes to common motion in v57.

| Score | Elbow second differences over 20 mm | Wrist second differences over 20 mm | Wrist bend over 60° |
| --- | ---: | ---: | ---: |
| Drummer 5, 5/8 | 269 → 190 | 255 → 263 | 0 → 0 |
| Transparent Girl 1 | 239 → 229 | 439 → 446 | 0 → 0 |
| Andromeda | 107 → 107 | 551 → 551 | 1 → 1 |
| Tunnel | 497 → 497 | 677 → 677 | 16 → 16 |

All 20,120 samples per profile on the take matched in reverse. Across profiles,
peak wrist speed fell from 4.492 to 3.683 m/s and grip rotations above 15° per
step fell from 92 to 89. Elbows above shoulder height fell from 2,089 to 1,930
samples. Peak elevation from vertical down rose from 104.98° to 104.99°.
The increased wrist counts and the existing bends on the public scores remain
open. The extra turn has no playback history or model-specific parameters.

Matching the same profile, arm and 120 Hz sample identified 19 new wrist
threshold crossings and 11 resolved ones on the take. The largest new
one was the right wrist at 59.925 s on Agnes Tachyon (18.544 → 27.529 mm).
On the demo seven new crossings appeared, with the largest at 64.508 s
on the right wrist of Tamamo Cross Festival (16.150 → 30.288 mm).
Use both as regression cases when adjusting how the turn releases.

## Sleeve intersections and contact

When the hands share a low target, the tips can be close together while the
shafts diverge. A low wrist may still brush the side of a broad jacket.
The new turn checks the wrist after the usual crossing correction and uses
the opposite stroke to time a small outward rotation around the moving tip.
This leaves the striking hand's own contact window intact.

The [skinned triangle test](hat-rebound.md#shared-fit-and-sleeves) samples
both sides separately within 125 ms of each centre. Counts indicate poses
with at least one forearm triangle intersecting the torso on that side.

| Centre | Poses across nine profiles | Left v56 → v57 | Right v56 → v57 |
| --- | ---: | ---: | ---: |
| 10.80 s | 279 | 6 → 2 | 47 → 0 |
| 33.20 s | 270 | 0 → 0 | 0 → 0 |
| 50.73 s | 270 | 0 → 0 | 5 → 1 |
| 119.45 s | 279 | 0 → 0 | 0 → 0 |
| 166.70 s | 279 | 0 → 0 | 11 → 6 |

The remaining intersections were on Agnes Tachyon. The three demo windows
at 70.041980, 86.918364 and 181.450000 s retained zero across 279 poses each.
These samples exclude mixed seams, cloth dynamics and the rest of the song.
Negative geometric clearance estimates over the whole take fell from 43,637
to 21,637. Eleven hand strikes retained negative estimates. These estimates
are separate from triangle intersections.

At response strength 0.65 all 14,769 markers on the take stayed within
0.000304 mm and all 15,534 demo markers within 0.000696 mm. Eight demo profiles
reused the preceding local check after verifying identical event buffers and
identical poses in all three triangle windows. The reference and all nine
profiles retained one central rimshot on the take and 153 central plus four
edge rimshots on the demo. The FBX loader still trims skinning weights beyond
the four supported influences.

## Reproducibility

The shared fit tests passed (107 tests in nine files). The local WASM used
for fit checks had SHA-256 `4df98269fd746f8475afbdaa72814b89a872c4da189655d04dad9bafd05be9a5`.
The optimized build `65b2565d339d0dfd41b4cf997227c353a4596d16fdbf999647ab7491bd117103`
produced the same prepared JSON files. Their SHA-256 values were

- Drummer 5, 5/8 `544353a7ee9ba67e1fcc5568df0744090a4fcd7d80d4160f30cba221b67d5edb`
- Transparent Girl 1 `18deb70362a6478e44f90ea9fca9d04d51dddbdf2b38552eceb2dd6dc886a0bb`
- Andromeda `b4194fa1ac544106eae98eaea6cee51f6737452d0fcc93fd1cc6648026fb886a`
- Tunnel `6a3fe191729d7c4173734a83d50f0dcd0245b242a0fbc142fc6f25ada4470576`
