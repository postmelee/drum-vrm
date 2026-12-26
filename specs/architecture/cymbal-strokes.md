# Repeated hi-hat and ride strokes

**English** · [한국어](cymbal-strokes.ko.md)

A quiet return after an accent can keep the upper arm close to its playing position.
A following accent needs enough stick travel to accelerate into the next contact.
The [stroke planner](../../crates/drum-engine/src/cymbal_return.rs) separates these
two decisions using the velocity at each end. The coefficients below are design
choices. The [drummer study](../../docs/research/whole-body-strokes.md) explains the visual cues.

## When to connect two contacts

The [engine](engine-contract.md) rebuilds these curves on preparation and restore
after [head strokes](performance-expression.md#stroke-articulation), left hand first.
For consecutive hits by one hand require a gap of 75–350 ms, the same instrument,
piece and articulation, and a target distance below 20 mm. Other-hand hits may intervene.

| Instrument | Eligible articulations |
| --- | --- |
| Hi-hat | `closed`, `bow` |
| Open hi-hat | `open`, `halfOpen`, `bow` |
| Ride | `outer`, `inner`, `bow` |

Keep the solved contact poses, including a change between bead and shoulder contact.
Only replace the open interval. Retain the routed motion across a longer rest, a
change of surface, a bell or an explicit edge. Recovery corrections complete the hand path before [torso turns](shoulder-phrasing.md) refit the elbows.

## Motion between contacts

Let S(a,b,x) be clamped smoothstep. For gap g in seconds and phase u from 0 to 1,
let A and B be S(45,120,velocity) on release and approach. Available time scales
the motion by `R = 0.26 + 0.74 S(0.075,0.165,g)`.

* Peak pitch occurs at phase `0.50 + 0.18 (B − A)`. Try added angle
  `H = R (0.065 + 0.390 B² + 0.027 A)` rad, then 75% and 55% of H.
  Endpoint rates are `1.25 + 5.55 A` and `1.6 + 11.6 B (0.7 + 0.3 B)` rad/s.
  Use the [head stroke half-curve](performance-expression.md#stroke-articulation) on each side,
  limiting normalized slope to 7. The added pitch has zero speed at its peak.
* Interpolate endpoint rotations with normalized linear interpolation on the same
  quaternion hemisphere, using S(0,1,u). Tilt around shaft × up, scaling pitch by
  S(0,0.40,horizontal shaft fraction). Roll by 0.06 times that tilt times signed
  distance to the palm roll midpoint, clamped to ±0.8 rad. Skip roll without a range.
* Interpolate wrist and elbow positions with S(0,1,u). Add
  `R (3 + 16 B² + 4 A) (4u(1 − u))² (1.3 − 0.6u)` mm to wrist height.
  Reconstruct both fixed-length segments from the current shoulder using the
  interpolated elbow as the bend guide. Preserve its positive outward margin up
  to 2 mm. Derive the tip from the wrist and calibrated tool lever.

## Accept a complete curve or keep the route

Test the peak, all interior inspection times, equal subdivisions at most 2.5 ms
apart and every 0.25 ms from 0.25 to 4.75 ms inside both contacts. Reject an
active count-in, missing samples or equipment, wrist reach error ≥10 nm,
a requested grip violation or an anatomical violation. After float32 packing require

* upper-arm and forearm core gaps ≥−1 µm and hand and tool core gaps ≥1 mm
* nonnegative arm, cross and stick gaps, with the full tool pair ≥3 mm apart
* body-to-equipment gap ≥0 and physical tool gap ≥−0.1 µm. Only the planned
  shoulder-contact window can use lip support.

The first passing scale replaces the interior. If every scale fails, keep both
halves of the old path. These are sampled geometry checks. The [shared rig](rig-contract.md)
can change grip and elbow placement again to fit the displayed model.

## Passing a descending stick on the shared rig

Use the [paired approach](../../src/rig-shoulder.ts) with two natural grips,
both clavicles and mesh estimates. Let U be the largest approach weight for the
lower hand before lateral lever weighting. Multiply each approach weight by
S(420,620,ms since that hand’s previous hit at the chord), using 1 for a missing
previous hit. Take the maximum W. Look back no further than 620 ms.

After wrist easing, [adjust the grips](../../src/rig-shared.ts) before the arm
solve. Skip sliding grips. With F = 1 − surface anchor weight for each hand,
slerp the lower tool toward its planned rotation by `F (0.45 U + 0.05 W)`.
Let o and b be the [paired return weights](shoulder-phrasing.md). For the
lower arm measure extension e as the shoulder-to-wrist distance after
the slerp divided by total arm length. Use the following angles in radians.

| Tool | Turn about world up | Turn about updated shaft × up |
| --- | --- | --- |
| Lower | `F (.15 + .03 b) o (1 − S(.66,.84,e))` | `.06 F b` |
| Descending | `F (.07 U + .16 b)` | `F (.17 W + .10 b)` |

The first turn is positive on the left and negative on the right. Skip
the second for squared axis length ≤ 10⁻¹². Recompute the lever with the
tip target held fixed. Use only the score and the current pose.
A projected overlap can remain even when the two shafts clear in 3D.
