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
