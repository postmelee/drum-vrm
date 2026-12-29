# Folded cloth and attached trim on v73

Local ninth-pass review of [#71](https://github.com/postmelee/drum-vrm/issues/71)
on 2026-12-28 (Korea). Follow-up to the [eighth-pass shoulder review](shoulder-seams.md).
Inputs and media stay private. The comparison uses the owner's
Transparent Girl 1 recording with Jungle Pocket in shared mode.
The eighth pass is on the left and the ninth on the right.

## What to watch

The drum strokes and overall motion look very similar at normal speed.
Follow the outline of the lining during a lift, especially where the
white and yellow layers meet. The slow shots show the change more
clearly. In the 16 s elbow edit pause at 6 s on the left sleeve and
at 14 s on the right. The sharp white point through the yellow fabric
on the right recedes. The green band stays visible. In the four-outfit
edit, pause at 29.50 s on the narrow skin-coloured line through the
gold edging. There is still hair in front of some shoulders.

The marked edit draws intersections inside the garment as well.
Each row identifies the same pose in the two edits.
Lengths are summed across the fixed set of shoulder folds below.

| Watch | Score (s) | Highlights (s) | Marked (s) | 8 (mm) | 9 (mm) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Right collar, open hat and snare | 21.2500 | 5.50 | 2.50 | 106.417 | 0 |
| White lining on the tom reach | 41.3375 | 13.68 | 7.68 | 58.407 | 0 |
| Collar under the hair, right crash | 93.0333 | 21.68 | 12.68 | 41.875 | 0 |
| Right shoulder before both crashes | 110.6208 | 29.05 | 17.05 | 70.850 | 0 |
| Left shoulder in the fill | 153.3208 | 39.55 | 24.55 | 92.231 | 0 |
| Turquoise collar after the last hit | 192.0750 | 45.73 | 27.73 | 77.887 | 0 |

## Change and controls

* Baseline `1eb2e9d2e688843d2dd80d1eebdb0cee07520bea`. Ninth-pass
  code `08ad75484df4b5343beda4d7cb0ff810a4a59859`.
  Keep the [same plan and calibration](shoulder-seams.md#inputs-and-measurement).
  Resolve the one preferred entry and verify asset hashes, displayed
  name and shared adapter before recording. Studio kit and lighting,
  gestures, grip, seat, camera track and cymbal response (.65) agree.
  The WASM SHA-256 still reads
  `c406a4225a83b513770956c323fa2ebaad272419dea0d5541d7987883132be01`.
  There are 1,720 hits, 2,135 contact events and the same equipment,
  posture and body path diagnostics. No Rust, WASM, bone or hit changes.
* [Dense panels](../../specs/architecture/sleeve-clearance.md#dense-panels)
  share nearby joint transforms and drape. Evaluate each point in its
  own bind location. Leave room at tight bends, limit motion near the
  lapel and keep the direction of anchored trim. A separate bounded
  search supplies spacing at mixed crossings already present at bind.
  Use visible triangle coverage, weights and geometry on each draw.
  Neither character names nor material names select the correction.
* [Elbow folds](../../specs/architecture/sleeve-clearance.md#elbow-folds)
  handle a narrow face across an abrupt change of joint weights.
  Carry the neighbouring patch through the bend, retain part of the
  radius and give the inside of the fold space to turn. Earlier
  trials that restored more volume produced new forearm crossings
  near 159.60 and 159.69 s outside the close shots. Recheck both
  sides through the full take. A wider correction near the hinge also
  affected the next row of cloth during a rapid left-hand transfer.
  Narrow the support down the forearm and keep the greatest travel
  close to the hinge. Keep the long-cuff correction separate.

## Measurements

Use 48,928 times at 240 Hz from −0.50 s plus exact contact times.
Deduplicate to 49,989 equally weighted samples per rig. Include the
moving cymbals. Reconstruct external-view triangles including morphs.
On the first sample check every point against Three.js
`getVertexPosition`, then every 19th point every 317 samples, within
10 nm. Use the [same groups and shaft tests](shoulder-seams.md#inputs-and-measurement)
as before. A broad shoulder group requires a summed corner weight of
at least 1.45 and includes clavicles with the torso. The stricter
test requires .65 at each corner and omits clavicles from the torso.

For self-intersections test two nonadjacent triangles in the same
region. Skip shared bind positions within one micrometre. Keep a pair
if at least one face touches the specified set of vertices. Sum the
3D intersection lengths and divide by all poses including zeroes.
A new pair is one that did not intersect in the bind pose. Keep a
second total including pre-existing pairs. Neither measure gives the
depth of penetration or the area visible on screen. Groups based on
joint weights can include multiple pieces of cloth. Coplanar overlap,
unseen parts and times between samples remain outside these checks.

### Preferred outfit

* Hold the earlier 421 vertices fixed on both revisions. Test torso
  against torso and each upper sleeve against itself. In 1,800 frames
  across six close shots, the mean fell from 27.646 mm to zero. The
  torso contributed 27.563 mm, the right sleeve 0.083 mm. On the
  complete track the count fell from 49,989 to zero. This is a
  different test from upper sleeve against torso, already clear on
  this rig in pass eight.
* Widen the selection to positions differing by more than .002 mm
  at any sample in the sequence under review. Freeze the union for
  both revisions. This includes the original 421. Test the same
  three groups, then check the extended elbow area against the
  entire corresponding arm, including the forearm and hand. For
  this last check select the 132 additional vertices compared with
  the panel correction alone. These tests overlap. Do not add them.

| Mean summed length per sample (mm) | 8 | 9 |
| --- | ---: | ---: |
| Close shots, 1,248 vertices, new pairs | 29.619 | 1.478 |
| Same selection including bind crossings | 690.617 | 602.833 |
| Full track, 1,264 vertices, new pairs | 16.523 | 1.504 |
| Same selection including bind crossings | 676.273 | 601.883 |
| Both elbow areas against their own arms, new pairs | 328.426 | 0.944 |

* For the wider set, new crossing length fell by 90.90% on average.
  The 95th percentile fell from 50.555 to 2.729 mm. The summed
  length increased at 5,476 poses.
  Only three increases exceeded .01 mm. The largest was .0151 mm at
  44.117 s. The largest remaining total was 10.101 mm at 41.300 s.
* For the whole-arm check the length decreased at all 49,989 times.
  The number of times with a new crossing fell from 49,989 to
  5,475. The largest residuals by side occurred in deep folds
  on the left at 106.1625 s (343.814 to 245.346 mm) and on the right
  at 121.679 s (266.814 to 73.755 mm). No new forearm-only pair touched the
  elbow selection in either version. The test spanning both sides
  of a bend still found contacts. For example, in 42 poses the
  left-arm test included a face touching one of the original 421
  points. The narrower upper-sleeve test requires both faces in that group.
* On each revision the 1,800 reconstructed pose arrays at the
  edited times matched the separate close-shot run. Test whether a
  segment midpoint projects into the shot and lies within .1 mm of
  the first surface along that ray. The fixed set had 404 such frames
  before and zero after. Among new pairs in the wider close set the
  count fell from 570 to 180. Requiring the segment also to exceed
  .1 mm gives 548 frames and one. The longest remaining one measures
  .485 mm at 21.250 s. Midpoint depth is a visibility estimate.
  Materials and partial occlusion still matter.
* In the full edit use fixed selections of 1,262 wider points and
  130 elbow points from an earlier ninth-pass trial. Test all
  12,232 frames with the 38 cuts used for both revisions. Keep new
  segments longer than .1 mm whose midpoint projects inside the
  frame and falls within .1 mm of the first visible character or
  stick surface on the camera ray. This is an estimate of exposure.
  It ignores kit occlusion, alpha, shading and pixel coverage. Keep
  the measured lengths in 3D. They are not estimates of perceived
  severity or motion quality.

| Full edit, frames meeting the surface test | 8 | 9 |
| --- | ---: | ---: |
| Torso and upper sleeves | 4,267 | 6 |
| Both elbow areas | 11,012 | 424 |
| Either, once per frame | 11,057 | 427 |
| Either, also longer than 1 mm in the respective group | 10,966 | 105 |

* The union fell by 96.14%. Both passes met the condition in 415
  frames. Twelve frames met it in the ninth pass alone. The largest
  segment among those twelve measured 2.344 mm at 152.583 s.
  The longest remaining segments were 2.996 mm at 72.167 s for
  torso and upper sleeves and 11.601 mm at 106.167 s for the elbows.
  See the 9th-only filter and the two region filters in the local
  comparison. All times here use the score clock. Add .5 s to reach
  the corresponding frame in the full comparison.
* Use projected triangle bounds to skip rays outside each triangle
  before the depth test. Confirm the result against Three.js
  Raycaster on 632 overlapping video frames (53,209 segments before
  and 498 after). Segment lengths and first-hit depth differences
  agreed within .000001 mm. The original stress subset selected
  619 frames with an increase above .1 mm in an earlier trial and
  15 with more than 80 mm in the elbows. Three qualified for both.
  In these 631 frames the counts fell from 14 to zero for torso
  and upper sleeves, and from 626 to 22 for elbows. Selecting only
  that subset misses other problems.
* Check distortion across the 3,635 edges longer than 2 mm at bind
  touching the wider close set. The RMS length error fell from
  2.677 to 2.641 mm. Edge samples longer than 1.8 times their bind
  length fell from 16,187 to 9,091. Samples below a quarter of bind
  length fell from 706 to 442. The 99th percentile point step within
  shots was 8.08 and 8.07 mm at 240 Hz. A small number of edges still
  compress or stretch strongly. The maximum change to a point between
  revisions was 45.62 mm.
* A separate check against the sampled hair triangles found
  intersections on all 1,800 frames in both passes. Mean total length
  against that selection fell from 1,024.65 to 1,009.55 mm. The
  garment correction does not simulate hair or separate every
  accessory from every other piece.

### Four outfits with trim

Use the same profile letters as the [earlier controls](shoulder-seams.md).
Count each outfit and time once even if both shoulders cross. The video column
counts output frames, including the repeated slow part. The 14,397-time
subset uses the previous schedule before cymbal response.

| Outfit | Subset 8 | Full with response 8 | Full with response 9 | Video 8 → 9 |
| --- | ---: | ---: | ---: | ---: |
| A, purple sleeve | 14,397 | 49,989 | 0 | 480 → 0 |
| B, hood and orange sleeve | 14,395 | 49,978 | 0 | 480 → 0 |
| C, white frill | 9,470 | 33,740 | 0 | 303 → 0 |
| G, gold border | 1,237 | 5,103 | 0 | 189 → 0 |
| Total | 39,499 | 138,810 | 0 | 1,452 → 0 |

* Evaluate 199,956 rig and time combinations. Before cymbal response
  there were 138,797 crossings in pass eight and zero in pass nine.
  Re-evaluate the 75,068 changed poses. The difference of 13 comes
  from G. Check G independently at all 49,989 times and both versions
  of all 1,920 edited frames in Studio. Intersection counts agree.
  On G some distance readings differed between the two evaluation
  routes. Both retained positive margins. Use direct triangle crossings for the totals.
* The stricter upper-arm test, forearms against torso, arm pair and
  opposing shafts stayed clear. The smallest left forearm margin on
  B decreased from 9.22 to 3.96 mm. A denser check reached 3.93 mm
  near 106.139 s. The minimum opposing shaft margin over the four
  was 3.71 mm, or 3.68 mm on the denser check. Keep both cases.
* Recheck D, E and F through 149,967 more combinations after response.
  Neither revision has a shoulder crossing in that set. On the
  long-cuff rig the broad test stayed clear and the smallest handle
  margins stayed at 1.43 and 2.30 mm. During the preferred full take
  the forearm minima changed from 14.77 and 15.12 to 14.77 and
  14.33 mm. The arm pair retained 52.11 mm and the opposing shafts
  retained 21.47 and 18.30 mm.

### Times between rendered frames

Use 3,840 Hz around each of the two elbow shots, the right-arm reach
and the earlier forearm failures. Include grid points within 250 ms
of 21.125 and 110.691667 s, 100 ms of 153.150 s and 170 ms of
159.650 s. Evaluate the mounted pose at each time. On these 5,916
samples, the mean new crossing length for the wider shoulder group
fell from 38.086 to 1.301 mm. The two elbow regions fell from
327.547 to 1.477 mm. In a further 3,610-point sleeve check the
wider group fell from 27.569 to 2.739 mm and the two elbows fell
from 347.238 to 5.365 mm.

An earlier trial left three new forearm crossings on the full grid,
peaking at .511 mm at 78.950 s. Extend the dense check to include
78.48–79.40 s and 159.45–159.82 s along with the opening pose and
six other short windows, 7,082 poses in total. The two faces at the
former failure separated by at least .0069 mm along a separating
axis throughout that check. On each of these three grids no new
pair appeared within either forearm touching the elbow selection.
The original 421-point test also stayed clear.

A separate check across all forearm faces in the 7,082 poses found
four pairs outside the correction, two per arm. Each pair spans two
distinct connected components in the selected arm triangles.
The longest of the four measured .810 mm. All 20 involved points matched the
same poses without the extra elbow correction. At 1,766 times also
sampled in the previous version all 20 point positions matched pass
eight exactly at the precision of the recorded 32-bit floats.

### Stability and seeking

* Compare position and normal buffer hashes at 252 times per rig
  across all nine rigs. Reverse the order, disabling camera copy
  reuse every seventh pose. Check clean source buffers and restored
  geometry on disposal. Only the preferred rig qualified for the
  extra elbow step. For each of the other eight, all 252 hashes
  matched the panel-only calculation used for their sweeps and edits.
* Compare camera reuse on and off in Studio at 960 × 540. All 132
  preferred and 174 long-cuff RGBA pairs agree across the external,
  shoulder and first-person views.
* Replay 1,726 non-beater contacts in both directions on each rig.
  Before cymbal response the stick markers and both wrist swings
  match the earlier reference. Worst error across rigs was below
  .000663 mm. On the preferred rig in Studio the 1,726 records
  including displayed cymbal targets agree with pass eight in both
  directions. The worst displayed error was .000543 mm.

## Cost

Alternate the order of the two revisions over 900 poses after 110
warm-ups. Measure Node main-thread CPU time on the arm64 Mac. The
pose column includes skin and gestures but excludes rendering and
GPU uploads. The table uses a run after encoding and reverse-order
checks finished. During concurrent video and model checks the p95
pose time on the preferred rig was 8.209 and 8.949 ms. A 60 fps export
does not guarantee interactive performance.

| Rig | Pass | Skin median / p95 (ms) | Pose median / p95 (ms) | Setup (ms) |
| --- | ---: | ---: | ---: | ---: |
| Preferred | 8 | 1.365 / 1.561 | 3.681 / 3.967 | 107 |
| Preferred | 9 | 1.663 / 1.866 | 3.980 / 4.275 | 167 |
| B | 8 | 1.302 / 1.476 | 4.071 / 4.339 | 45 |
| B | 9 | 1.867 / 2.127 | 4.647 / 4.967 | 156 |
| Long cuffs | 8 | 2.958 / 3.188 | 7.497 / 8.118 | 139 |
| Long cuffs | 9 | 3.914 / 4.234 | 8.466 / 9.192 | 185 |

## Video verification

| Video | Raster | Frames at 60 fps | Duration (s) |
| --- | --- | ---: | ---: |
| Six normal and quarter-speed pairs | 2560 × 1440 | 2,880 | 48 |
| Four elbow views at one eighth speed | 2560 × 1440 | 960 | 16 |
| Six windows with 3D intersection lines | 2560 × 1440 | 1,800 | 30 |
| Four outfits with trim | 2560 × 1440 | 1,920 | 32 |
| Full comparison | 2560 × 1440 | 12,232 | 203.867 |
| Each of two solos | 1920 × 1080 | 12,232 | 203.867 |

* Match the two full edits over 38 segments using 21 distinct
  lenses. The solos share a 48-shot camera track. Keep the previous
  solo unchanged. Use the owner's stereo WAV starting at +1.375 s
  on the score and +1.875 s in the full videos. Slow sound and pitch
  together on slow shots.
* Read both revisions from WebGL at 1280 × 1280 before compression.
  A channel difference of at least 16 on a 0–255 scale occurred on
  average at 0.495% of pixels over the 1,080 normal highlight frames
  and 3.795% over the 1,800 magnified frames. All 120 repeated reads
  were identical. This indicates where the picture changes, without
  assigning a numerical score to naturalness.
* Decode all seven H.264 and stereo AAC files using FFmpeg 8.1.
  On all 19,792 paired frames compare each side against its source
  using 64 × 64 luma excluding the outer pixel. The highest frame
  mean absolute error was below .448 on a 0–255 scale. On transitions
  with mean change above one, neither neighbour matched more closely.
  Both solo video streams match their respective sources by SHA-256.
  Compare both audio channels with speed-matched source windows at
  48 kHz. All 108 best lags were zero. The minimum correlation was
  .998307. This verifies the selected edit offset.
* In offline Chromium check all 38 stops across the seven files
  and four additional full-edit jumps. Check counts, the longest
  segments, the 9th-only filter, previous and next runs and seeking
  from both timelines.
  Check the wipes, graph, frame steps, switching at the same score
  time, loop, volume, speed, fullscreen and widths from 320 to
  1,410 px. Recheck the final links after placing the media.

Checks with Node 24.15.0 included `npm run typecheck`, 37 targeted
tests, `npm test -- --maxWorkers=2 --no-cache` (768 tests in 89 files),
`npm run build:web`, `npm run docs:check` and `git diff --check`.
The build reported chunk size and plugin timing warnings. Importers
reported unsupported VRM look-at curves and FBX weights reduced to
four influences. No release or deployment was made.
