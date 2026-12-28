# Deep elbow bends and hair at the collar

**English** · [한국어](elbow-and-hair.ko.md)

These two display corrections use the [shared garment pass](sleeve-clearance.md#garment-deformation-in-shared-mode).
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
  points, coefficients, joints, centre, axis and L.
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
  the head on the path. Use its bind y and z to form three values.

```text
spring = 1 − S(.62,.88,y)
front  = S(.08,.245,z) spring
side   = S(−.27,−.06,z) (1 − S(.10,.24,z)) spring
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
  Count hair points against 60,000 and count the position array for
  each additional draw against 350,000. A combined overflow skips
  hair on the entire rig and leaves the complete clothing pass in place.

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

Clamp the length of Δ to .45. In each draw use S(.30,.50,max(−Y f))
over its selected points to blend from (0,short,0) to Δ. Multiply
by S(−.72,−.35,−Y) S(−1.22,−.82,Y) and the overall hinge weight.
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
