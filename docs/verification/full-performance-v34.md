# Arm motion, fitted clearance and preparation in v34

Local check on 2026-12-14, macOS arm64. The baseline was `cf6097b`
with the [v33 kit](full-performance-v33.md#left-crash-follow-up).
The [reviewed song](../../public/demos/transparent-girl-1-provenance.json)
and private mix were unchanged. Keep the [engine](../../specs/architecture/engine-contract.md)
and [rig](../../specs/architecture/rig-contract.md) checks separate.

## Two transitions

At the high-tom exit the wrist-flex solutions exchanged sides at ±π.
The projected lever was small enough that a modest change of direction
produced a fast elbow rotation. Widening the blend for every arm raised
the reference posture count from 713 to 719. Scaling the width by the
projected lever kept 713. The left hand changing from snare to crash
inherited a different surface normal at the midpoint, coincident with
a right-hand snare stroke. Blending the normals over half the flight
introduced an upper-arm penetration near 174.398 s. Blending over the
middle fifth kept the physical checks clear. Neither solution reads the
song identity, a particular timestamp or a character name.

Peak speeds below use adjacent samples in the actual browser plan, in m/s.
The right elbow window is 64.000 ± 0.019 s and the left wrist window is
107.414275 ± 0.030 s. A discontinuity produces a larger apparent velocity
as the sampling interval shrinks.

| Reference measurement | 120 Hz | 960 Hz | 3,840 Hz |
| --- | ---: | ---: | ---: |
| Right elbow, v33 → v34 | 7.52 → 2.15 | 21.58 → 4.27 | 26.08 → 4.36 |
| Left wrist, v33 → v34 | 5.86 → 2.28 | 41.32 → 2.43 | 162.93 → 2.45 |

The separately prepared native Rust plan at 960 Hz gave 24.02 → 4.17 m/s
for the elbow. Keep the input and runtime fixed when comparing versions.
At 120 Hz on Jungle Pocket, elbow speed at 64.000 s fell from 5.22 to
1.41 m/s and its second difference from 44.91 to 4.32 mm. Within 100 ms
of 107.415 s, peak left wrist speed fell from 5.69 to 2.09 m/s and peak
second difference from 41.90 to 8.87 mm.

## Layout and shared movement

A controlled sweep moved the closed, open and pedal positions together
along +Z, keeping the other v33 inputs fixed. The first two columns
measure the preferred shared rig on 443 open-hat hits. Negative values
mean overlap with the estimated torso including clothing. The wrist
measurement uses the lower-arm radius at the wrist. The last column
counts second differences over 20 mm across nine shared rigs at 120 Hz.

| Forward shift | Mean arm gap, mm | Mean wrist gap, mm | Reference core violations in planner | Wrist count |
| --- | ---: | ---: | ---: | ---: |
| 0 mm | −92.1 | −67.4 | 0 | 1,386 |
| 20 mm | −94.3 | −61.5 | 0 | 1,578 |
| 40 mm | −86.2 | −46.7 | 63 | 2,749 |
| 60 mm | −25.7 | +6.5 | 68 | 3,376 |

At +60 mm the reference also gained a stick crossing. Retain the kit,
the 130 mm hat-to-snare rise and the existing pedal assembly. In shared
mode, use the measured body to adjust the crossing wrist and elbow around
the planned tip. This works without a per-character song search.

| Preferred rig, mean arm gap at contact | Hits | v33, mm | v34, mm |
| --- | ---: | ---: | ---: |
| Open hi-hat | 443 | −92.05 | −19.04 |
| Closed hi-hat | 58 | −47.16 | −17.55 |
| Snare | 521 | −8.92 | −2.29 |
| Floor tom | 156 | +16.88 | +21.06 |
| High tom | 47 | +24.65 | +27.29 |
| Crashes | 82 | +37.29 | +37.40 |

No other hand targets appear in this score. These results give no basis
for moving the ride or middle tom. The screen review used the owner's
preferred model, selected from the private catalog. At 176.299 s the
sleeve came forward out of the chest. At 173.020 s the opposite hand
rises and partial overlap remains. A private 12 s comparison shows
matched views at one eighth speed, with the kit hidden for the third
view. Decoding confirmed 360 frames at 1920 × 720 and all three sections.

The proxy uses the measured arm radii and torso ellipse in the posed
shoulder frame, with a shoulder attachment exemption. Minimize distance
over each finite arm segment with 16 golden-section steps. This estimates
costume overlap without a skin or cloth simulation. Overlap greater than
50 mm fell from 4,524 to 997 of 11,763 arm hits across nine rigs, and
from 443 to 8 of the preferred rig's 443 open-hat hits. Smaller overlaps
still occur. At 120 Hz over 23,254 poses per rig, elbow samples above
4.8 m/s with wrist below 1.8 m/s fell from 7 to 1. The remaining case
is at 10.117 s on one alternate rig. Elbow and wrist second differences
over 20 mm fell from 1,884 to 1,224 and from 1,386 to 1,190 respectively.
Peak wrist angle increased from 73.87° to 74.79°. The minimum distance
between wrist centers fell from 103.34 to 100.69 mm.

The shared browser check covered 6,891 poses and 1,000 reverse samples.
All 15,534 measured contacts stayed within 1 mm. Maximum error was
0.12118 mm on one FBX count-in, up from less than 0.00062 mm. Maximum
off-contact tip deviation was 14.83 mm. The final WASM reproduced the
120 Hz source poses and contact poses used for this adapter check exactly.

## Fitted and reference results

Four scores on each of the native, AvatarSample B, Seed-san and Twist
profiles produced 16,800 source events, 8,192 assigned hits and 10,076
contacts. Fresh preparation and restoration preserved hit identities,
times and contacts, and matched 169,646 reverse poses. The final 20 µm
elbow trigger was verified by restoring the 16 numeric tracks and
recomputing clearance and diagnostic checks. It changed the corrections
on B and Twist full score and Seed-san Studio. Twist's recomputed posture
count increased from 2,885 to 2,886. Restoration retains the original
diagnostic list. Compare recomputed values when testing a changed solver.

At 960 Hz the 944,756 samples across the matrix had zero whole-stick,
equipment or ordinary torso penetrations beyond 1 µm. Previously B and
Twist had 55 and 68 pair samples and Seed-san had 28 equipment samples.
The new minimum signed gaps across the matrix were +0.952, −0.866 and
−0.947 µm respectively. All four native scores also passed at 3,840 Hz
over 944,743 samples. The browser's 744,100 full-score samples passed
with a minimum ordinary core gap of −0.501 µm. Its 713 posture samples,
29 equipment proxy warnings and three impact proxy overlaps remain.

A separate 3,840 Hz replay of the fitted numeric tracks used a private
harness retaining the original v33 transfer tag and recalculating the
v34 motion. No physical stick pair or equipment failures were observed.
The upper arm still grazed the ordinary torso beyond 1 µm on B (2 samples
at 17.344 s, worst 1.712 µm), Seed-san (7 near 87.413 and 95.285 s, worst
2.267 µm) and Twist (2 at 136.547 s, worst 1.442 µm). Seed-san Studio
passed at 3,840 Hz. Discrete checks do not certify continuous clearance.

## Preparation

The isolated static and physical-path optimizations preserved all ten
paired prepared buffers. Full native construction took 131.03 → 129.21 s,
while Studio took 24.25 → 25.66 s. Most elapsed-time savings came from
overlapping the two grip searches. In Chromium 156 an initial implementation
started its child worker at 77.41 s. Waiting for child WASM startup before
the parent's synchronous solve let the child start in under 0.2 s.
The production build on local preview went from 170.55 s in the initial
implementation to 95.07 s with the startup change. These observations
include differing concurrent workloads and are not a fixed speedup.

With Jungle Pocket and the private WAV in development, demo selection to
readiness took 93.14 s, versus 141.76–150.66 s in the previous v33 runs.
The repeat selection took 0.16 s with no second plan request. Seeking into
the ending and playing through it reached 203.867 s with a 1.375 s WAV
offset and tail retention. The sequential and parallel WASM results
matched byte for byte. The v33 and v34 browser plans matched on the kit,
source events, 1,720 hits including hands and targets, hi-hat motion and
2,135 contact records. This includes all three early right-hand groove
crashes and the left-hand floor-tom fill exit.

The final local production preview with the default skeleton and
synthesized drums took 76.13 s on first selection and 1.28 s on repeat.
It produced the same prepared bytes as the WAV session. The build passed
367 Rust tests, Clippy, 395 Vitest tests, type checking and the web build.
No release or public deployment was performed.
