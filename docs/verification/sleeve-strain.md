# Sleeve strain, fasteners and spacing between locks on v73

Local eleventh-pass comparison for [#71](https://github.com/postmelee/drum-vrm/issues/71)
on 2026-12-29 (Korea). Continue the
[elbow and collar review](elbow-and-hair.md)
with the owner's Jungle Pocket and Transparent Girl 1 in shared mode.
All captures, private inputs and per-vertex measurements stay local.

## What to look for

Pass ten is on the left and eleven on the right. At normal speed
the arms and sticks follow the same paths. The clearest changes
are behind the braid and at the outside of the left elbow. The
brown locks separate where they previously ran into one flat patch.
The green band stays closer to the sleeve. The crease remains angular.
The gold tab is hard to judge even in close-up. Turn on the diagnostic
lines to locate the hidden crossing under it.
Use the highlight first at normal speed, then the close view of each
action. A still in the diagnostic cut holds for two seconds with the
actual 3D segments projected over both takes, including hidden ones.
Red marks a crossing or an edge longer than 1.8 times its bind length.
Blue marks an edge shorter than one quarter of its bind length.
Hair segments up to .05 mm are included in the sum but left off the image.

| Watch | Score (s) | Highlight (s) | Detail (s) | Measure | 10 → 11 |
| --- | ---: | ---: | --- | --- | ---: |
| Under the ponytail | 21.2500 | 5.50 | Hair 7.50 | Moving locks (mm) | 817.28 → 0 |
| Lower rim of the gold tab | 61.5667 | 13.50 | | Collar (mm) | 3.115 → 0 |
| Inside the left elbow | 75.4042 | 21.50 | Sleeve 6.00 | Minimum ratio | .117 → .279 |
| Outside the left elbow | 106.1333 | 29.50 | Sleeve 10.00 | Maximum ratio | 2.649 → 1.615 |
| Right sleeve band | 121.6583 | 37.50 | Sleeve 18.00 | Maximum ratio | 2.262 → 1.549 |
| Ends above the shoulder | 153.3167 | 45.50 | Hair 22.50 | Moving locks (mm) | 802.13 → 0 |

A length in millimetres here is the sum of intersection segments
at one instant. It does not measure penetration depth, exposed
area or a change in perceived naturalness. For a length ratio, divide
each edge by its own bind length before taking the minimum or
maximum over the selected side. The extreme edge can change.
The collar sum at 61.567 s includes two segments. The longer one
measured 2.800 mm. On the review page, switch between stretch and
compression to read both extremes on the same frame.

## Controls and implementation

* Baseline `e3ae4feb4a6455d35a38c26e96d34dbbeea2c08a`.
  Eleventh-pass code `8af13311796a8b25cec8327721ef66858f163999`. See the
  [measurement setup](shoulder-seams.md#inputs-and-measurement).
  Confirm the single preferred catalog entry, asset digest, displayed
  name and shared adapter. Retain the Studio kit, gestures, .79 m seat,
  .14 m forward setting, natural grip and .65 cymbal response.
* Check the identical prepared plan, native poses and 49,989 sample
  times. The WASM SHA-256 is
  `c406a4225a83b513770956c323fa2ebaad272419dea0d5541d7987883132be01`.
  Keep 1,720 hits, 2,135 contact events and the equipment, posture
  and body path diagnostics. This is a change to the displayed skin.
  Keep planning, hit times, joints and stick paths fixed. Match each
  camera within the pair. Use new detail views for this comparison.
* [Distribute sleeve strain](../../specs/architecture/elbow-and-hair.md#sleeve-strain-and-small-fasteners)
  over edges connected to a measured elbow after turning the sleeve.
  Share long pulls across neighbouring rows. Use a shorter second
  correction to limit extreme stretch or collapse near the hinge.
  Carry stitched parts with the strongest pinned sleeve transform.
  Small free decorations retain their shape and follow the normal
  of the supporting cloth. On the preferred mesh there are 2,469
  tension edges and two nine-point fasteners.
* [Separate intersecting locks](../../specs/architecture/elbow-and-hair.md#spacing-between-locks)
  in the head frame. Use the actual drawn sheets, their intersections
  at bind, shared edges and spring influences. Split the layers in
  depth, open the fan near the centre and tuck its outer edge. Leave
  the nape in place. Recompute shoulder support from the finished
  garment. Preserve expression meshes and UV copies. There is no
  new time state, inertia, avatar name or draw name in either solver.

## Torso and sleeves

Use 48,928 poses at 240 Hz starting at −.50 s and add exact event
times, for 49,989 distinct, equally weighted samples. Include mounted
cymbal targets on the preferred rig. Check reconstructed garment
positions against Three.js `getVertexPosition` to 10 nm on all
sampled points in the first pose and every 19th point each 317 poses.
Use the [existing regions](garment-layers.md#measurements).
Compare the two versions on the same 1,362-point union. Combine the
1,262 shoulder and 251 elbow points with the 512 points that moved
by more than .002 mm in this change. Include a face if any corner is
selected. Test it against all other faces in its region. Omit
adjacent triangles and corners sharing a bind position within
one micrometre. Exclude pairs that already crossed at bind from
the clothing table.

| Region | Times with a crossing, 10 → 11 | Mean length (mm), 10 → 11 | Maximum (mm), 10 → 11 |
| --- | ---: | ---: | ---: |
| Left arm including hand | 31 → 0 | .000002 → 0 | .00807 → 0 |
| Right arm including hand | 121 → 0 | .00230 → 0 | 3.479 → 0 |
| Torso | 49,989 → 49,989 | .00703 → .00404 | 4.744 → .00408 |
| Left upper sleeve | 47,226 → 0 | .11907 → 0 | 2.765 → 0 |
| Right upper sleeve | 44,553 → 0 | 1.37664 → 0 | 4.648 → 0 |

The first two rows use the earlier whole-arm selection and can
overlap the last three regions. Do not add all five rows together.
The mean sum for the torso and upper sleeves fell from 1.50273 to
.00404 mm. The peak fell from 10.101 to .00408 mm. No additional
pair appeared versus pass ten at the same instant. No residual
touched a point moved by this pass. The remaining
shirt and fastener contacts are at the centre seam. In the first
sample the two segments measured .00015 and .00389 mm. Their
endpoints are outside the moving set. Keep these in the reported
total even though neither passes the screen threshold.
The greatest garment point displacement between versions was
16.456 mm. Arm against torso and opposing stick crossings stayed
at zero. Minimum arm-to-torso gaps remained 14.772 and 14.189 mm,
arm-to-arm 52.112 mm, and opposing shaft margins 21.468 and 18.304 mm.

### Surface exposure in the full comparison

Keep the [camera test](elbow-and-hair.md#exposure-in-the-full-comparison)
fixed on 1,262 shoulder and 130 elbow points. Count a frame if a
new segment longer than .1 mm has a midpoint in frame within .1 mm
of the nearest character or stick surface along the camera ray.
This ignores kit occlusion and material shading. Check the three
previously flagged frames individually with the private page.

| Frame from zero | Score (s) | Video (s) | Longest qualifying segment (mm), 10 → 11 |
| ---: | ---: | ---: | ---: |
| 1,305 | 21.2500 | 21.7500 | .485 → 0 |
| 3,724 | 61.5667 | 62.0667 | 2.800 → 0 |
| 4,360 | 72.1667 | 72.6667 | 2.996 → 0 |

None of the other 12,229 frames acquired a flag. Both elbow regions
stayed clear. The six qualifying segments in the three torso frames
also fell to zero.

### Stretch and compression

Measure unique edges longer than 2 mm at bind that touch each
selection. The earlier shoulder strain check uses its separate
1,248-point selection. Compare current and bind lengths. Count each
extreme per edge per pose. These are evaluation thresholds. The
solver uses its own limits. Selections overlap. The union also
includes the hands and the additional changed points.

| Edges, all 49,989 poses | Pass | RMS error (mm) | Relative RMS | Min × | Max × | Below .25× | Above 1.8× |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier shoulder and sleeve, 3,635 | 10 | 2.940 | 10.86% | .117 | 2.649 | 4,534 | 112,314 |
| Same | 11 | 2.599 | 10.07% | .256 | 1.756 | 0 | 0 |
| Elbows, 821 | 10 | 6.587 | 22.32% | .117 | 2.649 | 7,491 | 183,025 |
| Same | 11 | 5.205 | 18.08% | .279 | 1.695 | 0 | 0 |
| Wider union, 4,202 | 10 | 3.373 | 12.41% | .117 | 2.649 | 8,409 | 190,434 |
| Same | 11 | 2.823 | 10.99% | .256 | 1.756 | 0 | 0 |

Both absolute and relative RMS decreased at every sample for both
the elbows and the wider union. On the video grid, at least one
elbow edge exceeded 1.8 times its rest length in 11,135 of 12,232
frames, and one fell below .25 in 1,464 frames. Both counts fell to
zero. These measurements can include folds behind the arm. The median
of the maximum elbow ratio per video frame fell from 1.987 to 1.467.
The minimum over this coarser grid went from .124 to .281.
For the full sample set, the revised maximum at the elbows occurred
at 34.013 s and the minimum at 75.404 s. The wider union reached its
maximum at 75.113 s and minimum at 192.071 s.

Across 47,866 uninterrupted 240 Hz intervals,
the 99th percentile of peak garment point speed on the changed set
went from 4.053 to 4.038 m/s. The maximum changed from 12.115 to
12.116 m/s at 41.671 s. This does not bound every local speed.

Repeat the earlier six close views (1,800 poses). At the elbows,
RMS error went from 6.251 to 5.113 mm. The 99th percentile of
point steps fell from 15.775 to 15.704 mm excluding cut boundaries.
The earlier shoulder set went from 2.876 to 2.567 mm RMS and from
8.278 to 8.245 mm at the 99th percentile.

## Hair and nearby surfaces

Test all 3,540 hair triangles (1,831 welded points) against each
other, including pairs that crossed at bind. Use the same 974 points
for the active set on both sides. This includes the 938 points affected
by pass ten and any additional position moved by more than .002 mm
in pass eleven. Include any pair where at least one triangle touches
a point in the set. Compare pair identity to pass ten at the same
instant. Check all 9,511 upper garment, arm and hand triangles and
2,276 head and neck triangles separately as in the
[previous sweep](elbow-and-hair.md#hair-against-the-sticks-head-and-other-locks).
All 41 shared neck positions matched the reconstructed reference in
the 1,800 close-up samples.

| Per pose, all times | Mean sum in mm, 10 → 11 | Peak in mm, 10 → 11 | Times with an added pair |
| --- | ---: | ---: | ---: |
| Any two hair faces | 1,234.184 → 427.184 | 1,254.176 → 427.185 | 0 |
| Pairs touching the active set | 807.000 → 0 | 826.992 → 0 | 0 |
| Hair against head and neck | 356.8957 → 356.8967 | 356.9146 → 356.9157 | 0 |
| Hair against garment and arms | 0 → 0 | 0 → 0 | 0 |

At the first pose, the remaining 158 hair pairs all crossed at bind.
Their 163 distinct corners are outside the correction and sit at the
crown, ears and upper attachments. Moving these seams could separate
parts of the model meant to meet. There is still contact with the
head. These checks cover only the tested regions of the model.

At every one of the 49,989 sample times at least one crossing
involved the active set in pass ten. None remained in eleven.
Of the 974 points, 916 moved more than .002 mm between versions.
The largest movement was 14.585 mm.
The head and neck total grew by .00103 mm on average, at most
.00161 mm at one time. The two minimum hair-to-shaft gaps stayed
at 78.275 and 53.182 mm.

Separating the locks increased local compression. Take the 2,957
hair edges touching the active points with bind length over 2 mm.
RMS length error grew from 2.324 to 3.186 mm. Relative RMS rose
from 11.05% to 13.09%. Taking only negative errors and setting
positive errors to zero gives 10.88% to 12.94%. The reverse gives
1.92% to 1.94%. The smallest ratio was .318 in both versions and
the largest went from 1.422 to 1.419.
Over the same 47,866 intervals, peak point speed at the 99th
percentile went from .5863 to .5854 m/s. The largest speed at
121.733 s was 1.6410 and 1.6434 m/s respectively.

### Hair and sleeve edges in the full comparison

Repeat the camera test on all 12,232 frames. Use the same 0.1 mm
midpoint tolerance as the collar test. For hair, use intersection
segments over .1 mm including those present at bind. For the elbow,
test each edge outside the [.25, 1.8] length ratio interval.
Compare the projected endpoints as an additional scale check for
one 1,280 × 1,280 half of the video. Keep subpixel segments in the
main count. A segment can be mostly hidden even with its midpoint
near the surface. These counts do not establish that viewers notice
a defect.

| Region | All affected frames, 10 → 11 | Midpoint near surface, 10 → 11 | Also ≥ 1 px, 10 → 11 |
| --- | ---: | ---: | ---: |
| Active hair | 12,232 → 0 | 5,625 → 0 | 5,596 → 0 |
| Elbow above 1.8× | 11,135 → 0 | 8,619 → 0 | 8,619 → 0 |
| Elbow below .25× | 1,464 → 0 | 631 → 0 | 629 → 0 |
| Fixed hair joins | 12,232 → 12,232 | 12,232 → 12,232 | 12,232 → 12,232 |

The remaining hair joins can lie on the surface. On both sides
the test picked up the same fixed pairs at the same frames. It
found 296,378 such segments across the video and 130 unique
pairs. Their mean summed length per frame was 89.856 mm.
They are not part of the active-lock overlay. For the active
locks, 103,492 qualifying segments in pass ten fell to zero.
Counting each occurrence per frame, 17,758 stretched and 687
compressed elbow edges met the same midpoint tolerance in pass
ten. None did in pass eleven.

The three shortcuts open the frames with the most qualifying
segments, breaking ties by the sum of projected lengths in pixels.
Look at 10.800 s for the locks, 75.950 s for the inner fold and
106.667 s for the outer sleeve. Video times include the .5 s lead.
They can differ from the peaks of the full geometric measurements.
The whole-video diagnostic lines show the qualifying subset for
the selected measurement. The separate detail and highlight
overlays include obscured segments.

## Stress windows and transfer

Use 26,847 distinct times. Retain the 18,781 tenth-pass times and
include 8,066 additional times. Cover all 4,234 distinct score times
in the new close-ups and highlights. Use 3,840 Hz within the stress
windows and 7,680 Hz over the fastest sleeve and hair movement.
Overlapping windows and movie times count only once.

On these times the widest cloth selection went from 3.411 to
2.896 mm RMS with no edge below .25 or over 1.8 in pass eleven.
The elbow extremes were .11654 → .27898 at the low end and
2.64954 → 1.69505 at the high end. The mean for the torso and
upper sleeves fell from 1.44770 to .00404 mm. The four earlier
arm, torso and shaft crossing checks stayed clear.

Across all 26,847 times the mean sum on the active locks went from
805.302 mm to zero. There were no additional hair pairs and no hair
crossings against the tested garment or arms. The minimum hair-to-shaft
gaps were 78.268 and 52.879 mm. Near 121.733 s, the longest step among
these locks at 7,680 Hz was .24124 mm before and .24141 mm after.
Check 49 corresponding 240 Hz times. Evaluation times differed by
at most 1.43 × 10⁻¹⁴ s between the two grids. All hair positions
matched except for one float component at 121.6375 s in pass eleven
(less than 2 × 10⁻⁹ mm difference).

Keep the ten-to-eleven comparison on the original shared calibration
for transfer tests. The short locks on Agnes Tachyon Casual are outside
the new spacing pass. With the final build check 11,868 garment, arm and
hand faces against 3,235 hair faces at all 49,989 times and at
3,895 times in the four windows around 41.96, 42.55, 75.22 and 153.47 s.
There were no crossings. All arm, torso and opposing shaft records
agreed with the earlier control.

On Jungle Pocket Casual the covered area of the head is different.
An early version added a crossing at the nape at six instants. Another
version that opened the sides too far introduced new crossings
with a stationary lock at 738 times, up to 27.098 mm per pose.
Reject both candidates. Keep the inner adjustment off the nape.
Ease the side rim back in by at most .0006 upper arm lengths.

On the final version compare 8,400 garment, arm and hand faces,
2,267 head and neck faces and 3,540 hair faces for this jacket.
At all 49,989 samples hair was clear of the tested clothing and
arms. The mean hair-to-hair sum fell from 1,307.207 to 427.184 mm,
including a drop from 880.023 to zero on the active set. The head
and neck sum rose from 357.0293 to 357.0303 mm on average.
There were no added hair or head pairs. The four earlier body and
shaft checks matched, including the 3.962 mm left arm gap. At the
5,844 times in the prior five close windows the active set and
hair against the garment or arms were also clear.

For the second jacket, add 6,729 direct evaluations on
[10.25, 10.625], [110.5, 111], [156.125, 156.625] and
[164.875, 165.25] s, including endpoints and exact contacts within
each 3,840 Hz window. The mean sum involving the moving locks went
from 868.688 mm to zero. No hair-to-cloth or arm intersection, new
hair pair or added head pair was found. Both versions produced
identical body and head coordinates, joints, shafts and clearance
records. At the 429 times shared with the full sweep, position hashes
for the head and hair matched the corresponding direct evaluations
in both versions. The garment hash from the pass-eleven sweep matched
both direct evaluations.

## Contacts, repeatability and cost

* Compare 252 poses on each of nine rigs. Match position and normal
  hashes with camera reuse disabled and in reverse, leaving shared
  mode every seventh pose. Check the source buffers and restore the
  original geometries on disposal. The preferred rig qualifies for
  both corrections and the other jacket for the lock spacing only.
  The remaining seven rigs matched pass ten at every tested pose.
* Test 1,726 non-beater contacts in both orders for every rig. All
  positions and both wrist swing angles agree with the earlier
  reference before cymbal response. The largest error at a planned
  contact was .000663 mm or less. The 1,726 displayed contact records in
  Studio match pass ten in both directions. The peak error against
  the moving target is .000543 mm. At 92.988039 s, measuring against
  the stationary cymbal still gives 3.549 mm, while the actual moving
  target gives .000030 mm. Neither the swing nor the event changed.
* Compare 192 uncompressed 960 × 540 RGBA pairs in external, shoulder
  and player views with and without reusing a camera copy. All matched.
* Alternate the two versions over 900 poses per rig after 110 warm-ups
  on the arm64 Mac. Use Node's main-thread CPU time. Pose includes
  gestures and skin. Exclude setup, rendering and GPU uploads.
  Repeat after the earlier capture and geometry jobs finish. During
  those jobs the preferred rig's pose median rose from 10.028 to
  11.595 ms and p95 from 12.595 to 14.464 ms. Use the second run
  below. Treat the faster timings for unchanged geometry as run
  variation. These numbers do not predict browser frame rate.

| Rig | Skin median, 10 → 11 (ms) | Pose median, 10 → 11 (ms) | Pose p95, 10 → 11 (ms) |
| --- | ---: | ---: | ---: |
| Preferred | 2.726 → 3.624 | 5.212 → 6.099 | 6.008 → 7.076 |
| Short locks | 1.964 → 1.625 | 3.864 → 3.523 | 4.231 → 3.846 |
| Other jacket | 3.405 → 2.940 | 6.338 → 5.880 | 6.870 → 6.313 |
| Long cuffs | 4.515 → 3.869 | 9.774 → 9.126 | 11.305 → 10.587 |

## Video verification

| Private video | Raster | Frames at 60 fps | Duration (s) |
| --- | --- | ---: | ---: |
| Six paired highlights | 2560 × 1440 | 2,880 | 48 |
| Sleeve and fasteners, one eighth speed | 2560 × 1440 | 1,440 | 24 |
| Hair, quarter speed | 2560 × 1440 | 1,800 | 30 |
| Seven annotated holds, silent | 1920 × 1080 | 1,680 | 28 |
| Full comparison | 2560 × 1440 | 12,232 | 203.867 |
| Each solo performance | 1920 × 1080 | 12,232 | 203.867 |

* Use a shared lens sequence for the 38 full comparison cuts.
  Preserve the same 48-shot track in the two solo videos. Copy the
  previous solo unchanged. Use the owner's stereo WAV at +1.375 s
  on the score, +1.875 s from the start of the full videos. Slow
  the audio with the close detail, changing speed and pitch together.
* In Chromium compare both uncompressed WebGL images at 1280 × 1280
  on each of the 2,880 highlight frames. Alternate order on successive
  draws. All 120 repeats were pixel-identical. Count a pixel when any
  RGB channel changes by at least 16 out of 255. The median share is
  .442% across 1,080 normal-speed frames and 3.461% across 1,800
  close frames. The last hair view reaches a 10.610% median. In the
  collar close-up 166 of 300 frames remain below this threshold
  everywhere and 114 are identical. This test ignores captions and
  compression. It measures image change only.
* Decode the files. Across the 18,352 paired video frames without
  diagnostic lines, compare each half to its own source. Remove
  the heading, scale to 64 × 64 luma samples and omit the outer
  pixel ring. The worst frame mean absolute error was .588 out
  of 255. Neither neighbour was a better match at any transition
  with mean adjacent error above one. For both solo files the
  encoded video stream digests matched the original takes. For
  all seven silent cuts check moving sections and confirm the
  right-hand still matched the intended frame most closely within
  four frames on either side.
* Check 96 stereo excerpts against the local reference at 48 kHz,
  including both solo files. Minimum correlation was .99831 and
  peak absolute offset was zero samples at these positions.
* Open the delivered page offline in Chromium. Check 69 observation
  stops across six videos, the split view, moving divider, loop,
  single-frame steps, diagnostic lines, playback rates and camera
  switches. Check the three collar frames and both the near-surface
  and all-geometry stops for stretch, compression and hair.
  Check ten viewport widths from 320 to 1,410 CSS pixels including
  the narrow control layout.

Run 36 focused tests, `npm test -- --maxWorkers=2 --no-cache`
(787 tests in 91 files), `npm run build:web` including type checking,
`npm run docs:check` and `git diff --check`. The build reported
bundle size, plugin timings and a separate output directory.
The importers warned about unsupported VRM look-at curves and limiting
FBX weights to four influences.
All work is local. No release, public upload or deployment.
