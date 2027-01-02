# Hand transfers and stick clearance

**English** · [한국어](hand-transfers.ko.md)

The [engine](engine-contract.md) preserves the source clock and assigned hits.
Each pass checks the hands against the current kit and profile. It never
needs the previous layout. Distinguish the displacement of a wrist between
successive frames from its difference at the same time in two layouts.
The [layout checks](../../docs/verification/hardware-layout.md) measure both.

## Physical hand segments

After a rigid plane and tool repair, measure speed from each source impact to the first sample at least 1/480 s inside the segment. If either joint exceeds 8 m/s, [retry with wrist flex](../../crates/drum-engine/src/physical_hand_recovery.rs) once. Both peak endpoint speeds (elbow and wrist) and the dense motion cost must decrease under the same physical checks. For repeated contacts on the same target, phase refinement tests a wrist-flex curve measured at the rebound apex against the existing paired-path and equipment checks. Long transfers can approach the destination rim diagonally, reaching clearance height near the rim.
The base physical segments are independent per hand and retain the routed tip
before the subsequent grip and clearance adjustments. A virtual lever combines the measured hand-local lower arm with the
complete grip and tip offset; reconstruction preserves both real bone lengths.
This algebraic construction does not replace anatomical or collision checks.
Phase refinement retains the selected impact poses and original hit times. Phase coefficients, canonical
endpoints and endpoint measurements are validated on restoration; invalid curves
cannot silently fall back to the ordinary solver. Replay evaluates stored curves
without an optimizer or playback history. On restoration evaluate the two hands once at each shared interior sample, keeping the separate endpoint checks for both curves at a join. The final interval checks include the
other hand, equipment, ordinary body core and the existing wrist/palm policy.
Physical segments have a separate preliminary transfer cap of 36,000 (six times
the 6,000-control budget), followed by the tighter canonical interval count and
per-hand non-overlap checks. Each curve has eight bounded coefficients in ±π;
payloads cannot supply a free oscillation frequency or sampling count.
Start with the measured endpoint curve. Hold local forearm/wrist flex fixed and optimize plane and twist. A failure or fast transfer permits all eight coefficients.
If no fit repairs an invalid transfer between two source hits on different pieces, version 75 has one extra option for gaps longer than the free hand transition cap (0.65 s). With `n` ordered samples, try the original routed hand at indices `floor(n/4)` and `n - 1 - floor(n/4)` when feasible. Refit all eight coefficients with the chosen sample in the active set. Keep the fixed tip path and both contacts. Accept only a lower dense motion cost after the same physical checks. The planner and workers use the same local samples without reading a previous layout.

For a fit between two source impacts, retry at half the plane/twist seed when the two absolute plane coefficients sum to at least 0.25 rad and either joint peaks at 3.5 m/s or more at the boundaries. If that fails with a wrist peak of at least 3.5 m/s and nonzero flex, try half the wrist seed alone, then 70% of all coefficients. If flex is zero and the elbow peaks at 6 m/s or above, retry at 30% plane/twist after the half seed fails. When both peaks are below 3.5 m/s but the wrist reaches 3 m/s and any absolute flex coefficient reaches 0.5 rad, try only 75% plane/twist with the same 0.25 rad plane trigger. Start from the original fit each time. Accept the first physical fit reducing both peaks and dense motion cost. When the plane sum is below 0.25 rad, any absolute flex coefficient reaches 0.3 rad and wrist speed reaches 1.25 m/s and exceeds four times elbow speed, retry with 20% of all coefficients.
On an approach to an impact starting away from a source hit, restart at 5% of all coefficients once if both speeds reach 3.5 m/s and any flex magnitude reaches 0.5 rad. For a source-to-source transfer with a plane sum of at least 0.25 rad, examine the fit after the regular retries. Reserve any reversal against the preceding selected strike for the paired pass. If the first minus second plane coefficient has magnitude at least 0.5 rad, flex is nonzero, the elbow reaches 3 m/s and the wrist stays below 75% of the elbow speed, try half of all eight coefficients once. Retain the same physical checks, lower peaks and lower dense cost.
Before the per-phase speed gate below, use the paired plane coefficient test (0.5 rad) and require zero flex and a simultaneous twist reversal using the same sum and difference test (1 rad). When the incoming and outgoing velocity vectors differ by at least 4 m/s at the elbow and 3 m/s at the wrist, refit each phase with both plane and twist seeds scaled to 75%. On failure retry with only the twist seed scaled to 65%. Both phases must improve both peak speeds and dense cost, pass the physical checks and jointly reduce both velocity changes.
Across three adjacent same-hand source hits, compare the incoming plane coefficient sum with the outgoing difference (first minus second). If both have the same sign, both magnitudes reach 0.5 rad and both phases peak at 3 m/s or more at the elbow, retry both at half plane/twist. Replace them together only if each passes the same improvement and physical checks against the selected opposite arm. Reuse each interior torso-relative elbow direction across adjacent costs. Ordinary fitted paths consume the routed tip directly. Cue connectors still solve the original hand for their target. Each solve has at most 48 feasibility and
16 motion iterations, 12 backtracks, a 0.15 trust step and four collocation rounds.
Each round reuses fixed interpolation terms and selected poses at the active samples. Only positive feasibility residuals need finite differences. Within one round, reuse the motion cost from a full probe only for a bit-identical parameter vector. Try the last nearest equipment body first on the next probe, recomputing distances and contact exceptions.
Backtracking can stop once a trial’s partial sum of squared violations exceeds its acceptance limit. Accepted trials, the motion Jacobian and dense validation still use every relevant sample. Both search spaces and restart ranking share the initial measurement. Restarts and rebound trials measure their own curves.
Endpoint residuals can be reused because corrections vanish there.
Near a protected contact the curve coefficients have little influence. Feasibility damping is bounded by the largest active diagonal of the normal matrix so a small correctable wrist error can still converge.
The certified restart uses the same static pose candidates. Both hands and restoration share the absolute 480 Hz grid, canonical boundaries, control times and known inspection times.
Non-source joins align outward to feasible existing controls. Merge overlapping spans and split them at source contacts and held cues. Keep sampling the original stroke boundaries.
Adjacent ordinary phases may merge once without crossing a source contact of the same hand or a held cue. Revisit a failed phase once only if a newly accepted opposite-hand curve overlaps it.
Simplifying a feasible path requires a lower dense motion cost and all physical checks. This cost alone cannot establish physiological limits or naturalness.

## Fitting against the settled opposite hand

After the paired reversals, the coordinator can revisit up to 64 reaches
over the whole plan. Workers only supply the earlier fits. Require a source
hit at the end, different intended pieces at the two boundaries and a sum
of absolute plane coefficients of at least 0.5 rad.

- For an approach starting away from a hit with peak impact elbow speed
  ≥3.5 m/s, start from 20% of all eight coefficients.
- Between two hits, consider a transfer if the Euclidean norm of the two
  peak impact speeds reaches 3.5 m/s and the original sticks come within
  2 mm outside a deliberate close pass. Also consider gaps longer than
  0.65 s whose dense motion cost exceeds the original uncorrected cost.
  For last sample index L, try the original hand at indices ⌊L/2⌋ and ⌊4L/5⌋.
  A sample supplies an initial guess only. Include its index in the solve.

Keep the lowest-cost successful fit only when both peak impact speeds and
dense motion cost decrease. Both hands must pass the same physical checks,
including the shared 480 Hz samples. The routed tip and contacts stay fixed.

## Final motion between contacts

On a measured kit with measured hand frames, the [recovery pass](../../crates/drum-engine/src/hand_recovery.rs)
first resolves contacts with the tip fixed. The planner then checks
[whole sticks against the kit and opposite arms](engine-contract.md#whole-stick-clearance-after-recovery).
The waiting hand and fast swing passes below use that adjusted route.
Preparation and restore apply them in this order before [continuing the
torso turn](shoulder-phrasing.md). Each pass checks against the current
opposite hand. Exclude count-ins and protect this hand's side sticks
(±150 ms) and choke gestures (150 ms before to 430 ms after).

For a waiting hand, a fast swing or a grip change near an impact, compare
each tapered stick with the opposite arm before and after the change.
Use the hands at playback precision. At each sampled time, reject new
or deeper penetration with a numerical tolerance of `1e-11` m. The torso
turn can move the elbow even when the sticks stay fixed, so reject a
turn tangent if either stick would overlap the opposite arm.

Keep arm lengths and the stick socket fixed. Reject an unreachable hand,
a larger arm or requested palm violation, or a worse sampled penetration
against equipment, body or either hand and stick. Preserve the available
whole-stick gap up to 2 mm. Include inspection times, the 240 Hz grid and
local probes. Retain the prior path when no candidate passes.

### Waiting hand

At an assigned hand impact, a wrist-to-tip proxy may overlap while the
rendered shafts remain separate. For overlaps deeper than 1 µm try up to
64 eligible windows per plan. Keep the striker fixed and rotate the free
forearm about its elbow. Allow at most 80 ms on each side, clipped to this
hand's hits, cues and previous correction. Each ramp needs at least 15 ms.

Try a tilt from the two shaft directions and the three world axes, in both
directions. Limit the angle to 0.15 rad and four times the shorter ramp
in seconds. Require a proxy gap of at least 0.5 mm at the impact, check
the window at 1,920 Hz and keep the moving tip within 12 m/s. This check
does not measure visible stick or garment surfaces.

### Fast swing

For each hand test the first 64 eligible transfers between different
pieces with a gap of 45–140 ms and target distance divided by time
≥6 m/s. Fit the [free swing](../../crates/drum-engine/src/transfer_pace.rs)
through 25 controls for the tip, elbow pole and grip. Use a degree-24
Bézier curve with aligned quaternion signs and normalized output. Set the
end handles from one-sided differences over 1/3,840 s. For other interior
controls sample normalized time
`u + a (u − smoothstep(u)) (1 − (2u − 1)⁴)` with a = 0.65, 0.75 or 0.55.

Solve the wrist from the rotated socket at the current shoulder. Ease
wrist deviation above 0.595 rad toward the forearm by at most
`2u²(1−u)²` rad. If necessary, turn the arm about the shoulder by an angle
of up to ±0.08 rad scaled by `52u⁵(1−u)²`. Both operations vanish with
zero slope at the hits. Only the free part may move the tip.

Add at least 3,840 intervals per second. Require peak wrist speed strictly
below 95% of the original, no higher peak elbow or tip speed, tip speed
≤12 m/s and no increase in integrated squared acceleration of either
joint on that grid. These are sampled acceptance criteria. Blocked
transfers can still exceed them.

If these timings all fail on a wide crossing, retry a = 0.65 once.
Measure lateral travel from this hand's side to the opposite side.
Require at least 6 m/s laterally and at least a quarter of the travel
on each side of the centre. Space controls 2–22 by accumulated
`√(|Δtip|² + 0.5 |Δpole|²)` between the unchanged end handles.
Also try the shoulder turn with the time parameter reversed. For this
retry, peak acceleration of the elbow and wrist must each stay at or
below the original level as well.

### Grip changes next to a hit

After the torso turn, check the approach and release independently.
The [impact pass](../../crates/drum-engine/src/impact_turn.rs) compares
the actual contact with a pose exactly 1/960 s away. A fixed time grid
alone can miss a grip change close to the hit. Try up to 64 sides per
hand when that step exceeds both 8 m/s × 1/960 s and twice the tip step.
Stay inside the free interval and stop halfway to the adjacent same-hand
hit. Start with up to 40 ms, then try shorter widths of 32, 24, 16 and
10 ms. Skip intervals shorter than 10 ms.

Preserve the original contact, the other endpoint and the routed tip
at every sample. Interpolate the elbow direction on the upper-arm sphere.
Use a cubic with initial slope 0, 1 or 2 and final slope zero, plus a
`4u(1−u)` offset in units of upper-arm length (forward 0, ±1 or ±4%,
vertical 0, ±2.5, ±3.5 or ±5%). Turn the wrist around the elbow-to-tip
line on the circle defined by the forearm and socket lengths. Unwrap
the angle relative to the mean axis so it does not switch sides near a
half turn. With u measured from the hit outwards, blend the elbow
direction, radial direction of the forearm and grip back to the moving
route with weight `u⁴`. This matches its velocity at the join. Align
the grip with the tip and allow up to `4u(1−u)(1−u⁴)` rad of twist
about the shaft to ease wrist flexion.

Include the exact probe in the fast swing grid. Require the same joint
speed and integrated acceleration tests, no rise in either joint's peak
acceleration, reachable poses, clearance and a wrist step below 80%
of the old one. At the first feasible width minimize peak wrist speed
plus 0.25 times peak elbow speed and 0.5 times mean wrist speed over
the first 1/960 s.

If an ordinary release leads into a wide crossing as defined above and
its window exceeds 10 ms, also try a 10 ms release. This applies
even when the planner retained the original tip path. Compare both
releases on the longer grid, including the motion after the short join.
Require the same physical and motion tests on the short interval and
on the longer grid against the uncorrected route. Limit the first wrist
step to 8 m/s × 1/960 s. Prefer the short release only if it lowers peak
wrist acceleration, integrated squared wrist acceleration and the sum
of the integrated squared accelerations of the wrist and elbow relative
to the longer release.

If all ordinary widths fail, retry the reachable intervals in the same
order. First return towards the moving route sooner, replacing the weight
`u⁴` with `u(2−u)` in the blend and twist limit. Then try the original
blend with a turn of +8° or −8° scaled by `4u(1−u)` about the elbow-to-tip
line. Keep the same checks and also require the wrist step to fall to
8 m/s × 1/960 s or less. Keep the prior motion if all candidates fail.

These constraints apply to sampled primary motion. A rendered sleeve
and a wrist mapped onto another body need their own checks.

## Crossing on a shared body

The [shared rig](rig-contract.md) keeps the source tip times and adapts
the turn about the tip for a natural grip. [Index timed crossings](../../src/rig-wrist.ts)
only from the planner's optional `pacedCrossings`. A cue identifies a
wide crossing accepted by either timing search. Resolve `fromHitId`
and `toHitId` against all hits. Within each hand the cues are sorted
by time. The following timing blend requires a cue.
The [sleeve clearance check](sleeve-clearance.md) still applies.

Let S(x,a,b) be smoothstep from a to b. For `tipSpeedFraction` d,
the straight-line target speed divided by 12 m/s, use weight
`0.8 S(d,0.65,0.80) (1−S(d,0.85,0.90))`. Exclude both endpoints.

During the swing, blend from the ordinary turn over normalized time
0.15–0.40 and back over 0.90–1.00. Scale the height and parting term
by S(u,0.40,1.12), S(shaft room,0,0.8) and S(tip gap,D,3D), where D
is the shaft diameter from the [stick profile](../../shared/stick-profile.json).
Beyond three diameters, a close pass no longer interrupts the turn.
Shaft room is the midpoint separation eased from one diameter to
80 mm. Multiply the crossing weight by both time fades. With this
weight w, round the upper yaw limit over ±0.025w rad and the onset of
wrist folding at 0.88 rad over ±0.015w rad. Both parabolas meet the
adjoining lines tangentially. In cuff yaw, soften the switch between the
two nearest hits with a tangent parabola centred on the midpoint.
Limit its total width to 22 ms and keep 20 ms clear at each end.
This adjusts the displayed arm, independently of primary acceleration
checks. Check both rates and frame offsets on the selected rig.

The timed turn and the following arm adjustment are mutually exclusive.
On some bodies the forearm folds into the chest as a hand comes from
its own side to the opposite side. For a pair of consecutive hits on
the same hand with **no timing cue**, use the absolute lateral target
speed v in m/s, duration d in seconds and normalized swing time u.
The weight is the product of the following factors.

- S(v,6,6.5) × (1−S(v,7.2,7.8)) and S(d,.045,.065) × (1−S(d,.130,.140)).
- S(u,.27,.62) × (1−S(u,.66,1)).
- S((forearm − upper arm) / total arm length,0,.03) and S(rest chest
  centre depth ahead of the shoulder,0,15 mm).
- 1−S(source wrist depth relative to the chest,0 mm,170 mm),
  shaft room and S(tip separation,50 mm,150 mm). Positive depth is forward.

With this weight, blend the magnitude of the ordinary inward turn
toward 0.70 rad. Add 0.45 times the weight to both the outward and
forward elbow bias. Read the source wrist before applying any of these
turns. The plan and the hand's contact poses stay fixed.

### Keeping a folded wrist within reach

The [shared adapter](../../src/rig-shared.ts) may receive a wrist target
closer to the shoulder than the difference between the arm segment
lengths. Clamping only the elbow can displace the tip in flight.
After grip and passage adjustments, [open the fold](../../src/rig-wrist.ts)
about the moving tip before solving the arm. Use a natural grip without
a slide or contact anchor. Between consecutive strikes of that hand
45–140 ms apart, require at least 6 m/s of absolute lateral travel on
average. This check is independent of timing cues.

Let R be the sum of the arm lengths, r their absolute difference,
w the shoulder-to-wrist vector, d its length and h the wrist-to-tip
vector. Set the outer limit L to min(1.9r, r + 0.10R). For d < L, aim
down. Inside the unreachable sphere also aim forward to keep the hand
clear of the chest. Normalize (0,−1,1−S(d,0,r)) to obtain direction n.
Compute the shortfall b = 1.25r − w·n. With
b > 0 and |h| ≥ 1 µm, set c = −h·n / |h|. Turn h and the tool together
about n × h by at most 0.35 rad, using
`min(0.35, asin(min(1,c+b/|h|)) − asin(c))` times these factors.

- 1−S(d,0.40r,L) and 1−S(|c|,0.72,0.93).
- S(time to the nearest strike on this hand,6 ms,20 ms).
- S(smaller of the tip gap and the shaft midpoint gap,55 mm,120 mm).

Keep the change only if the new wrist distance is greater than
min(d,r+1 µm) and below R−1 µm. This limits the turn and can leave a
residual error. Check the displayed tip and both arm segments in flight.

## Measuring a change

The [layout review](../../scripts/layout-transfer-review.mjs) compares two
WASM engines using the same checkout's adapter. Set the optional matrix
flag `impactSteps` to `true` to record the largest step and all flagged
steps on each side of a primary hand hit. It includes repeated strikes and
counts both hands at a simultaneous hit. It checks the extra poses on
reverse replay. Report an empty hand set separately.

For each screened movement the review reports peak wrist, elbow and tip
speed and the peak and RMS magnitude of wrist acceleration in m/s².
It uses equal time steps including both endpoints. Acceleration is the
second position difference divided by the squared step. With shared models,
`wristSensitivity: true` also measures the displayed wrist at
`ceil(960 × seconds)` intervals and four times as many intervals.
Keep frame offsets and sample density fixed across versions. For a change
to the adapter itself, replay each version with its matching adapter too.
