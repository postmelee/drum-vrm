# Layout stability at the wrist

## Decision

The sixth layout check targets two failures from the
[previous comparison](layout-transfer-matrix.md). A nearly stationary stick
tip could hide a sudden grip change just before or after a strike. The wrist
could also accelerate sharply while moving from the floor tom to the open
hi-hat. On a repeated floor tom hit in Transparent Girl 1, the fitted wrist
step fell from 100.36 to 2.82 mm in the first 1/960 s. On the three fast crossings in A, peak wrist
speed and RMS acceleration both fell by more than 5% in all 90 shared
displays. Fitted transfers and other patterns responded less consistently.

- Before, v76 at `bf71e8b0ff92b85c6a15bc6a2bbfaa1e9cc96904`.
- After, v77 at `8b7cad321c3b0d8d0ee28f3a71b1ee9521c5e5bd`.
  The [native shifted-tom regression](../../crates/drum-engine/src/transfer_pace_tests.rs)
  was added at `c4c22f21d582504a15f4623ecf71085d6d293b1c`.
- The respective WASM SHA-256 values were
  `209d5525367eef7990bab6e194eb6ce33e47858e56adce193c469b6724fa8863`
  and `dec385b9df82c4393d244c94c3235a5bb925106fe7a9fc258b37f4d8e6454d8d`.
- Each comparison used the corresponding planner and rig adapter. Studio
  and the model checks ran locally on macOS arm64 with Node 24.15.0
  and Chromium 156.0.8078.4. The offline video review used Chrome 159.
  Recordings, comparison clips, models and private inputs stayed local.

## Scope of the change

The [hand transfer contract](../../specs/architecture/hand-transfers.md)
defines the gates. The planner retries a wide swing using distances along the
route. After the torso turn it checks each side of a hand contact and tries
to guide the elbow and grip back to the moving route. This local correction
retains the routed tip. A shorter release must also improve the longer
interval that includes the return to the original path.

The shared adapter reads accepted crossing cues, eases turns close to the
shaft and limits a fold near the shortest reachable wrist distance. Rebuild
WASM and use the matching adapter together. Keep the engine that prepared a
saved project available when checking an older revision.

## How to repeat the checks

Use the [same nine arrangements, six bodies and five setups](layout-transfer-matrix.md#what-was-held-fixed).
Transparent Girl 1 and A–E are songs. The bundled Studio, Posture and
Interpretation studies exercise additional controls. Start to Raised changes
only the floor tom height, from 80 to 82 cm. Mounted also changes the ride
support. Near and Far move the ride and differ in stand rotation.

1. Pair each arranged score, applied kit, calibration and motion mode.
   Count assigned hand hits separately even when both hands strike together.
   Count a missing hand set and a rejected restore separately. Neither
   establishes that the motion passed.
2. Use the [layout review](../../scripts/layout-transfer-review.mjs)
   with `impactSteps: true`. Flag a hand separately before and after the hit
   if its wrist displacement exceeds both 8 m/s × 1/960 s (about 8.33 mm)
   and twice the tip displacement over that interval.
   Repeat at the exact contact, check a dense window around the hit and
   replay in reverse. A smaller first step can hide a jump a few samples later.
3. Screen consecutive same-hand impacts on different pieces, 45–140 ms
   apart, at least 6 m/s between targets. Use `wristSensitivity: true`
   for shared displays. Include both endpoints and take four times
   `ceil(960 × seconds)` intervals, then repeat at one quarter the density.
   Use 3D wrist displacements for speed and the magnitude of the second
   difference divided by squared step duration for acceleration. RMS
   includes all interior acceleration samples.
4. When the adapter changes, run each checkout with its own adapter.
   Check world positions in the browser. Compare four starting offsets
   at 30 fps, two at 60 fps and one at 120 fps. A lower peak between
   frames need not reduce the step between two particular frames.

## Selected comparisons

| Case | Mode and setup | Time (s) | Wrist measurement | v76 | v77 |
| --- | --- | ---: | --- | ---: | ---: |
| Transparent Girl 1 | Fitted, Start | 157.398527 | Release step, mm | 100.36 | 2.82 |
| Transparent Girl 1 | Fitted, Start | 154.701895 | Approach step, mm | 84.15 | 1.11 |
| A | Fitted, Raised | 159.709339 | Release step, mm | 8.45 | 0.96 |
| B | Fitted, Raised | 211.535010 | Release step, mm | 8.66 | 4.20 |
| A | Shared, Raised | 235.760174 | Peak speed, m/s | 16.46 | 12.80 |
| A | Fitted, Near | 234.995844 | Peak speed, m/s | 25.61 | 15.51 |
| A | Fitted, Start | 217.702877 | Approach step, mm | 45.77 | 45.77 |

Rows one through three and five use the preferred local performer. Row
four uses Seed-san, row six uses the twist sample and row seven uses
AvatarSample C. The two transfers last 95.541 ms. Their RMS accelerations
fell from 2,904 to 864 and from 5,313 to 4,425 m/s² respectively. High
values reflect abrupt changes in calculated poses. These measurements
do not estimate a drummer's force or perceived naturalness.

## Floor tom to open hi-hat

All qualifying song cases came from A at 144.040574, 234.995844 and
235.760174 s. Five layouts and six bodies repeated each transfer, giving
90 shared observations. These are three musical events. The six songs
do not provide six independent examples of this specific transition.

The browser check covered 33,210 wrist samples on each side for these
transfers. The elbow, wrist and tip positions at both ends matched between
versions. The maximum displayed marker error was below 0.001 mm. At the
finer spacing, median paired reductions were 14.1% for peak wrist speed,
36.7% for RMS acceleration and 50.9% for peak acceleration. All 90 met
the 5% reduction threshold on all three measures. At the coarser spacing
88 cleared it for both speed and RMS. None rose by more than 5% on either
measure at either spacing.

## Independent exercises and surfaces

Three families of short exercises varied timing, intensity and adjacent
strokes. The fine sweep covered 2,484 paired shared transfers at 83–161 ms
across two layouts and six bodies. This stress set extends past the regular
screen. The denominator excludes 18 pattern and layout pairs where the
intended hand sequence was unavailable.

| Wrist measure | More than 5% lower | More than 5% higher |
| --- | ---: | ---: |
| Peak speed | 612 | 12 |
| RMS acceleration | 739 | 0 |
| Peak acceleration | 690 | 27 |
| Both speed and RMS | 603 | 0 |

At one quarter the sampling density 546 improved on both measures. In one
counterexample peak speed rose from 10.62 to 13.05 m/s. Keep the higher
peaks in review even where RMS fell.

- For 87 transfers affected by the shared fold adjustment, 44,399
  paired samples showed 263 stick intersections in each version. All
  occurred at the same samples. Maximum in-flight tip marker error in
  this subset fell from 29.293 mm to under 0.001 mm.
- On the short-armed model, a separate check of 313 matched samples
  across 12 folds found upper arm to torso intersections at 84 then 68
  samples. Forearm to torso intersections rose from 38 to 49. Either
  part crossed the torso at 85 then 87 samples. These counts use
  intersecting triangles, so they do not give penetration depth.
- In a separate browser check of four fitted releases and a rightward
  8 cm tom shift, 742 paired samples showed no new surface crossings
  across the tested body, sleeve and stick pairs. Right forearm to torso
  crossings fell from 25 to 22 and upper arm to torso from 68 to 64.
  A second check of 276 matched samples around the Mounted floor tom
  to crash in A at 217.798419 s found no new crossing. Existing upper
  arm intersections remained.

## Replay and build boundaries

The native test compares two independent exercises with the floor tom
2 cm left, then 4 cm right and 3 cm farther away. It removes only the
impact correction on the comparison copy. The first wrist steps changed
from 10.95 to 6.78 mm and from 10.45 to 7.56 mm. At 7,680 Hz it also
checks the entire release, rejoining the old curve, clearance, speed,
integrated squared acceleration, the tip route and every assigned impact.

A separate diagnostic exposed an upstream numerical difference. Native
debug and release builds planned five short exercises. The score, hits and
assignments matched, while some swivel, orientation and physical arm tracks
differed. In one exercise the uncorrected wrist step was 5.73 mm in debug
and 10.66 in release. Only the latter triggered this correction. These
values compare builds and do not represent the v76 to v77 change.

Each native build restored its own five buffers. Each accepted
four of the five buffers from the other build. The same exercise was
rejected in both directions by the physical arm path check.
The web engine rejected all ten native buffers at physical
path validation.
Preparing the five plans inside WASM and restoring them in that same
module reproduced all 1,692 sampled poses in reverse order. One of those
releases measured 10.63 mm in WASM, even though the native test entered a
different path. Matching planner labels do not establish interchangeability
of these internal worker buffers across builds.

The separate Studio switch check on Transparent Girl 1 kept 1,720
arranged hits and 1,040 distinct hand instants through shared, fitted and
shared playback on the preferred rig. On Godette the fitted result lost
all hand assignments. Studio preserved the playable shared performance
on both attempts. This guard does not repair the underlying fit.

On both versions Seed-san on A in Raised and Mounted produced a live
motion but rejected the internal buffer when checking the selected grip.
Each direct run contained 1,913 assigned hand hits. Count these as
restore failures even though the live poses can be measured. This is
distinct from both cross-build exchange and a fit that assigns no hands.

## Comparison films

Eight local 1920 × 1080 comparisons cover all six bodies. All 10,865
frames decoded in presentation order. The check compared 214 reference
images. Seven 30 fps films contain 34 chapters, 8,717 rendered time
samples and 468 repeated frames per side. Independent playback included
10,401 additional graph probes per side. A separate 60 fps edit paired
1,680 samples per side, showing four scenes at speed and then at 1/16
speed with a pose every 1/960 s. The 16 s real-time take alone used the
existing recording. All 20 channel windows matched at zero sample lag
with correlation above 0.998.

In the 123 ms folded-arm exercise the v76 Node replay differed from the
browser at two of 477 probe times, also used for two captured poses.
Peak speed was 122.74 m/s in the independent table and 120.70 in the
browser video and graph. On v77 both measured 22.55. Rechecking the
six affected comparison chapters in Chromium in both orders matched all
3,732 captured samples and 5,724 additional probes across both versions.
The v77 independent replay agreed with recorded wrist, elbow and tip
positions throughout the seven analysis films.

## Engineering checks

- Rust formatting and Clippy with warnings denied passed. The release
  suite passed all 554 tests. The debug suite passed the original 553
  and the new shifted-tom test also passed separately.
- TypeScript checking, the production web build, 1,069 web tests across
  118 files and 32 review command tests passed. The command rejected a
  numeric value for the boolean `impactSteps` option.
- The layout command compared two WASM builds on an independently
  authored exercise. Both retained 32 assigned hand hits. The seven
  displayed transfer measurements on each side agreed with independent
  world-space evaluation to within 0.00001 m/s for peak speed.

## Next decision

Keep the shifted-tom releases, the three fast crossings, and an unchanged
approach as regression cases. Before widening motion corrections, address
fit rejection and preserve the previous playable assignment. Check the
remaining jumps against the opposite hand and the rendered sleeve. A
smaller motion sample, a correct stick marker and a successful restore
each answer a different question.
