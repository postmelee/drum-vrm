# Floor tom mounting and restoration

This local comparison covers the hardware choice in [calibration](../calibration.md)
and the [session transaction](../../specs/architecture/project-format.md#hardware-changes).
It follows the [published regression](https://github.com/postmelee/drum-vrm/issues/77)
and the work on [fit](https://github.com/postmelee/drum-vrm/issues/18),
[project restoration](https://github.com/postmelee/drum-vrm/issues/15)
and [motion inspection](https://github.com/postmelee/drum-vrm/issues/23).

## Reproduce the change

Use the [reviewed demo selection](performance-cases.md#full-song-reference).
Save the three-leg starting project, change just the floor tom support to the
ride stand and save again. Reselect three legs immediately. In a separate run
use the explicit undo. Compare each result to the starting project. A manual
seat correction before the return is a different experiment.

The reference was the locally served v0.6.0 Pages build at `497deb7`. The
candidate used the same Rust sources and local browser changes on `7e22014`,
including the support and restore change `d4c3122`. The build hashes differed.
Each project was opened with its own engine. The new project was prepared
from the same inputs. The starting plan, kit, calibration, profile and audio
settings matched. No project hash was substituted. The private character in
shared mode, recording, projects, exports and comparison videos stayed local.

In Chromium 156 the candidate also reopened with a locked shot on a 59-shot
track at output time 21.35 s. Switching supports retained the playhead, shot
track, recording offset of +1.375 s, seat and targets. The ride tripod rotated
+15° in this case. Undo restored the entire saved project. The final browser
build reproduced the same three project snapshots as the export run.

## Measurements

The middle two columns show the previous behavior. The last column applies
to both the mounted and restored candidate. Counts are planner samples or
events in the named category. Arm and palm times can overlap.

| Observation | Start | v0.6.0 suspended | v0.6.0 three legs again | Candidate, either state |
| --- | ---: | ---: | ---: | ---: |
| Seat height in cm | 79 | 73 | 73 | 79 |
| Hits with a target displaced from the start | 0 | 339 | 179 | 0 |
| Arm limit | 26 | 8,363 | 194 | 26 |
| Palm limit | 0 | 3,774 | 1 | 0 |
| Posture, distinct times | 26 | 8,724 | 195 | 26 |
| Unresolved impact pitches | 0 | 112 | 0 | 0 |
| Equipment path | 7 | 34 | 21 | 7 |
| Torso core | 0 | 0 | 75 | 0 |
| Whole stick against equipment | 0 | 1 | 6 | 0 |
| Body overlap at impact, times | 6 | 4 | 7 | 6 |
| Body overlap at impact, peak mm | 2.70 | 5.10 | 29.89 | 2.70 |

All five plans retained the 1,720 hits and 2,135 contact events. Source IDs,
ticks, score times, notes, velocities and assigned limbs agreed. The old
suspended layout moved the floor tom 50 mm. Median displacement from the
starting pose was 55.5 mm at the right wrist, 78.6 mm at the right elbow and
38.8 mm at the left wrist. All three median displacements were zero for both
candidate states.

- The in-app comparison used 8,979 matched score times. It compared active
  and proposed players before applying the new support.
- An independent replay rebuilt each saved plan with one local engine and
  verified agreement with its stored plan. It sampled the 6,116 output frame
  times, hit times, 60 ms neighbors and six diagnostic times, for 9,294 distinct
  times. Increasing and shuffled queries agreed for all 77 primary pose values.
  The complete pose streams for start, new mount and undo were identical.
- The extra samples still showed about 0.14 mm of stick-to-equipment overlap
  at score time 153.163958 s in the starting and both candidate states. A zero
  count on the planner's own grid does not exclude a problem between samples.
  Impact overlap occurred at two more times than on the old suspended layout,
  with a smaller peak. The equipment path warning still reached 25 mm.
  These are geometry proxies. Visible clothing, skin and subjective playing
  quality require separate review.

## Browser and output checks

Use matched camera poses for the support comparison. The two full-length
mounted exports used the same 35 fixed shots. The return comparison retained
the performance's 59-shot track. All full exports decoded to 6,116 frames
at 30 fps. Frame hashes of the decoded app exports agreed at every frame
between the original three-leg take and the candidate undo. The old direct
return differed at every frame. The side-by-side MP4s and a 1,227-frame
excerpt were decoded separately. Audible stereo windows through 199 s in
both full comparisons had zero sample lag against the supplied mix.

Independent checks used Posture Study, Studio Groove and the interpretation
exercise. A moved ride changed one hand assignment and required a decision.
Moving a tom beyond a feasible contact pitch kept the accepted layout.
Tests covered decline, explicit application, cancellation, a failed fit worker
load, duplicate input, retry, manual edits, song replacement, playback and
seek. A fitted public AvatarSample_B also returned to its exact starting
project. Korean and Japanese narrow layouts and English desktop controls
were exercised with the keyboard. Narrow layouts used browser emulation.

Timing varies with preparation and storage load. In one final full-song run,
switching and saving took about 35 s and undo and save took about 0.6 s.
These are individual observations. Publication and physical phone performance
were outside this check.

The production web build and all 1,045 tests in 118 files passed. Under load,
three prior runs exceeded the default timeout in a source scan or a cache test.
The affected suites passed separately, followed by full runs with an extended
timeout and the default timeout.

## Mount alternatives after manual edits

The follow-up used local `466d144` as the reference. It includes the restoration
and comparison work above. The fit and review change is `2768975`. The final
comparison includes the shared shoulder adjustment in this revision. The
reference and candidate WASM SHA-256 prefixes were `a65f7d97f8a9` and
`4540c0a9a95b`. Each build used its own freshly prepared project. The initial
project values agreed except for the engine digest. The file format did not
change. An older project still requires its matching engine.

Start from the same three-leg setup for each row. Edit one target, save, then
ask for the ride-stand clamp. Capture the proposed and active layouts separately.
Approve a reviewable result, check playback and undo. All runs used the same
shared-mode character and recording. This arrangement contains 156 low-tom
hits and no ride hits. It tests whether a support can move without changing
played targets. The independent fit tests also reverse the instrument priority.

| Manual change | Reference proposal, moved targets / hand changes | Candidate after approval | Compared score times | Posture samples before → after |
| --- | ---: | --- | ---: | ---: |
| Ride Z 58 → 53 cm | 684 / 36 | Ride Z +5 mm | 8,978 | 642 → 642 |
| Floor tom Y 80 → 82 cm | 160 / 0 | Ride X +5 mm | 8,979 | 42 → 42 |
| Ride Z 58 → 65 cm | 36 / 0 | Ride Z +5 mm | 8,979 | 26 → 26 |

The reference blocked **all three** proposals and kept the saved, manually
adjusted three-leg projects. The numbers above describe the discarded plans.
The first one would have moved the seat back 80 mm and introduced a new
overlap at one hit. An isolated replay of that rejected proposal reproduced
the 8,981-time review and a 7.31 mm stick obstruction at score time 153.158 s.
Its lower posture count did not compensate for the lost contact guarantee.

All three new proposals needed a decision. Saving while pending retained the
current project. After approval, all 1,720 source hits, targets, limb choices
and 2,135 planned contact events matched the preceding arrangement. Seat height
and forward position stayed at 79 cm and 14 cm. Both pedals retained their
positions, directions and resolved geometry, including a default descriptor
that was explicit in one serialization. The first two setups used a +15°
tripod phase. The 59-shot track, locked shot, 21.35 s playhead and recording
offset survived. Explicit undo restored all three saved projects exactly.

### What changed in the motion

Use the same score times on both sides. In addition to the in-app checks,
replay all 6,116 output frames, exact hits, neighbors at ±60 ms and diagnostic
times. This gives 9,294 distinct times in the first case and 9,292 in each
other case. All 77 rig values reproduced exactly after shuffled seeks. A local
instrumented build also read wrist, elbow and upper-arm bone world positions
after the shared adapter and presentation transforms. The video clock includes
0.5 s of pre-roll. The following peaks use the denser replay, in millimetres.

| Case | Right wrist, common rig | Model, reference outcome vs final outcome | Model, immediately before vs after mounting in the final build |
| --- | ---: | ---: | ---: |
| Ride nearer | 0 | 0 | 0 |
| Raised tom | 136.0 | 60.9 | 60.9 |
| Ride farther | 18.2 | 37.4 | 7.7 |

With the raised tom, a rig difference peaked at score time 80.833 s. The
model's largest difference occurred at 64.081 s. The maximum in the 30 fps
frames was 56.7 mm at output time 64.567 s. Body overlap at impact remained
at eight samples, with peak depth changing from 29.514 to 29.526 mm. The
torso proxy maximum rose from 31.053 to 31.066 mm. The rig comparison locates
a motion change, without certifying the displayed hands, skin or clothing.

The farther ride exposed a separate source of instability. Three directions
had saturated at 0.32 rad. Round-off selected a different rotation axis after
a 5 mm edit. The largest required turn was still the right crash in both
layouts. Ranking before capping kept that axis and preserved the other five
observed setup directions. Two mirrored regression tests failed before the
fix and passed afterward. On the same mount operation in the intermediate
and final builds, right wrist changes above 1 mm fell from 1,272 to 10 of
9,292 samples. Both shoulder positions stayed unchanged in the final pair.
The remaining 7.7 mm peak occurred at output time 46.000 s. At 85.433 s
the reference and final results differed by 37.4 mm, while the final mount
alone changed the wrist position by 0 mm.

### Reproduction and limits

- The production WASM and web builds, formatting, Clippy with warnings denied,
  534 Rust tests, 1,053 web tests in 118 files and the paired document check passed.
  The fit tests also exercise a 10 mm alternative, a pinned stand, the reverse
  mount, a non-clear starting assembly and exhaustion of the shared budget.
- Chromium 156 exercised approval, decline, static-only review, blocking,
  keyboard navigation, cancellation, worker failure, retry, playback and undo.
  The short cases included the fitted second public sample, Studio Groove,
  Posture Study and the interpretation exercise. English, Korean and Japanese
  narrow checks used desktop browsers. Physical phone behavior remains untested.
- The actual comparisons used 37 identical locked shots per side. A fourth
  comparison and the last 20 s of the 53.4 s excerpt explicitly show the
  rejected first proposal. Four full 30 fps H.264 comparisons decoded to
  6,116 frames each. All 28 audible stereo windows per file through 199 s and
  all 30 excerpt windows matched the supplied recording with zero sample lag.
  Undo of the nearer ride reproduced all 6,116 decoded source frames.
- Two silent close-ups used matched alternative camera tracks. Each selected
  source frame was checked against the complete decode before slowing playback.
  The three-column view separates the reference result, final starting layout
  and final mounted layout. All recordings, projects and captures remain local.

## Raised tom and arm motion

This check compares the phase 2 engine at `dac9533` with `c732227`
(planner v75) on the same machine. Use the shared character, score, recording,
seat and 59-shot project from the previous check. Prepare each version
from the original inputs. Rebuild older prepared data. Exact project replay
requires the matching saved engine. Check the
[arm and grip constraints](../../specs/architecture/rig-contract.md#hands-feet-and-repeatability)
and the [transfer solver](../../specs/architecture/engine-contract.md) together.
A raised outside stroke can turn around the wrist without sweeping the shaft
as far sideways. If a long transfer fails, the planner can retry from feasible
points on the route. Timing and source contacts remain constraints in both cases.

1. Start with the floor tom on three legs at Y = 80 cm.
2. Move only this tom to 82 cm. This raises its 156 targets by 20 mm.
3. Review and approve the same clamp proposal in both builds. This moves
   the ride by +5 mm along X and rotates its stand 15°. The score has no
   ride hits, so this cannot test relocation of a played ride.

The original time and assignment of each of the 1,720 hits stayed fixed.
The fallback camera and look-at Y each rose 6.67 mm with the manual height
change in both builds. The shot track, lock, playhead, seat, pedals and
recording stayed fixed. Saving with the clamp pending kept the adjusted
project. Within each build approval retained every hit and all 2,135 planned
contacts. Undo restored the entire saved adjusted project.

Across builds all hits still matched for each layout. At 82 cm with the
clamp, 31 derived contact records changed. Five switched the contacting
part of the stick. One of those also changed the playing surface, from an
open hi-hat bow with the tip to the edge with the shoulder at 176.135 s.
These are changes to the contact description used for playback.

### Measure sensitivity to layout

Sample world positions after the character adapter. At each of
9,292 matching score times, measure the 3D distance between the wrist positions in
two layouts within one version. The times include all 6,116 output frames,
hits and nearby instants. A smaller distance indicates less sensitivity to
the layout change. It cannot establish smoothness during playback.

| Change or score time | Phase 2 | Phase 3 |
| --- | ---: | ---: |
| Height, right wrist maximum | 231.6 mm | 145.8 mm |
| Height, right wrist 95th percentile | 48.1 mm | 48.9 mm |
| Height, right wrist over 75 mm | 167 | 147 |
| Height, left wrist maximum | 229.5 mm | 182.4 mm |
| Height, left wrist 95th percentile | 50.6 mm | 48.7 mm |
| Height, left wrist over 75 mm | 149 | 112 |
| Right wrist at 142.582 s | 95.5 mm | 145.8 mm |
| Left wrist at 154.133 s | 229.5 mm | 2.7 mm |
| Right wrist at 158.467 s | 231.6 mm | 37.8 mm |
| Left wrist at 159.633 s | 205.8 mm | 113.6 mm |
| Left wrist at 185.533 s | 182.4 mm | 182.4 mm |
| Mount at 82 cm, right wrist maximum | 60.9 mm | 0 mm |
| Mount at 82 cm, right wrist over 1 mm | 161 | 0 |

Repeat the measurement on a uniform 120 Hz grid of 24,464 samples. With
the height change, the right wrist maximum fell from 240.0 to 159.7 mm
and the left from 230.1 to 182.4 mm. The right wrist exceeded 150 mm at
25 samples before and one after. The left exceeded it at 57 and eight.
The new right-hand peak at 92.825 s falls between video frames. The two
grids capture different instants.

For comparison, measure the distance the right wrist travels between
consecutive 30 fps frames at 82 cm after mounting. Its mean changed from
20.62 to 20.70 mm, its 95th percentile from 67.15 to 67.86 mm and its
maximum from 322.65 to 336.50 mm. Both peaks end at output time 153.667 s,
within an 81 ms transfer from the low tom to the right crash. That fast
motion remains a separate issue.

With both layouts at 82 cm, mounting changed the engine's right wrist by
up to 136.0 mm in phase 2. In phase 3 all 77 rig values matched across
the mount operation at 49,986 distinct instants including a 240 Hz grid.
Both adapted wrists and elbows matched as well. At all 9,292 comparison
times the candidate reproduced the rig values in shuffled order and after
prepared-data restore. Each version used its own kit and engine.

### Separate the torso check from the visible surface

After mounting at 82 cm, the planner reported 16 core penetrations up to
31.1 mm before and zero after. The expanded grid of 49,986 instants found 28
up to 30.8 mm before and zero after. The smallest remaining clearance on
that grid was under 0.001 mm. The separate body and stick check at impact
fell from eight hits (29.5 mm maximum) to six (3.4 mm). Posture samples fell
from 42 to 28. The stick still crosses the equipment proxy by 2.1 mm at
92.988 s. The broader equipment check fell from 11 to 10 samples and retained
a 25 mm maximum.

Inspect the skinned right forearm, upper arm and torso at 120 Hz for
±150 ms around 20.678 and 142.558 s (37 poses per window and layout).
Include visible triangles with at least 65% weight on the selected region
at each vertex. Minimum forearm gaps changed from 21.0 to 84.3 mm and
51.5 to 45.0 mm. Minimum upper arm distances changed from 7.6 to 7.7 mm
and 7.5 to 6.6 mm. Neither window showed a surface intersection in either
build. Both gaps narrowed in the second window. This check excludes shared
shoulder seams and hair and covers only the two windows.

### Controls and actual output

Use the original 80 cm tom as a control. The impact check here increased
from six hits (2.7 mm maximum) to seven (3.0 mm). Repeat from 80 cm with the
ride at Z = 53 or 65 cm and approve the extra +5 mm along Z. Both retained
the playhead, seat, pedals, hits, assignments, contact events and undo within
the candidate. The engine's maximum right wrist difference across mounting
was zero at 53 cm (9,294 times) and 0.122 mm at 65 cm (9,292 times).
At 53 cm the posture count fell from 642 to 485, while the seven impact
warnings deepened from 4.4 to 6.2 mm at worst. The 65 cm impact figures
matched the 80 cm control. The changes are specific to the measured cases.

All 542 Rust tests passed in release mode. Formatting, Clippy with
warnings denied, WASM and production web builds, 1,053 web tests in 118
files and paired document checks passed. Chromium 156 exercised the layout
editor, approval, undo, project reload, playback and export. The measurement
and production builds used byte-identical candidate WASM.

The private video comparison used the same 37 locked cuts for every layout.
Four normal-speed H.264 files decoded to 6,116 frames each at 30 fps.
We compared each panel to its source at reduced resolution across all frames.
The worst frame's mean absolute difference stayed below 0.7 on a 0–255
grayscale. At 14 audible times through 199 s, both channels of each file
matched the supplied recording with zero sample lag. The song clock is
0.5 s behind output time. A separate silent 95.4 s comparison uses 120 Hz
poses at quarter speed and held comparison frames. For the twelve close-ups, all
4,872 comparisons with matching instants on the two reference grids agreed
within 0.001 mm. Media and projects remain local.

## Fast transfers and the waiting hand

Compare the phase 3 engine at `c732227` with `5db9edd` (phase 4, planner
v76) on the same host. This is a local evaluation of the
[hand transfer rules](../../specs/architecture/hand-transfers.md). The kit,
shared character, 59-shot project, source performance, recording and seat
are the same as in the preceding check. Repeat the 80 cm start, 82 cm on
legs and 82 cm on the ride stand. The stand change still moves the unplayed
ride by 5 mm along X and turns its stand by 15°. Export all three layouts
in both engines using the same 37 locked shots.

### Timing, contact and replay

All 1,720 hits retained their time, velocity and limb. Raising the floor tom
moved just its 156 targets up 20 mm. In both builds, saving while the
proposal was pending and undoing the applied mount reproduced the adjusted
save. The seat, pedals, playhead and recording stayed fixed. Approval left
all hits and 2,135 planned contact events unchanged within each build.

For a fixed layout the hits also matched across versions. At 80 cm one
derived contact point shifted 3.07 mm on the same crash edge at 106.267 s,
still using the stick shoulder. At 82 cm the entire contact list matched
between builds with either support.

Recreate each candidate plan from the source and separately restore its
prepared data. Reuse the phase 3 engine for the phase 3 saves. The prepared
format remains 11 but v75 caches must be rebuilt. Check all 77 rig values
in shuffled order and on restore at 9,292 instants including every output
frame, source hit and selected nearby times. All values matched within a
version. On the expanded grid of 49,986 instants including 240 Hz samples,
mounting at 82 cm changed none of the 77 values in either version.
Maximum measured bone length error stayed below 0.001 mm.

### Fast right-hand strokes

Measure the 3D displacement between adjacent output frames at 30 fps
using the raw wrist after mapping to the character. Also sample the
adapted wrist, elbow and stick tip at 960 Hz inside each transfer. The
table uses the 82 cm setup. The leg and stand wrist and elbow positions
matched on the 120 Hz grid. The 960 Hz measurements use legs.

| Low tom → right crash in song seconds | Gap | Peak wrist step, mm | Peak wrist speed, m/s | Peak elbow speed, m/s | Peak tip speed, m/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| 41.620231 → 41.704030 | 83.799 ms | 292.6 → 249.0 | 13.01 → 8.54 | 12.01 → 7.50 | 14.41 → 11.54 |
| 74.901585 → 74.985156 | 83.571 ms | 304.2 → 247.8 | 10.67 → 8.63 | 9.66 → 7.41 | 14.06 → 11.60 |
| 153.103958 → 153.185039 | 81.081 ms | 336.5 → 276.1 | 12.73 → 9.10 | 9.85 → 7.78 | 14.82 → 11.44 |

In the last transfer the adapted wrist traveled 553.9 → 547.3 mm within
the 960 Hz samples. Its RMS acceleration fell from 883 to 512 m/s². An
independent engine check at ≥7,680 Hz including the exact ends measured
a highest tip speed below 12 m/s across the three intervals at both heights.
Engine and character joint speeds need not agree. Across the three
transfers at both heights the largest change in peak adapted wrist swing
was below 0.6°.

The largest step at 80 cm fell from 324.2 to 270.1 mm. At 82 cm the whole
song mean changed from 20.699 to 20.697 mm.
The 95th percentile rose slightly from 67.86 to 67.91 mm. The change is
most apparent in the fast strokes. The video shows the right arm extending
earlier as it leaves the tom and covering less of the path in a single frame.

### Height sensitivity of the left hand

Compare the same wrist at the same instant on legs at 80 and 82 cm. This
distance measures sensitivity to height. Use 24,464 uniform samples at
120 Hz, including 6,404 samples from 150 s to the end.

| Song time or measure | Phase 3 | Phase 4 |
| --- | ---: | ---: |
| 47.633 s | 136.7 mm | 136.7 mm |
| 159.633 s | 113.6 mm | 58.6 mm |
| 161.792 s | 135.0 mm | 61.1 mm |
| 161.883 s | 82.4 mm | 97.5 mm |
| 185.533 s | 182.4 mm | 24.0 mm |
| Maximum from 150 s | 182.4 mm | 97.5 mm |
| 95th percentile from 150 s | 60.3 mm | 56.8 mm |
| Samples above 75 mm from 150 s | 155 | 93 |
| Samples above 150 mm from 150 s | 8 | 0 |
| Whole song maximum | 182.4 mm | 136.7 mm |
| Whole song samples above 75 mm | 362 | 216 |

On the 9,292-instant grid the maximum also fell from 182.4 to 136.7 mm,
with 112 → 66 samples above 75 mm. The right wrist maximum remained
145.8 mm on that grid and 159.7 mm at 92.825 s on the 120 Hz grid.

The two left-hand paths agree more closely on the return from the crash
at 159.252 s. From 159.25 to 160.20 s the peak 30 fps step at 82 cm rose
from 29.5 to 55.7 mm, close to the unchanged 54.7 mm at 80 cm. Around
161.8 s the peak height difference moved later in the stroke. The
comparison includes the worse instant as well as the earlier improvement.

### Contacts and visible surfaces

Separate the planning warning at an assigned hand strike, the sampled
wrist-to-tip envelope between hits and the rendered stick mesh. Count
negative engine samples below −0.001 mm. Multiple strikes at the same
instant contribute one sample.

| Check | 80 cm, phase 3 → 4 | 82 cm, phase 3 → 4 |
| --- | ---: | ---: |
| Body or stick warnings in 1,040 hand instants | 7 → 0 | 6 → 0 |
| Negative stick envelopes in 49,986 instants | 90 → 55 | 92 → 61 |
| Negative core samples in 49,986 instants | 0 → 0 | 0 → 0 |
| Physical stick-pair proxy penetrations in 49,986 instants | 0 → 0 | 0 → 0 |
| Minimum mesh gap at the 1,040 hand instants | 7.43 → 11.70 mm | 7.41 → 12.30 mm |
| Minimum mesh gap in 2,912 samples | 2.04 → 4.12 mm | 4.92 → 7.43 mm |

Measure all 288 triangles of each visible stick on legs at each height.
The 2,912 instants include all hand strikes and 11 short windows at
240–960 Hz. No sampled stick meshes intersected in either version.
At the snare pair 18.855 ms apart, the first stroke at 131.922035 s
had an envelope gap of −1.82 → 1.89 mm and a mesh gap of 7.43 → 12.34 mm
at 80 cm. At 97.250336 s the old envelope read −3.03 mm even though the
mesh gap was 69.00 mm. The envelope still goes negative between strokes.
The rendered tip and its own planned marker agreed within 0.001 mm at
hand hits. A shoulder or bead contact can occur away from that marker.

Also collect the union of all times on the 49,986-instant grid where
either build flagged the stick pair or a stick against the opposite arm.
Reapply both poses at each of 152 times at 80 cm and 132 at 82 cm. Include
each arm, hand and mixed wrist triangle with at least 65% of each vertex's
weight on the corresponding upper limb. No sampled stick intersected the
other stick or the opposite limb mesh. Negative cross-envelope samples
fell from 79 to 77 at 80 cm and remained at 64 at 82 cm.

Use the preceding 65% skin-weight rule on both layouts on legs. Test 37
poses at 120 Hz in each ±150 ms window. Check the left arm around 24.33,
47.63, 97.25, 106.19, 131.92, 153.15, 159.63, 161.88 and 185.53 s and
the right around 20.68, 24.33, 97.25, 142.56, 153.15 and 185.53 s.
No selected arm triangles intersected the torso in either version.
At 80 cm near 185.53 s the minimum left forearm gap narrowed from 49.5
to 30.1 mm and the upper arm gap from 17.3 to 12.8 mm. These windows
exclude shared seams and hair and do not establish continuous clearance.

At 185.5000–185.5625 s inspect the phase 4 core at 245,760 Hz and probe
near local minima. The lowest observed values were −0.00002 mm at 80 cm
on legs and −0.00176 mm in the mounted 65 cm ride control below. In the
latter 38 of 15,361 samples fell below −0.001 mm. At those two minima the
selected left upper arm and torso surfaces were 13.54 and 13.46 mm apart.

At 82 cm the planner still flags one whole-stick equipment sample at
92.988 s (2.1 mm) and 10 broader equipment samples (up to 25 mm). Posture
counts remain 26 at 80 cm and 28 at 82 cm.

### Controls and output

Keep the tom at 80 cm. Put the ride at Z = 53 or 65 cm before applying
the extra 5 mm along Z. Repeat approval, pending save, undo, shuffled seeks
and prepared replay. Across mounting, the engine right wrist
maximum remained zero at 53 cm (9,294 instants) and 0.122 mm at 65 cm
(9,292 instants). Both controls went from seven impact warnings to zero.
The 53 cm case retained 485 posture warnings and the 65 cm case 26.
As at the starting layout, the crash edge point at 106.267 s moved by
3.07 mm. At 53 cm one more edge point moved 0.98 mm at 184.321 s.

Formatting, Clippy with warnings denied, all 545 Rust release tests,
WASM and production web builds, 1,053 web tests in 118 files and document
checks passed. Five web tests timed out during the first concurrent run.
The complete rerun used one worker and the same time limits. Measurement
and export used matching WASM for each version.

The four H.264 files with audio each decoded to 6,116 frames at 30 fps.
The worst reduced-resolution mean frame difference across all panels was
below 0.57 on a 0–255 grayscale. Both channels matched the supplied WAV
with zero sample lag in 14 audible windows per file through 199 s.
Output time leads song time by 0.5 s. The silent 121.13 s comparison
uses 120–480 Hz poses, with 13 marked comparisons. All 4,384 coordinate
comparisons at times shared with the two grids agreed within 0.001 mm.
Decode checks covered all 3,634 frames and compared the 15 chapter
reference frames. Offline Chromium 156 exercised 79 chapter jumps,
13 round trips between normal and slow playback, 14 links from the table,
frame stepping and looping at desktop size. Layout checks covered widths
of 320, 390, 970 and 1,450 CSS pixels. All captures remain private.
