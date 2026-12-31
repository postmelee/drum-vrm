# Shoulder and torso motion through a phrase

**English** · [한국어](shoulder-phrasing.ko.md)

A fill can carry a single turn through several notes. A loud crash can start
with the trunk, bring the clavicle forward and leave time for the rebound.
The [drummer study](../../docs/research/whole-body-strokes.md) describes these
cues. The timing windows, gains and thresholds here are design choices.
Lengths use metres, times use seconds and angles use radians unless marked.

## Native facing and fixed wrists

[Body planning](calibration.md) retains its 12 Hz grid, ±0.24 yaw range and
0.06 adjacent step bound. Route both arms with the original smoothstep yaw.
After [stroke and recovery work](performance-expression.md), [v73](../../crates/drum-engine/src/body_phrase.rs)
can continue the turn between the same knots. For adjacent signed yaw differences
`a, b`, set the shared tangent at an interior knot to `2ab / (a + b)` if
`ab > 0`. Use zero at ends, holds and reversals. Tangents are differences
per grid step. At fraction `u` add the following to the routed yaw.

```text
u (1 − u) ((1 − u) tangent[i] − u tangent[i+1])
```

This monotone cubic keeps every knot and stays between the neighboring
values. Outside the curve use the routed yaw. Evaluate the routed wrists,
tool rotations and tips first. Rotate the measured profile around its spine
pivot and solve each elbow with the two calibrated lengths, targeting the
same wrist and using the original elbow relative to the new root as pole.
Keep both original arms and yaw if either hand is absent or a reconstructed
wrist differs by more than 1 nm. Pelvis, legs and original hit times stay fixed.

### Rejecting a turn

Test every span with a nonzero end tangent at the 39 interior multiples of
1/480 s and all interior [inspection times](../../crates/drum-engine/src/motion.rs).
These include equipment path checks, count-in controls and transitions,
hand swivel and orientation controls, and assigned hand hits. A clearance
or socket swivel lasting up to 40 ms adds the 3,840 Hz ticks within its
window. A fixed wrist can still carry the elbow back through the torso
when the shoulder turns. Check both
hands together. Reject an active count-in or failed fixed-wrist solve.
For the Float32 hand representation require all of the following.

* Root-to-wrist distance lies between the absolute length difference plus
  0.5 mm and the length sum minus 0.5 mm.
* The requested palm policy (turned profile when absent) and the turned
  profile's anatomical checks pass. Core penetration is at most 1 µm and
  hand clearance to the zero limit is at least −1 µm.
* Arm, crossed arm/tool and stick pair gaps are nonnegative. With an
  equipment model require a nonnegative body gap. The tool transforms
  are unchanged.

On rejection zero both tangents. Recheck the preceding segment if its
right tangent changed. A removed tangent stays zero. Rebuild tangents
on [preparation and restore](engine-contract.md) from the selected curves,
including cached stroke choices. Transfer format 11 and the 77-float pose
are unchanged. Replan older buffers. Playback and final inspection use
the same turned profile. This is a sampled check.

## Shared humanoid motion

[Shared attachment](../../src/rig-shared.ts) starts with the native pose
and [per-stroke shoulder motion](performance-expression.md#shared-shoulder-motion).
[Phrase motion](../../src/rig-phrase.ts) requires the plan, a 77-float pose,
a torso pivot, a mesh-estimated body, both directly mapped clavicles and two
`shaftHeading` palm references. A valid clavicle is 10–300 mm long with at
least 40% of its length pointing outward. The ordinary fit remains available
when measurements are missing. This stage reads semantic measurements
and assigned hand targets. It does not change the plan or pedal inputs.

Use score time, in ascending order for precomputation. Cache by measured
profile, plan, lever array and sorted hand list. Find neighbors per hand
across intervening feet and opposite-hand strokes. At evaluation use binary
search into the relevant windows. No step depends on playback order.

Let `S(a,b,x)` be cubic smoothstep from a to b, clamped to [0,1]. The
overall weight `m = (1 − rest) S(.22,.48,d)` uses the nearest absolute
distance d to a paired-tool contact, choke grab, bell or side stick.
With no such event the smoothstep is one. Omit bells and side sticks
as phrase cues. Their dedicated solvers still run.

### Passing underneath a returning hand

Before adding the phrase rotation, let the lower shoulder start a
[paired return](rig-contract.md) while the other hand is still busy.
This uses the existing simultaneous-hit, geometry, grip and earlier
opposite-hand hit tests in [shoulder reach](../../src/rig-shoulder.ts).
Let P be the paired return product before timing the approach, u the
approach weight, t the signed time since the chord, and g the gap from this hand's
previous hit to the chord, capped at .62. Use .62 if missing. Define

```text
w = S(.42,.62,g)
r = P (1 − S(.16 + .14w, .30 + .22w, −t))
p = r (1 − S(−.035,.185,t))
o = r S(0,.067,−t)
b = u w S(.045,.125,−t)
```

Take each maximum separately per lower hand. After the per-stroke
clavicle rotation, turn its lever a further `−.31 s p` about torso up
using s = −1 for left and +1 for right. This preserves length. The
shoulder can lead by .52 and settle after the chord. The extra opening
o of the lower grip ends at impact. Use b to guide the upper stick
[over the lower grip](cymbal-strokes.md). Both tools keep their tip targets
at this stage. Later [sleeve clearance](sleeve-clearance.md) can change a free
tip between its own strikes.

### Where the torso turns

For each hit let `t` be evaluation time minus hit time, `A` the sum of arm
lengths, `s` −1 on the left and +1 on the right, `r` the rest shoulder,
`p` the pivot and `x` the target. Use the nearer same-hand gap `g`, or
infinity for an isolated hand. Process cues within ±0.74 s.

```text
W(t,h) = max(0, 1 − (t/h)²)³
c = 1 − S(.70,1.05,g)
e = c (velocity/127)²
b = tanh((x.x − p.x)/A)
early = (.25c + e) W(t + .10,.64)
late  = (.25c + e) W(t − .09,.65)
drive = e (W(t − .065,.315) − W(t + .17,.315))
push  = e (W(t + .025,.26) − W(t − .16,.26))
lift  = e (W(t + .10,.265) − W(t − .085,.265))
```

The weight and its first two derivatives vanish at each window edge.
The early average aims across a group. The later one carries the weight.
The difference in drive opens the chest before an accent and inclines it
afterward. Equal, closely spaced strokes largely cancel.

With both neighbors present, let `I(y) = s (r.x − y.x)/A` and `i,j,k`
be its values at the previous, current and next targets. Use `D` for the
previous-to-next duration and `n` for the time to the following hit from
this one. A low inward strike and a sweep across the kit contribute
the following terms. They are zero without both neighbors.

```text
low = S(.70,.83,(r.y − x.y)/A) S(.22,.43,j) S(.18,.31,g)
dip = c low W(t − .012,.29)
sweep = S(1.30,2.25,k−i) S(.60,1.10,k) S(.22,.75,j−i)
        S(.22,.70,k−j) (1 − S(.36,.60,D)) W(t − min(.08,.42n),.34)
```

Sum push, lift, dip and sweep per hand. Let `H = Σ(b early) / hypot(1,Σearly)`
and `L = Σ(b late) / hypot(1,Σlate)` across both hands. Let `T = tanh(Σ(b drive))`.
Use `shift = min(.19,.026/max(.10,height))`, where height is mean shoulder
height above the pivot. Add this rotation vector to the existing turn.

```text
 X = m (.056 tanh(1.5 (dipL + dipR)) + .061 tanh(Σdrive))
 Y = m (.18 H + .039 T)
 Z = −m (.058 tanh(1.5 (dipR − dipL)) + shift tanh(2 (sweepR − sweepL))
         + .065 L + .028 T)
```

For each clavicle rotate its already displaced lever by the vector
`s m (0, −.08 tanh(push) + .085 f, .085 tanh(lift) + .26 f)` with
`f = min(1,sweep)`. Preserve its length. Include rest tilt and limit the
combined extra rotation vector to 0.40 before applying it to native facing.

### Reaching a high outer target

This support can also act on an isolated stroke. Let `R` be A plus the
length of the vector sum of grip and tip offsets. Use the weight

```text
w = S(.97,1.01,|x−r|/R) S(.05,.28,(x.y−r.y)/A) S(0,.20,s (x.x−r.x)/A)
```

Turn the pivot-to-shoulder lever toward the pivot-to-target vector just
enough for a 0.975 R radius, capped at 0.40. Scale the Y component of this
rotation vector by 0.45. Transform the target back through that turn into
the clavicle base frame. Advance the resting clavicle toward it for a
0.946 R radius, capped at 0.85. Both swings use the cosine rule with
cosine clamped to ±1. Return zero if already in range or the squared
cross product is below 1e−14.

Hold for `h = clamp(n − .245,.055,.99)` or .055 without a next hit.
With the same relative time t, the trunk starts before the clavicle.
The reaching hand controls release even when the other hand plays.

```text
tail = w (1 − S(h,h+.31,t))
trunk = tail S(−.46,0,t)
arm   = tail S(−.30,−.018,t)
settle = S(−.10,.16,t) (1 − S(.16,.90,t))
```

Prepend a small rotation vector `settle (.025, −.015s, −.035s)` to each
reach. In time order slerp the goals with fraction `trunk / running sum`.
Blend from the common torso rotation to this goal with
`m (1 − Π(1 − trunk))`. Blend each displaced clavicle toward that side's
arm-weighted mean target with `support = m (1 − Π(1 − arm))`, restoring its
rest length. Skip empty sums. Dedicated bell and catch support follows.

Multiply the airborne shoulder reserve by `1 − support`. Outside a grip
slide, the [grip correction](rig-contract.md) interpolates its angular limit
from π/6 to 0.66 using the larger of lateral spread weight and support.
Apply the existing hand, elbow and wrist solvers. Shared marker accuracy
does not certify costume clearance, joint comfort or continuous collision
avoidance.
