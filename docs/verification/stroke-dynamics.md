# Snare and tom attacks, lift and alternating rebounds

Local comparison on 2026-12-26 for [#71](https://github.com/postmelee/drum-vrm/issues/71).
Compare v70 at `151421fdafd29f2139f7a4ac4d498b6b3cb8842b` with v71 at
`1ec4509e42129b1e83b3e8f38ea28d72eed7f5e2`. This covers the first three
changes to head strokes. Sustained hat and ride motion and phrase-level
torso turns remain separate from this experiment. See the [human studies](../research/whole-body-strokes.md),
[earlier v70 controls](whole-body-v70.md) and [current motion contract](../../specs/architecture/performance-expression.md#stroke-articulation).

## What to look for

Watch the same view at normal speed first. A left-hand backbeat should rise
while the other hand keeps time. Look for a quick change of direction at
contact, a single arc between alternating strokes, and a quiet upper arm
when the wrist turns. Check the full figure after the close view. The
strong rimshot and the last fill show the clearest changes. Several quick
rolls already had readable returns, so differences there are smaller.

| Review clip at 60 fps | Normal / quarter speed start (s) | Song impact (s) | Tip rise at one selected hit, v70 → v71 (mm) |
| --- | --- | ---: | ---: |
| Left backbeat | 0.00 / 3.40 | 27.736354 | 103.09 → 174.66 |
| Left accented rimshot | 8.80 / 12.10 | 90.692956 | 98.14 → 249.23 |
| Left accent in the roll | 17.70 / 20.90 | 173.512003 | 127.77 → 214.35 |
| Right floor tom with left snare | 26.50 / 31.20 | 189.457182 | 110.49 → 238.73 |

At the second hit above, shaft elevation range changed from 10.53° to
34.00° and mean approach speed over the last 5 ms from 1.37 to 3.80 m/s.
The hand moved through 19.13° then 27.47° relative to the forearm.
This is a selected example. The whole-song means below include unchanged hits.
Reviewers can judge the perceived difference in the clips. No listener
panel or motion-capture ground truth was used to assign a realism score.

## Reproduction conditions

* macOS, Node 24.15.0. Rebuild each revision with `npm run build:wasm`.
  The SHA-256 digests were `b8babb8210ecaa25600923796d64e801a3b6abe2d0f5e72578fe85e1a27ee1c2`
  and `eacca504c733c70674e076c79ca9d9492b940d688fa503d0312e293512fa83e2`.
  Regenerate prepared plans separately for v70 and v71. Keep the shared
  adapter from the matching revision.
* Use [Transparent Girl 1](../../public/demos/transparent-girl-1-provenance.json)
  with the recorded Logic DKD GM selection, count-in, short open/close,
  0.20 openness and the owner's final chord selection. Do not add any
  overrides for the song. The plan has 1,720 hits and 2,135 contact events.
* Select the single preferred local [Jungle Pocket](../../public/characters/jungle-pocket-provenance.json)
  VRM by digest. Confirm the displayed model and shared rig in Studio.
  Use the Studio kit, natural grip, 79 cm seat height and 14 cm forward.
  Keep gestures and Studio lighting in the review videos.
* Restore each prepared plan in WASM. For each snare and tom event, take
  the interval up to 200 ms before impact, stopping at the preceding hit
  on that hand. Sample in 2 ms steps relative to impact and every ms
  within 5 ms of it. Use the adjusted pose in the shared adapter callback,
  before presentation effects. Include all 724 events in the first row.
* Tip rise is the maximum world height above the tip at contact. It can
  include travel from a higher surface. Shaft range is the span of the
  elevation of local +Z. For hand swing, align each forearm to its
  direction at impact by the shortest rotation and measure the largest
  angular separation of the calibrated hand direction from that at impact.
  This 3D measure includes multiple axes of rotation.
* Project motion on the event surface normal. Use the marked station on
  the bead when specified. The approach is mean inward speed over the last
  5 ms and the release is mean outward speed over the first 5 ms. Flag
  approach below 0.50 m/s for this review only. This threshold has no
  physiological interpretation or bearing on playback.

## Whole-song results on the preferred shared VRM

All pairs below read v70 → v71. Each row is an arithmetic mean except
the last column, which is a count. Strong means MIDI velocity ≥100.
Rows overlap. The tom row includes all three toms.

| Group | Hits | Tip rise (mm) | Shaft range (°) | Relative hand swing (°) | Approach (m/s) | Release (m/s) | Below 0.50 m/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All snares and toms | 724 | 143.06 → 175.52 | 17.44 → 22.26 | 20.10 → 22.79 | 1.57 → 2.39 | 1.06 → 1.33 | 196 → 54 |
| Strong snares and toms | 282 | 145.31 → 183.94 | 20.65 → 26.72 | 22.80 → 26.97 | 2.34 → 3.65 | 1.35 → 2.00 | 36 → 12 |
| Strong snare centers | 164 | 171.28 → 191.72 | 24.16 → 27.54 | 25.84 → 29.18 | 2.78 → 3.79 | 1.53 → 2.05 | 22 → 6 |
| Strong rimshots | 29 | 111.23 → 180.31 | 9.90 → 19.81 | 21.41 → 24.06 | 2.04 → 3.41 | 0.93 → 1.47 | 1 → 1 |
| Toms | 203 | 136.33 → 181.97 | 18.70 → 25.93 | 15.30 → 20.43 | 0.98 → 2.30 | 0.79 → 1.44 | 91 → 19 |
| Velocity ≤48 | 6 | 127.55 → 127.87 | 16.46 → 16.50 | 13.39 → 13.49 | 0.29 → 0.14 | 0.75 → 0.16 | 6 → 6 |
| Roll at 173.348–174.414 s | 14 | 174.52 → 191.24 | 21.64 → 24.44 | 20.43 → 23.25 | 1.52 → 2.25 | 1.29 → 1.38 | 1 → 1 |
| Fill at 189.15–190.60 s | 16 | 104.20 → 175.79 | 15.78 → 27.75 | 17.07 → 27.40 | 1.43 → 3.26 | 1.14 → 1.97 | 8 → 0 |

* At four decimal places, 256 strong hits gained approach speed and 26
  kept the previous value. Mean wrist travel changed from 150.61 to
  149.02 mm and elbow travel from 98.09 to 100.32 mm. The 12 remaining
  flagged hits include six with the other hand on the snare within
  13.7–27.9 ms. Keep the clearance and flam exclusions. The six soft
  events include travel and are too few to calibrate ghost notes.
* In the earlier [roll windows](snare-swings.md), mean rise over **hits**
  at 56.50–58.81 s changed from 193.93 to 200.83 mm (28 hits). At
  67–69.50 s it changed from 179.53 to 186.17 mm (30 hits).
  Their slow approaches fell from 3 to 2 and 7 to 4. The historical study
  counted complete returns and used another time grid.

## Matched controls

Repeat the [v70 fixture procedure](whole-body-v70.md#conditions) on each
build. Verify the resolved hands, velocities and times. Check direct and
restored poses for every hit at +4, −37, 0 and −5 ms, in that order.
Measure 405 same-hand returns in 41 generated cases at 1 ms, including
both exact endpoints. Here rise is relative to the **earlier** impact
and speeds use vertical displacement. The controls hold the target
fixed, unlike travel across pieces in the song.

For each hand, use nine snare hits at 125, 250, 350 and 650 ms for each
velocity. The following shared measurements compare hits 4–5 on the
left at 250 ms.

| Velocity | Tip rise (mm) | Shaft range (°) | Approach (m/s) | Release (m/s) |
| ---: | ---: | ---: | ---: | ---: |
| 35 | 58.20 → 58.20 | 9.59 → 9.59 | 0.05 → 0.05 | 0.05 → 0.05 |
| 75 | 80.72 → 133.92 | 22.35 → 30.99 | 0.06 → 1.30 | 1.02 → 1.06 |
| 110 | 100.43 → 255.46 | 14.97 → 41.02 | 0.08 → 3.67 | 0.08 → 2.26 |

The medium left case retains its equipment warning. The 650 ms left
controls at 35 and 75 still have body and equipment warnings. The 125 ms left
run at velocity 110 still varies from 117.73 to 218.37 mm. Three more
right-hand controls used MIDI 42, 51 and 48 at 250 ms and velocity 110.
The selected closed-hat and ride returns were identical across versions.

For each starting hand use 17 alternating snare centers, velocity 110,
at 75, 80, 90, 100, 112, 113 and 125 ms between **notes**. This gives
210 same-hand returns. Pair consecutive starting slots 0 and 1, 2 and 3,
through 12 and 13 per run, leaving the last return unpaired.

* Across 98 matched pairs the mean absolute left/right rise difference
  fell from 33.89 to 0.88 mm and the maximum from 157.80 to 5.09 mm.
  At 80 ms starting left, hits 7–9 kept a rise of 257.23 mm and hits 8–10
  rose 255.96 mm compared with 100.43 mm before.
* Across all 210 returns the rise range changed from 100.43–258.23 to
  251.69–257.98 mm and mean approach from 1.28 to 3.72 m/s. Each had
  one vertical reversal ignoring steps of 0.04 mm or less.
  These are uniform accents by construction. The engine imposes no
  rule requiring equal heights on the two hands.

## Checks that changed the design

* In v70 a same-hand snare return without a crossing could stop
  qualifying after 150 ms. Both hands could then settle gently onto
  the snare despite high velocity. At 80 ms between alternate notes,
  an unchanged arm capsule close to the core could veto wrist lift on
  only one side. Apply the existing packing tolerance to the invariant
  arm segments and still check the moving hand, complete stick and
  opposite stick. The [planner](../../crates/drum-engine/src/snare_swing.rs)
  keeps the original motion whenever these checks fail.
* Adding a fast pulse on top of a large return introduced extra direction
  changes in trial trajectories. Give each half of the arc its own
  endpoint rate and meet at a stationary apex. Allow small outward heading
  changes when both sticks pass through a connected center stroke.
* An extra isolated rimshot release introduced a wrist sample over 60°
  on two shared profiles near 106.125 s. Keep the existing measured exit.
  On low outward tom strokes let the elbow follow the target with a
  bounded [guide](../../src/rig-elbow.ts). An early trial raised the
  Happy Meek elbow and wrist count from 290 to 342. The final count is 237.
* A first candidate at `32f0ab8` added preparation even after a very
  high crash. Near 132.50 s the number of overlapping shaft samples
  on a 0.1 ms grid grew from 57 to 75. Use the height already present
  at the beginning of a separate preparation to fade into the terminal
  attack. At 132.586901 s the original tip rise was 605.98 mm. Preserve
  it and raise the approach from 1.27 to 2.21 m/s. The earlier crossing
  is back to the v70 result.

## Invariants and limitations

1. Both song plans had identical hits, timestamps, source identities,
   velocities, assignments, kit and contact records. There were 409
   beater events. For the remaining 1,726 planned events, hash each active
   limb's twelve position floats and four rotation floats in contact
   order. Both native SHA-256 values were
   `731fc1444fa31406d14f6a84629fc4f6bd3d47a7efeb93c0319595083812c870`.
   The same three diagnostics remained, `EQUIPMENT_PATH_CLEARANCE`,
   `POSTURE_LIMIT` and `BODY_PATH_CLEARANCE`.
2. Check `evaluate_rig_at` and `inspect_pose_at` at 240 Hz from −0.5 s
   for 48,928 samples plus the exact contact times. Among 49,989 unique
   times, 19,699 changed. Only native hand rotations and tip positions
   differed. Maximum bone length error was under 0.00011 mm. No change
   in native wrist or elbow positions, head, torso or legs was observed.
   The shared fit can reposition arm joints while preserving their lengths.
3. With a 1 µm tolerance, neither native whole-tool pair nor tool/equipment
   inspection had negative samples. Existing cross-body and combined
   equipment warnings remained at 50 and 15 sampled times respectively.
   The advisory wrist-to-tip stick metric went from 28 to 89 negative
   samples. It uses the segment from the wrist, which can diverge from
   the [actual complete tool](../../specs/architecture/calibration.md).
   For the 63 samples where this negative proxy worsened
   by more than 1 µm, the attached Jungle Pocket shafts had at least
   3.22 mm of separation on the final build.
4. On Jungle Pocket, reconstruct each whole shaft from its actual
   world-space midpoint, direction and tip after applying the pose and
   gestures. Bound each by its 6 mm radius, refining close cases along
   the [taper](../../shared/stick-profile.json) to at most 0.04 mm radius
   variation per segment. On the same 49,989 samples, the two brief
   crossings remained. At 0.1 ms steps over ±30 ms around 98.096 and
   132.496 s, v70 and v71 had the same 34 and 57 negative samples,
   with minimum bounds −5.26 and −11.80 mm. These are conservative
   geometric overlap indicators. No new pass or timing offset was added
   to hide them.
5. At 120 Hz through song duration plus 0.25 s, check the native output
   and the shared fit for three VRMs and six FBXs. Decode geometry and
   use texture stubs only for numeric runs. Each version reproduced
   295 sampled poses per profile in reverse order. Across 15,534
   non-beater checks per version the same 24 exceeded 1 mm. Shared
   wrist swing exceeded 60° at the same 42 side/time samples. The preferred
   model had two, at 86.825 and 164.725 s, with a maximum of 60.44°.
   Count elbow and wrist steps whose position second difference exceeds
   20 mm at 120 Hz. Totals were 1,980 → 1,883, including 194 → 192 on
   Jungle Pocket. This flag alone cannot distinguish an accent from a pop.
6. The three right crash edge misses on Jungle Pocket were present in
   both versions at 41.704030, 74.985156 and 153.185039 s, respectively
   43.48, 45.36 and 38.60 mm. The Studio browser check with cymbal
   response had one more marker 3.55 mm from its static target at
   92.988039 s, with its socket within 1 mm. In both versions
   1,722 of 1,726 displayed checks were within 1 mm. Reversing the
   check order reproduced the same samples. Preserve these cases for
   separate reach and shared attachment review.

## Private review media

Capture the actual Studio scene with a fixed evaluation time per frame.
The full comparisons use matched views over 38 shots. Both standalone
videos use the same 48-shot automatic camera timeline. Put v70 on the
left, v71 on the right. The 37 s cut pairs full speed with independent
240 Hz samples played at 60 fps. Each full file has 12,232 frames at
60 fps, including 0.5 s before song time zero and the audio tail.
Add 0.50 s to song time for the time in the full videos.

Use the owner's local stereo mix with its established 1.375 s offset
in song time, 1.875 s on the video clock. Slow down the same source
during replays, including its pitch. Each 48 kHz AAC track was compared
against the original at 16 windows per file. The matched lag was zero
at 8 kHz and minimum correlation was 0.99086 in the cut and 0.99946 in
the full videos. Check the H.264 frame count, dimensions, duration,
channel count and eight chapter markers, decode each video to the end
and inspect decoded frames. Standalone frames are 1920 × 1080 and
comparisons 2560 × 1440. Keep the videos, audio, viewer and exact
per-event traces private. No release or public deployment was made.

Rust formatting and Clippy with warnings denied passed. All 525
workspace tests passed in both debug and release. The WASM and web
production builds, 705 web tests across 84 files and document checks
passed. The private offline viewer also passed browser checks at widths
from 320 to 1440 px, including matched time across A/B, stepping one
frame in each direction, chapter loops and all four pause points. The [stroke tests](../../crates/drum-engine/src/snare_swing_tests.rs)
cover both starting hands, dynamics, descent, exact contacts and
restoration. The [elbow tests](../../tests/rig-elbow.test.ts) cover
mirrored support, fixed reach and opposing bend directions.

Only this song received the full shared comparison here. The private
5/8 take, Tunnel and Andromeda were unavailable. This review does
not certify skin or sleeve clearance, subjective realism, browser
startup latency, live capture or every supported score.
