# Snare head and hoop contact in planner v37

On 2026-12-15 we checked the [v37 reference run](stroke-articulation.md)
against the geometry in `22c36d9`. The 1,720-hit arrangement includes 521
snare strikes. All 153 central rimshots miss the modeled hoop by at least
23 mm. The four edge rimshots are close enough to test a small pitch change.

## Method

Match each snare hit by time and hand to the native reference pose at impact.
Let `u` point from tip to butt along the stick's rotated negative Z axis.
Use the measured 4° head tilt and outward normal `n`. Pitch is `asin(u · n)`.
At distance `s` from the tip, project `tip + s u` into the head frame to get
radial distance `r` and signed height `y` above the playing plane.

The [procedural acoustic kit](../../src/model-procedural.ts) has a 170.8 mm
playing radius. Model its resting hoop as a torus with major radius 177.8 mm,
tube radius 7 mm and center plane 3 mm below the head. In millimeters, the
gap is `hypot(r − 177.8, y + 3) − 7 − stickRadius(s)`. Interpolate the
[stick profile](../../shared/stick-profile.json) linearly, retaining the 6 mm
shaft radius after 70 mm. Sample every millimeter along the 415 mm stick,
then refine the minimum with 36 ternary search steps within 1 mm of the
best sample. This swept-sphere estimate is conservative. A negative value
indicates possible overlap. It cannot establish exact mesh penetration.

Each cell gives minimum, median and maximum across strikes.

| Articulation | Count | Pitch (°) | Closest gap (mm) | Distance from tip at closest point (mm) |
| --- | ---: | ---: | ---: | ---: |
| `center` | 364 | 10.695 / 11.278 / 16.224 | 22.058 / 24.423 / 39.625 | 166.501 / 173.304 / 174.400 |
| `rimshot` | 153 | 10.710 / 11.232 / 13.856 | 23.037 / 24.624 / 32.555 | 172.164 / 174.060 / 174.390 |
| `rimshotEdge` | 4 | 12.343 / 12.448 / 13.204 | −1.038 / −0.972 / −0.538 | 33.313 / 33.476 / 33.544 |

## Why central rimshots need a different contact model

With the point tip fixed at the exact head center, shaft tangency requires
`177.8 sin θ + 3 cos θ = 7 + 6`, giving 3.226°. At 20 mm from the tip,
the axis then sits 1.125 mm above the head. The stick radius there is
3.706 mm. The [existing head clearance test](../../crates/drum-engine/src/equipment_motion.rs)
therefore fails by 2.58 mm and requires at least 10.678° at this point.
Pitch alone cannot satisfy both constraints. A rounded bead support and
an independently measured hoop contact marker would allow both contacts
to be tested while retaining the 20 mm terminal allowance.

## Edge candidate

Keep the tip, hit time and in-plane heading fixed. Bisect pitch over
0–0.6 radians for 25 steps to find zero gap, minimizing the gap over
20–70 mm from the tip by 25 ternary steps at each pitch.

| Time (s) | Original gap (mm) | Candidate pitch (°) | Pitch increase (°) | Support from tip (mm) |
| ---: | ---: | ---: | ---: | ---: |
| 53.114660 | −0.538 | 14.136 | 0.932 | 33.102 |
| 86.762294 | −1.038 | 14.137 | 1.794 | 33.098 |
| 110.378757 | −0.948 | 14.138 | 1.639 | 33.095 |
| 164.659770 | −0.996 | 14.114 | 1.718 | 33.163 |

These are static candidates. They still need wrist, arm, full-path equipment
and avatar checks. Imported kits need their own hoop measurements. The score
has no `sideStick` events, so a [planted cross-stick](../research/stick-articulation-and-motion.md)
needs a separate fixture that tracks the planted end throughout the pivot.
