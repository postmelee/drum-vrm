# Kit changes with a corrected WAV performance

## Decision

The score, corrected audio clock and hand assignments survived all five applied layouts on
the shared Jungle Pocket rig. The complete take still has visible problems. A fast left-hand reach
breaks continuity, the ending bends the hands sharply, and the sticks pass through each other in
some transitions. Switching to a fitted rig and back also discarded one accent. Keep the motion
review open.

This local check combines the committed [layout study](layout-transfer-matrix.md) at `bf71e8b`
and [WAV corrections](https://github.com/postmelee/drum-vrm/pull/81) at `dd900d9`. The local
integration commit was `c43ad70`. It uses the rebuilt v76 planner with the same WASM digest
(`209d5525367e…`) as the layout study. In-progress edits in other worktrees were excluded.
The run did not update a shared branch, release or deployment.

## How to reproduce the comparison

1. On macOS arm64 with Node 24.15.0 and Chrome 159.0.8154.113, load the private *Omoide in My Head*
   MIDI and isolated 48 kHz stereo drum WAV. Verify the displayed Jungle Pocket model and shared
   mode. Use the Studio kit, Clean space and gestures. Disable motion blur. Set the hit response to
   65%. Keep the same view, seat and playback clock.
2. Import track index 3 and channel index 9 with the Songsterr Downloader mapping, literal hi-hat
   policy, 20% openness and no count-in override. Attach the WAV, analyze and save before applying
   recommendations.
   Apply once and save again. The 3,097 source hits occupy 1,738 instants. The corrected take
   adds 218 strikes inside the score and 49 in the ending. These are 201 kicks and 66 hand strokes.
   It has 2,536 accent entries. All 3,364 displayed strikes occupy 2,005 instants.
3. Raise the floor tom from 80 to 82 cm. Request mounting it on the ride stand. Discard the proposed
   5 mm X adjustment, retry, apply and restore. Return the height to 80 cm. Also test undo and
   reapply of the recommendations. Save and reopen each take with the same assets.
4. Use the [five measured setups](layout-transfer-matrix.md#what-was-held-fixed) in order. The first
   three used Studio controls. Near and Far used measured project layouts with the same calibration
   path. They differ in both depth and rotation. Swapping only those rotations leaves an unresolved
   ride in both cases. Keep these negative controls outside the accepted layouts.
5. Evaluate the actual displayed rig at every impact and on 24,536 frames at 60 Hz. Include the
   correction overlay, gestures and kit response. Use the WAV clock plus 500 ms of lead-in for
   playback times below. Replay 131 samples from each grid in reverse and compare. Measure wrist
   steps from world positions and test both stick triangle meshes. A projected crossing in the
   camera image alone does not count.

## Timing and stroke controls

The [fixed and quiet reference lists](recommended-corrections.md#measuring-the-recommendation)
came from the earlier analysis of the same files. The new run measured the actual corrected clock
and events. Match distinct instants one to one within 50 ms. The scores measure agreement with
detected peaks. They cannot identify the correct drum, prove a flam or rate animation quality.

| Start layout, shared rig | Fixed F1 | Quiet and paired F1 | Crossing frames at 60 Hz | Frames with hand deviation above 90° |
| --- | ---: | ---: | ---: | ---: |
| Initial audio sync | 79.25% | 77.44% | 9 | 0 |
| Fine timing | 79.79% | 77.96% | 9 | 0 |
| Fine timing and accents | 79.79% | 77.96% | 39 | 0 |
| Fine timing and added kicks | 85.92% | 84.00% | 9 | 0 |
| Fine timing and all additions | 87.80% | 85.85% | 22 | 160 |
| All recommendations | 87.80% | 85.85% | 49 | 160 |

Fixed matches rose from 1,482 to 1,759 against 2,002 peaks. With quiet and paired attacks they
rose from 1,495 to 1,772 against 2,123 peaks. Unmatched instants on both lists fell from 182 to
172. All five layouts produced the same recommended timing results. The stored source hits, their
score times and limbs held across layouts. The attachment and edits survived layout changes.

## Layout and contact checks

| Setup | 60 Hz crossing frames / runs | Exact impact instants with crossing | Largest left / right wrist step at 60 Hz | Planner screen |
| --- | ---: | ---: | ---: | --- |
| Start | 49 / 27 | 0 | 202.1 / 182.1 mm | No warnings |
| Raised | 46 / 26 | 0 | 209.1 / 187.6 mm | Torso path and impact clearance |
| Mounted | 46 / 26 | 0 | 209.1 / 187.6 mm | Torso path and impact clearance |
| Near | 50 / 27 | 1 | 211.0 / 182.1 mm | No warnings |
| Far | 34 / 25 | 1 | 213.2 / 182.4 mm | Arm limits and impact clearance |

All 4,409 measured tool markers per layout were within 0.001 mm of their planned points on the
shared model. This includes 1,962 tips, 20 stick shoulders, 1,382 soles and 1,045 beaters. Of the
total, 468 came from added strokes. There was no measured change on reverse replay. Matching markers
does not establish sleeve clearance, continuous motion or contact with every visible mesh surface.

On the native skeleton the 3,941 original markers also passed. Six added left-hand tom hits missed by
32.75 to 45.32 mm at 0:23.470, 2:39.805, 3:16.390, 4:39.220, 5:06.840 and 6:29.245. Test added
strokes independently on each body. The errors would be invisible in a score-only contact check.

## Where to look on the playhead

- **1:49.583**. Extra stick height brings the sticks together. The accents alone reproduce the
  crossing. Removing their lift and rebound clears it without changing the added hits.
- **2:27.414**. Raising the tom introduces six torso-core path warnings during the transfer to open
  hi-hat. The deepest sampled proxy overlap is about 9.5 mm. Both raised setups also have impact
  warnings. At **3:59.150** watch the release of the third fast transfer.
- **4:05.577**. The stand proposal reports 173.9 mm of maximum right wrist difference on the
  planning skeleton at score time 4:02.221. The largest *between-layout* difference on the rendered
  right wrist over the 60 Hz grid is 137.1 mm at 1:20.433. The proposal and video use different
  clocks, rigs and sampling. Neither quantity measures a one-frame jump.
- **4:11.082**. On Far the sticks intersect at an original hi-hat strike. Accents reproduce the problem by themselves.
  The low overall crossing count on Far hides this exact collision.
- **4:39.220**. On Near the sticks intersect at an added left floor tom strike. Start has crossings on either side.
  At **4:39.250** the left hand sweeps abruptly across the body. Its largest 60 Hz step rises from
  114.0 to 202.1 mm with the added strokes.
- **5:31.550** and **6:44.333**. Left and right hand deviation reach 108.4° and 141.5° respectively.
  The angle measures the difference between hand and forearm directions. It is a cue for visual
  review. The ending still looks strained with accents disabled.
- **5:37.917**. Far has 18 arm-limit samples and a separate 0.6 mm impact clearance warning.

### Checking the ending between strikes

On Start, 150 of the 160 flagged frames follow the last source strike at 6:34.153. The ending
adds 43 hand strokes and six kicks. All five layouts flag exactly 150 frames there, all on the
right. The largest deviation at the 21 right-hand impacts is 87.33°. Of the flagged frames,
74 precede and 76 follow their nearest right-hand strike. Of those, 141 are more than 30 ms from it.
Grouping by nearest strike finds a flagged approach or release around all 21. The native skeleton
has ten flagged ending frames around a single stroke. Review the intervening motion on the shared
rig even when an impact-only test passes.

### Isolating the left wrist jump

The local probe sampled the input pose, the pose immediately before and after `performancePose`
and the displayed wrist. Between 279.20765 and 279.20770 seconds the raw wrist moved 0.0062 mm,
the pre-correction wrist moved 0.0057 mm, and the corrected and displayed wrists moved 29.084 mm.
The number of reach adjustments in [the stroke overlay](../../src/performance-motion.ts) changed
from one to two. Replaying the discrete direction adjustment predicted the output within 0.00004 mm.
The reverse transition moved the displayed wrist 28.756 mm in 50 microseconds at 279.22750 s.
It also happens without accent changes. This discontinuity explains part of the 60 Hz step.
Retest the whole approach and release even if the two small steps disappear.

## Local control for the accent overlay

The Start take has 36 crossing frames that disappear when all accents are neutral. Nine other
frames cross only when those accents are neutral. For each of the 36 frames, identify the approach
and release envelopes that cover its score time using the neighbours on the same hand. Reset just those
directions to zero on a private comparison copy. This changes 22 approaches and two rebounds,
one side of each of 24 accent entries. Leave the other values, source events, added strokes, audio,
timing and layout untouched. This is a diagnostic control selected on one song.

| Setup | Recommended crossing frames | With 24 directional changes | New crossing frames | Exact crossings after |
| --- | ---: | ---: | ---: | ---: |
| Start | 49 | 13 | 0 | 0 |
| Raised | 46 | 17 | 0 | 0 |
| Mounted | 46 | 17 | 0 | 0 |
| Near | 50 | 13 | 0 | 1 |
| Far | 34 | 23 | 0 | 1 |

Start was measured in full again. An additional 606 samples half a frame later, inside the affected
windows and at control positions, went from 32 intersections to one. At 1:49.583 the 1 ms check
within ±100 ms went from 86 samples with an intersection to zero. The other four layouts reused
the same 24 switches without tuning. We measured the covered intervals (±220 ms around the edited
hits) and every 127th position as a control. Each check measured 606 frames and 53 impact instants.
The rest of those four counts reuse the unchanged samples outside the maximum 210 ms envelope.
These checks cannot rule out between-frame collisions or establish performance on a different song.

Start retains all timing matches and marker contacts. The peak wrist steps and 160 flagged hand
frames remain. This control isolates a promising way to constrain stick lift. It does not solve the
reach discontinuity, the ending posture or the two layout-dependent impact crossings.

## Switching bodies and preserving edits

Pause the corrected Start project at 2:27.380. Select fitted motion on the same model and return to
shared. Compare actual saves at all three positions in the transaction.

| Control | Fitted request | Return to shared |
| --- | --- | --- |
| Omoide, Jungle Pocket | 37 assignments change. Three right crash hits lose their hand. | Full 3,097-hit plan restored. 2,535 of 2,536 accent entries remain. |
| Transparent Girl 1 at 0:57, Jungle Pocket | Four assignments change. All 1,720 hits remain assigned. | Plan and state restored. |
| Transparent Girl 1 at 0:57, Godette | Rejected with one warning. The shared take keeps all 1,720 hits. | State preserved. |

The three unassigned hits were on the right crash at 3:35.039, 5:19.413 and 5:31.797. The middle
hit had a −50 approach and −50 rebound. Both values were absent after returning. All 267 added
strikes survived. The plan, audio clock, layout, calibration, view and shot track matched on return.

The [existing guard](layout-transfer-matrix.md#keeping-an-active-performance-on-a-mode-switch)
checks loss of every hand assignment. Partial loss still reaches diagnostics. During the change,
[restoreReview](../../src/correction-panel.ts) filters levels to assigned hits and
[sync](../../src/stroke-review.ts) replaces the active list. On return the former entry is no longer
available. A follow-up should preserve a reversible snapshot or stage the change before dropping
edits. Keep [project validation](../../src/project.ts) strict and never apply dormant accents to
unassigned notes.

### Holding the geometry fixed across engines

Replan the same MIDI against the fitted kit and profile saved by the browser, using the v73
module from `dd900d9` and the v76 module from the integration. Across 3,097 source hits, both
replans exactly reproduce the browser's limb choices, including the same three unassigned crashes.
The fitted save still contains 3,941 contact records, of which 3,938 have planned status.
The other three have unassigned status. Counting records alone would miss the loss.

Apply the same current review restoration code to both plans. Both reproduce the 2,536 → 2,535 →
2,535 sequence. Reapplying the original snapshot restores all 2,536. The local accent control has
the same exposure. The independent replay holds the fitted geometry and the review code fixed.
Only the assignment decision is compared across versions. The historical fit search and browser
UI are outside this replay.

## Engine comparison on the same bodies

Use [layout-transfer-review](../../scripts/layout-transfer-review.mjs) with planner v73 from
`dd900d9` and v76 from the local integration. Hold the shared adapter fixed at the integration.
Load the original score on all five setups with Jungle Pocket, Seed-San and Twist. Turn on wrist
sensitivity. Use the bundled Interpretation score as an independent stick-crossing control.
This comparison uses score time and the original score without the WAV edits. The earlier
playhead checks include the edits.

Both versions preserved the score and limbs on all ten setup and score pairs. Reverse replay
matched at 1,757 positions per Omoide setup and 57 per Interpretation setup on both engines.
Omoide kept all 3,941 planned contacts. The surface points changed on 14 to 21 of them per layout,
including eight to thirteen tool-part changes. The count of impact warnings stayed at 0, 2, 1,
0 and 1 in layout order.

The [transfer screen](../../scripts/lib/review-transfers.mjs) picked the same 19 right-hand moves in
all five Omoide setups. Consecutive hits by the same hand must land on different pieces 45–140 ms
apart. The distance between targets divided by the time must reach 6 m/s.
Group by hand and both original event IDs. Subdivide each interval of the nominal
960 Hz sample grid into four for the peak speed measurement. For frame steps use four 30 Hz
offsets, two 60 Hz offsets and one 120 Hz grid. Classify changes within ±5% separately.
The 285 paired observations repeat 19 moves across bodies and layouts.

| Transfer | Fine peak lower | Within 5% | Higher | Smaller maximum step on all seven grids |
| --- | ---: | ---: | ---: | ---: |
| Floor tom to right crash | 223 | 17 | 0 | 200 / 240 |
| Floor tom to open hi-hat | 8 | 23 | 14 | 0 / 45 |
| Total | 231 | 40 | 14 | 200 / 285 |

| Body | Fine peak lower | Within 5% | Higher |
| --- | ---: | ---: | ---: |
| Jungle Pocket | 77 | 16 | 2 |
| Seed-San | 75 | 12 | 8 |
| Twist | 79 | 12 | 4 |

Every higher fine peak comes from the two transfers around **3:58.326–3:58.416** (eight) and
**3:59.075–3:59.166** (six) on the synchronized playhead. Both higher Jungle Pocket peaks belong to
the second transfer. On Raised the peak rises from 8.88 to 16.46 m/s and on Mounted from 8.90 to
12.26 m/s. Frame timing matters. Shifting the 60 Hz grid by half a frame changes the classification
in 26 of 285 observations. The number of higher frame steps drops from 20 to six. Three peak-speed
classifications also change between the coarse and fine measurements.

In the corrected Jungle Pocket comparison, the 60 Hz right wrist step at 3:59.150 is 182.1 mm on
Start and 179.3 mm on Raised. A 1 ms scan around this transfer finds a higher maximum speed
on Raised, 17.21 versus 13.02 m/s. The sticks intersect during the release from 3:59.221 to
3:59.283 on the 1 ms grid, covering four 60 Hz frames. The same Start window is clear.
Changing the height alone changes how the sticks separate after impact.

Interpretation contains 82 hits and no transfer above this screen. The stick meshes cross on all
15 model and setup combinations on both engines at 1.5667 and 1.575 score seconds, despite zero
warnings at the 57 hand instants. Omoide had no intersections at the 24 sparse probes on the
original score. The full sweep above covers the intervals between these probes.

## Output checks and handoff

The uninstrumented browser export produced 12,268 frames at 1280 × 720, 30 fps, with VP9 and
48 kHz stereo Opus. Decode and compare twelve windows from start to ending with the isolated WAV.
After the 500 ms lead-in, the measured residual lag was zero on a 12 kHz analysis grid in those
windows. The separate local comparison player used 19 paired 1792 × 616 H.264/AAC clips at 60 fps
(2,853 frames). Both audio channels agreed at zero measured lag in 114 checks at 48 kHz. The lowest
normalized correlation was 0.989. Chrome reported no dropped frames on those clips at 1× and 0.25×.
These are playback and alignment checks on this machine.

The private preview can reuse a preparation cache keyed by the inputs before validation by the same
WASM module. Import, fresh analysis and the full export were checked separately. All recordings,
project copies, model assets and comparison media remain local.

- For [project edits](https://github.com/postmelee/drum-vrm/issues/15), add the partial-assignment
  round trip above next to the total-loss case.
- For [phrasing](https://github.com/postmelee/drum-vrm/issues/71), check reach continuity on the
  six added left-hand tom strokes and the approach to the last roll. Screen both wrists, the
  actual sticks and the tool markers before accepting a change.
- For [fit](https://github.com/postmelee/drum-vrm/issues/18), repeat the raised open-hi-hat
  transfers and the two displaced ride positions against the next committed rig revision.
  Check the original and corrected performances separately.
  Carry the independent Interpretation crossing as a control.
- Type checking, 1,054 tests across 117 files and 29 script tests passed.
  All 64 selected Rust checks passed on the local integration (481 other tests filtered out).
  The findings above require browser and media checks beyond those tests.
