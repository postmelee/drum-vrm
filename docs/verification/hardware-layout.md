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
