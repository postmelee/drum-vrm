# Sleeve clearance and stick crossings

**English** · [한국어](sleeve-clearance.ko.md)

A crossed hi-hat can put a rebounding stick in the path of the other
sleeve. A folded forearm can also pass through a jacket while the tip
hits the correct point. The [shared adapter](../../src/rig-shared.ts)
addresses the free flight of the sticks and the posture around each
tip in separate steps.

## Boundary and order

Use the native plan, original hit times and assignments. This is a
display adjustment in shared mode. It uses the [current planner](engine-contract.md),
prepared format 11 and the original pose layout. The hand lanes come from the
plan, sorted by score time. Each evaluation reconstructs its own pose
without looking at a previous frame.

The stick and arm adjustments require a plan, 77 floats, a measured spine pivot, mesh estimates, two
mapped clavicles and two natural grips with `shaftHeading` references.
Use the [phrase protection window](shoulder-phrasing.md#shared-humanoid-motion).
Write S(a,b,x) for clamped cubic smoothstep. The common weight is
S(.22,.48,d) for distance d in seconds to the nearest paired-tool cue,
choke grab, bell or side stick. With no such event the weight is one.
Skip both corrections during a grip slide or a supported catch.

1. After fitting both arms, [guide a crossing](../../src/rig-passage.ts)
   between strikes. A free hand may change its wrist, shaft and tip
   while the opposite hand strikes.
2. Apply the existing [elbow and cuff adjustments](rig-contract.md).
3. [Move the sleeve](../../src/rig-sleeve.ts) around the fixed tip,
   first left then right. Finish with a separate upper-arm swivel around
   each shoulder-to-wrist line. Neither step moves the shoulders, torso,
   pelvis or feet.
4. Adjust the [underarm, cuff and shoulder fabric](#garment-deformation-in-shared-mode)
   from the final pose, then shape eligible sleeves at the elbows.
5. Support eligible [hair at the collar](elbow-and-hair.md#hair-selection)
   on the finished shoulder surfaces. Each step has separate eligibility rules.

## Which stick goes first

Cache passages with the plan. Split the assigned hands into two time
series. At each open or closed hat stroke, locate the preceding and next
hits of the opposite hand, allowing a simultaneous next hit. Use adjacent
hits on each hand so an intervening hand stroke breaks the pattern.
Either hand may play the snare. Skip a side-stick snare and a neighboring
hat-hand stroke with side-stick or bell articulation.

| Travel | Required order | Time weights in seconds |
| --- | --- | --- |
| Snare to high or mid tom | Snare, hat, tom, then the next stroke of the hat hand | Snare to hat fades in at .10–.15 and out at .36–.48. Hat to tom fades in at .10–.15 and out at .20–.30. |
| Crash to simultaneous snare and hat | Previous stroke of the hat hand, outside crash, then the chord | Crash to chord fades in at .23–.31 and out at .39–.54. Start the hat-hand guide no earlier than the previous stroke or .72 before the chord, whichever is later. |

In the first pattern also fade in at 1.10–1.38 for the ratio of the
hat-hand interval to the hat-to-tom interval. Multiply the weights.
The chord uses exact equality of the planned times. Neither pattern
changes a hand's own strike.

Place the origin at the snare target. Use the snare hand's calibrated
wrist-to-tip length as unit and skip lengths under .08 m. Mirror the
lateral axis so the hat is on the negative side. Require the following
smoothsteps in these units.

| Measurement | Fade-in range |
| --- | ---: |
| Horizontal distance across to the hat | .50–.85 |
| Height of the tom or crash above the snare | .32–.65 |
| Tom travel forward, or crash travel across toward the hat side | .32–.65 |
| Offset of the hat from its playing shoulder toward the opposite side | .65–1.10 |

On the way out, hold the low rebound near the snare until the hat stick
starts to lift. Release the snare-hand guide by 95% of the hat-to-tom
interval. The hat-hand guide ends by 118% of that interval or 12 ms
before its next hit, whichever is earlier. On the way back, bring the
crash arm down on the near side. Let the other hand approach in front
of the cuff. Release their guides by 7% and 3% of the crash-to-chord
interval before the chord respectively.

The [guide curves](../../src/rig-passage.ts) give a wrist goal, aim
point and elbow pole. Blend the wrist and pole, then solve a fixed-length
two-link arm, clamping unreachable wrist goals. Swing the original
wrist-to-tip vector and grip together by the shortest rotation toward
the aim direction. Reduce the weight near opposite directions with
S(−.95,−.45,dot). Preserve the original reach and roll of the tool.
At evaluation search for hat times from .36 before to .72 after the
current time and apply only active intervals in hat order.

## Forearm and cuff

Transform the torso centre by the displayed turn about the spine pivot
and the pelvis displacement. In that moving frame let X, Y, Z be torso
half extents, r the measured forearm radius and u the upper-arm radius.
Ignore a nonpositive r. Divide the horizontal coordinates by X+r and
Z+r. Find the closest point of the projected elbow-to-wrist segment to
the origin and its fraction t from the elbow. The following lengths use
metres.

```text
c = .024 + min(.012, max(0, r − u)) S(.36,.70,t)
p = scaled closest point in the horizontal plane
ρ = length(p)
n = (p.x / (X+r), 0, p.z / (Z+r))
deficit = c + (1 − ρ) ρ / length(n)
```

The extra allowance for a wider cuff grows toward the wrist. Skip
ρ below 1e−8 or at least 1 + c/min(X+r,Z+r), and nonpositive deficits.
Fade out from Y to Y+r in absolute height. Multiply by S(0,w,ρ) so
the turn and its slope vanish near the torso centre, where the normal
can reverse. Use w = .35 − .18 S(.7,1,t). Near the wrist the shorter
fade limits the combined effect of approaching the centre and the
next strike. Normalize n and rotate it back into the displayed frame.

Use the hand after its first hit only if it has at least two strikes.
Fade in at 10–34 ms from the nearest own hit. Suppress the turn in
long waits over .36–.60 s. After the last hand hit, phase out this
suppression over .08–.32 s. Fade out for outward wrist displacement at
.28–.35 of arm length, grip flexion at .53–.86 rad and arm extension
at .73–.91 of reach. During the final release the extension range
moves to .84–.97.

Limit the outward request by 75 mm, the space left to 98% extension and
the distance to the tightest fold less a 10 mm reserve. With positive
limit L, deficit D and combined weight w, request
`w L tanh(1.24 D² / (L hypot(D,.014)))`. A low crossed wrist can also
rise by up to .085 of reach during the final release. Reject a combined
request of at least half the wrist-to-tip length.

Turn the wrist and calibrated grip around the same tip. Use the complete
[shaft through the butt](../../shared/stick-profile.json) and preserve
a separating plane against the other shaft. Reduce the turn if the
measured hands, opposite shaft or conservative wrist-to-tip lines
would lose clearance. Use the measured hand capsule or its sphere
fallback. Reject a final wrist within 1 µm of either reach limit.
Reconstruct the elbow with the original segment lengths.

For each [shaft turn](../../src/rig-sleeve.ts), let g be the starting
surface gap and L the bound on the loss of separation along the
starting normal, including a factor of 1.25. If g ≥ L, allow the full
turn. Otherwise clamp g/L to [0,1]. For L = 0 and g < 0 keep the full
turn outside a fast lateral sweep. Inside a sweep start from zero in
this case. Overlapping capsule ends can otherwise change the allowance
abruptly as the normal turns.

In a fast sweep also test the arc in reverse from the requested end
orientation. With reverse bounds g′, L′, raise the allowance to at
least S(0,6 mm,g′−L′). If still limited, check the actual
[taper](../../shared/stick-profile.json) against the other stick's full
capsule. Try the end normal and directions from the closest point on the
opposite axis to each initial ring centre from the first nonzero radius
through the widest part of the bead. Also try a supporting plane at
the tip for each endpoint orientation. Its normal points away from
the opposite axis in the plane perpendicular to the shaft, tilted
so the dot product with the tip-to-butt unit vector equals the
largest ratio of ring radius to distance from the tip (0.375).

For each fixed normal, minimize the projection of the moving unit shaft
over the entire arc. It has the form c + u cos θ + v sin θ. Check both
ends and any interior minimum. At every ring and the butt multiply this
minimum by the distance from the tip and subtract the radius. Take the
least result, add the tip projection and subtract the farthest projection
of the opposite capsule. Each positive gap certifies separation through
the full turn on that plane. For the largest gap d, raise the allowance
to at least S(0,0.65 mm,d). Keep all hand and reach checks.

A sweep here requires two consecutive same-hand strikes
45–200 ms apart with absolute lateral target travel of at least 6 m/s
on average. The time must fall strictly between them. This clearance
test applies independently of any [planner cue](hand-transfers.md#crossing-on-a-shared-body).

The preceding [elbow swivel](../../src/rig-elbow.ts) uses the same
speed threshold over 45–140 ms. The closest point on the forearm can cross the torso
centre and abruptly reverse the outward normal. Let ρ be the radius
in the swivel's expanded torso ellipse and d the time to the nearest
strike of that hand. Blend the clamped swivel toward its clamped
outward term alone by (1 − S(0,.08,ρ)) × S(2 ms,8 ms,d). This fades
the radial correction while preserving the existing swivel at each hit.
The shoulder, wrist and tip stay fixed during this step.

## Upper arm

Sample 65% of the way from shoulder to elbow. Expand the torso half
extents by max(u,r), scale the vertical component by .60 and start
opening below normalized distance 1.01. Use the sign of the outward
slope around the shoulder-to-wrist axis. Fade the swivel for a small
slope, high elbow, bent wrist or extended lateral reach. Allow more
motion for an elbow tucked close to the chest. Cap the turn at .36 rad.
The wrist and tool stay fixed even at contact.

## Sleeves extending past the wrist

During [skin sampling](../../src/body-geometry.ts), project each
forearm-weighted point from the wrist along the elbow-to-wrist axis.
Use the nonnegative 98th percentile in metres on each side. Require a
valid torso estimate, both endpoints, at least 24 forearm samples and
a segment of at least 30 mm. Missing measurements give zero. Keep
these lengths on the adapter, outside the saved planning profile.

When the elbow moves down about a fixed wrist, material beyond the
wrist swings up. Blend from the ordinary swivel to this lift as the
extension grows from .45 to 1 forearm length. The lift limit decreases
from .38 to .24 rad as the local sleeve deficit rises from 0 to 30 mm.
Use the common protection weight. Multiply by the following smoothsteps.
Measure wrist translations in units of shoulder-to-wrist reach at full
extension.

| Measurement | Fade in | Fade out |
| --- | ---: | ---: |
| Wrist offset inward from its shoulder | −.18 to .34 | — |
| Distance between wrists | — | .74 to 1.32 |
| Height above the other wrist | −.36 to .02 | .24 to .68 |
| Grip flexion in radians | — | .58 to 1 |
| Absolute vertical elbow slope per radian in upper arm lengths | .10 to .32 | — |

In a snare-to-tom passage the same transition on the hat side also
delays the other hand's rise. At full extension beyond the wrist,
reserve the early forward travel for the lift. Begin the lift at 23%
instead of 14% of the hat-to-tom interval and fade in the extra rebound
height between 22% and 50%. Reduce the early forward wrist travel from
.05 to .03 of the wrist-to-tip length. Keep the original strike time.

## Garment deformation in shared mode

The [display correction](../../src/rig-drape.ts) runs after the final arm,
clavicle and tool transforms, including the current cymbal response and
pinch. It uses the actual raw bones. It can run at impact, during a hold
or without a plan. It needs a shared 77-float pose, a mesh-estimated body,
both mapped clavicles, a chest or upper chest node and both sticks.
The grip and phrase windows above govern the motion corrections only.
The garment never changes the skeleton, contact markers, profile, planner
diagnostics or hit times.

### Underarm fold

Let L be the upper arm length and R be .83 times the measured upper arm
radius. Approximate the chest by a vertical axis ending 32 mm above the
upper chest or chest pivot, in the displayed torso frame. Use a radius B
of half the sum of the horizontal half extents, clamped to .48–.72 L.
Measure radial distance ρ to that axis and distance d to the closest point
on the upper arm. Add .0001 and .00015 m² respectively before taking
square roots.

Use the gradient of `(ρ − B) − (d − R)` to part the two sides of the
fold. The sleeve follows upper-arm weights. The jacket follows torso
weights plus 65% of clavicle weights, with both influences eased over
.18–.79. Clavicle weights stay out of body measurements. Fade in over
−.02 to .17 L along the arm and gradient magnitude .30–.85. Skip points
more than 45 mm beyond the chest or 43 mm beyond the arm.

For an arm axis with absolute lateral component x, allow a gap in metres
of `.017 − .0045 S(.22,.32,R/L) + .007 (1 − S(.08,.24,x))`.
Ease positive deficits over ±10 mm. Apply .97 of the resulting pressure
along the normal, capped at .55 R outward and max(.24 B, .55 R) inward.
Near a broad collar, shift more of the fold into the sleeve and support
both edges up to .048 L forward as the arm rises. The chest fabric can
also yield by up to 22 mm per forearm, leaving 10 mm around its measured
radius with up to 32 mm more at an extended cuff.

### Cuff support

Let F be elbow-to-wrist length and E the sampled extension beyond the
wrist. Ease in over E/F of .38–.93 and a dot product of −.55 to .05
between the forearm direction and wrist-to-tip direction. The exit
direction is the normalized blend of 78% wrist-to-tip and 22% forearm.

Use the lesser of the distance to the closest point on the opposite
stick, including the butt, and half the wrist separation. Ease this
clearance over 86–300 mm to get c. At .72 F along the exit direction,
ease the horizontal clearance beyond B over 78–210 mm to get h.
The supported reach is `min(E, (.46 + .34 c h) F)`. This gathers excess
fabric when the hands approach each other or the opening turns inward.

Carry the cross-section along a quadratic curve from .62 F before the
wrist through the wrist control point to the supported reach. Rotate
with the tangent. Keep material beyond E along the exit tangent. Ease
the lower-arm weights over .08–.88 and the bend over the first 16% of
the curve. Resolve the handle and waist first, then the opposite arm
and stick. Use a 5 mm softening length in radial normalizations.

1. Project the butt of the held stick into the cross-section. Let D
   be its distance from the centre of the section. For a forearm radius
   R, push the facing side of the sleeve by the positive part of
   `D + M − .85 R`, eased over ±10 mm and capped at 60 mm. M increases
   from 12 to 52 mm as the butt goes from 18 mm ahead of the wrist to
   64 mm behind it along the forearm. Ease the radial alignment over
   −.35 to .66 and fade out over 21–80 mm from the section plane.
2. At the waist, use the horizontal outward direction from chest to
   butt. Remove its component along an inward-pointing shaft so the
   fold cannot close directly onto the grip. Ease in over squared
   projected direction length .04–.36 before normalizing. Fade out
   over a horizontal gap of 95–156 mm beyond B and squared distance
   to the butt of 66²–135² mm². Limit the inward extent to 18 mm
   beyond the butt plane with ±12 mm easing and up to 42 mm of push.
3. For a narrow opening project the ring's radial vector perpendicular
   to the shaft. Allow 13 mm in this direction from the shaft axis
   with ±5 mm easing and up to 32 mm of push. Fade in over 8–29 mm
   of projected length and −4 to 22 mm along the shaft from the butt.
4. Apply 94% of each positive deficit to the wrist bisector and the
   plane facing away from the other stick, in that order, using
   margins of 8 and 14 mm with ±18 mm transitions.

### Shoulder seam

The [seam correction](../../src/rig-seam.ts) eases the change in movement
where a sleeve joins the jacket. It runs after the underarm and cuff
fields, before writing the display buffer. It uses the following
neighbourhood per skinned draw. Skip the seam adjustment if any active
point has a position morph offset, even at zero morph influence.

* Find each upper and lower arm in the skin skeleton. Use the nearest
  descendant in the bone hierarchy if needed. Recover the pivots from
  nonsingular inverse binds. Use a finite positive measured upper-arm
  length L in metres and a bind length B above 10⁻⁸ in bind units.
  Missing inputs disable that side.
* Keep drawn points within 1.14 B of the shoulder where torso,
  clavicles and this upper arm together account for at least .94
  weight. Here a clavicle counts in full. Require a point with more
  than .5 upper-arm weight. Leave the draw alone if an eligible side
  exceeds 2,400 points or reaches 4,800 distinct complete local
  triangles. Stop at 9,600 complete triangles before deduplication.
  Treat repeated triples of the same points as one face, including
  reversed winding. A draw with at least 4,800 input faces on either
  side can use only the dense method below.
* Label a triangle as sleeve when the upper-arm weights sum to more
  than 1.5. Treat the rest as jacket. At bind, check edge crossings
  in both directions, skipping shared corners and edge endpoints
  within 10⁻⁵ B. For two crossing sleeve faces, pin all their corners.
  Select the layered method for both sides of the draw if any pinned
  corner also belongs to a jacket face or a sleeve crosses a jacket.
  This test does not resolve coplanar overlaps.

#### Dense panels

The [layer field](../../src/rig-layers.ts) joins both shoulders in
a single draw. Count each shared point once, using its smaller
normalized distance r from a shoulder. Normalize bind coordinates
about the mean shoulder position by the mean B of eligible sides.
Unless specified, all distances in this section use these units.

* Keep distinct triangles with all three r below .94. Assign a face
  to the strongest of torso including clavicles, left upper arm or
  right upper arm, requiring a weight sum of at least 1.45. Require
  at least 32 torso and 32 upper-arm faces in total, an invertible
  bind and at most 64 contributing joints per grid cell. If this
  fails, preserve the incoming drape on layered and high-input draws.
  Other draws can use the sparse method.
* On ordinary panels, use the median of the longest edges of the
  sleeve faces as grid spacing, clamped to .12–.18. On layered draws
  use .36 with a successful trim correction, .29 otherwise. Spread
  each point over at most 27 cells. Multiply the quadratic B-spline
  weights across axes. For absolute distance u in cells use
  `.75 − u²` below .5, `.5 (1.5 − u)²` from .5 to 1.5, zero beyond.
  Drop products below 10⁻¹⁰. Divide the collected transforms and
  displacements by each cell's total weight. Interpolate back with
  the same weights. Precompute the joint coefficients at setup.
* For ordinary panels blend from the original transform and drape
  to this average using the nearest pin distance d. Blend the factors
  S(0,.06,d) and S(0,.16,d) by .2 times the combined upper-arm
  weight. This gives the sleeve a smaller, wider area of support.
  Use the full average without pins and for layered draws. Evaluate
  the resulting transform at the point's own bind position plus
  its active spacing offset. Add the blended drape. Subtract the
  original posed and draped point to get the correction. A pinned
  corner keeps its rotation and drape as the small offset turns.
* Cap the correction at .15 L for ordinary panels and .34 L for
  layered ones. Then multiply by `1 − S(.59,.92,r)`. On ordinary
  panels multiply again by `1 − .9 C`, where c is clavicle weight
  and a the sum of both upper-arm weights. This protects a lapel.

```text
C = S(.03,.27,c) (1 − S(0,.22,a)) S(.30,.42,r) (1 − S(.42,.56,r))
```

#### Spacing folds and trim

[Separation at bind](../../src/rig-trim.ts) supplies a reference
offset. Skip degenerate faces and corners closer than 10⁻⁵ across
the pair. Sweep the inflated face boxes along X. Stop without
offsets beyond 200,000 overlapping candidate boxes. Check both
face normals and nine cross products of edge directions. A gap
on any tested axis is enough. Apply these rules to nearby faces.

* **Ordinary panels.** Within the same group, use a normal dot
  product at most .5 on the body and at least .66 on sleeves. Leave
  a little space for a bend if a gap already exceeds 10⁻⁵ but is
  below .004 on the body or .003 on sleeves. Limit this contribution
  to .004 per point. For an existing crossing deeper than 10⁻⁶, open
  only a turned body fold. Require opposing normals (dot at most
  −.97), an edge directly linking the two faces, and overlap at
  most .008 along the normalized difference of their normals.
  Aim for .008 separation along that direction. Cap this second
  contribution separately at .008 per point.
* **Layered draws.** Look within .022. Require a sleeve-to-body
  crossing deeper than 10⁻⁶. Preserve existing crossings within
  one group. Include clear neighbouring folds at affected corners
  and skip offsets above 2,048 retained pairs. Try two settings,
  each with up to 24 sweeps. Use .011 spacing and at most .042
  displacement from bind. On a crossing, divide the depth cost
  by one plus the positive alignment with the normalized difference
  of the face normals times 8 or 3. For originally clear mixed pairs
  multiply the requested spacing by .6 or 1.4 respectively. Push
  offending corners toward opposite sides of the selected plane.
  Score positive residual depths plus .011 per crossing, with
  fourfold weight for a sleeve against the body. Keep only a strict
  improvement over the original score.

Scale offsets by the larger response of the two shoulders. On each
side choose the joint with greatest influence times upper-arm weight
and likewise for torso without clavicles. For their linear skin
transforms A and D use S(.00005,.0008,q), with q the squared
Frobenius norm of A − D divided by the sum of their squared norms.
Use zero without a valid pair or denominator. This fades the spacing
out at bind and on a common rigid turn. Never carry it between poses.

#### Elbow folds

On a dense draw without long cuffs, find a hard seam between the
upper arm and forearm. [Turn the outer sleeve around the elbow](elbow-and-hair.md#turning-the-sleeve-around-the-elbow)
and use a local fold near the axis or when the two transforms have
different pivots. The [selection and limits](elbow-and-hair.md#elbow-selection-and-local-fold)
apply independently to each arm. Then [distribute sleeve strain](elbow-and-hair.md#sleeve-strain-and-small-fasteners)
along connected edges and keep small fasteners on their supporting
panels. Use the completed cloth to guide the hair. Offset [crossing
locks](elbow-and-hair.md#spacing-between-locks) in the same head frame.

#### Sparse panels

* For each centre take up to 32 closest points inside .24 B, including
  the centre. Require two points. Normalize weights proportional to
  `(1 − (distance / (.24 B))²)²`. Let u be the weighted mean upper-arm
  weight and r the distance from the centre to the shoulder divided
  by B. For the centre’s torso weight t, exclude the clavicles. Set
  `h = .05 + .10 S(.7,.9,t)` and use strength
  `S(0,h,min(u,1−u)) (1−S(.61,.88,r))`. This lets a collar follow a
  small contribution from the arm while holding the ribs more firmly.
  Multiply by `S(0,.06,d/B)` where d is the nearest preserved sleeve
  corner distance, or use one for this factor if there are no pins.
  Ignore strengths below .00001. Use at most one patch per centre,
  visiting the left side first.
* Evaluate the neighbours' skin transforms at the centre's original
  position. Add each neighbour's own world displacement from the
  current drape field. Subtract the centre's own transformed and
  draped position from the weighted mean. Scale this difference by
  the strength above and cap it at .06 L times the pin factor. Add
  it to the centre's drape displacement. A common rigid transform
  and uniform displacement contribute zero extra movement. All points
  read the same uncorrected neighbourhood in this pose.

### Reversible skin buffers

[Skin processing](../../src/rig-skin.ts) shares the semantic bone lookup
and drawn vertex selection with body measurement. Use four influences
with a weight sum within .00001 of one. The initial clothing selection
requires at least .03 total relevant weight. Skip absolute position morphs. Include lower-arm-only vertices
when a cuff exceeds .38 F at calibration. For shorter sleeves,
include only the extra points selected for the elbow fold above.
Reuse matching corners only when position, indices and weights agree
and no position morph offsets the corner. Keep the individual
normals. Skip the correction for the whole rig above 60,000 active
points or 350,000 position entries across the buffers to be copied,
including first-person duplicates. Optional hair draws fit in the
remaining budget. Evaluate hair after all garments, even on a draw
that shares an earlier clothing result.

For a masked camera copy, check that every active corner also appears
in the other draw with identical position, skin indices, weights, bones
and any normals to rotate. Neither draw may have active corners with
position morph offsets. Require the same ordered list of fold centres,
strengths and limits, with the same neighbour indices and weights in
the same order. For a dense field, compare the ordered support points,
normalized coordinates and sides, grid spacing, joint choices, pin
factors, strengths, limits and offsets. This includes points used only
for support. Check the ordered tension edges, limits, attachment
points, supporting faces and gaps as well as the elbow geometry.
Removing a panel can change the permitted correction
at other points. Reuse the computed corners only if every relevant
joint transform, including both binds, also agrees in this frame.
Leave unused corners at their bind values.

Reconstruct each frame from the original bind positions and relative
morphs. Map only the world displacement back through the inverse blended
linear transform. With maximum axis scale s, skip s below 10⁻⁹, absolute
determinant below 10⁻⁴ s³ or inverse amplification above 4/s. Rotate
available cuff normals by the bend. Direct or 73-float playback restores
the original geometry. Disposal also releases the private buffers.

## Limits

These are bounded geometric adjustments. They do not simulate cloth,
solve every sticking pattern or certify continuous clearance. Check
the displayed skin and both complete sticks separately. A connected
armpit seam may still intersect the torso. The correction cannot separate
all layers, trim, hair or the grip end hidden inside a sleeve. Keep native
diagnostics and measure impact against the displayed cymbal tilt separately.
