# Shared performer fit and sleeve clearance in v55

Local measurements on 2026-12-17 for [#18](https://github.com/postmelee/drum-vrm/issues/18)
and [#23](https://github.com/postmelee/drum-vrm/issues/23). Compare the
[v54 baseline](wrist-lift.md) at `1d86abb` with planner
`phrase-beam-8-beat-horizon-24-posture-v55`. The tested WASM SHA-256 was
`999b48b50ed5b22ff92f1cb0f427b80e48929a6b8c83fc766f12518ea718cab4`.
The prepared Transparent Girl 1 JSON had SHA-256
`1d9215b85b0b9b8fe42ab36c1d93d66af16e7f9fca6289991e0c2b50e22fbee8`.
These results describe the local candidate only.

## Cuffs and wrists

On a low snare or tom approach, the [shared grip](../../src/rig-shared.ts)
starts opening earlier when the measured forearm radius exceeds the upper arm
radius. The [wrist turn](../../src/rig-wrist.ts) also starts earlier on long
reaches and releases the extra rotation sooner as the shafts converge.
Neither rule uses a song, timestamp or model name.

We replayed nine shared profiles in both directions at 120 Hz, starting with
Jungle Pocket. The 23,254 attached arm and body poses per profile matched on
reverse playback. With gestures enabled, we checked the visible skinned triangles
of both forearms against the torso using the [65% weight rule](hat-rebound.md#shared-fit-and-sleeves).
For each center, sampled 31 poses per profile within ±125 ms, including the
exact strike where applicable.

| Demo center | Poses with intersections in v55 | Minimum left gap | Minimum right gap |
| --- | ---: | ---: | ---: |
| 70.041980 s | 0 of 279 | 4.257 mm | 10.878 mm |
| 86.918364 s | 0 of 279 | 65.237 mm | 1.347 mm |
| 181.450000 s | 0 of 279 | 18.055 mm | 3.592 mm |

At 70.033333 s the left cuff on Agnes Tachyon went from 40 intersecting
triangle pairs to zero. At impact the gap grew from 7.459 to 12.914 mm.
Repeating the same window at 960 Hz with the exact strike added gave three
intersecting poses out of 241 in v54 and zero in v55, with a 4.224 mm minimum.
These samples exclude mixed seams and cloth dynamics. Over the whole song,
11,741 of 418,572 arm samples still had negative geometric estimates, unchanged
from v54. None occurred at the 11,763 hand strikes. An estimate alone cannot
establish whether the skinned surfaces intersect.

## Motion across four scores

A turn is the magnitude of the difference between successive displacement
vectors at 120 Hz. Counts below sum both hands across all nine profiles.
See the [MIDI sources](../research/drummer-midi.md) for the independent scores
and the drummer's 5/8 merengue take.

| Score | Elbow turns over 20 mm, v54 → v55 | Wrist turns over 20 mm | Wrist bend over 60° |
| --- | ---: | ---: | ---: |
| Transparent Girl 1 | 251 → 248 | 439 → 439 | 0 → 0 |
| Andromeda | 108 → 108 | 550 → 550 | 1 → 1 |
| Tunnel | 498 → 496 | 678 → 677 | 16 → 16 |
| Drummer 5, 5/8 | 273 → 270 | 259 → 255 | 1,102 → 1,089 |

With just the new shared fit on the v54 demo, 250 elbow turns exceeded
20 mm. Updating the common plan changed 20 regular poses per profile between
56.450 and 56.608 s, bringing the count to 248. The three independent scores
had identical common 120 Hz pose buffers across planner versions.

Within ±250 ms of 181.450 s, the Tamamo Cross Festival left wrist peak turn
fell from 19.603 to 18.239 mm. The Agnes Tachyon left elbow peak increased
from 18.704 to 19.491 mm in the same window. At 3,840 Hz from 69.78 to
70.15 s, the Tamamo left wrist bend peak fell from 59.560° to 59.082° and
the largest left elbow step from 0.484 to 0.437 mm. Peak wrist bend across
all nine demo profiles at 120 Hz remained 59.185°. On the 5/8 take Tamamo
still reached 79.84° and exceeded 60° in 442 arm samples.

## Contact and gaze

With hit response strength 0.65, all 15,534 attached non-beater markers
stayed within 0.000696 mm of the expected contact. Compared with the v54
engine using the new shared fit and gestures disabled, the largest marker
displacement was 0.000116 mm at 56.599792 s. Arm bone position errors
stayed below 0.000239 mm. The common rig and nine shared profiles retained
153 of 153 central and four of four edge rimshots each. At 120 Hz after
time zero, stick centerlines came within 16 mm in 120 shared samples. The
minimum distance between the corresponding meshes was 2.361 mm.

For Jungle Pocket, Jungle Pocket Casual and Agnes Tachyon Casual, we measured
each raw eye bone's world rotation relative to neutral. Applying the rotation
to forward +Z at a requested pitch of +6° gave a Y component of +0.0116353
before [correcting the VRM 0.0 facing basis](../../src/rig-vrm.ts) and
−0.0116353 afterwards. A yaw of +6° kept X at +0.0116353. Both eyes returned
to neutral. The [rig tests](../../tests/rig-vrm.test.ts) also cover paired
blink controls, avoiding a wink when only one eye has a control, and restoring
neutral when gestures are disabled.
