# Deep elbow bends and hair at the collar

**English** · [한국어](elbow-and-hair.ko.md)

These display corrections use the [shared garment pass](sleeve-clearance.md#garment-deformation-in-shared-mode).
Work on the posed skin after the shoulder field, including moving cymbal
targets and grabs. The arm bones, head, VRM expressions, stick and shoe
markers, assignments, original times and planner output stay fixed.
Each pose starts from the source buffers, including when the player
seeks backwards. See the [rig contract](rig-contract.md).

Use S(a,b,x) for clamped cubic smoothstep, mix(a,b,t) for linear
interpolation and L for the measured upper arm length on one side.

## Elbow selection and local fold

The [elbow correction](../../src/rig-elbow-fold.ts) runs on dense
draws without the long cuff correction. Look for nondegenerate
triangles with more than .999 weight on one forearm at one corner
and more than .999 on the corresponding upper arm at the other two.
Count helper joints in the same region. Exclude extra forearm points
with position morph offsets. Process each side independently.

* Use at most 96 distinct anchor points on these triangles. For
  each region take the largest single joint influence on its anchors.
  Use their nonsingular inverse binds for the shoulder, elbow and
  local bind length B. Require finite B above 10⁻⁸, positive finite
  measured L and all anchors within .50 B of the elbow.
* In units of B let r be distance to the elbow, d distance to the
  nearest anchor and u the signed projection from the elbow along
  the shoulder-to-elbow axis. Require combined weight above .999
  and r below .91. A point must have either positive arc support
  (defined below) or both r below .70 and d below .50. Skip the
  side above 2,400 points. A camera copy must match the ordered
  points, coefficients, joints, centre, axis, B and L.
* Narrow the support along the forearm. Interpolate from
  1 − S(.24,.46,d) to 1 − S(.17,.38,d) using S(.06,.16,u).
  Call the result f and use zero for r at or above .70. Blend the
  forearm weight toward
  `clamp(.5 + (u − .04)/1.10, 0, 1)` by f. Transform the bind point
  separately by the two posed joints. Multiply the forearm result
  minus the upper-arm result by the change of weight. In the new
  blend restore .05 f of the radius lost relative to the upper-arm
  result, about the posed elbow. Skip the radius term at or below
  10⁻⁸ m. Limit the combined displacement to
  L (.24 − .04 S(.06,.20,d)) and add it after the shoulder correction.
* To make room inside a bent sleeve, transform the bind axis by
  the two joints. Reverse the upper-arm direction. For these unit
  vectors A and D use their dot product c, inward direction along
  A + D, and transverse direction along D − A. Project the corrected
  point relative to the posed elbow on these directions to obtain
  x and z in units of L. With side target b = clamp(.25 u, −.10, .10),
  add a transverse displacement only when b (b − z) is positive.
  Use the following distance and limit the total elbow change to
  the same bound as above.

```text
flex = S(−.10,.40,c) (1 − S(.94,1,c))
gain = S(0,.10,|u|) (1 − S(.45,.70,r)) (1 − S(.34,.50,d))
distance = L clamp(b − z, −.125, .125) gain flex S(−.10,.18,x)
```

## Turning the sleeve around the elbow

Directly averaging the two transforms can flatten the cloth on the
inside of a deep bend. For the outer sleeve, remove the two half-angle rotations
in the bend plane, interpolate the remaining twist and restore part of
the lost radius. Keep the rows on their original side of the elbow.

* Let w be the distance from the bind axis in units of B. Arc support
  is S(.09,.15,w) (1 − S(.55,.91,r)). This leaves a narrow inner core.
* Let m be the distance between the upper and lower transforms of the
  bind elbow divided by L. Multiply arc support by
  S(−.995,−.965,c) (1 − S(.94,1,c)) (1 − S(.01,.06,m)).
  Fade back to the local fold near a straight or fully closed arm, or
  when a helper joint no longer rotates about the same pivot.
* I and T are the unit inward and transverse directions above.
  N is the unit vector along I × T. U and V are the upper and lower
  transforms of the bind point relative to the upper transform of
  the elbow, all in world metres.

```text
C = sqrt(max(0, (1 − c) / 2))
Sₕ = sqrt(max(0, (1 + c) / 2))
t = S(−.47,.47,u)
r₀ = C(U·I) + Sₕ(U·T)
r₁ = C(V·I) − Sₕ(V·T)
h₀ = U·N
h₁ = V·N
(R,H) = mix((r₀,h₀), (r₁,h₁), t)
g = mix(1, min(2.5, length(r₀,h₀) / max(10⁻¹⁰, length(R,H))), .60)
(R,H) ← g (R,H)
l = C(U·T) − Sₕ(U·I)
v = clamp(u / .47, −1, 1)
q = v (.8 + .2 v²)
x = l q Sₕ + R (C + .60 (1 − C) (1 − q²))
z = l C − q R Sₕ
z ← sign(u) max(.11 |l|, sign(u) z)
```

Subtract mix(U,V,original forearm weight) from x I + H N + z T and
limit the length to .28 L. Use the resulting arc weight to interpolate
from the local fold displacement to this vector. Apply once to the
current cloth through the [inverse skin transform](sleeve-clearance.md#reversible-skin-buffers).
The [fixture](../../tests/rig-layers.test.ts) exercises the two sides,
camera masks, UV seams, the inside radius and the two singular limits.

## Sleeve strain and small fasteners

[Distribute strain](../../src/rig-tension.ts) after both elbow turns and
before measuring the garment under the hair. Work in the current world
pose. Multiply the final displacement by the common shoulder hinge weight
and use the guarded inverse skin transform above. Zero weight bypasses
this step. Read the original garment again on every evaluation.

* Require a measured elbow on this dense draw. Combine the elbow points
  and shoulder samples, preserving welded copies. Use u and the distance
  w to the axis in units of B for the nearest eligible elbow. Keep
  −1.19 < u < .74. Let A be the bind arc support, zero away from the
  turn. Let a be the larger upper arm weight and F the free fraction
  at a stitch, or 1 elsewhere.
* Use the drawn triangles with all three corners in this set. Require
  a connected component containing a point with A > 0 and |u| < .05.
  Use at most 6,400 points and 24,000 complete candidate triangles.
  Count each edge on these components once. Keep an edge only if
  at least one end has positive turn or give below. Measure its bind
  length b in units of the mean B. Use finite b > .01. Require 1–9,600
  edges. Let D be the mean L and the rest length be b D.

```text
seam = (1 − S(−.59,−.36,u)) S(−1.06,−.79,u) S(.24,.35,w) S(.10,.28,a)
fold = A (.08 + .92 S(.09,.29,|u|)) (1 − S(.57,.71,u))
turn = F max(seam (.35 + .65 S(.25,.58,a)), fold)
blend = S(.18,.34,a) (1 − S(.42,.82,a))
edge = S(.20,.33,w) (1 − S(−.65,−.38,u)) S(−1.19,−.94,u)
core = A (1 − S(.12,.32,|u|)) (1 − .25 S(−.05,.07,u))
give = F max(core, 1 if F < 1 else edge (1 − .8 blend))
```

For current edge length l ≥ 10⁻¹⁰ m, take the vector from the first
end to the second. The correction toward a target t is the vector
times (1 − t/l). Add the scaled correction to the first end and
subtract it from the second. Use three stages.

1. Make six simultaneous passes. Outside [.8,1.1] times the rest
   length, aim at the nearer bound with gain .4 below or 1.55 above.
   At each point average by weights (b/.1)^(−1.25), including slack edges
   in the denominator. Apply the average times turn. Multiply accumulated
   displacement from the starting point by .97 and cap it at .07 D turn.
2. On each arm find the pinned point with F = 0 and the largest a > .5.
   Include stitched trim even on separate components of the mesh.
   For points on that side with a > .5, move toward the original position
   transformed by that anchor's posed skin matrix. Limit to .08 D before
   scaling by (1 − F)^.81. Leave the join alone without an anchor.
3. Start a new displacement budget and do four in-place passes alternating
   forward and reverse edge order. The lower length bound is .32 of rest
   if either end has positive core, .40 otherwise. The upper bound is 1.6.
   Use gains .55 below and .65 above. Scale each end by its give times
   .5 √(.1/b). Limit accumulated movement after each pass to .022 D give.

### Keeping a small detail on the cloth

Consider other components with 3–32 points and no triangle extending
outside the candidate set. Require trunk weight ≥ .99 and a radius at
most .06 mean B from their centroid. Skip the search above 200,000
combinations of islands and supporting triangles.

Use the nearest backing plane whose triangle contains the projected
centroid. In mean B units require twice the triangle area ≥ .002,
centroid distance < .028 and every point on the same side at distance
≥ .001. Keep the side and half the smallest gap capped at .003, scaled
to D. After the edge passes, translate the whole detail along the
current oriented normal by the missing gap, limited to .018 D.
Skip a face with squared cross product below 10⁻¹⁶ m⁴. This preserves
the piece's outline while the supporting fabric bends.

A camera copy must agree on the scale, ordered points, influences,
limits, anchors, edges, backing faces and clearances. An omitted face
can change the support even when all remaining weights are identical.
See the [synthetic checks](../../tests/rig-tension.test.ts).

## Hair selection

The [VRM adapter](../../src/rig-vrm.ts) supplies the set of spring
bones. [Lock selection](../../src/rig-hair.ts) uses the skeleton,
bind positions and drawn connectivity. It needs no object, material,
texture or avatar names. Spring integration stays disabled.

* Require a mapped head, upper arms and lower arms with usable
  inverse binds in this skin. Centre a frame on the bind head, with X
  from the left upper arm to the right, Z along the cross product
  of the left shoulder-to-head vector with X, and Y along X × Z.
  Normalize each axis and measure distances in the mean of the two
  upper arm bind lengths. Both lengths must exceed 10⁻⁸ and the
  squared length of normalized Y must exceed .99.
* Use drawn points with valid skin weights, no classified body or
  limb influence and no position morph offset. Require the head,
  neck (total at most .35) or descendants of the head with no other
  mapped bone on the path. For a spring chain take the spring nearest
  the head on the path. Use its bind coordinates (x,y,z).

```text
spring = 1 − S(.62,.88,y)
front  = S(.08,.245,z) spring
side   = S(−.27,−.06,z) (1 − S(.10,.24,z)) spring
rear   = S(.27,.38,−z) spring
flank  = S(.18,.43,|x|) rear
```

* Use zero for each fixed influence and sum with the skin weights.
  A tip requires spring above .5 and −.82 < Y < −.08 in the bind
  frame. Keep connected components with a tip and a point above
  Y = 0. Join UV copies only at equal bind positions with the same
  ordered nonzero bone and weight pairs. Reject a component touching
  a triangle with an excluded corner. Keep points with −1.22 < Y < .72.
* Require at least one dense garment field. Above 350,000 candidate
  points drop hair processing. Reserve hair only after clothing fits
  the [shared budgets](sleeve-clearance.md#reversible-skin-buffers).
  Compute a shared offset once per welded point. Count all UV copies
  against 60,000 and the position array for each additional draw
  against 350,000. A combined overflow skips hair on the entire rig
  and leaves the complete clothing pass in place.

## Spacing between locks

[Find intersecting sheets](../../src/rig-locks.ts) once at bind in the
head frame. Require max(−Y front) > .30 and a rear weight above .5
somewhere on the draw. Keep at most 12,000 welded points and 24,000
unique complete faces with distinct corners. Count a face toward
that limit before excluding squared cross products below 10⁻¹⁸.
A sheet is an outer cover if none of its selected points has Z > −.20.
Sweep bounding boxes along X. Skip this spacing pass above
2,000,000 candidate pairs or 200,000 overlapping boxes.

Skip pairs with corners closer than 10⁻⁵. Require separating-axis
overlap ≥ 10⁻⁶. For an adjacent fold within one edge, depth ≤ .007
and normal dot product ≤ −.95, open the two faces along the selected
axis to a target gap of .0024, with a .006 displacement cap. For
nonadjacent ends on the same sheet with identical skin influences
and separation in [10⁻⁵,.001], shift each toward its own neighbours by
at most .0006 and 2% of its shortest adjoining edge. Skip that search
above 80,000 pairs within .001 along X.

For the following two responses require the sum of rear weights on
**each** triangle to exceed 1. Apply the cover response only on sheets
with an inner-to-outer crossing. Apply the lateral response on inner
sheets with a crossing whose ratios of summed flank to summed rear
differ by more than .5. Use z = −Z and w = |X|. Keep the inward
push off the base of the neck for z ≤ .24. For lateral motion require
positive rear and let p = flank / rear at the individual point.
Open the split near the centre. Turn the rim slightly inward so that
it stays on the inside of the neighbouring side lock.

```text
root = .025 S(.23,.50,Y) (1 − S(.535,.72,Y)) (1 − S(.66,.85,z))
outer.y += .33 root
outer.z −= root + .062 (1 − S(.08,.38,Y)) (1 − S(.50,1.32,z))
inner.z += .055 S(.24,.74,z) (1 − S(.57,.75,Y)) (1 − S(.52,.69,w))
spread = p mix(.044,−.0006,S(.20,.63,w))
narrow = .060 (1 − p) S(.17,.43,w)
inner.x += sign(X) (spread − narrow) S(0,.72,rear)
```

Multiply the combined spacing offset by S(−1.22,−.82,Y) and cap it
at .10. Preserve unselected roots, independent attachments and the
original bind buffers. Measure any remaining intersections at the
scalp and accessories separately.

## The current shoulder surface

Use the head transform relative to its bind, including the mesh and
inverse mesh bind. With maximum axis scale k, require k above 10⁻⁹
and absolute determinant above 10⁻⁴ k³. Rebuild both shoulder samples
for each lock-bearing draw. Finish every cloth draw before sampling.
Skip exact reused copies. Take the maximum dense layer hinge amount
across draws as the overall weight. Skip hair when it is zero.

In current head units mirror x on the left. For each dense sample
measure y − b ((x − p)² + (z − q)²) at the following sites. Retain
the maximum with a floor of −2. The last two sites use only points
whose corresponding upper arm weight exceeds .5.

| Site | p | q | b |
| --- | ---: | ---: | ---: |
| Back B | .38 | −.20 | 1.9 |
| Outside O | .60 | −.05 | 1.9 |
| Collar C | .38 | .24 | 1.9 |
| Sleeve W | .63 | .19 | 1.9 |
| Raised arm A | .52 | .20 | 1.8 |
| Forward arm F | .52 | .45 | 1.8 |

For the same arm points take the minimum of
x + 1.8 ((y + .30)² + (z − .60)²) and 2 as the inside edge J.
Blend all seven left and right readings by S(−.26,.26,X) using
the bind point (X,Y,Z). Turning the head cannot swap the supporting
arm. Write f and s for its front and side weights. Lowercase y and z
below refer to the posed point before the hair correction.

```text
outer = S(.32,.64,|X|)
top = mix(mix(B,O,outer), mix(C,W,outer), S(−.20,.23,Z))
short = clamp(.415 + top, 0, .20) S(−.03,.43,−Y) min(1,f+s)
pressure = S(−.465,−.26,C)
high = S(−.255,.04,F)
close = 1 − S(.40,.68,J)
lift = S(−.27,−.015,A) S(−.45,.24,−y)
edge = mix(top + .055 outer, mix(O,W,.70) + .047, s)
height = mix(B + .019, edge, S(−.56,−.18,Z))
rise = clamp(.366 + height, 0, .285) S(−.56,.46,−y) mix(.87,1,S(−.65,0,Z))
```

Lift a short lock locally. For a long front lock turn around the cheek
and guide the tip inwards as the sleeve approaches. A side lock can
slide back around the rising arm. When the front of the upper arm
rises above the rest of the sleeve, draw the end back and inward
to avoid trapping it against the face. The angle is in radians.

```text
d = max(0,.30 − y)
a = clamp(.375 + .23 (C + .20), 0, .415) pressure S(0,.60,d)
trap = S(−.045,.115,F) S(.12,.18,F − A) S(−.02,.28,−Y) S(.18,.40,Z)
swing = d sin(a) − (z − .32) (1 − cos(a)) − .10 trap
curl = d (1 − cos(a)) + (z − .32) sin(a) + (.055 pressure + .07 high) S(−.4,.22,−y)
tuck = (.055 close + .12 high) S(−.28,.34,−y) (1 − .80 f S(−.30,.10,Y)) + .04 trap
cheek = .085 S(−.33,.13,Y) (1 − S(.08,.26,Y)) S(.10,.26,|X|)
        (1 − S(.25,.59,|X|)) S(−.16,.22,Z) (1 − s)
anchor = (1 − S(−.27,.26,Y) S(−.20,.075,Z) (1 − f) (1 − s))
         (1 − .62 s S(−.16,.45,Y))
Δx = sign(X) (−f tuck + s (.032 S(−.38,.12,−Y) pressure + .095 lift) + cheek pressure)
Δy = (mix(rise,curl,f) + .055 s lift) anchor
Δz = f swing − .13 s lift
```

Clamp the length of Δ to .45. Set h = S(.30,.50,max(−Y f)) over the
selected points of each draw. Blend from (0,short,0) to Δ by h.
Multiply by S(−.72,−.35,−Y) S(−1.22,−.82,Y). Add h times the spacing
offset between locks. Multiply the sum by the overall hinge weight.
Map the vector through the current head basis and the same guarded
inverse skin transform as the cloth. Only the private position
attribute changes. See [tests](../../tests/rig-hair.test.ts).

## Limits

This is a pose-dependent support surface. It cannot identify every
strand, hat or rigid accessory by shape. It supplies no inertia and
does not solve arbitrary hair, face, sleeve or stick collisions.
A change to a hidden fold can leave the image unchanged. Check
intersections against the posed mesh and inspect matched views
separately. Preserve the original bind overlaps as a separate count.
