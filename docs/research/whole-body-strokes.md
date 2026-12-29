# How drummers prepare an accent and move across the kit

Research and proposed experiments, 2026-12-26. See the [v70 measurements](../verification/whole-body-v70.md) and the [current technique contract](../../specs/architecture/performance-expression.md). This note proposes no change to MIDI interpretation or the public app.

## What to watch

Start with a side view of an accent preceded by a quiet note. Watch the grip begin to travel while the tip finishes the quiet stroke. Near the top of the next preparation the hand can turn down while the stick is still rising. The tip then accelerates through a much larger arc than the grip. On the way out, the next note determines whether to let the rebound grow or contain it.

Switch to a front three-quarter view for a fill. Track the two shoulders as a pair, the small motions of the supporting hand and the destination of the leading hand. The chest can cover several hits in one turn. On a steady repeated stroke, look for the opposite behavior. The stick can move vigorously while the upper arm stays relatively quiet.

## Human evidence and its limits

| Study | Observation | Implication to test |
| --- | --- | --- |
| Sofia Dahl, [Striking movements](https://vbn.aau.dk/ws/files/65339564/Dahl_J_AST_review_submi.pdf), 2011, Figs. 1–4 | The hand can lead the stick during preparation. With time available, louder strokes tend to start higher and arrive faster. At high rates, the rebound becomes part of the next preparation. In the accent study some players started preparing during the preceding note. | Separate hand travel, shaft rotation, arrival speed and rebound. Fig. 2 shows one player's dynamics. It supplies no MIDI-to-centimetre conversion. |
| Dahl, Grossbach and Altenmüller, [Influence of tempo on timing and preparatory movements](https://vbn.aau.dk/ws/files/56213806/DahlGrossbachAltenmueller2011_ISPS.pdf), 2011, Fig. 1 | In the illustrated player's slow trial the wrist led the stick. In the fast trial the wrist peaked close to impact. | Let the relative timing depend on the available interval. This small study cannot supply a fixed joint delay. |
| Altenmüller, Trappe and Jabusch, [Expertise-related differences in cyclic motion](https://doi.org/10.3389/fpsyg.2020.538958), 2020, Fig. 4 | Two experts, eight students and five beginners played a pad with the right hand. In the expert example, the stick moved relative to the hand and the wrist could already be rising as the tip descended. Shoulder and elbow motion was small. | A fast local accent can use a compact grip path. Reaching a distant crash is a separate task. |
| Takiyama, Hirashima and Fujii, [Transition between individually different and common features](https://doi.org/10.3389/fspor.2022.923180), 2022 | Seventeen professional drummers performed isolated snare strokes. Individual variation was prominent early and in mid-flight, while patterns converged near impact. | Keep contact constrained. Vary the preparation and release coherently across a phrase. The study does not specify styles for full-kit grooves. |
| Godøy, Song and Dahl, [Exploring sound-motion textures in drum set performance](https://vbn.aau.dk/ws/files/296100512/SMC17_p145.pdf), 2017, Figs. 3–5, pp. 149–151 | In a professional player's fill, one hand prepared higher than the other, the torso turned right, hands tended to lead the sticks, and the arms returned to the snare. In an accelerating bass-pedal example, the foot trajectory changed shape and decreased in amplitude. | Use a destination over multiple hits. Check both feet while turning. The direction and amplitude in this single take depend on the layout and performance. |
| Latreille and Azar, [High-velocity cymbal crashes](https://doi.org/10.7575/aiac.ijkss.v.11n.2p.1), 2023 | Five drummers were studied with EMG. Only maximal-effort trials had video-confirmed double pulses associated with crashes. | Test upper-arm contribution on emphatic reaches. EMG does not imply two visible torso pulses or a second strike. |
| Burger and Wöllner, [Drumming action and perception](https://doi.org/10.1177/20592043231186870), 2023 | One professional varied movement size and dynamics independently. Larger movements were generally perceived as more expressive. | A later visual style setting could vary anticipatory motion independently of audio. Expressivity ratings alone cannot establish realism. |

These are observations and engineering interpretations. No motion, audio, figures, trained model or code from these works was incorporated. The [local cymbal study](stick-articulation-and-motion.md) provides a separate observation about elbow and hand timing.

## Recommended experiments in order

### 1. Restore a readable attack when the stick has time to rise

For [#71](https://github.com/postmelee/drum-vrm/issues/71), start with ordinary snare centers. Record the requested and accepted trajectory at each stage, including the reason for rejecting an individual stroke or a return arc. Keep the current route as a fallback. A failed joint or clearance check must still prevent adoption.

* Measure tip height over the local plane, shaft elevation, actual hand orientation relative to the forearm, grip translation and inward speed relative to the surface separately. For a shoulder hit, track the correct shaft station. Measure approach and departure one-sidedly.
* Preserve the fast rolls that already read clearly. On longer intervals, test a larger preparatory arc and a later acceleration peak independently. A high arc can still ease to a stop on the head. Test retaining a reduced terminal attack even if the larger rotation fails.
* Try the current path, a wrist-led variation and an arm-assisted variation on the same input. Select a safe combination for neighboring hits together. Compare final hand, shaft and elbow paths across the run and against the current result. A change in available space should produce a graded change of motion.
* Use both absolute velocity and contrast within the same hand, surface and phrase. Keep a quiet passage quiet. A flat-velocity source provides little evidence for expressive accents. Do not invent loud notes or depend on shot changes.

| Same-hand pair | Desired silhouette | Failure to inspect |
| --- | --- | --- |
| Loud → loud | Let the rebound carry the next preparation when time permits. | Two separate lifts, a pause on the head or full-arm pumping. |
| Loud → soft | Peak early on release and keep the next tip low. | A ghost note inheriting the preceding full stroke. |
| Soft → soft | Small tip loop with a quiet elbow and a stable grip. | Large sideways loops or rigid wrist motion. |
| Soft → loud | Begin raising the grip during the tap when feasible, let the tip finish low, then turn into the accent. | First tap grows louder visually or the whole chain rises and falls in lockstep. |

For a continuous roll, compare the two hands together and retry with the starting hand reversed. Test a balanced lower pair of arcs when only one large arc fits. Preserve real differences from sticking, geometry and accents. Avoid a symmetry requirement.

### 2. Separate repetitive playing from travelling

On steady hats or ride, compare the default sideways return with a narrower path when the other stick has no crossing demand. Keep the full escape lane when needed. Compare small top/bow taps with broader edge/shoulder accents only where that contact is permitted. Preserve explicit edge, bell, rimshot and cross-stick intent. For a crash, test a glancing exit toward the next target under the [contact rules](stick-articulation-and-motion.md).

For doubles, test one shared arm preparation and two distinct tip attacks, with a controlled second rebound. For a flam, coordinate two hands and keep the grace stroke small. Distinguish an authored double from two unrelated hits. MIDI velocity alone cannot identify finger control or a particular named method.

The [humanoid adapter](../../src/rig-humanoid.ts) derives hand rotation from tool rotation and a calibrated transform. A later grip experiment could introduce a small, separately validated stick rotation about the fulcrum and compensating finger motion. This requires a new tool-to-hand relationship in the physical model, marker checks and restoration. It cannot be simulated safely by rotating the visible stick after solving the arm.

### 3. Let the torso carry a phrase

* First compare the current yaw interpolation with a bounded, shape-preserving cubic using neighboring slopes. Retain zero speed at genuine holds and reversals. Recheck every intervening reach and clearance. The same knot angles can produce different shoulder positions between knots.
* Then test looking ahead to a cluster of destinations, weighting sustained travel and the landing more than a single passing note. Keep the pelvis supported. Allow a small forward inclination or side bend only where the seated solver can recover both arms. Let the reaching clavicle advance as the other arm continues its shorter path. Unwind toward the next position over the release.
* Use one physical torso target for both arms. Reconcile it with shared shoulder reach, rest, crossing, bell and choke corrections before adding any lean. Preserve the current absolute-time head and eye cues. During a fill, look toward the landing and avoid chasing every intermediate stick.
* Keep the legs anchored to pedal geometry. Check the independent ankle, knee, toe and pedal trajectories in fast kick passages and with an open hat. Separate heel support and pedal release decisions from expressive trunk motion. After a rest, prepare the next destination without snapping to a common idle pose.

### 4. Decide by comparison

Freeze the control before changing gains. Run the [repeat and fill probes](../verification/whole-body-v70.md), then a held-out performed take, the full demo, Tunnel and Andromeda. Inspect both hands in the same shot. Use Clean, fixed side and front three-quarter cameras at normal speed first, then quarter speed for diagnosis. Compare with sound and muted. Record which accents remain legible, whether elbows pump, and whether the chest follows the whole fill.

Preserve source times, velocity, assignments, count-in, contact roles, bone lengths, sole support and the existing posture and clearance limits. Compare ordered, shuffled, restored and export samples on the native and preferred shared rig, then the full profile matrix. Check actual sleeves separately. Compare first playback, transition to refined motion and editor readiness separately. Keep [#18](https://github.com/postmelee/drum-vrm/issues/18), [#23](https://github.com/postmelee/drum-vrm/issues/23) and [#20](https://github.com/postmelee/drum-vrm/issues/20) distinct from the repeated-stroke work.
