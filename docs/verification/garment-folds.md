# Underarm folds and long cuffs on v73

Local seventh-pass review on 2026-12-27 for [#71](https://github.com/postmelee/drum-vrm/issues/71).
The [sixth pass](sleeve-clearance.md) separated the preferred rig's
forearms and opposing sticks. The sleeve still cut into the jacket near
the shoulder. An outfit extending well past both wrists still caught
the opposite stick. See the [garment contract](../../specs/architecture/sleeve-clearance.md#garment-deformation-in-shared-mode).

## What to look for

* Use the supplied Transparent Girl 1 take in shared mode. On Jungle
  Pocket, pause the first unmarked slow shot at 5.50 s. Watch the
  boundary between the pale lining of the right sleeve and the collar.
  At 21.50 s the rear view shows the left sleeve against the back panel.
  The change is subtle at normal speed. Arm and wrist trajectories
  are unchanged. The lining moves with the raised arm and the jacket
  gives way at the fold.
* In the separate underarm video, coral segments show where triangles
  intersect in 3D, including occluded segments. The upper numbers
  describe the current frame. The player also gives a mean over each
  1.25 s of score time. Use the wipe or alternate the two sides while
  paused. No diagnostic marks appear in the highlights or full takes.
* The preferred outfit extends about 16 mm beyond the wrists. Use a
  second, private FBX with about 242 mm of extension to see the cuff
  change. At 7.50 s the right stick emerges through the left cuff in
  the sixth pass. At 17.50 s the left stick appears outside the other
  sleeve. In the new render the two openings turn towards their own
  tools and gather around the wrists. The stick crossing is visible
  between them. The original garment hides the hands.

| Comparison | Video time (s) | Quantity at this frame | Sixth (mm) | Seventh (mm) |
| --- | ---: | --- | ---: | ---: |
| Underarm | 7.50 | Sum of intersection lengths, both arms | 821.1 | 8.1 |
| Underarm | 17.50 | Same, rear view | 358.5 | 0.0 |
| Underarm | 27.50 | Same, last hat transfer | 827.5 | 3.9 |
| Long cuffs | 7.50 | Right stick to left arm | 0 | 5.8 |
| Long cuffs | 17.50 | Left stick to right arm | 0 | 87.6 |
| Long cuffs | 22.50 | Right forearm to torso | 0 | 4.4 |
| Long cuffs | 32.50 | Left stick to right arm | 0 | 116.8 |

The measurements answer different questions. For the underarm, a shorter
line means less intersecting seam. It measures neither depth nor area.
For cuffs, a larger positive gap means more room. The display floors
negative stick margins at zero. Video times include the edit. The
17.50 s cuff frame corresponds to 66.75 s of score time.

## Fixed inputs

* Sixth-pass checkout `e90d3fbe3275a8fbdedb23f055deec4af5aea456`,
  implementation `95a662a71be1bc8eafe561b2c472fd1fb78225a2`.
  Seventh-pass underarm and initial cuff implementation
  `972143e59d15adda2f830db94c6d575184f9ac9c`, final handle support
  `36f970c0e3a26ac25f95da733bbaa5f24b5cfb13`.
  The preferred and seven other rigs did not activate the cuff bend.
  Their renders and measurements are unchanged. The long outfit was
  recorded and checked again with the final support.
  Camera-copy optimization `a90dcbea499f4b7921fae98b0d5d3e5a0f8e5796`
  followed the captures. See the [render comparison](#other-rigs-and-runtime)
  below.
* Both use `phrase-beam-8-beat-horizon-24-posture-v73`, prepared format
  11 and WASM SHA-256 `c406a4225a83b513770956c323fa2ebaad272419dea0d5541d7987883132be01`.
  Prepared plan, native pose samples and sample times match byte for
  byte. The plan has 1,720 hits and 2,135 contact events. Keep the
  original `EQUIPMENT_PATH_CLEARANCE`, `POSTURE_LIMIT` and
  `BODY_PATH_CLEARANCE` diagnostics.
* Apple silicon, macOS 26.5.2, Node 24.15.0, Chromium and FFmpeg 8.1.
  Resolve the single preferred catalog entry, verify asset hashes and
  check the displayed rig, adapter, source revision and plan before
  recording. Keep Studio kit and lighting, natural grip, gestures,
  seat height 0.79 m, forward offset 0.14 m and response strength .65.
  The comparison uses the supplied MIDI and stereo WAV. No raw inputs,
  character files, private traces or captures are distributed here.

## How the surfaces were measured

Use 48,928 samples on a 240 Hz grid starting at -0.50 s, plus all
exact contact times. This gives 49,989 distinct instants including
the tail. For both featured models capture the shared pose from the
Studio presentation step, after cymbal following. The two revisions
produce identical 77-float samples at this boundary. Following differs
from the pre-display pose at 18,764 instants on the preferred rig
and 18,757 on the long cuffs. The table below uses this mounted
comparison for both revisions. Keep the earlier measurements in the
sixth-pass report with their original conditions.

1. Apply that pose, the gesture and any supported grab. Select the
   external camera's visible skinned draws on layers 0 and 10. Skip
   first-person duplicates. Include the private display buffer and
   current morph influences. Check the world positions against Three.js
   `getVertexPosition` within 10 nm for every selected vertex at the
   first sample, then every 19th vertex every 317 samples.
2. Map joints to their nearest semantic ancestor. For the stricter test
   require a valid weight sum in [0.9, 1.1] and normalized group weight
   at least .65 at every corner. Test upper arm, forearm and whole arm
   including the hand separately. Torso includes hips, spine, chest
   and upper chest.
3. To include the connected underarm, let the torso with clavicles,
   left upper arm and right upper arm compete for a triangle. Assign
   the strongest group when its summed weight across the three corners
   is at least 1.45. Ignore pairs sharing any bind point within one
   micrometre. The two selections overlap but are not nested.
4. Refit bounding-volume trees over actual triangles. Test distances
   and edge-to-face crossings. Trace the segments on the broader
   selection and sum their lengths across both arms and all selected
   layers. For each opposite stick use the full 415 mm segment from
   butt to tip and subtract a 6 mm radius. Count a sample once when
   either side touches or crosses.

| Triangles | Preferred | Long cuffs |
| --- | ---: | ---: |
| Torso | 6,198 | 10,786 |
| Upper arm per side | 202 | 320 |
| Left / right forearms | 504 / 503 | 1,244 / 1,244 |
| Whole arm per side | 1,288 | 1,628 |
| Broader torso with clavicles | 6,817 | 11,612 |
| Broader upper arm per side | 287 | 414 |

## Full sweep

| Samples with contact or crossing | Preferred sixth | Preferred seventh | Long sixth | Long seventh |
| --- | ---: | ---: | ---: | ---: |
| Upper arm and torso, stricter selection | 47,444 | 0 | 48,410 | 0 |
| Upper arm and torso, broader selection | 49,460 | 27,602 | 49,388 | 1,987 |
| Either forearm and torso | 0 | 0 | 28 | 0 |
| Left and right arms | 0 | 0 | 7,176 | 0 |
| Right stick and left arm | 0 | 0 | 423 | 0 |
| Left stick and right arm | 0 | 0 | 6,711 | 0 |
| Either stick and opposite arm | 0 | 0 | 6,754 | 0 |

For the preferred rig, the broader selection gives the following sum
of intersection lengths across both arms. Use equal weight per instant.
The mean fell by 99.48%. With only the 240 Hz grid, excluding the extra
contact instants, the means were 368.648 and 1.918 mm.

| Sum of lengths | Sixth | Seventh |
| --- | ---: | ---: |
| Mean (mm) | 369.588 | 1.923 |
| Median (mm) | 390.742 | 2.723 |
| 95th percentile (mm) | 645.884 | 4.288 |
| 99th percentile (mm) | 733.729 | 8.331 |
| Maximum (mm) | 877.531 | 38.246 |
| Instants with at least 10 mm | 48,588 | 283 |

The remaining maximum occurs on the right at score time 110.7333 s,
or 1:51.23 in the full video. At that same time the sixth pass measured
296.508 mm. See the matched close-ups in the local player's results.
The small brown triangle in front of the collar belongs to the hair
according to the surface pick. Hair is outside the reported groups.

The six magnified windows are deliberately difficult. Over their 1,800
frames the mean summed length fell from 325.732 to 1.924 mm and the
peak from 837.199 to 8.763 mm. A short segment remained on 1,014 frames.
At 97 frames the sum still exceeded 5 mm. All 1,800 measurements per
side matched the full sweep within 0.001 mm. The shoulder, elbow and
both endpoints of each stick matched exactly between versions at every
cue frame.

| Minimum measured gap (mm) | Preferred sixth | Preferred seventh | Long sixth | Long seventh |
| --- | ---: | ---: | ---: | ---: |
| Left forearm and torso | 5.37 | 14.77 | 0 | 3.64 |
| Right forearm and torso | 10.56 | 15.12 | 0 | 3.64 |
| Arms including hands | 52.11 | 52.11 | 0 | 11.73 |
| Right stick and left arm | 21.47 | 21.47 | -6 | 5.81 |
| Left stick and right arm | 18.30 | 18.30 | -6 | 5.82 |

Re-evaluate all 2,400 long-cuff frames from the plan with the live
response track. The samples match the mounted sweep, including the
2,400 readings per side in the player to rounding. The minima across
the eight windows for their indicated pairs are 11.91, 5.81, 11.99,
9.11, 4.01, 13.64, 8.92 and 16.10 mm. The old values all reached zero.

### Inside the long cuffs

The FBX has no separate hand-weighted surface in this selection. Test
the sleeve against its own stick as well. This check would also detect
ordinary grip contact on an avatar with visible hands.

* On the 310 mm from grip to tip the original left and right sticks
  touched their own sleeves at 49,356 and 45,690 instants respectively.
  The initial cuff bend cleared this section on both sides. However,
  a separate ray along the full stick still crossed the inside of the
  sleeve behind the grip on 2,161 left and 2,250 right frames across
  the eight clips. In the sixth pass it crossed on all 2,400 per side.
* Support the cloth at the butt, turn the waist fold along an inward
  shaft and keep the rim open. Neither ray now crosses in those clips.
  For the full sweep the minimum margins on the 310 mm section were
  16.53 and 15.21 mm. Including the handle and subtracting the 6 mm
  shaft radius gives 1.43 and 2.30 mm. The narrowest clearance occurred
  near 10.329 s. The left forearm's torso margin fell from 11.20 mm on
  the initial bend to 3.64 mm on the final one near 159.629 s.
* In the [synthetic tests](../../tests/rig-drape.test.ts) use 19 rings
  of 16 points, both straight (47 mm radius) and flared (44 to 87 mm).
  Test three handle positions on each arm with a centre ray and eight
  parallel rays 6 mm away. The waist fold originally closed over some
  of these shafts. All the tested rays now clear the fabric.

Recheck the narrowest margins after the camera-copy change. On a
3,840 Hz grid include ±16 steps around every main sample with a
same-side margin under 4 mm or forearm margin under 5 mm. Add ±96
steps around each of the nine gap minima, rounding centres to the
nearest grid point. Preserve the original times too. This gives 4,323
instants over 29 intervals. All 302 common samples matched the full
sweep exactly. The minimum handle margin was 1.428 mm near 10.3284 s.
The minimum opposing stick and forearm margins were 5.804 and 3.635 mm.
No contact appeared in these intervals.

## Contacts and seeking

* Check all 1,726 planned non-beater events in both directions. In the
  actual Studio scene, Jungle Pocket's maximum marker error against
  the displayed targets is 0.000543 mm on both revisions. At 92.988039 s
  the static reference differs from the moving cymbal. Against the
  displayed tilt the error is 0.000030 mm. Keep that distinction when
  interpreting the earlier 3.55 mm reading.
* Across all nine imported rigs, replay the 49,989 pre-display shared
  poses forward and backward. All 449,901 poses in each direction
  exactly match the sixth-pass arrays. Compare event markers and
  wrist swing in both directions. The largest pre-display marker error
  is below 0.000663 mm. No changes to Rust, timing or bone lengths.
* For each model compare position and normal hashes at 253 poses in
  both orders, returning to direct mode every seventh reverse step.
  All hashes match. The original buffers remain identical and direct
  playback and disposal restore the original geometry objects.
* Check another 6,025 samples per featured rig across 25 quarter-second
  windows at 960 Hz, including the transfers near 19.4, 66.75, 102.55
  and 172.94 s. All 1,514 coincident instants per rig match the main
  sweep. Neither rig shows any stricter upper-arm crossing, forearm
  contact, arm-pair contact or opposite-stick contact in those windows.
  The broader selection still sees intersections at 3,831 and 189
  instants respectively.

## Other rigs and runtime

Use the [sixth-pass control sample](sleeve-clearance.md#controls-and-remaining-risks)
before cymbal response for the remaining seven rigs. At 14,397 instants
per rig, the stricter upper-arm count fell from 78,156 to zero across
100,779 samples. Forearm contact fell from 15 to zero. The arm pair
and opposing stick checks stayed clear. The broader count fell from
91,515 to 46,489. On one rig this selection still intersects at all
14,397 instants. The broader test can include connected layers near
the clavicle. It does not measure visibility.

Compare the final handle support with and without the camera-copy
optimization. Alternate the order at each of 900 poses per model after
110 warm-up poses. Use Node main-thread CPU time in milliseconds inside
the skin update. The timings exclude rendering and GPU upload. The
numbers describe one local run alongside verification jobs.

| Model | Active points | Reused | Median before / after | 95th percentile before / after |
| --- | ---: | ---: | ---: | ---: |
| Preferred | 8,346 | 4,173 | 2.253 / 1.304 | 4.039 / 2.505 |
| Long cuffs | 15,996 | 7,998 | 5.380 / 3.039 | 7.323 / 4.269 |

The short sleeves had zero cuff-bend weight. The long outfit used full
weight, with a supported reach of approximately 94 to 163 mm. In the
same probe the full long-outfit pose update including gestures took
8.67 ms at median and 12.04 ms at the 95th percentile after sharing.
A 60 fps recording does not guarantee 60 fps interactive playback.
Five of nine rigs shared no corners. Their transforms or drawn points
differ. The eligibility rules apply to all nine rigs.

* Compare all drawn and unused positions and normals to the build
  before this optimization. All 253 sampled poses per rig match in
  both camera buffers. Include first-person copies in the comparison.
  Check deformed surfaces and tool markers separately. An initial
  script filtered out all event rows. Discard that contact result and
  require 1,726 planned non-beater events per rig before comparison.
* In the Studio renderer toggle corner reuse at one fixed pose at a
  time. Read back 960 x 540 RGBA pixels for the close-up, shoulder
  preset and a true first-person layer. The shoulder preset uses the
  outside mesh. Test seven frames per edited underarm and cuff window,
  two around the preferred maximum and two more at the tight handle
  and forearm clearances. Zero differing pixels across 132 pairs for
  the preferred rig and 174 for the long outfit.

## Private outputs and verification

| Video | Raster | Frames at 60 fps | Duration (s) |
| --- | --- | ---: | ---: |
| Five pairs of normal and quarter-speed views | 2560 x 1440 | 2,400 | 40 |
| Six marked underarm views at quarter speed | 2560 x 1440 | 1,800 | 30 |
| Eight long-sleeve views at quarter speed | 2560 x 1440 | 2,400 | 40 |
| Full comparison with 38 camera segments | 2560 x 1440 | 12,232 | 203.867 |
| Each of two solo files | 1920 x 1080 | 12,232 | 203.867 |

* Keep matching score times and camera settings in each pair. Reuse
  the previous full baseline and solo. The full pair uses 21 distinct
  lenses over the same 38 segments. The two solo files follow the same
  48-shot automatic track. Capture new close-ups on both revisions.
  Decode all six H.264 and 48 kHz stereo AAC outputs.
  Compare each side of all 18,832 paired frames against its source
  using 64 x 64 luma and excluding the outer pixel. Worst frame mean
  absolute error below 0.354 on a 0 to 255 scale. On source transitions
  with mean difference above one, neither adjacent frame was closer.
  Both solo video streams match their originals by SHA-256.
* Align the original WAV at +1.375 s in score time and +1.875 s in
  the full videos. Slow shots slow both sound and pitch. A first
  8 kHz check on a slow shot gave a weak correlation. Direct decimation
  at the slowed rate can alias higher frequencies. Repeat all 96
  windows at 48 kHz on both channels, matching the sample spacing
  to each playback speed. All best lags are zero and minimum correlation
  is above .99826. This checks the edit against the chosen offset.
* Exercise all six files and 37 chapter selections offline in Chromium.
  Verify same-time switching, draggable wipe, frame stepping, looping,
  scrubbing, speed, sound, fullscreen and layouts from 320 to 1,536 px.
* Passed `npm run typecheck`, 12 drape tests, `npm test -- --maxWorkers=3`
  (743 tests in 87 files), `npm run build:web`, `npm run docs:check`
  and `git diff --check`. The build emitted chunk size and plugin timing
  warnings. Importers reported unsupported VRM 0 look-at curves and
  truncated some FBX vertices to four weights.

These results concern local comparisons with a fixed score and selected
surfaces. Keep the remaining seam intersections visible in reviews.
They do not establish clearance for every layer, attachment, instrument,
unmeasured avatar or time between samples. No release or deployment.
