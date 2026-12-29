# Deep elbow folds and hair at the shoulder on v73

Local tenth-pass review for [#71](https://github.com/postmelee/drum-vrm/issues/71)
on 2026-12-28 (Korea). Follow-up to [folded cloth and attached trim](garment-layers.md).
Compare the owner's Jungle Pocket and Transparent Girl 1 in shared mode.
Inputs, measurements at individual vertices and all media stay private.
The ninth pass is on the left and the tenth on the right.

## Visible change

At normal speed the stick paths and timing look the same. In close-up
the white lining that came through the inside of the left sleeve recedes.
The green band follows more of the curve. It still has an uneven edge.
The long front curl now continues past the collar, and the nape is more
exposed as the shoulder rises. This is a response to the current pose.
There is no inertial follow-through in the hair.

Each highlight has 3 seconds at normal speed and 5 seconds magnified.
The observation time is the middle of the second shot. The elbow
and hair cuts use different scopes. Values are summed 3D intersection
lengths for the named arm or all hair against clothing and arms.
They include hidden segments. Length does not measure penetration
depth, area or perceived naturalness.

| Watch | Score (s) | Highlights (s) | Detail (s) | 9 (mm) | 10 (mm) |
| --- | ---: | ---: | --- | ---: | ---: |
| Curl at the right collar | 21.2500 | 5.50 | Hair 2.50 | 977.13 | 0 |
| Side locks on the raised arm | 41.7167 | 13.50 | Hair 7.50 | 1,404.59 | 0 |
| Outside of the left sleeve | 78.6375 | 21.50 | Elbows 6.00 | 90.40 | 0 |
| Inside and outside of the left elbow | 106.1625 | 29.50 | Elbows 10.00 and 14.00 | 245.35 | 0 |
| Closing right elbow | 121.6792 | 37.50 | Elbows 18.00 | 73.76 | 0 |
| Nape and shoulder trim | 153.3167 | 45.50 | Hair 22.50 | 1,379.37 | 0 |

## Controls and implementation

* Baseline `37c6f75b002fd1dc74d8eb88e9be23b6c2b77377`.
  Tenth-pass code `b32df895673a061bcc7a4776a9401de2b7d43f11`.
  Use the [same plan, calibration and instrumentation](shoulder-seams.md#inputs-and-measurement).
  Check the single preferred catalog entry, asset digest, displayed name,
  shared adapter, Studio kit, gestures, seat height .79 m, forward .14 m,
  natural grip and .65 cymbal response. Use the same prepared plan and
  WASM SHA-256 `c406a4225a83b513770956c323fa2ebaad272419dea0d5541d7987883132be01`.
  Retain 1,720 hits, 2,135 contact events and the equipment, posture and
  body path diagnostics. No Rust, timing, joint or camera edits.
* [Round the outer sleeve](../../specs/architecture/elbow-and-hair.md#turning-the-sleeve-around-the-elbow)
  around the measured hinge. Remove the opposing half turns before
  blending twist and restoring part of the radius. Keep the rows on
  their own side of the fold. Fade toward the prior correction near a
  straight or fully closed elbow or where the joint pivots disagree.
* [Select connected locks](../../specs/architecture/elbow-and-hair.md#hair-selection)
  from the drawn mesh, bind skeleton and spring influences. Exclude
  expression offsets and detached accessories. Measure the completed
  sleeve and collar in the head frame. Lift short ends, pivot longer
  locks around the cheek and guide them back when a sleeve rises in
  front of the face. Run after the clothing pass even if the hair
  primitive came first. Preserve the original mesh and spring settings.
  No character or material names take part in the solver.

## Surface measurements

Reconstruct 48,928 poses on a 240 Hz grid beginning at −.50 s and add
exact contact times. Deduplicate to 49,989 equally weighted samples.
Use the mounted cymbal targets for the preferred outfit and the original
shared calibration matrix for transfer checks. Check reconstructed
clothing against Three.js `getVertexPosition` on all points in the
first pose and every 19th point every 317 poses, to 10 nm. Use the
[ninth-pass groups](garment-layers.md#measurements). For a self-crossing
omit adjacent triangles and corners sharing a bind position within
one micrometre. Call a triangle pair new if it did not cross at bind.
Do not subtract bind crossings between hair and a separate garment.

### Preferred outfit

* Keep the 132 additional elbow points from the ninth pass fixed.
  Test any triangle touching the selection against all other eligible
  triangles of the same arm including the hand. The side counts overlap
  at 527 samples in the ninth pass. Repeat with the 251 points that
  changed by more than .002 mm in the tenth pass. No new pair touched
  this wider correction either. The largest point change was 53.222 mm.
  Existing left-arm pairs at bind are still present.
* Independently test 3,540 hair triangles with 1,831 unique positions
  against 9,511 unique triangles covering the upper garment, arms and
  hands. The old 1,248-point garment selection remains a separate
  cross-check. Face and hair-to-hair tests are separate below.

| Per-pose test | Samples with crossings, 9 → 10 | Mean sum in mm, 9 → 10 | Peak sum in mm, 9 → 10 |
| --- | ---: | ---: | ---: |
| Left elbow, new pairs | 2,572 → 0 | .576 → 0 | 245.346 → 0 |
| Right elbow, new pairs | 3,430 → 0 | .368 → 0 | 73.755 → 0 |
| Either elbow, new pairs | 5,475 → 0 | .944 → 0 | 245.346 → 0 |
| Hair against the earlier selection | 49,989 → 0 | 909.552 → 0 | 1,740.893 → 0 |
| Hair against the expanded garment and arms | 49,989 → 0 | 917.350 → 0 | 1,764.134 → 0 |

* Keep the [earlier clearance checks](garment-layers.md#preferred-outfit).
  The two arm-to-torso minimum gaps went from 14.767 and 14.328 mm
  to 14.772 and 14.189 mm. The second minimum is at 167.633 s.
  The arm pair retained 52.112 mm. Opposing shaft margins stayed at
  21.468 and 18.304 mm. All four stricter crossing counts stayed zero.
* Also evaluate 18,781 distinct times from 21 stress windows at 3,840 Hz
  and all highlight and detail frames. The 15,626 stress times and 3,814
  clip times overlap. Include both elbow maxima, the head turn near
  110.692 s, the left transfer at 78.48–79.40 s and 159.45–159.82 s.
  The elbow and hair-to-garment tests again returned zero after the
  change. The minimum separating-axis gap on the earlier forearm pair
  increased from .0070 mm to .6570 mm on this set. Four persistent
  forearm pairs outside the correction still cross. Their identities
  and sample counts did not change.

### Exposure in the full comparison

Keep the earlier camera test fixed at 1,262 shoulder and 130 elbow
points. These sets differ from the whole-arm selection above. Count
new segments longer than .1 mm with an in-frame midpoint within
.1 mm of the nearest character or stick surface on the camera ray.
Count each frame once per row. This estimates exposure. It omits
kit occlusion, transparency, material shading and final pixel coverage.

| Full edit, 12,232 frames | 9 | 10 |
| --- | ---: | ---: |
| Torso and upper sleeves | 6 | 3 |
| Both elbow regions | 424 | 0 |
| Either | 427 | 3 |
| Either, requiring more than 1 mm | 105 | 2 |

All three remaining frames meet the test in both versions. The union
fell by 99.30%. Use the three jumps in the private comparison page.
These are the longest qualifying individual segments in each frame.

| Frame from zero | Score (s) | Full video (s) | Length (mm) |
| ---: | ---: | ---: | ---: |
| 1,305 | 21.2500 | 21.7500 | .485 |
| 3,724 | 61.5667 | 62.0667 | 2.800 |
| 4,360 | 72.1667 | 72.6667 | 2.996 |

None of the 12 frames newly flagged between passes eight and nine
still qualifies. No frame is unique to pass ten. The three torso and
upper sleeve measurements above are unchanged from pass nine.

### Distortion and movement

Use the six earlier close shots, 1,800 samples at 240 Hz. Use unique
edges longer than 2 mm at bind with at least one endpoint in the
given selection. Compare lengths to the bind lengths. Count extremes
per edge per sample. For steps exclude the five shot boundaries.

| Selection | Pass | RMS error (mm) | RMS relative error | Below .25× | Above 1.8× | Point step p99 (mm) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Prior 3,635 shoulder and upper sleeve edges | 9 | 2.641 | 10.79% | 442 | 9,091 | 8.066 |
| Same | 10 | 2.876 | 10.64% | 249 | 4,423 | 8.278 |
| 821 edges touching the affected elbow points | 9 | 5.839 | 24.94% | 771 | 24,765 | 15.359 |
| Same | 10 | 6.251 | 21.03% | 217 | 4,760 | 15.775 |

The correction reduces extreme compression and stretching. Absolute
length error and the upper tail of frame steps increase in both sets.
Some sleeve edges still stretch to 2.47 times their original length.
These two selections overlap. Evaluate the inside and outside of the
bend together before increasing support again.

### Hair against the sticks, head and other locks

Use all 3,540 hair triangles and all 49,989 times. Measure distance
to the entire length of each stick with a conservative 6 mm radius.
The two smallest gaps fell from 108.236 and 95.370 mm to 78.275
and 53.182 mm. Neither shaft touched the hair.

Test the 2,276 head and neck triangles against the hair and the
hair against itself. For the reference head, use the mounted garment
positions of the 41 shared neck points. Each has a unique matching
bind point that stayed fixed between passes at all sampled times.
Check the assembled reference against the drawn head and neck in
both passes at the 1,800 close-up samples. All coordinates agreed.

Here an added pair is absent in pass nine **at that instant**.
Include existing intersections in the first two numeric columns.
All poses still have some in both groups. At every sampled pose
the total length in each group decreased.

| Surface | Mean sum in mm, 9 → 10 | Peak sum in mm, 9 → 10 | Times with added pairs | Peak sum of added lengths (mm) |
| --- | ---: | ---: | ---: | ---: |
| Head and neck | 465.180 → 356.896 | 599.128 → 356.915 | 250 | .000036 |
| Other hair | 1,399.997 → 1,234.184 | 1,400.003 → 1,254.176 | 49,989 | .085455 |

No sum of added lengths exceeded .1 mm. The largest hair point
change between the two versions was 85.536 mm. Follow the 938
affected positions over 47,866 complete 240 Hz steps. Take the
maximum speed per step in world space. The 99th percentile rose
from .565 to .586 m/s and the peak rose from 1.268 to 1.641 m/s.
Inspect the rapid sleeve movement at 121.733 s on the score.
The cuff briefly hides the tip in the full video at 122.233 s.
Repeat 121.63333–121.83333 s at 7,680 Hz, including both ends.
The 49 common hair poses agree exactly with the full sweep.
Across these 1,537 times no hair crossed clothing, hands or arms.
No new elbow pair appeared. The fastest hair point moved less than
.242 mm in one fine step, 6.838 mm per aligned 240 Hz interval
and 21.233 mm per aligned video frame. The camera can hide some
of this movement. Review the speed as well as the spacing before
increasing the response.

### Other outfits

Repeat the hair-to-garment and arm test with the same event schedule
on the two other rigs with eligible locks. Profile identities are
controls for the measurements. The implementation uses only the
measured bind and current pose.

| Control | Unique garment and arm faces | Hair faces | Samples with crossings, 9 → 10 | Mean sum in mm, 9 → 10 |
| --- | ---: | ---: | ---: | ---: |
| Short locks, Agnes Tachyon Casual | 11,868 | 3,235 | 41,698 → 0 | 54.124 → 0 |
| Other jacket, Jungle Pocket Casual | 8,400 | 3,540 | 49,989 → 0 | 323.606 → 0 |

* With the earlier lift cap of .18 arm lengths the short locks still
  touched the collar at 32 times. Raising the cap to .20 cleared the
  samples. Check four windows near 41.96, 42.55, 75.22 and 153.47 s.
* Lifting the longer curl away from the other jacket exposed 16
  forearm crossings near 110.65–110.71 s that were absent at baseline.
  The difference between the forward and raised arm heights guides the
  end back. Check five windows near 41.82, 75.10, 110.69, 121.75 and
  153.31 s. Include the approach and release on both sides.
* With exact contacts and additional 3,840 Hz samples, the two controls
  went from 3,895 and 5,844 affected times to zero, respectively.
  Both retained their prior arm, torso and opposing shaft margins.
  This does not establish clearance for other rigs, songs or poses.

## Stability, contacts and cost

* Compare the position and normal buffers of all nine rigs at 252
  times per rig. Repeat with camera reuse disabled and in reverse,
  switching out of shared mode every seventh pose. Verify the source
  buffers stay clean and disposal restores the original geometries.
  Only the preferred outfit qualified for the new elbow arc. Six
  rigs without eligible locks or an arc matched pass nine at all
  252 samples, including the long-cuff control.
* Check 1,726 planned non-beater contacts in both orders on every
  rig. Before cymbal response, stick markers and both wrist swings
  match the earlier reference. Peak marker error stayed below
  .000663 mm. In Studio compare against the displayed cymbal at
  impact, including the event at 92.988 s. All 1,726 displayed
  records including targets agree with pass nine in both orders.
  Peak error was .000543 mm. Testing against a stationary cymbal
  gives a misleading 3.549 mm at that event.
* Read the preferred rig with and without camera reuse at 960 × 540.
  All 192 RGBA pairs agree across external, shoulder and player views.
  After both transfer adjustments, repeat the mounted and stress
  sweeps. The clothing and hair position digests, clearance records,
  joints and stick endpoints match the data used for the videos.
  Recheck the 192 image hashes, contact records and per-frame WebGL
  comparisons on the final code.
* Alternate passes nine and ten for 900 poses after 110 warm-ups
  on the arm64 Mac. Report main-thread CPU time in Node 24.15.0.
  Pose includes gestures and skin. Exclude rendering, GPU uploads
  and initial setup. Video and geometry checks ran concurrently.
  Treat the times as local observations. They vary with load.

| Rig | Skin median, 9 → 10 (ms) | Pose median, 9 → 10 (ms) | Pose p95, 9 → 10 (ms) |
| --- | ---: | ---: | ---: |
| Preferred | 1.814 → 2.901 | 4.309 → 5.405 | 4.950 → 6.266 |
| Short locks | 1.550 → 1.779 | 3.545 → 3.764 | 4.128 → 4.278 |
| Other jacket | 2.578 → 2.920 | 5.608 → 5.965 | 6.876 → 7.104 |
| Long cuffs | 4.357 → 3.806 | 9.410 → 8.851 | 11.195 → 10.524 |

## Video verification

| Private video | Raster | Frames at 60 fps | Duration (s) |
| --- | --- | ---: | ---: |
| Six paired highlights | 2560 × 1440 | 2,880 | 48 |
| Six elbow views at one eighth speed | 2560 × 1440 | 1,440 | 24 |
| Six hair views at quarter speed | 2560 × 1440 | 1,800 | 30 |
| Full comparison | 2560 × 1440 | 12,232 | 203.867 |
| Each of the two solo performances | 1920 × 1080 | 12,232 | 203.867 |

* Use the same 38 cuts and 21 lenses in the full comparison.
  Both solo videos use the same 48-shot track. Keep the earlier
  solo unchanged. Retain the owner's stereo WAV at +1.375 s on
  the score and +1.875 s in the full videos. In the slow details,
  speed and pitch change together.
* Compare uncompressed 1280 × 1280 WebGL images at each highlight
  frame. Count pixels where any RGB channel differs by at least
  16 out of 255. The median is 1.305% over 1,080 normal frames and
  13.164% over 1,800 magnified frames. These percentages depend on
  the framing and indicate where to look. All 120 repeated reads
  at the same time were identical.
* Decode the six H.264 and stereo AAC files with FFmpeg 8.1.
  On all 18,352 paired frames compare both sides with their sources
  using 64 × 64 luma excluding the outer pixel. The largest frame
  mean absolute error was below .377 out of 255. When the adjacent
  frame change exceeded one, neither neighbour was a better match.
  Both solo video streams match their source by SHA-256. Compare
  both audio channels at 48 kHz against speed-matched source windows.
  All 96 peak lags were zero samples. Minimum correlation was .998307.
* In Chromium open the delivered page offline. Test all 57 observation
  stops and the three remaining surface jumps, both display modes,
  graph, filters, previous and next intervals, frame stepping, full
  screen, speed, looping and switching at the same score time. Check
  desktop and phone layouts at ten widths from 320 to 1,410 px.
  Inspect frames and screenshots in addition to the player state.

Checks included 25 targeted tests, `npm test -- --maxWorkers=2 --no-cache`
(776 tests in 90 files), `npm run build:web` including type checking,
`npm run docs:check` and `git diff --check`. The build reported
chunk size and plugin timing warnings. Importers reported unsupported
VRM look-at curves and FBX weights reduced to four influences. The
comparison is local. No release or deployment was made.
