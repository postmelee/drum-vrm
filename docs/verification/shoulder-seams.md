# Shoulder seams on v73

Local eighth-pass review of [#71](https://github.com/postmelee/drum-vrm/issues/71)
on 2026-12-27. This follows the [underarm and cuff review](garment-folds.md).
The [shared garment contract](../../specs/architecture/sleeve-clearance.md#shoulder-seam)
describes the correction. The private inputs and videos stay local.

## What changed on screen

Use the owner's Transparent Girl 1 take and preferred Jungle Pocket
VRM. In each paired video the seventh pass is on the left. The eighth is on
the right. Play the performance first at normal speed. The stick
paths, shoulder lift and overall silhouette look very similar. Then
pause the magnified shots.

* At 5.50 s compare the lining below the right shoulder with the
  white collar. At 13.50 s the sharp point in the lining of the left
  sleeve has softened. At 37.50 s use the rear view of the left arm.
* At 45.50 s look just below the hair. A thin yellow streak broke
  through the turquoise collar. The colour now continues across the
  fold. This view has no diagnostic marks. The local player includes
  two matching crops of this frame, one from each side.
* For the largest measured crossing, use 29.50 s in the highlights,
  17.50 s in the marked or sectional edit, or 1:51.23 in the full
  pair. Watch the right shoulder before the double crash. The line
  runs mostly behind the top layer. The small brown triangle in front
  of the collar was identified as hair by the previous surface pick.

| Passage | Score (s) | Highlights (s) | Marked or section (s) | Seventh (mm) | Eighth (mm) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Open hat and snare | 21.2500 | 5.50 | 2.50 | 22.580 | 0 |
| High toms | 41.2917 | 13.50 | 7.50 | 8.108 | 0 |
| Right arm reaching for the crash | 92.9875 | 21.50 | 12.50 | 11.426 | 0 |
| Preparing both crashes | 110.7333 | 29.50 | 17.50 | 38.246 | 0 |
| Fill, left shoulder | 152.8083 | 37.50 | 22.50 | 8.736 | 0 |
| Last rebound | 192.0167 | 45.50 | 27.50 | 23.892 | 0 |

The table sums the lengths of the 3D intersection segments on both
shoulders at the indicated instant. Hidden segments count too. These
values do not measure penetration depth, area or perceptual severity.
The player's graph reports the mean over each 1.25 s window.

## Inputs and measurement

* Seventh-pass checkout `44f0c7a9afbe7e18ab97fb85228c69abc452c25b`.
  The new [fold calculation](../../src/rig-seam.ts) started at
  `0e78f1fbff8ab6b20f8d262c8bc5fb7405723042`. The
  [camera check](../../src/rig-skin.ts) followed in
  `d29fcee08b615d7a0175aee71a509352832e763c`. Final code
  `8fb5aaa315456b7c434c247e61b4c24aeee14827`.
* Resolve the sole preferred private catalog entry. Verify the asset
  hash and on-screen model before recording. Check the shared adapter,
  Studio kit and lighting, gestures, natural grip, seat height 0.79 m,
  forward offset 0.14 m and response strength .65. Use the same
  supplied MIDI and stereo WAV throughout. Compare a second imported
  FBX with sleeves extending about 242 mm past its wrists.
* Keep `phrase-beam-8-beat-horizon-24-posture-v73`, prepared format 11
  and the same 77-float pose samples. WASM SHA-256
  `c406a4225a83b513770956c323fa2ebaad272419dea0d5541d7987883132be01`.
  The plan has 1,720 hits and 2,135 contact events. The original
  `EQUIPMENT_PATH_CLEARANCE`, `POSTURE_LIMIT` and `BODY_PATH_CLEARANCE`
  diagnostics remain. The two sweeps reused identical native samples,
  poses before cymbal response on nine rigs, and poses after response
  on both featured rigs. No Rust, WASM, timing, grip or bone changes.
* Repeat the [seventh-pass measurement](garment-folds.md#how-the-surfaces-were-measured).
  Use the mounted pose after cymbal following for both featured rigs.
  Take 48,928 samples at 240 Hz starting at −0.50 s and include the
  exact contact instants. This gives 49,989 distinct times per rig.
  Each instant has equal weight. Count both sides together once.
* Reconstruct the deformed triangles of the external view, including
  morphs. Check against Three.js `getVertexPosition` within 10 nm on
  the first sample and at every 19th point every 317 samples. For the
  shoulder seam, assign each triangle to the strongest of torso with
  clavicles, left upper arm and right upper arm. Require a weight sum
  of at least 1.45 across the three corners. Skip pairs sharing a bind
  position within one micrometre. The preferred selection has 6,817
  torso faces and 287 per upper arm. The long outfit has 11,612 and
  414 respectively.
* Retain the separate stricter test with at least .65 weight at every
  corner and no clavicles in the torso group. Measure both forearms,
  both whole arms including hands and the whole 415 mm stick from tip
  through the butt, subtracting a 6 mm radius. The long outfit has
  covered hands, so also test the handle inside its own sleeve.

## Shoulder results

| Test over the full take | Preferred 7 | Preferred 8 | Long 7 | Long 8 |
| --- | ---: | ---: | ---: | ---: |
| Shoulder seam, left | 10,209 | 0 | 0 | 0 |
| Shoulder seam, right | 26,182 | 0 | 1,987 | 0 |
| Shoulder seam, either side | 27,602 | 0 | 1,987 | 0 |
| Stricter upper arm and torso | 0 | 0 | 0 | 0 |
| Either forearm and torso | 0 | 0 | 0 | 0 |
| Arm against arm | 0 | 0 | 0 | 0 |
| Either stick against the other arm | 0 | 0 | 0 | 0 |

For the preferred rig the sum of the two shoulders averaged 1.923 mm,
with 4.288 mm at the 95th percentile and a maximum of 38.246 mm.
At 283 instants the sum was at least 10 mm. All three lengths and this
count were zero at the sampled times after correction.

| Minimum margin (mm) | Preferred 7 | Preferred 8 | Long 7 | Long 8 |
| --- | ---: | ---: | ---: | ---: |
| Left forearm and torso | 14.77 | 14.77 | 3.64 | 3.64 |
| Right forearm and torso | 15.12 | 15.12 | 3.64 | 3.64 |
| Arm pair | 52.11 | 52.11 | 11.73 | 11.73 |
| Right stick and left arm | 21.47 | 21.47 | 5.81 | 5.81 |
| Left stick and right arm | 18.30 | 18.30 | 5.82 | 5.82 |
| Left handle inside its own cuff | — | — | 1.43 | 1.43 |
| Right handle inside its own cuff | — | — | 2.30 | 2.30 |

Check another 9,652 instants per featured rig between grid samples.
Use a 960 Hz grid in the previous 25 short intervals and six edited
windows, plus offsets around every 203rd time in the main list.
Exclude multiples of 1/240 s and deduplicate. Evaluate the response
track at the requested time. Both shoulder tests, both forearm checks,
the arm pair and both opposing shafts stayed clear. The preferred
right forearm reached 15.05 mm here. This illustrates why a grid
minimum is only an observation.

Finish the full 480 Hz grid on pass eight by adding 45,632 more
intermediate times per rig. Use fresh WASM evaluations and replay the
cymbal response. Re-evaluate 50 original control instants per rig in
the same jobs. Their measured rows agree exactly. The combined list
has 105,273 distinct times per rig, including the complete 97,856-point
grid, the exact contacts and the extra probes. Both seam tests stay clear, as do
the forearms, arm pair, opposite sticks and handles inside the long
cuffs. The smallest long-cuff handle margin was still
1.429 mm at 10.329 s. A finer sample can expose shorter events. These
sweeps do not establish continuous clearance.

## Where the change is visible

In the six slow windows, 991 of 1,800 frames had a shoulder crossing
in the seventh pass. The mean sum of lengths was 2.511 mm. The eighth
pass had no sleeve-to-jacket crossings. Reconstruct the trace from
the segment endpoints on each frame. It agrees with the full sweep
within 0.001 mm. The two edits agree on the positions of both shoulders,
both elbows and both ends of each stick in all 1,800 frames. Verify
these points again while rendering the marks.

* The coral overlay projects every crossing onto the image. Of 2,789
  segment midpoints in the seventh pass, 2,145 were inside the close-up.
  Of those, 299 on 138 frames were within 0.1 mm of the first model
  surface hit by a camera ray. This explains why the graph can change
  sharply with little visible movement. This ray test uses geometric
  surfaces. It cannot infer the opacity of a texture or the visibility
  of a segment from a single point.
* The section uses the longest segment on the indicated shoulder in
  the centre frame of each seventh-pass shot. Cut through its midpoint
  perpendicular to the segment. Follow the same barycentric location
  on the seventh-pass torso face over time. Keep the plane orientation
  fixed and apply the same moving plane to both revisions. Grid spacing
  is 5 mm. The locator in the inset follows the cutting plane.
* Blue lines show the torso and gold lines the sleeve. Coral circles
  mark intersections on that slice. They appeared on 257 frames before
  and zero after. Check the reported points against both section curves
  within 0.03 mm. The header sums the selected shoulder, including
  crossings outside the plane.

### How much of the frame changes

Use the Studio WebGL canvas at 1280 × 1280 before encoding. Switch
between the two garment implementations on the same model at each of
the 2,880 highlight frames. Keep the camera, light, pose and kit fixed.
Alternate which version renders first. At 120 frames draw the first
version again after the second. All 120 repeats match exactly in RGB.

Count pixels where any RGB channel changes by at least 16 out of 255.
Use the complete image area as the denominator. Average the per-frame
percentages within each camera group.

| View | Frames | Mean | Median | 95th percentile |
| --- | ---: | ---: | ---: | ---: |
| Normal speed | 1,080 | 0.286% | 0.304% | 0.461% |
| Quarter-speed close-up | 1,800 | 2.393% | 2.046% | 7.316% |

The rear close-up changes the largest area, averaging 6.792%. At
37.50 s a small step in the white lining just above the yellow back
panel becomes a continuous slope. The last close-up averages only
0.655% but shows the yellow streak most clearly. The thresholds are
descriptive. Camera scale, lighting and occlusion affect these numbers.
A larger area of changed pixels does not imply a better performance.

## Why the collar and rib panel use different strengths

Evaluate each neighbouring skin transform at the centre point and
include the current drape displacement. This avoids pulling the
garment toward the average position of its neighbours. A rigid patch
keeps its shape. Bound the change by 6% of measured upper-arm length.
Hold sewn trim at its original draped position and
skip a draw when the sleeve already cuts the jacket in bind pose.

1. With the same 15% blend threshold everywhere the selected shoulder
   crossings cleared. Two new torso intersections near the collar
   reached the first surface of the last close-up. A small flash of
   yellow remained. At a 5% threshold this trace disappeared, but the
   long outfit crossed on the right at 31 main instants and 19 extra
   instants. The most affected corner took 90% of its weight from the
   torso. Its position differed by 7.8 mm between the two trials at
   143.075 s.
2. Separate clavicle influence from direct torso influence. Increase
   the threshold smoothly from 5% to 15% as direct torso weight rises
   from 70% to 90%. Recheck the 31 instants and nearby times among 709
   probes on the long rig, followed by the two complete sweeps. The
   chosen rule uses no model identity, garment label or song time.
3. The [synthetic fixture](../../tests/rig-seam.test.ts) gives the
   arm about 5.16% influence in a patch. A 20 mm arm translation
   carries the collar corner about 1.033 mm and a rib corner about
   0.283 mm. Outside the neighbourhood the displacement is zero.
   Also cover rigid rotation, repeated and indexed points, fixed trim,
   layered panels, missing joints, morphs and restoration of the source.

### Shape and remaining folds

Within the six edits, 421 unique preferred points moved more than
0.002 mm relative to the previous pass at least once. The maximum
difference was 11.405 mm. Use the 1,482 distinct edges with one of
these endpoints, drawn from the broader groups and longer than 2 mm
at bind. Count each edge once per frame. Exclude transitions between
camera cuts from the step measurements.

| Observation | Seventh | Eighth |
| --- | ---: | ---: |
| Edge samples over 1.8 times the bind length | 30,881 | 4,642 |
| Edge samples under a quarter of the bind length | 1,164 | 275 |
| 99th percentile of length ratio | 1.854 | 1.423 |
| Maximum length ratio | 4.293 | 2.951 |
| 95th percentile of point travel per 1/240 s (mm) | 2.046 | 1.985 |

For the same points, measure the distance from each position to the
midpoint of its two immediate neighbours in time. The 95th percentile
fell from 0.233 to 0.225 mm, the 99th from 0.633 to 0.607 mm. This
includes acceleration during a stroke. The largest single step in the
six windows still measures 27.64 mm on both revisions at score time
153.150 s. On that step the right shoulder moved 0.40 mm and the elbow
42.89 mm on both. The native elbow already moved 41.47 mm before shared
fitting. Review the approach to the 153.185039 s crash separately.

Also trace pairs **within** a group where at least one face uses a
changed point. Exclude shared bind points as above. These crossings
are separate from the sleeve-to-torso measurements.

* The preferred torso group still intersected itself on every close-up
  frame. The mean length fell from 81.791 to 27.563 mm and the number
  of distinct pairs from 478 to 88. No new pair appeared relative to
  the previous pass and bind. On the right sleeve the mean fell from
  1.510 to 0.083 mm, affecting 52 frames before and 21 after. The left
  sleeve was clear. Of the 44 remaining right sleeve midpoints, 43
  were in frame and none reached the first surface in these views.
* On 256 additional poses of the long outfit, this torso measurement
  fell from 247.97 to 208.78 mm. The set changed, with 452 pairs
  removed and 68 absent from the previous pass and bind now appearing.
  On 38 poses each of controls E and F below, the corresponding means
  fell from 55.605 to 5.382 mm and 148.944 to 0.015 mm. There were two new
  pairs on E and one on F. The correction does not separate every
  internal fold, hair strand, accessory or coplanar panel.

### Folds near the visible surface

Apply the same midpoint ray test to the preferred torso pairs. Repeating
the previous 2,789 seam and 44 sleeve rays alongside these probes
reproduced all the earlier projection and distance records.

| Torso against torso in the six shots | Seventh | Eighth |
| --- | ---: | ---: |
| Segment midpoints | 43,690 | 14,456 |
| Inside the close-up | 24,975 | 7,620 |
| Within 0.1 mm of the first surface | 3,042 | 577 |
| Frames with at least one such midpoint | 673 | 404 |
| Distinct face pairs reaching that threshold | 145 | 18 |

Three of the existing face pairs reached the 0.1 mm threshold only
in the new version. In the high-tom shot the number of frames with a
midpoint near the surface rose from 225 to 233. The crash preparation
and last rebound went from 35 to 1 and 155 to 15 respectively.
Inspect seven matched crops without marks in the high-tom, reaching
and last-rebound shots. They include the
junction of the patterned white collar with the yellow lapel near the
hair at 41.3375 and 93.0333 s. At 192.0625 and 192.075 s the yellow
sliver through turquoise is gone. A near-surface pair can mark a
colour boundary or a crease. The ray counts do not establish which
contacts are intentional.

## Other rigs and playback

Use the same [control selection](sleeve-clearance.md#controls-and-remaining-risks)
at 14,397 instants per rig before cymbal response. In the broader
selection, controls A, B and C had 36, 45 and 14 intersecting pairs
at bind respectively. The local correction tests each draw separately.

| Control | Broader seam 7 | Broader seam 8 | Local decision |
| --- | ---: | ---: | --- |
| A | 14,397 | 14,397 | Trim shares a corner with a jacket face |
| B | 14,395 | 14,395 | Trim shares a corner with a jacket face |
| C | 9,470 | 9,470 | Sleeve already crosses a jacket face at bind |
| D | 0 | 0 | Face budget reached |
| E | 1,151 | 0 | Adjust 264 points |
| F | 5,839 | 0 | Adjust 416 points, keep attached trim |
| G | 1,237 | 1,237 | Trim shares a corner with a jacket face |
| **Total** | **46,489** | **39,499** | **100,779 instants** |

No additional instant acquired a broader crossing. The stricter upper
arm, both forearms, arm pair and opposing stick tests stayed clear for
all seven. These groups can include several panels with similar weights.
Treat the four remaining controls as a layer identification problem.
Simply relaxing the guard risks pulling separate pieces of trim into
one another.

* At 252 poses per rig across all nine imports, compare hashes of the
  position and normal buffers, including first-person geometry, with
  and without reusing matching corners. All agree. Compare in reverse,
  returning to direct mode every seventh step. Check source buffers and
  restored geometry identities after switching modes and on disposal.
  On the five unaffected rigs the seventh pass also matches at every
  pose. The other four use the new fold calculation.
* In the Studio renderer compare 960 × 540 RGBA readbacks with corner
  reuse on and off. Include the outside view, the shoulder preset
  and the first-person layer. All 132 preferred and 174 long-outfit
  pairs agree. A [masked copy test](../../tests/rig-seam.test.ts)
  covers a case where both draws use the same vertex buffer but
  masking a panel changes the fold. Reusing those positions would change
  the first-person image.
* Replay the 1,726 planned non-beater events on all nine rigs in
  both directions. Check each pose before cymbal response, its marker
  and both wrist swing values against the sixth-pass reference. Peak
  error across all rigs was below 0.000663 mm. In Studio, compare
  the displayed targets on the preferred rig with the seventh pass.
  All 1,726 records agree in both directions. The peak error was
  0.000543 mm. On the edge hit at 92.988039 s the error against the
  [moving cymbal](garment-folds.md#contacts-and-seeking) was 0.000030 mm.

### Local CPU cost

Alternate execution order for 900 poses after 110 warm-up poses.
Measure Node main-thread CPU milliseconds on an arm64 Mac during
verification. The pose column includes the skin update and gestures.
It excludes rendering and GPU uploads.

| Rig | Pass | Skin median / p95 (ms) | Pose median / p95 (ms) |
| --- | ---: | ---: | ---: |
| Preferred | 7 | 1.138 / 1.315 | 3.540 / 3.961 |
| Preferred | 8 | 1.363 / 1.559 | 3.768 / 4.208 |
| Long cuffs | 7 | 2.930 / 3.273 | 7.586 / 8.796 |
| Long cuffs | 8 | 2.970 / 3.307 | 7.640 / 8.821 |

Building the garment data once took 53 and 107 ms on the preferred
rig, and 97 and 152 ms on the long outfit, in pass order. Matching
camera copies reused 4,173 and 7,998 points respectively in every
timed frame. These numbers describe one local run. An offline export
at 60 fps does not establish interactive frame rate.

## Local video review

| Video | Raster | Frames at 60 fps | Duration (s) |
| --- | --- | ---: | ---: |
| Six normal and quarter-speed pairs | 2560 × 1440 | 2,880 | 48 |
| Six shots with intersection lines | 2560 × 1440 | 1,800 | 30 |
| Six sections with a location inset | 2560 × 1440 | 1,800 | 30 |
| Full comparison | 2560 × 1440 | 12,232 | 203.867 |
| Each of the two solo recordings | 1920 × 1080 | 12,232 | 203.867 |

* Capture the short edits on both revisions. For the full-length
  comparison and solos use the existing [seventh-pass recordings](garment-folds.md#fixed-inputs)
  and the new eighth-pass recordings. Check model, plan, score times,
  lenses and pose samples. The full pair uses 38 segments with 21
  distinct lenses. Both solos use the same 48-shot automatic track.
* Decode all H.264 and 48 kHz stereo AAC streams with FFmpeg 8.1.
  Compare both sides of all 18,712 paired frames to their sources
  using 64 × 64 luma with the outer pixel excluded. The highest mean
  absolute error on a frame was below 0.256 on a 0 to 255 scale.
  For transitions with a mean change above one, neither adjacent
  frame matched more closely. Both solo video streams match their
  sources by SHA-256.
* Start the provided WAV at +1.375 s in score time and +1.875 s in
  full video time. Slow the sound and pitch together in slow motion.
  Compare both channels in 96 windows at 48 kHz with sample spacing
  matched to the playback speed. All best lags were zero and minimum
  correlation exceeded .99830. This verifies the chosen edit offset.
* Check 36 chapter selections across six files in the offline Chromium
  player. Switch views at the same score time. Check wipe, frame steps,
  loop, seek, volume, speed, fullscreen and widths from 320 to 1,536 px.
  Check the two highlight stops at 37.50 s and 45.50 s and the
  section at 17.50 s.
* Checks that passed with Node 24.15.0 include `npm run typecheck`,
  20 seam and drape tests,
  `npm test -- --maxWorkers=2` (751 tests in 88 files),
  `npm run build:web`, `npm run docs:check` and `git diff --check`.
  The build reported chunk size and plugin timing warnings. Importers
  reported unsupported VRM 0 look-at curves and reduced some FBX skin
  influences to four.

Keep the unmarked collar frame, the internal folds and the controls
with attached trim in further reviews. This is a local worktree result.
No release or deployment was made.
