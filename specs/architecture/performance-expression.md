# Technique and constrained performance expression

**English** · [한국어](performance-expression.ko.md) · [Architecture overview](overview.md)

Musical intent, physical fit, playing technique and optional [head and eye movement](studio-runtime.md#head-movement-and-gaze)
are separate layers. The original
[ADR 0006](../../docs/decisions/0006-technique-and-expression-foundation.md) preserves the
proposal's scope, T01–T09 identifiers and acceptance reasoning.
The [MIDI interpretation contract](midi-interpretation.md) owns source evidence,
mapping and the distinction between explicit intent and inferred controls.

## Evidence and interpretation

Keiichi Nagata's Yamaha DTX402 Series instruction (I01) provides educational examples
of setup, grip, strokes and pedal use. Riley Warren's grip guide (I02) and Dr. Dave
Gerhart's snare instruction (I03) broaden that context. Exact authors, locators and
rights are maintained in the [instruction source register](../../docs/performance-foundations.md).

Teaching examples motivate independent engineering rules; they do not provide joint
limits, motion-capture ground truth or the project's expression algorithm. Preserve
contextual alternatives rather than turning a beginner example into a universal law.
No source photos, scores, recordings or motion data are product assets by this design.

## Layers and owned meaning

```mermaid
flowchart TD
  M[Immutable MIDI events] --> V[Voice and physical instance mapping]
  B[Measured body and kit] --> C[Calibration]
  T[Grip, sticking and pedal technique] --> P[Constrained motion plan]
  X[Optional expression budget and cues] --> P
  V --> P
  C --> P
  P --> E[Absolute-time evaluation]
  E --> R[Common rig adapter]
  R --> Q[Actual contact, posture and clearance checks]
```

| Layer | Meaning | Implementation boundary |
| --- | --- | --- |
| Music | Source event identity, note, velocity and time | Preserved by the engine |
| Mapping | Musical role/articulation and intended physical piece | Explicit profiles and physical-piece identity exist; full articulation mechanics remain incomplete |
| Fit | Measured body, seat, target layout, grip and sole frames | Common profile, session calibration and explicit static kit fitting exist |
| Technique | How fingers, wrists, limbs and supports perform a stroke | Target-dependent wrists, ready poses, velocity-dependent strokes, phrase assignment and shared kinematic footboard/hi-hat motion exist; full styles are incomplete |
| Expression | Additional feasible preparation, recovery, body/gaze emphasis | Proposed 0–100 control, not a current runtime feature |

A louder-looking gesture does not change source velocity or audio. A palm-up option
does not establish traditional grip, which also requires asymmetric hand/finger roles.
Right-hand-hi-hat preference does not establish collision-safe crossed-arm playing.

## Traceable rule families

The T identifiers retain their identity from ADR 0006. The proposed representations
below are design concepts, not a shipped JSON schema.

| Rule | Design responsibility | Required observation |
| --- | --- | --- |
| T01 Setup | Body/seat/kit calibration from measured proportions | Reach and clearance without stretched limbs |
| T02 Grip | Hand-local frame, fulcrum/tool relationship and optional fingers | Real attachment plus wrist/forearm relation |
| T03 Ready/stroke | Instrument-specific ready, preparation, contact, rebound and transfer | Repeated snare does not detour through a generic torso rest |
| T04 Heel-down | Heel support and ankle-led motion following the pedal | Plausible heel/forefoot support, not merely a fixed ankle |
| T05 Heel-up | Forefoot support with allowed heel lift and coordinated joints | Support maintained while ankle/knee may translate |
| T06 Release | Independent pedal hold/rebound and hi-hat pressure/aperture | Do not infer release solely from heel mode or note-off |
| T07 Sticking | Crossed/open/mirrored preferences and explicit overrides | Shared simultaneous-hit clearance and infeasibility diagnostics |
| T08 Contact mode | Tip or shaft region with a surface point/normal | The appropriate part of the tool contacts the intended surface |
| T09 Phrase context | Deterministic timing hints and explicit accent cues | Emphasis preserves event identity and time |

The implemented subset now includes common static fit and target-dependent neutral
wrists (T01–T02), instrument-relative ready poses and velocity-scaled lift/pitch (T03),
explicit short open/close hi-hat control (T06), and a bounded phrase beam that can
alternate available hands during rapid snare/tom repetitions and mixed fills (T07/T09). The
[engine](engine-contract.md), [calibration](calibration.md) and
[MIDI interpretation](midi-interpretation.md) contracts own their precise behavior.

[Equipment/contact](equipment-contact.md) adds deterministic articulation regions,
whole-stick equipment checks and an explicit mid-shaft count-in gesture. These
are bounded contact approximations, not complete T08 shaft/rim mechanics or the
proposed expression budget. [Primary contact research](../../docs/research/articulation-and-tool-contact.md)
explains why a relaxed setup and region-specific approach take precedence over
universally raising elbows or moving every target to the nearest edge.

These approximations do not establish measured heel/sole support, biomechanical
push-pull, collision-safe crossed arms, articulation-specific rim/shaft contact or
manual sticking styles. Velocity is an input to motion amplitude, not proof of a
particular technique. The separate [audio path](audio-export-contract.md) can use
synthesized drums or an aligned user WAV without changing gesture semantics.

## Stroke articulation

[Stroke selection](../../crates/drum-engine/src/stroke_technique.rs) runs after
the two arms have routes and again on prepared restore. It uses the same
numeric profile in both directions of playback. The [teaching sources and
recorded motion](../../docs/research/stick-articulation-and-motion.md) guide the
choice of contact. The thresholds and angles below are engineering choices.

* On measured, hand-calibrated kits, an explicit cymbal edge, a crash-family
  articulation or a plain open/closed hat with velocity at least 96 can use
  the [stick shoulder](equipment-contact.md). Pedal position controls height.
  Infer no shoulder from an explicit bow or bell. The upper lip, the incoming
  shaft direction and the steepest nearby outward descent determine the
  pitch. Limit both pitch and correction to 0.42 rad. Preserve the routed
  tip when no valid radial profile or feasible shoulder path exists.
* For tips, measure the axis from the local tangent. Aim heads at
  −0.11 − 0.08 × velocity/127 rad, rimshots at −0.065, ride bells at −0.16,
  and ride bow and hats at −0.075. Apply 45% of the difference capped at
  ±0.065 rad. Retain the routed pitch for cross-stick and crash fallback.
  [Measured snare constraints](equipment-contact.md) can refine these initial choices.
  The review angle is the displayed
  grip-to-tip elevation from the **instrument plane**, positive toward its
  upper normal. It differs from the direction of travel and the bow tangent.
* Allow 49% of each adjacent same-hand gap up to 110 ms. Skip this adjustment
  for gaps below 22 ms and tightly spaced two-hand rolls. A
  shoulder needs at least 45 ms per side. Check arm reach, palm, posture,
  upper body, both sticks and equipment at impact and at up to 5 ms spacing.
  Check shoulder contacts every 0.25 ms within that first interval and
  reserve 0.4 µm along the support normal for Float32 rounding. Rejected
  adjustments leave the earlier route available. During a guided right-arm
  recovery, a crash played with the tip at the routed pitch only changes
  the pose within 80 ms on each side. Check that shorter envelope for the
  rebound. The full return retains its own path checks. Sampling does not
  prove continuous clearance.
* The procedural acoustic snare can propose a separate `rimshot`, `rimshotEdge` or
  `sideStick` correction even for a flam. Require 30 ms on both sides and
  check windows capped at 65, 50 and 35 ms in order. Keep the first safe
  result with wrist shares of 0.28, 0.15 and 0 respectively.
  For a [central rimshot](../../crates/drum-engine/src/snare_bead.rs), fix the head target under
  the bead's 14 mm section. Preserve heading and bisect the tip-to-butt pitch
  over 0–0.08 rad for 22 steps, aiming for 0.4 µm of shaft clearance above the hoop.
  Require a turn of at most 0.42 rad, all taper stations clear of the head,
  contact on the cylindrical shaft and less than 1 µm of gap. Otherwise keep the routed tip.
  After a shared grip turns, preserve the pitch error relative to shaft tangency at
  the new heading. Limit the correction to ±0.065 rad, weighted by the bead anchor.
  For a rejected central stroke, retry the first two windows at each additional
  upward approach rate of 0.25, 0.50 and 0.75 m/s. Finally try a 0.02 rad
  outward heading change on the first window with the same shortest-swing limit.
  For a flam preceded by an opposite-hand centre hit on the same snare and
  point (within 1 µm) by 12–45 ms, try a [paired release](../../crates/drum-engine/src/snare_bead.rs).
  Reserve 65 ms after the leading hit, excluding any existing stroke correction
  or next approach. Use a 0.15 wrist share and try outward/backward speed pairs
  (1, 1), (1.5, 1.75), (2.1, 1) m/s in order. Extra displacements use each
  rate times `|t| × (1−p)³`. Require both strokes to pass and sample the release
  at ≥4,000 Hz for 3 mm stick separation and both sticks clear of the hoop.
* A [cross-stick grip](../../crates/drum-engine/src/cross_stick.rs) can replace the ordinary side-stick pivots.
  Group consecutive same-hand side sticks on one snare when targets agree
  within 1 µm and spacing is 90–650 ms. For an adjacent ordinary same-hand hit reserve
  the gap minus 90 ms, capped at 420 ms. For another side-stick run reserve
  49% of the gap up to 360 ms. Use 360 ms at a free end. Require at least
  180 ms on both sides and an axial tip extension of at least 200 mm.
  Retain the hit target and MIDI time. Record the actual support as the primary
  `stickBead` point. First rotate the support 52.5° toward the other hand,
  turn 0.93 rad from the inward radius and leave 50 mm from grip to hoop.
  With an adjacent ordinary hit also try 80% of the radial distance, 60° and
  0.97 rad. Finally try full radial distance, 45° and 1.12, 1.17 or 1.22 rad.
  All alternatives use 40 mm from grip to hoop. Require 80–190 mm from tip
  to grip and a slide of at least 120 mm. Check taper clearance at impact
  and maximum lift. Reserve 60 ms before and after the run for bead support.
  Smoothstep the slide, forearm pole, grip orientation and wrist in the remaining
  time. Let w be half the inter-hit gap in ms, or 65 ms outside the run.
  Divide time to the nearest hit by w and cap at one to obtain p. With a = p(2−p),
  pivot by `min(0.08, 0.055w/65) × a × (1 + clamp(w/130 − 1, 0, 0.8) × (1−a))` rad.
  Check the impacts, the
  inspection grid and at least 400 Hz, including both arms, the other hand,
  equipment, hoop, 1 mm core and 3 mm stick separation. Reject active cues.
  The rig derives slide from the wrist-to-tip vector in tool space. Require
  lateral residuals below 1 µm, shortening above 1 µm and at least 80 mm
  of remaining grip distance within 1 µm. Move the full stick and tip marker
  together. Shared attachment fades out ordinary heading changes over the
  first 120 mm of slide. Recompute the socket at every seek.
  Over the same 120 mm, smoothstep between matched and open finger rotations for complete finger chains. Keep the thumb opposed, guide the index along the shaft and fan the remaining fingers over the head. Compute both poses at attachment from measured links. They do not guarantee skin or cloth clearance.
* For the fallback side stick, the shaft from tip to butt must rise by 0–0.42 rad.
  Keep the routed angle if hoop clearance is at least 0.8 mm. Otherwise
  try raising the shaft to 0.025 rad above tangency with a 0.065 rad limit.
  Keep the tip planted for the inner 20% of each accepted window. The
  butt lifts by up to 0.065 rad as the support fades out. Check the
  actual gap separately. This motion alone cannot establish a butt strike.
  [Connect consecutive supports](../../crates/drum-engine/src/side_stick.rs) on the same hand and snare
  if both pivots passed, the points match within 1 µm and the gap is 90–650 ms.
  Interpolate the hand rotation and elbow pole with smoothstep. Lift by 0.065 rad
  (retry at 0.035) over at most 120 ms or half the interval on each side.
  Check at 400 Hz or finer and at inspection times. Require reach, orientation,
  anatomy, 1 mm core and 3 mm tool-pair clearance, and clear equipment and hoop.
  Keep the original travel if the support fails.
* A shared grip can turn the shaft around the bead.
  [Rim pitch transfer](../../src/rig-snare.ts) uses the nearest same-hand hit
  within 65 ms of an edge rimshot. It computes tangency for the old and
  new headings on the 25–70 mm taper against the measured hoop. The local
  search uses 18 refinements across ±8 mm transverse to the heading. Apply
  at most 0.065 rad of pitch correction while preserving the reference
  angular error and fading at the window ends. Reject a missing hoop, an
  unsupported taper, an incompatible impact pitch or insufficient head
  clearance. Keep the tip fixed and rotate the wrist offset with the shaft.
  Check the resulting attachment independently because reach and grip
  adjustments still follow. A native contact alone cannot certify it.
* Use the available time on each side of impact, capped at 80 ms per side. For signed time `t` in seconds relative to impact, window `w` and phase `p = min(1, |t|/w)`, the lift is `speed × |t| × (1 − p)³` metres. With `v = velocity/127`, speeds are `0.44 + 1.50v` before and `0.25 + 0.90v` after impact in m/s.
  Sample routed wrist height at impact (`y`) and 4 ms before and after (`a`, `b`). Divide `2y − a − b` by the sum of both available lifts at those samples. Clamp this fraction `c` to 0–0.42 and use zero for no lift.
  The wrist takes `c + (0.28 − c) × smoothstep(0, 0.42, p)` of the lift. This softens a sudden downward exit. On a constant-speed route the stick reverses without adding wrist speed at impact. The remaining lift drives stick rotation, damped with a 40 mm lever scale for near-vertical grips.
* [Connected strokes](../../crates/drum-engine/src/sticking.rs) use neighbors on the same hand within 350 ms on the same piece, instrument and articulation, with targets less than 20 mm apart. Include center snare, closed/open hats (including bow) and ride bow.
  For next minus current velocity `d`, peak at `0.5 + 0.17 sign(d) smoothstep(18,24,|d|)` of the transfer. Strong/strong, strong/quiet, quiet/quiet and quiet/strong correspond to full, down, tap and up. For snare centers blend from the old peak to this peak with smoothstep(80,96,max velocity). The old peak, also used for other transfers, is 0.33 for d < −20, 0.67 for d > 20 and 0.5 otherwise.
* After the pivot, [turn the stick](../../crates/drum-engine/src/stroke_technique.rs) about the wrist by `gain × lift × (1 + 2p) × r / (r² + 0.12²)` radians with horizontal wrist-to-tip radius `r` in metres. Keep the wrist and impact fixed.
  For current and adjacent velocities mapped through smoothstep(35,110) to `c` and `a`, use `c (1 + 0.25 (1 − a))` on approach and `0.25c + 0.65a` on release.
  Multiply by `smoothstep(75,125,g) × smoothstep(0,100,350 − g)` for gap `g` in ms. Try full and half gain under the same posture and clearance checks before the original stroke and its no-pivot fallback. Retain existing exclusions for close crossings and special techniques.
* After the individual stroke, [head strokes](../../crates/drum-engine/src/snare_swing.rs) can add wrist rotation to snare centers, rimshot and rimshotEdge, and tom centers. Keep the native wrist, elbow, impact time and endpoint poses. Require a same-hand gap g > 75 ms. Use S(x,y,z) for smoothstep from x to y evaluated at z. Let a and b be S(48,120,velocity) on release and approach.
  Connect the same piece and articulation with targets less than 20 mm apart if g fits the release plus preparation windows plus 20 ms. Use separate windows for b = 0 and g ≥ 250 ms. Connected lift is `S(75,140,g) (0.14a + 0.34b)` rad at phase `0.5 + 0.135 (b − a)`.
  Otherwise give each end 49% of g at most. A center releases over up to 135 ms with peak 0.115a at phase 0.41. Preparation lasts up to 215 ms with peak 0.35b at phase 0.59. Multiply both lifts by S(75,195,g). Use the maximum windows at open ends. Skip adjacent side sticks and retain isolated rimshot exits. For a separate preparation use height above the target at its start, projected on the head normal. Blend from the extra arc to just the terminal pulse by S(0.75,1.25,height / grip-to-tip length). A high descent can supply the preparation.
  Scale lift H by `1 − 0.78 S(0.36,0.60,d)` using normalized elbow-to-wrist drop d at the peak. Measure existing outward and inward tip speeds over 4 ms along the head normal. Aim for 2.35a and 4.15b m/s respectively. Divide each positive shortfall by the projected wrist lever (floor 0.15 m), limiting each additional rate r to 11 rad/s. These are design targets.
  For elapsed time t from either endpoint toward the peak, half-window w, u = t/w and m = min(7,rw/H), turn by `H (S(0,1,u) + m u (1 − u)²)` for m ≤ 3 and `H (1 − (1 − u)³ / (1 + (m − 3) u))` otherwise. Both segments meet at rest. For the pulse-only fallback use `r t max(0,1 − t/min(w,0.085))³` with times in seconds.
  Pitch about the shaft crossed with world up, weighted by S(0,0.40,horizontal shaft fraction). Add axial roll of 0.06 times that angle times the signed distance to the calibrated roll midpoint (clamp distance to ±0.8 rad). Try full lift first. For connected centers retry with outward yaw of 9% and 18% of pitch. Then try 75%, 50% and 25% lift without yaw, followed by pulse only at full and half rate.
  Work left then right. Inspect opposite hits within 180 mm of the reference target and 40 ms beyond both ends. Only a connected arc may contain one same-piece center at least 40 ms from each end. Check that hit, peak, inspection grid, intervals ≤2.5 ms and 0.25 ms inside contacts (every 0.25 ms through 4.75 ms for measured rims). Skip count-in. Require grip and posture validity, unchanged arm cores within 1 µm packing tolerance, moving hand and tool cores ≥1 mm, tool pair ≥3 mm, equipment and measured hoop clearance. Keep the base path on failure.
* For [hi-hat and ride repeats](cymbal-strokes.md), test a complete return between the solved contacts after the head strokes. A small forearm lift supports a wrist arc shaped by the two velocities. Keep the routed transfer if any required check fails at every scale.
* Use the same 4 ms samples to estimate the change in wrist velocity `Δv` after accounting for the vertical lift share `c`. With the routed wrist-to-tip vector `r` in metres, cap the magnitude of `ω = (r × Δv) / (r · r + 0.04²)` at 4 rad/s. Pivot around the moving tip by the rotation vector `0.5 × ω × |t| × (1 − p)³`. The pivot preserves the planned tip rebound and vanishes at impact. It can soften only the
  part of the velocity change perpendicular to the lever. Check arm and
  palm limits at the posture inspector's interior samples as well as on
  the clearance grid. If the pivot fails, retry the stroke without it
  under the same checks.
* The elbow starts rising before wrist recovery. Project the signed offset
  `0.12 × v × t × (1 − p)³` metres onto the elbow's arc with a 100 mm
  damping scale, then solve the arm with fixed bone lengths. The offset
  crosses zero at impact with matching speeds even for unequal windows.
  The relative timing scales with the gap between hits.
* If an outward upper arm approaches within 12 mm of the shoulder plane, retain up to 2 mm of its earlier outward margin during roll and rebound. Aim for 0.1 mm elbow clearance with at most 1 mm of additional outward correction. Refine the elbow swivel twice at most, within 0.10 rad total. Keep both arm lengths, the wrist and the stick fixed. Final clearance still requires inspection.
* Overlapping head gestures begin
  105 ms before the accent, peak 35 ms after it and end at 246 ms. Saturate
  the combined displacement below 13 mm without moving the shoulder roots.

## Movement between hits

When a quiet alternating snare roll ends toward a side stick, the [rim return](../../crates/drum-engine/src/snare_roll.rs) can separate one or two successive rim strokes within 350 ms of the first. Keep the radius and normalize the radial direction plus 0.25 times the outward unit shoulder axis projected onto the head. Each hand must come from a center hit within 700 ms and return to center within 350 ms on the same drum. Require unedited strokes, valid contacts, reach and the existing tip speed limit. Reject the whole change on failure. Repeated side sticks on one hand keep their planted target.

Blend the vertical count-in plane into the stroke normal with the same base weight as the cue, normalizing the result. Keep both endpoints exact.
For a [right-arm rebound](../../crates/drum-engine/src/rebound_path.rs) involving an independent forearm lift at either endpoint, allow wrist speeds up to 2.5 m/s. At higher speeds require the wrist velocity vector to stay within 1.2 m/s of the original stroke. Apply the same test on restore. When one endpoint retains the original route, use the current elbow for its side of the interpolation before solving the two bone lengths.

After rebound and clearance, [check both arms](../../crates/drum-engine/src/arm_continuity.rs) on preparation and restore. Allow 16 left crash-to-snare returns and 16 other phrases before the bounded follow-up searches below. Use absolute song time and keep grip and bone lengths. Only the tom-to-hat approach below may move the tip between hits.

- For a right-hand hat to crash in 120–350 ms, start 150 ms before the
  hat. The first left stroke during the transfer must be another hat
  or a simultaneous snare at least 400 ms from its own neighbors.
- For at least three quiet alternating center hits with gaps up to 70 ms
  and a side stick by the last hand within 350 ms, start up to 350 ms
  before the run and at most 500 ms before the last center hit.
- End the hat adjustment at the crash. After the isolated simultaneous
  snare, also inspect the right elbow up to 200 ms past the crash or the
  next right-hand strike, whichever comes first.
- Give paired releases and rolls priority in time order. Use remaining slots
  for right-hand hat-to-crash phrases with no left hit from 250 ms before the
  hat through 100 ms after the same recovery interval. Apply the elbow guide
  without changing grip search or moving the resting arm.
- Then consider the first 32 right crash returns to a ride or hat in 120–450 ms. Skip occupied right-arm windows including 100 ms margins. Rank peaks of elbow displacement change above 20 mm at 120 Hz in descending order. Use up to 12 remaining slots, breaking ties in score order.
- For a roll, stop at the first following rim target. For each hand whose
  next rim hit is within 350 ms of that first rim and whose next hit
  returns to the same head center within 350 ms, include 100 ms past
  the return. Leave 100 ms on each side for comparison. Skip windows
  overlapping the count-in.

For a left crash to snare in 200–550 ms, exclude side sticks. Use roll controls
from the later of 50 ms after the crash and 200 ms before the snare through
20 ms before the snare. Try easing if a positive roll drops to zero and is
positive 20 ms later. Sample at 120 Hz around each control with weights
1, 2, 3, 2, 1 divided by 9. Fade over 40 ms at each end with smoothstep,
preserving endpoints and the 8/s rate bound. Halve the blend if the original
cylindrical stick estimate overlaps anywhere in the window. Inspect at most
16 qualifying returns separately from elbow guides. Compare evenly spaced poses at
at least 960 Hz. Require a peak change between consecutive eight-tick wrist
displacements of at least 20 mm, a reduction over 10% and no higher peak speed.
Keep tool, torso, arm, skin, palm and anatomical limits at each sample and
retain up to 2 mm of existing physical stick clearance. For equipment/body
and cylindrical stick estimates, allow no new warning category, no increase
in combined peak deficits and at most 0.5 mm additional depth per category.

After choosing rebound and before clearance, mark the first 16 qualifying
hat releases. Give each window weight one, taper to zero over 50 ms outside
each end with smoothstep, and take the maximum on overlaps. Ease the
[elbow tangent](rig-contract.md) on both arms. For [crossings](../../crates/drum-engine/src/hand_solver.rs) use the following rules even outside a release.

- During grip and rebound selection search only when palm Y is below −0.50 and the tip is inward of the shoulder. Try ±10 steps of 0.08 rad scaled by grip roll weight, keeping zero if its cost is zero.
- Once a [forearm roll](../../crates/drum-engine/src/forearm_roll.rs) passes its initial checks, compare the elbow shifts it adds at consecutive controls with positive weights. If they point in opposite directions (negative dot product) and differ by at least 25% of upper arm length, suppress the optional roll for 1/120 s either side of the midpoint. Cap the roll using smoothstep over 187.5 ms on each side. Exclude a same-hand hit anywhere in that window. Try this once before the final validation pass, rechecking the 8/s limit, both hands and the pair.
- After rebound, let R be the larger of two smoothsteps, outward elbow distance over 4–8% of upper arm length and inward tip reach over 12–24% of arm length. Blend the binary decision by R toward the product of inverse smoothsteps of palm Y (−0.50 to −0.30) and outward tip distance (0–35% of arm length). This eases the swivel through a deep crossing even when the elbow stays close to the shoulder plane.
- Halve the spacing nine times on both sides of the best step. Blend by the largest of R, release weight and blended crossing weight. Multiply the result and the ±0.8 rad search bound by the blended crossing weight. Both angles already scale with grip roll.
- At roll weight w below 0.10, compare the actual elbow offset and its reflection, including the later swivel. When both exceed arm limits, taper the offset toward zero at a shallow tie. The blend builds over 0.6–0.8 w radians and fades out over w = 0.05–0.10, a relative score difference of 0–40% or a neutral penalty of 5–25%. Require a clear torso and outer envelope.
- Allow for the subsequent right elbow swivel when projecting onto the wrist arc. Aim 0.005 rad inside the wrist limit, keeping the bound above. Skip projection for a lever at most 10⁻¹² m. If the arm alone then exceeds its limits and the original coarse choice is feasible, bisect toward the new angle six times. Check the actual pose again after the remaining corrections.

During the release, a folded right upper arm can put the elbow inside
the torso. Before moving the wrist or tool, [try an elbow swivel](../../crates/drum-engine/src/clearance_arc.rs)
with half-widths of 100, 80, 60 and 40 ms, clipped to the free interval
between contacts. Try both signs of 0.02, 0.04, 0.06, 0.08, 0.10, 0.12,
0.16 and 0.20 rad. Require the existing turn rate and clearance checks
and an added overlap cost of at most 10⁻¹².

Guide the right elbow through qualifying hat releases and crash returns,
including comparison margins. Merge exact hand hits
with the 960 Hz samples. In three passes average the elbow over up to 32,
16 and 8 neighbors on each side, reducing both sides equally at the ends.
Project each mean onto the measured elbow circle around the original
shoulder and wrist. If the full move fails, bisect the blend five times.
Retain the existing geometry and posture checks and the original lateral
shoulder margin up to 0.2 mm. Interpolate the guides at playback, solve
again and aim to retain up to 0.1 mm of outward margin at the actual time.
If the wrist exceeds both its limit and its original bend, or the packed arm increases torso penetration, bisect the elbow blend 12 times on the two-bone circle. Keep the feasible side under both bounds, starting at the original pose.
Require a cost reduction over 1% on the regular grid using the effort
below and recheck the exact hits. Fall back to the local corrections
below on failure or overlap with an existing correction.

For a roll, check wrists before elbows. Start 100 ms before the run or 500 ms before the last center hit, whichever comes later. Stop at the first rim. On the 960 Hz grid rank changes between consecutive eight-tick wrist displacements of at least 6 mm. Try up to six per arm. Within 16 ms of a same-hand hit, use its time and wrist position. Otherwise guide the wrist toward the line between the endpoints. Skip points within 22 ms of another selection and corrections enclosing another same-hand impact. Try half-widths of 56, 48, 36, 24, 16 and 12 ticks and add quarter and three-quarter blends to the choices below. Apply the same effort and clearance tests.

For a left crash to a snare other than side stick in 200–550 ms, look for the first zero-to-positive forearm roll change, protecting 50 ms at each end. Scan up to 16 returns. Try two [elbow follow-throughs](../../crates/drum-engine/src/crash_follow.rs) with a displacement change of at least 20 mm at 120 Hz. Exclude overlapping guides, count-in and opposite hits during the correction.
Guide the elbow up to 15 mm away from the neighboring midpoint from 1/480 to 1/15 s after onset, peaking at 1/80 s. Solve with a fixed wrist and tip. Require a 15% smaller change at onset and preserve arm and pair limits at 3,840 Hz. At every sampled phase compare peak displacement and change at 30, 60, 120, 240, 480, 960 and 3,840 Hz. Neither peak may rise.

With spare slots in the 16-phrase budget, scan up to 16 alternating entries from a tom to three center hits on one snare, 1–100,000 µs apart. Within 18 ms of the first snare, an elbow velocity change above 1.2 m/s at 960 Hz on the tom arm can trigger the correction below with fixed wrist and tip.
At 960 Hz rank combined elbow and wrist velocity changes over 1.2 m/s. Try up to ten points per arm, giving the receiving hat priority. Compare the cost within 100 ms on either side.
Sum squared changes at one and four ticks (half weight at four), add both squared peaks and 1.2 times the squared peak wrist speed. A candidate must reduce cost by at least 1% against the current choice and preserve the existing geometry and posture limits at the interior samples and exact impacts.

Aim the elbow between neighboring positions, then solve the measured arm again. Use half-widths of 80, 56, 36, 24 or 16 ticks, full or half blend, or a full blend with either sign of 0.05 rad swivel. Ease at both ends and avoid overlapping corrections on the same arm.
At a receiving hat the grip can pivot toward the impact wrist for up to 24 ticks per side if no other same-hand hit intervenes. Keep the impact rotation.

For a [right-hand transfer](../../crates/drum-engine/src/grip_transfer.rs), blend the two impact elbow heights with smoothstep and add 12 mm for the ceiling. Scale the selected swivel limit (0.15, 0.35 or 0.55 rad) by smoothstep over the first and last eighth and by excess height up to 45 mm. Follow the descending shoulder–wrist arc continuously to the ceiling or its lowest point within that limit. Fade the correction with smoothstep as the absolute vertical slope drops from 15 to 0 mm/rad. Keep the wrist, stick and bone lengths fixed.
In each transfer using this correction, look for the first forearm control step that swivels the elbow by over 0.3 rad in under 3 ms at least 90 ms from both ends. For the first two qualifying transfers, use the 960 Hz elbow search above within ±3 ms of the step midpoint, with the same posture and contact checks.

The [tom-to-hat guide](../../crates/drum-engine/src/hat_approach.rs) considers the first 16 right-hand returns from a positive-X tom to a negative-X hat in 120–550 ms followed by another hat in 100–450 ms. Require a simultaneous left center or rimshot snare, no other left strike within 50 ms and a free right-arm window. Rank horizontal wrist displacement changes of at least 20 mm at ±1/120 s. Check the two largest.
Move the wrist and tip together against that change, splitting 20% between approach and release at up to 0.27 m/s. Over ±50 ms the excursion is at most 3.87 mm and vanishes at contact and the boundaries. Guide the elbow to the impact pose over 1/30 s and toward the rebound chord over the next 1/30 s.
At 3,840 Hz around contact, reject a count-in overlap, worse arm or pair deficits, a smaller shaft gap up to 2 mm or less than 15% reduction in peak elbow displacement.

For [tom doubles](../../crates/drum-engine/src/tom_transfer.rs), scan the first 24 adjacent pairs played by one hand on the same tom 75–140 ms apart. Over the first 75 ms, rank the opposite elbow's peak displacement change at 960 Hz. Skip overlapping guides or recovery and check the two largest peaks of at least 3 mm.
Keep the wrist and stick fixed. Guide the elbow along the line between its endpoints from the first hit, solving for both bone lengths and fading back over the last quarter. Try zero swivel, then −0.05 rad on the left or +0.05 rad on the right, easing in and out over a quarter each.
At 3,840 Hz exclude count-ins, preserve arm and pair limits and require the peak displacement change to fall by at least half. Apply the seven-rate peak tests for crash follow-through with 2/30 s of padding on both sides.
Over the [bell](../../crates/drum-engine/src/contact.rs), ease the airborne grip slope from the surface slope to the outer bow slope at the seam times radius / bell radius over 30–90 mm of clearance. Keep physical normals for contact and collision. For each hand inspect the first two [hat-to-crash lifts](../../crates/drum-engine/src/hat_approach.rs) of at least 100 mm in 60 to under 120 ms. Trim 1/240 s per end. Pivot around the moving tip and guide wrist and elbow toward the lines joining their endpoints, peaking at weight 0.4 halfway. Scale swivel by the same weight (+0.02 rad left, −0.02 right). Preserve shaft gap up to 2 mm and require over 5% reduction in peak wrist step at 120 Hz.
Check the first 64 [alternating snare center pairs](../../crates/drum-engine/src/snare_exchange.rs) on one piece, velocity ≤48 and spacing 1–70,000 µs. Between the leading hand and its adjacent centers on that piece 140–400 ms away, trim 40 ms per end and rank each interval’s peak 960 Hz elbow displacement change exceeding the wrist’s by over 2 mm. Check the top four. Preserve wrist and stick. Try half-widths of 7, 5 and 3 frames at 120 Hz and outward swivel of 0, 0.05, 0.10 or 0.15 rad. Require peak elbow displacement change to drop by over 50% at 3,840 Hz and over 10% at 120 Hz. Both guides exclude intervening strikes, count-ins and overlapping same-arm guides. Apply arm and pair limits at 3,840 Hz and the seven-rate checks above.

On preparation and restore, [separate joint reversals from strokes](../../crates/drum-engine/src/free_turn.rs). Before the other arm guides, check up to 32 optional roll pulses per hand bounded by zero weights within 100 ms and over 150 ms from either adjacent strike. Hold the fitted grip through the pulse if the tip stays within 10⁻⁸ m and the motion cost above falls by more than 15% including eight ticks on each side. Leave the cached roll and elbow controls intact.
After the other guides, consider same-hand intervals of at least 180 ms (240 ms on the same snare). At 120 Hz omit 25 ms at each end. For three consecutive positions let D be the magnitude of the change between the two displacement vectors. Skip opposing tip steps. Rank max(D elbow, D wrist) − 2 D tip above 16 mm. Test up to 32 elbow-only candidates and 32 with a wrist pivot in descending score order.
Try elbow guides of half-width 8, 6, 4, 3 or 2 frames with 100%, 75%, 50% or 25% blend. Keep 16 ms clear of this hand’s contacts. Above D tip + 14 mm of wrist change, also guide the wrist between the endpoints by rotating the grip about the moving tip.
When the wrist is less than 0.25 forearm lengths ahead of the shoulder, also test that pivot at full strength with a forward elbow swivel of 0.35 rad. Offset both wrist guides outward by 1/12 and up by 1/30 of the upper arm length.
If no wider wrist guide passes and the two-frame half-width begins within one frame after a wrist pivot on that arm, also try shifting both wrist targets 15 mm outward and 13 mm forward in body axes. Blend at 50% with zero swivel. Preserve the earlier pivot.
After ordinary trials, for transfers between different pieces check up to 32 additional descending approaches in descending score order. Extend the last sample of the triple to 1.5 frames before contact. Require two downward tip steps, opposing elbow steps, a score above 40 mm and wrist D at most tip D + 14 mm. Guide only the elbow with a two-frame half-width, ending at least half a frame before contact. Keep the 16 ms margin at the start.
Require over 15% lower cost within ±100 ms. Across all eight phases of 120 Hz, each joint’s D must stay below the larger of 16 mm and its original value within 10⁻⁸ m. Both passes check arm and pair constraints at 960 Hz and off-grid hand contacts. Skip count-in and overlapping guides.

## Shared shoulder motion

[Phrase motion](shoulder-phrasing.md) combines the following individual strokes, leads a paired return with the lower arm’s clavicle, starts high reaches with the torso and maintains clavicle support through the rebound.
[Shoulder reach](../../src/rig-shoulder.ts) uses absolute score time. Require a shaft-heading grip and a directly mapped clavicle with a 10–300 mm lever pointing at least 40% outward. Leave unsupported sides unchanged. Weight each hit with two smoothsteps from 0 at −300 ms to 1 at −22 ms and 0 at +280 ms.
Let `w` be this weight, `e = w (0.60 + 0.40 velocity/127)` and `s` be −1 for left or +1 for right.
Divide target displacement from the resting shoulder by arm length. Apply smoothstep
to height (−0.48 to 0.16), inward distance (0.70–1.15) and forward distance
(0.28–0.95) to obtain h, c and f.

Sum advance `e (0.09 h f + 0.28 h c + 0.09 (1−h))` and lift
`e (0.10 h + 0.16 h c − 0.0432 (1−h))` per side. Rotate the lever about
`s (0, −advance, lift)` by `0.35 tanh(axisLength/0.35)` rad. Sum additional
yaw `−s 0.23 c smoothstep(h, 0.5, 0.98) w` across hands. Apply
`0.30 tanh(sum/0.30)` rad before the existing 0.4 rad torso limit.
Apply the spine rotation, swing each clavicle toward its resulting shoulder
position and solve the arm with its measured lengths.

For a low crossing after the opposite hand strikes high, add a lateral
tilt of up to s × 0.19 rad to the torso reach before the combined limit.
Use the current shoulder to measure both inward offsets. Multiply smoothsteps
of current width (1.24–1.48 arm lengths), previous width (0.75–1.15),
drop (0.10–0.36), interval (150–250 ms) and inverse interval (380–680 ms).
Peak one lead before the second hit, fading to zero by smoothstep one
lead either side. The lead is half the interval capped at 110 ms.

When both clavicles and shaft-heading grips are available with a mesh estimate,
anticipate the other hand passing underneath a cross-body strike. Require 160 ms
free of prior hand hits and a single opposite-hand destination. Fade in with
100–150 ms between hits and out at 210–320 ms. Weight the cross-body target
22–38 cm beyond center and the next target 30–40 cm farther forward using
smoothsteps. Ramp from −160 to −60 ms, hold to impact and release by +100 ms.
At full weight add 0.07 advance and −0.04 lift to the passing shoulder, blend
the two grip openings toward 0.34 and 0.30 rad respectively and add a lateral
axis component of 1.3 to tilt the passing shaft. Reduce its axial roll by 46%.
Keep the same routed tips. Combine overlapping weights with opposite signs
for each crossing side and clamp the result to ±1 for the grips.

For a high airborne reach with no stick slide, [rotate the clavicle](../../src/rig-shared.ts) toward the tip about its base, preserving length. Limit travel to the remaining angle and 0.85 rad times smoothsteps of that angle (0.60–0.95 rad), shoulder-to-tip distance minus grip lever (0.88–1.18 arm lengths), uncorrected wrist height relative to shoulder (−0.33 to 0.10 arm lengths), smaller tip and shaft midpoint gap (300–500 mm) and nearest same-hand strike distance in time.
That last weight reaches one at 50 ms. Lower its onset from 23 to 12 ms by smoothstep of tip height above the shoulder (−0.10 to 0.10 arm lengths). Multiply this airborne correction by one minus the current high reach support. The target and contact times stay fixed.

## Shared elbow posture

Before solving the [shared elbow](../../src/rig-elbow.ts), guide natural grips with mesh measurements toward the normalized torso-relative pole (±1.2, −1, −0.65) on low, outward center hits. Multiply 0.40 by shaft room and the maximum over nearby hits of outward and downward smoothsteps (20–45% and 25–55% of arm length), fading from 85 to 200 ms on either side. For poles a and b projected onto the plane normal to the shoulder–wrist line, multiply by smoothstep from −0.70 to 0 of `a·b / sqrt(0.0001 + |a|² |b|²)`. Skip grip slides. The target comes from the head position so a fast stick rebound need not pull the elbow up with it.

After [shared attachment](rig-contract.md) solves both wrists, natural grips with
mesh estimates can swivel about the shoulder-to-wrist axis. Use the negative
vertical derivative of the upper arm per unit length, clamped to ±0.66 rad.
Weight this rotation with smoothsteps of elbow height relative to the shoulder
(−1 to −0.15 upper-arm lengths), reach (25–68% of total arm length), inverse
wrist bend (0–1.02 rad) and clearance from the opposite hand (5–140 mm).
Use the enclosing sphere of the hand capsule or the wrist sphere if unavailable.

When wrist bend b reaches 1.02 rad, guide the forearm toward the hand instead of lowering the elbow. Let d be the unit shoulder-to-wrist direction dotted with the cross product of the unit forearm and hand forward directions. Limit `(cos(0.98) − cos(b)) d / (0.08 + d²)` to ±0.16 rad. Multiply by reach and opposite-hand clearance, fading in at 1.02–1.08 rad and out at 1.15–1.40 rad. The elbow swivels around the fixed shoulder-to-wrist axis.

Expand both horizontal radii of the torso ellipse by 1.25 times the larger arm radius. In unit-circle coordinates, use the nearest point along the forearm to define the support normal. Let g be positive elbow clearance along this normal and d the inward loss under the proposed turn, both floored at zero. Multiply the angle by `g / hypot(g, 0.22 + d)`. This downward preference uses one pose, keeps both segment lengths and permits a raised elbow on constrained strokes. It does not model joint forces or certify clothing clearance.

For a wrist crossing the body, add one swivel before applying the combined
rotation. Let A be the upper arm, a its length, R the outward torso axis
and T the cross product of the unit shoulder-to-wrist axis with A.
The outward term is `1.6 × max(0, 0.20 − A·R/a) × tanh(4 T·R/a)`.
At the nearest forearm point (fraction t from elbow to wrist, normalized
radius ρ), project T into the scaled torso plane. Let L be its component
along the support normal times (1 − t). Add `max(0, 1.12 − ρ) × L / (0.18 + L²)`.
Clamp the sum to ±0.45 rad and [ease near the centre](sleeve-clearance.md#forearm-and-cuff). Weight by inward wrist travel (0.06–0.28 arm
lengths), reach, opposite hand clearance and inverse wrist bend (0.77–0.98 rad).
The shoulder and wrist remain fixed during the swivel.
Only for the crossing correction, take the larger of the opposite hand weight and smoothstep(c, 0, 0.54). Here c is the cosine between the elbow-to-wrist vector and the vector from the wrist to the opposite hand capsule centre. Use zero for a degenerate vector.

For [snare rolls](../../src/rig-snare.ts), group at least four consecutive alternating `center` hits on one snare, 40–112.5 ms apart. Ignore pedals.
Use smoothstep of mean velocity (48–88) for strength. Protect the grip at that strength from 200 ms before the first hit to 200 ms after the last, fading out by 320 ms on either side. Take the strongest overlapping hold.
Ease the [elbow swivel](../../src/rig-elbow.ts) in and out over 120 ms **inside** the run. Apply it after the sleeve swivel and before cuff clearance.
Let s be −1 on the left and +1 on the right. Set k by smoothstep of `s × (rest shoulder X − first target X) / a` over 0.10–0.90.
Set torso-relative G to `(s × (1.2 + 0.15k), −1, −0.65 + 0.50k)` scaled to length a. Recompute T after the earlier swivels.
Rotate about the same axis by `0.4 tanh((G·T) / (0.4 × (0.03a² + T·T)))` rad, holding the wrist and stick fixed.
Multiply by the eased strength, opposite hand clearance, outward wrist reach (0–14% of arm length), inverse bend (0.60–0.98 rad) and inverse overhang (0.60–0.70 a).
Overhang is torso half-width plus the larger arm radius minus the lateral rest shoulder offset from torso centre. Fade in by the smaller sleeve gap before and after the proposed turn (0–8 mm).

## Meaning of 0–100

The proposed control is a visual movement budget: `e = clamp(amount / 100, 0, 1)`.
At zero, required preparation, contact, support and rebound remain. At one, optional
gestures may become larger only when the event's timing, reach and clearance permit.
It is not a calibrated emotion, loudness or force scale.

Velocity and phrase context can propose a baseline and optional accents, but neither
low velocity nor a bar's first beat uniquely identifies playing intent. Explicit cues
should be distinguishable from heuristics. Larger motion needs time to prepare and
recover before adjacent strikes. Optional motion is reduced first when constrained;
an impossible baseline is reported with the original musical event retained.

Do not multiply solved joint angles or blend two poses and assume contact survives.
Torso/shoulder movement changes limb roots and therefore must feed back into solving.
Seed and record any variation so seeking and export do not depend on frame history.
Camera motion and drum hit feedback remain independent controls.

The existing pre-roll and tail also constrain first-hit preparation and final recovery.
Expression must fit those windows or reduce amplitude; changing them requires an
explicit [time/export contract](audio-export-contract.md) update across audio and video.

## Cymbal hit response

[Hit response](../../src/hit-response.ts) uses the assigned [surface contact](equipment-contact.md)
and velocity to rock each cymbal toward the strike. The lever arm runs from the
radial profile origin (otherwise the measured surface centre) to the contact after
removing pedal travel. Coincident hits on one piece use the strongest impulse.
The renderer precomputes two-axis damped oscillation at each hit and samples by
absolute song time, preserving phase across repeated hits and seeks.

| Surface | Angular frequency (rad/s) | Decay rate (1/s) | Tilt limit before strength |
| --- | ---: | ---: | ---: |
| Crash | 24 | 4.4 | 0.16 rad |
| Ride | 32 | 7 | 0.075 rad |
| Open hi-hat | 43 | 10 | 0.08 rad |
| Closed hi-hat | 65 | 40 | 0.45 mm at the rim |

These are visual tuning values. The upper hi-hat pivot follows the pedal shaft.
Its free swing is limited to 65% of the current pedal lift at the rim. Closure
stops this swing even if the pedal reopens. A closed strike produces a short
separate tick. The lower plate, stand and hats without a separate top stay fixed.

An impulse changes angular velocity while retaining displacement. Closed ticks
accumulate only within one closure. For separately mounted plates,
[cymbal contact](../../src/cymbal-contact.ts) samples the residual tilt at
each assigned hit. Tilts below 10⁻⁷ rad skip hand adjustment. Each hand eases
into and out of this tilt over at most 80 ms per side, bounded by half the
interval to the adjacent stroke of that hand, including head hits and cues.
The quintic smootherstep has zero speed and acceleration at both ends.

After shared attachment or directly on a fitted pose, rotate the wrist, tool
and tip together around the mount at its impact height. Transport the elbow
plane and solve the two bone lengths again. A clamped wrist can leave a
measurable contact error. The hand releases independently of the new impulse.
The renderer derives this correction from the original pose for every seek
and paused setting change. It leaves the Rust pose, timing and clearance
checks intact. Those checks do not certify moving mesh clearance. Disabled
response, zero strength, reduced motion and kit editing suppress both tilt
and hand adjustment while preserving pedal travel.

## Two-crash example

The kit's `crash` and `crashRight` physical pieces share the `crash` musical role.
Two original simultaneous crash events retain separate surfaces and can be assigned
to two hands when the calibrated body and timing permit. Physical identity alone
does not establish comfortable reach or collision-free movement. Mapping details
belong to [MIDI interpretation](midi-interpretation.md).

A single event does not become two impacts merely because expression is high.
Any arrangement editor must record such an added event explicitly without overwriting
the source.

## Research influence and evaluation

The project independently uses planning, preparation/contact/recovery and IK ideas.
It has not integrated DRUMS/Disney weights, retrieved motion, training data or author
code. Contact/time tests are not reproductions of those papers' complete metrics or
proof of equivalent naturalness. The [research register](../../docs/research/references.md)
and [historical audit](../../docs/research/rig-and-studio-audit.md)
retain the distinctions.

Development should establish correct mapping/instances, fitting and natural restrained
strokes before optional expression. When expression controls exist, compare authored
fixtures at 0/50/100 and intermediate settings across bodies; measure actual tool/support contact, time,
posture, clearance, continuity and any reduced gesture. Test original first/last events,
shuffled seeks and actual exported-frame boundaries. Keep numerical thresholds
explicitly justified rather than attributing invented limits to an instructional source.
