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

The following two passes run on a measured kit with measured hand frames
after ordinary [hand recovery](../../crates/drum-engine/src/hand_recovery.rs).
Preparation and restore reconstruct them in order before [continuing the
torso turn](shoulder-phrasing.md). Each pass checks against the current
opposite hand. Exclude count-ins and protect this hand's side sticks
(±150 ms) and choke gestures (150 ms before to 430 ms after).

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
