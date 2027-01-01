# Humanoid, calibration and drum appearance contract

**English** · [한국어](rig-contract.ko.md)

For detailed reasoning, see [calibration](calibration.md) and [rig compatibility](rig-compatibility.md).

## Semantic body boundary

The built-in skeleton, VRM 0.0/1.0 and mapped FBX imports share [NormalizedHumanoidRigAdapter](../../src/rig-humanoid.ts).
Measure semantic rest joints and actual segment lengths. Never branch on avatar name, filename or creator. Appearance adapters handle source-specific drum extraction.
Solve on normalized bones, convert explicitly to raw bones and attach sticks and contact markers to the raw hands.
Reject negative or nonuniform skeletal scale and never stretch to reach. Missing optional fingers reduce grip detail without invalidating the body.

## Shared skeleton

The default [shared adapter](../../src/rig-shared.ts) uses the native profile, seat, kit and poses. It measures the displayed VRM or mapped FBX once, adjusting a pose copy while preserving the plan, assignments, timing and bone lengths.
With unchanged profile and layout, a swap pauses and checks the pose without fitting, planning, restoring the evaluator or synthesizing audio. `fitted` fits and plans for the measured body. Switching back prepares the native setup. [Projects](project-format.md) retain mode and model reference.
Apply [clavicle and torso motion](performance-expression.md#shared-shoulder-motion) before arm IK. For the nearest stick shoulder or bead hit, compensate grip swing with the [surface offset](equipment-contact.md). Fade to zero within 45 ms or halfway to the adjacent such hit on this hand, whichever comes first.

- [Advance the displayed pelvis](../../src/rig-seat.ts) by half the mean arm length difference plus the pelvis-relative shoulder depth difference (native minus model). Limit advance to 0–120 mm and resulting depth to 0.50 m.
  With mesh estimates and both pedals, raise by 5% of the pelvis-relative shoulder height deficit (up to 10 mm and 1.20 m seat height). Reduce the advance by 12.5% of the arm length deficit, capped at 22 mm and at the advance itself.
  Apply both changes together only if positive. Limit their combined displacement by the smaller leg reserve. Use the flat pedal's ankle distance with sole depth and board yaw, between the absolute segment length difference plus 1 µm and 97% of leg length.
  Deduct the maximum ankle displacement over 0.18 rad of board travel from both margins. If either knee lacks room, retain the original advance.
- Per side, rank the shoulder swings needed to reach hand-played kit centres within 90% of arm plus wrist-to-tip length. Choose the largest required turn before limiting its magnitude to 0.32 rad. Capping first could make round-off decide which instrument sets the axis. Apply the selected swing by smoothstep over 0–0.16 rad of native turn.
- Index hand hits once, ignoring pedals. Ease toward opposite-side targets beyond 98.5% of extended reach. For same-side shoulder hits lean toward the lip beyond 95.6% of the shortened reach (70 mm back). For ordinary same-side hits beyond 91%, weight by smoothstep of the preceding hand gap (320–500 ms, zero without a predecessor, shared by simultaneous hits). Ease over 220 ms on each side, adding up to 80 ms before impact by smoothstep of shoulder-to-target distance (105–108% of extended reach).
  After a single natural-grip crossing, weight backward lean by smoothsteps of shoulder-relative width (0.75–1.15 arm lengths), height (−0.30–0.12) and time to the next hand hit (320–500 ms, zero if absent). Limit this rotation to 0.22 rad and 35 mm of arc at the resting shoulder's YZ radius about the torso pivot. To peak at 145 ms, ramp speed linearly up and down in the first and last quarters, cruising in between. Fade by smoothstep to 320 ms. Divide by the reach weight sum above one. Cap total lean at 0.40 rad.
- For a bell beyond the same-side shoulder, a natural grip with a mapped clavicle sustains the reach through repeated hits. Average targets by inverse smoothstep (110–340 ms from each hit). Subtract the opposite bell weight after capping each side at one. On the stronger side multiply by smoothsteps of distance from the resting shoulder (94–101% of arm plus wrist-to-tip length R) and o/(o+b) (0.05–0.74), where o and b are times to this hand’s nearest other and bell strikes, each capped at 340 ms.
  Blend toward a torso rotation and then a clavicle swing of up to 0.40 rad each, aiming for 96% of R. Only beyond 98.4% of R, shift the seated pelvis horizontally toward the target by the excess, capped at 30 mm. Intersect this direction with each leg’s 99% reach sphere and reserve the absolute segment difference plus 1 µm.
  On rebounds without a grip slide, blend the shoulder-to-tip distance toward a limit of 95% of R, with a quadratic transition from 91% to 99%. Multiply the bell weight by smoothstep of time from the nearest strike of this hand (12–50 ms). Preserve the planned contact.
- With a natural grip and mesh estimates, turn the tool about its tip to advance the wrist.
  Target shoulder-relative wrist depth is torso half-depth plus forearm radius, 50 mm for the sleeve and any forward Z offset of the resting torso centre from the shoulder. Cap the sum at 290 mm.
  With lateral lever x toward the other side (metres, floored at zero), clamp the depth deficit times x / (0.01 + x²) to 0–0.39 rad. Raise the cap by up to 0.06 rad using smoothstep of the depth sum before the sleeve allowance. End at 240 mm and lower the start from 200 to 160 mm by smoothstep of chest half-depth (108–116 mm). Weight by smoothsteps for cross-body reach
  (0.50–1.02 arm lengths, spreading to 0.15–1.25 by the product of smoothsteps of own tip height over the other tip at 140–240 mm and time from the nearest own hit at 40–105 ms), lower of tip and unadjusted wrist height above shoulder (inverse, −0.16–0.40 arm lengths), tip gap
  (110–440 mm), source shaft midpoint gap (shaft diameter to 80 mm, lowering the upper bound to 40 mm by smoothstep of tip gap over 240–350 mm for this opening and F below)
  and the strongest crossing weight. In mm, rise is other tip Y minus own Y, lead is other tip Z minus own Z + 0.2 × rise, and h is own wrist Y minus other wrist Y. Compare h (−150 to −25) times inverse lead (150–300), rise (160–340) times lead (260–400), rise (80–160) times lead (310–390) times rise + h (0–110), and −h (20–230) times other wrist Z minus own Z (0–200) times lead (120–380).
  Use the normalized axis up + k × torso forward, where k = −0.2 + 0.4 × lead (280–300) × inverse rise (160–260) × inverse weight of −h (30–90) keeps the lower shaft under the opposite butt.
  For a waiting hand between its first and last hits, let P be the product after 0.4. Above 0.15 blend P toward `0.15 + 0.1 tanh((P − 0.15) / 0.1)` by smoothsteps of nearest own strike time distance (160–240 ms), tip depth below the shoulder (160–280 mm) and nearest opposite strike time distance (80–130 ms, fading over 180–250 ms).
  Add 0.3 outward and 0.3 + 0.75 × crossing weight forward to the straight-wrist bias. Fade forward over 0.44–0.98 arm lengths of wrist depth. Cap the combined bias at 0.85 before the return adjustment.
  On a timed hand lane with at least two distinct strike times for this hand, let T be one minus the [snare grip hold](performance-expression.md#shared-elbow-posture). Otherwise use zero. For this opening and F, blend the tip-gap weight toward smoothstep over 140–420 mm by 0.8 × T × smoothstep of tip gap (250–360 mm) × inverse smoothstep of surface anchor weight (0–0.4). Keep the original weight for the later outside turn.
- With the same natural grip and mesh estimates, spread the grips for adjacent opposite-hand hits on one snare or tom (0 < Δt < 240 ms).
  Per hand sum smoothstep products for inward and downward target offsets from the resting shoulder (0.08–0.36 and 0.25–0.55 arm lengths) and inverse time distance (25–140 ms). Cap this weight w at 1. Let L be torso half-width + forearm radius − outward shoulder offset from torso centre.
  Use metres and floor wrist-to-tip length R at 10⁻⁶. The alternating angle is w × clamp(min(L / R, 4.5 × (target wrist depth − 0.16)), 0, 0.4) rad.
- For snare or tom `center` and `rimshot`, sum weights per hand up to 1. The low-head weight H sums the products of downward offset (0.20–0.50 arm lengths), inverse absolute lateral offset (0.17–0.45) and inverse time distance (65–155 ms) per hit.
  Estimate wrist position in the torso plane from the rest shoulder, using the same forward offset as above. Expand both torso radii by forearm radius. The gap is the smaller expanded radius times (normalized elliptical radius − 1).
  Between the first and last strikes of this hand, multiply the smoothstep weights for time to the nearest same-hand strike (100–320 ms), tip separation (110–440 mm), shaft midpoint spacing and lateral lever (35–250 mm) to get F. Use zero elsewhere. Multiply max(H, F) by the shaft midpoint weight, inverse gap (−25 to 70 mm) and inverse wrist extension (74–95% of arm length) to get sleeve weight S. To open a flared cuff earlier, increase the 70 mm bound by 40 mm × H × smoothstep of forearm minus upper arm radius (0–15 mm). Add 0.65 × S to the outward elbow bias before the existing cap. For extra elbow room sum products of downward offset (0–0.36 arm lengths), inverse inward offset (0.55–0.90) and inverse time distance (40–200 ms). Cap at one, multiply by 0.42–0.62 (smoothstep of upper arm radius minus forearm radius over 0–16 mm) and smoothsteps of chest half-depth (120–140 mm) and L (65–110 mm). Add this to the outward and forward biases before the cap.
  Combine crossing and alternating angles with hypot, capped at the larger of the crossing limit and 0.40 rad. Use the larger of this angle and 0.23 × S rad. Multiply k by 1 − max(w, H) before normalization to keep a level turn at full spread. After an alternating `center`, retain at least 0.14 rad times smoothsteps of time until the next assigned stroke of this hand (450–650 ms between hits, zero without a next hit), downward offset (0.25–0.55 arm lengths), elapsed time (35–130 ms, fading over 280–450 ms), shaft midpoint spacing, L (50–90 mm), inverse wrist depth (100–180 mm) and inverse outward wrist offset (80–170 mm).
  For a [paired return](../../src/rig-shoulder.ts) with two natural grips, both clavicles and mesh estimates, look back from the simultaneous pair to the preceding hand strike. If the other hand played it, multiply smoothsteps of the interval (300–320 ms, fading over 380–680 ms), inward reach from this shoulder to this target (0.80–1.10 arm lengths), inward reach to that earlier target (0.70–1.00) and the drop between those targets (0.10–0.32).
  Before impact, multiply this product by the time remaining (0–55 ms, fading over 145–300 ms). Multiply the strongest such weight by smoothstep of lateral lever x (0–240 mm) to blend the angle toward 0.36 rad as this hand passes underneath. Increase this target by 0.075 rad times inverse wrist depth (75–140 mm) and rise (−140 to 25 mm) smoothsteps. For vertical motion let T be that blend weight times 0.60 and smoothstep of wrist depth (100–240 mm). With the grip turned, rotate the wrist-to-tip lever v about the unit direction v × up by 0.18 tanh(T × wrist height above shoulder / (0.18 |v|)) rad. Skip a cross product of length at most 1 µm.
  Separately, multiply the paired return product by inverse smoothstep of absolute time from impact (15–80 ms). Raise the crossing cap by 0.05 rad times the strongest such weight and smoothstep of the depth sum before sleeve allowance (200–240 mm).
  After wrist easing, [coordinate both stick headings](cymbal-strokes.md) about their tip targets for this approach. Use the lower hand’s preparation time to [advance its clavicle](shoulder-phrasing.md) and coordinate the tilt of both sticks. Respect surface anchors and sliding grips.
  After an alternating `rimshotEdge`, carry this opening until the next strike of that hand. Blend the angle toward at least 0.40 rad before the crossing pass. Multiply the shaft midpoint weight by smoothsteps of inward target travel (0.35–0.70 arm lengths), strike interval (75–140 ms, fading over 170–200 ms) and progress between hits (0–55%, fading over 68–100%).
  For cuff clearance at the destination and on rebound, raise the crossing angle cap by up to 0.10 rad. Multiply the same travel, interval and initial progress (0–55%) weights by smoothsteps of absolute time from that next hit (inverse, 25–100 ms), depth sum before sleeve allowance (190–240 mm) and forearm minus upper arm radius (0–25 mm).
  After the first turn, yaw a low outside wrist outward by up to 0.21 rad about the fixed tip. Multiply smoothsteps of source shaft midpoint spacing (140–240 mm), inverse tip separation (110–440 mm), time to the nearest own hit (20–110 ms), inverse time to the nearest opposite hit (160–240 ms), forearm radius (40–60 mm) and L (75–100 mm).
  Use the turned wrist and lever for the remaining factors. Let H be smoothstep of forearm minus upper arm radius (0–14 mm) times inverse smoothsteps of L (110–140 mm) and the current lever (200–240 mm). Multiply by downward distance (0.28–0.55 arm lengths), inverse extension (0.76+0.08H to 0.96+0.04H), outward distance from shoulder plus 25H mm (−25 to 65 mm), its inverse after subtracting L (−50 to 150 mm), inverse forward distance adjusted for torso advance (100–220 mm) and x (40–220 mm).
  For [taper contact with the rim](../../src/rig-snare.ts), let t be the absolute time from impact in seconds. Fade the correction by inverse smoothstep of absolute reference pitch error from (0.000016 + 12t) to (0.000030 + 18t) rad. When the new support pitch exceeds the head clearance limit by more than 0.000030 rad, also fade by smoothstep as desired pitch falls from that support pitch minus 0.000030 rad to the limit.
- [Swing the wrist-to-tip vector](../../src/rig-shared.ts) toward the target by up to 30°. Let A be arm length and d the shoulder-to-wrist distance before the swing. For natural grips, compute three demands using smoothsteps.
  Raise demand to 0.10 as the wrist rises from shoulder level to 54% of A above it. For lateral return multiply sideways wrist distance (45–82% of A) by inverse forward distance (12–45%), both from the shoulder, and original tip separation (18–54 cm). Multiply this weight by 0.18 for demand. Use the larger of this weight and [high reach support](shoulder-phrasing.md) to raise the angle limit from π/6 to 0.66 rad. Ignore that support during grip slides. On free swings add 0.14 A to the sideways distance weighted by smoothsteps of backward depth (4–15% of A) and time to the nearest same-hand hit (18–80 ms, zero during slides and bead or shoulder anchoring).
  For a folded wrist use 0.30 times the negative cosine between shoulder-to-wrist and wrist-to-tip (0.18–0.65), inverse shoulder-to-tip distance (80–130% of A) and the same separation weight.
  Let D be the largest demand (zero for other grips) and R = `max(0, 0.965 − (shoulder-to-tip distance − wrist-to-tip length) / A)`.
  On a raised rebound let W = min(0.055, D). Subtract rise weight × max(0, W − |D − R|)² / (4W) from min(D, R) when W > 0. Blend the reserve U from this rounded minimum to `D × R / max(10⁻⁸, hypot(D, R))` by smoothstep of the lateral return weight (0–0.30). Set the desired shoulder-to-wrist limit to `r = A × (0.985 − U)`.
  Widen the transition for a level lateral reach. Let C rise from 0.08 to 0.17 by smoothstep as the wrist rises from 25% to 12% of A below the shoulder. Set B to A times the larger of 0.08 × rise weight and C × lateral weight. For a trailing wrist also take the maximum with 0.20 × A × sideways return weight before tip separation × smoothsteps of wrist distance behind the shoulder (0.04–0.15 A) and shaft midpoint spacing (240–330 mm). When |d − r| < B, use `min(d, r) − (B − |d − r|)² / (4 × B)` in place of r so the swing starts gradually. For a folded wrist also raise B to at least 0.40 A times the three fold weights and that same free time weight.
- For [rapid crossings](hand-transfers.md#crossing-on-a-shared-body), blend the turn about the tip over the swing and round the change of direction of the cuff weight. Preserve both impact poses.
- When a hand returns from the side, blend the elbow allowances for a trailing wrist and a level reach where they cross. Fade in over 5–15 ms from the nearest same-hand hit and out over 20–40 ms. For allowances a and b in units of arm length and time weight w, the transition half-width is `0.4wab/(a+b)`. Keep the ordinary maximum when either allowance vanishes or their difference reaches this half-width.
- With a natural grip and no slide, [ease wrist bend](../../src/rig-wrist.ts) before the arm solve. Subtract the forearm cone half-angle about the shoulder-to-wrist line from the angle between that line and the hand heading. For an ordinary return, turn the link toward the shoulder-to-tip direction by at most 0.115 rad about the tip. Multiply smoothsteps of the difference (0.78–1.40 rad), time to the nearest strike of that hand (10–95 ms), tip gap (120–260 mm), shaft midpoint gap (150–300 mm), and required reach before the turn (40–70% of arm length, fading over 94–106%). For close tips with space between shafts, raise the tip-gap weight to at least the product of smoothsteps of the angle difference (0.90–1.13 rad), reach (80–90%), time to the nearest strike of the other hand (30–85 ms), shaft midpoint gap (225–270 mm) and tip gap (80–145 mm).
  A low wrist can fold back toward the shoulder while the other hand strikes. Let m be the angle difference in radians and c the inverse smoothstep of shoulder-to-tip distance divided by wrist-to-tip length. Start c at 1 up to a ratio of 0.74. Move its zero from 1 to 1.15 by smoothstep of the original shaft midpoint spacing (340–440 mm) to ease the release as the shafts diverge. For a nearly extended arm trailing the shoulder, let b be the product of smoothsteps of backward wrist distance (14–33% of arm length) and reach (84–98%). Start with `min(0.42, max(0, m − 0.88) × (0.33 + 0.40c + 0.15b))` rad.
  Multiply by smoothsteps of the wrist's downward (12–32%), forward (inverse, from 14% to an endpoint rising from 40% to 60% by the same 340–440 mm shaft spacing smoothstep), absolute lateral (12–28%) and total (40–60%, fading over 98–106%) distances from the shoulder in arm lengths. Multiply by smoothsteps of shaft midpoint gap (150–220 mm), tip gap (14–30 mm) and time from the nearest strike of this hand (10–65 ms). For sleeve clearance also multiply by the larger smoothstep of tip gap (35–80 mm) and m (0.95–1.07 rad).
  For an airborne lateral lift, start with 0.10 rad times the sum of two smoothsteps of wrist height above the shoulder (0–22% and 12–30% of arm length). Multiply by smoothsteps of m (0.78–1.40 rad), absolute lateral distance from the shoulder (32–52%), reach (55–73%, fading over 98–106%), shaft midpoint gap (65–115 mm, fading over 150–270 mm), tip gap (40–150 mm) and absolute time from the nearest strike of the same and opposite hands (15–80 ms and 25–85 ms respectively).
  For tight shaft spacing, compare 0.10 rad times smoothsteps of wrist rise (0–15%), absolute lateral distance (54–76%) and opposite-hand time (25–85 ms) with 0.06 rad times smoothsteps of wrist drop (45–68%) and tip gap (240–340 mm). Multiply the larger by smoothsteps of m (0.98–1.28 rad), reach (84–95%, fading over 98–106%), tip gap (50–140 mm), shaft midpoint gap (65–95 mm, fading over 250–320 mm) and same-hand time (15–80 ms). Use the largest of the four angles. Stop at alignment and preserve minimum reach.
  Transport the elbow and knee bend planes, bias elbows toward a straight wrist (weight 0.8) and solve each two-segment limb analytically. Report errors against the original target. Use absolute time throughout.
  With a torso bias, set C to T times smoothsteps of time from nearest own hit (12–35 ms), extension (50–72%), shaft midpoint spacing (150–240 mm, fading over 300–350 mm) and tip separation (12–50 mm, fading over 160–210 mm). Increase the alignment weight by 0.18C before the cap. Multiply the capped bias by 1 + 0.25C and limit its component opposing the unit bend pole to 0.85.
- For natural grip, take one analytic roll step about the shaft using the signed change in hand/forearm alignment, easing in over 0.30–0.98 rad of wrist swing. Cap by 0.68 rad and remaining palm roll.
  Fade near a vertical shaft or full extension. For shoulder-to-wrist distance divided by arm length e, ease in over absolute alignment slope from 0.08 × (1 − smoothstep(0.56,0.66,e)) + 0.05 × smoothstep(0.70,0.92,e) to 0.18.
  Let m be the smaller tip and shaft midpoint gap. Blend the lower limit toward 0.08 by T times smoothsteps of m (100–200 mm, fading over 300–450 mm) and inverse bend weight including underpass (0.15–0.30). Between this hand’s first and last hits, reduce roll confidence by a fraction of 0.8 × T times smoothsteps of m (400–550 mm), e (0.60–0.75) and nearest own hit time distance (120–220 ms). Dampen folding at short reach and limit wrist distance to 99% of arm length. Transport the bend plane with up to 0.22 rad of corrective swivel. Skip roll on saturated arms. Preserve tip, shaft and lengths without pose search or frame history.
- For natural grip, lower a high elbow about the unit shoulder-to-wrist axis. For upper arm vector `u`, rotate by `−clamp((axis × u).y / |u|, −0.40, 0.40)` rad times smoothsteps of elbow height (−0.20–0.35 upper arm lengths), wrist height (−0.22–0.12 arm lengths), both above shoulder, and inverse post-roll wrist bend (0.60–0.90 rad). Fixed palms skip both corrections.
- If the low return is active, let F be the lesser of its weighted angle and the applied turn. Use unit shoulder-to-tip axis n and shoulder-to-elbow vector u in metres. Rotate the elbow, wrist and stick together about n by `−1.8 F × tanh(14 × (n × u).y)` rad times smoothstep of elbow height above the shoulder (−0.36–0.20 upper arm lengths). This lowers a raised elbow while preserving the new wrist bend and tip position before the two-arm check.
- With two natural grips, both clavicles and mesh estimates, add up to 0.45 rad per low crossing to [shoulder advance](../../src/rig-shoulder.ts) before saturation. Weight by timing, width, inverse height and smoothstep D of chest half-depth plus forearm radius and forward chest offset (190–240 mm). Lower the start from 190 to 180 mm by smoothstep of forearm radius minus upper arm radius (0–15 mm). Multiply clavicle advance by smoothstep of L (30–75 mm). For [forward torso lean](../../src/rig-shared.ts), multiply the original weight by D again and by smoothstep of L (60–115 mm). For a flared cuff, multiply timing, width and inverse height by smoothsteps of forearm minus upper arm radius (0–15 mm), L (30–75 mm), forward chest offset (10–25 mm) and time from impact (−100 to 0 ms). Before saturation, add 0.85 times this product to clavicle advance and 1.50 times it to the torso lean sum. For `center` and `rimshot`, also add 1.2 × shoulder timing × smoothstep of L (115–155 mm) × inverse smoothsteps of inward offset (0.65–0.95 arm lengths) and shoulder height weight (0.60–0.85). Multiply tanh of the sum by 0.16–0.24 rad according to smoothstep of chest half-depth (120–140 mm) and add it to the forward tilt before the combined cap.
- Before lowering the elbows, guide [crossed sticks](sleeve-clearance.md) through free intervals. A moving tip may take a different route between its own strikes. After the loose-cuff step below, make room for each sleeve around a fixed tip and swivel the upper arm about the shoulder-to-wrist axis.
- After solving the joints, [shape the underarm, cuff and elbow](sleeve-clearance.md#garment-deformation-in-shared-mode) on eligible shared rigs. [Support VRM hair](elbow-and-hair.md#hair-selection) from the resulting shoulder surfaces. Only private display skin buffers change. Preserve the planned pose and actual tool markers.
- After [settling both elbows](performance-expression.md#shared-elbow-posture), use the turned torso ellipse to [check the sleeve](../../src/rig-elbow.ts) at the elbow and the nearest forearm section. As the wrist reaches outward (0–28% of arm length) with a gap below 8 mm, swivel by up to 0.34 rad within the remaining 0.45 rad crossing allowance. Fade on inward arms and bent wrists. Apply the swivel as the tip drops from 35% to 82% of arm length below the shoulder. For slope s and support fraction f along the forearm (0 at elbow and 1 at wrist), damp the swivel by dividing gap deficit × s by s² + 0.0012 × (1 + 2f²). Keep both wrists, shoulders and sticks fixed.
- After settling the elbows, check [loose cuffs](../../src/rig-wrist.ts) for natural grips with mesh estimates and no grip slide. Extend the forearm 65% past the wrist. Normalize the probe’s horizontal distance from the torso center by the two ellipse radii each increased by 2.5 forearm radii. Rotate the forearm, hand and stick outward about the elbow-to-tip axis by up to 0.09 rad. Multiply inverse smoothstep of distance (0.95–1.20) by smoothsteps of outward probe position (10–80% of chest half-width), forearm drop (58–80% of its length), forearm minus upper arm radius (0–15 mm), absolute time from this hand’s nearest strike (12–85 ms), shaft midpoint spacing (80–150 mm), tip separation (13–55 mm) and outward wrist lever (0–60 mm).
- During [hand rests](../../src/rig-rest.ts) of at least 2 s, reserve 650 ms at both ends for the body. Paired stick clicks interrupt a rest. Pedals do not.
  Only high, uncrossed waits with mesh estimates, two natural grips, both clavicles and a torso pivot qualify. Ease the body in over 700 ms and out over 600 ms using song time.
  Take the larger torso half-width plus forearm radius minus shoulder offset from the midline. Across 112–145 mm, ease the grip reserve from 650 to 200 ms and the full grip weight boundary from 1,350/1,250 to 470 ms at either end.
  Tilt the chest back up to 0.10 rad and return before the next attack. Lower the clavicles by up to 0.10 rad. Pivot each grip about its fixed tip by up to 0.085 rad down, 0.12 rad inward or 0.24 rad outward.
  Aim each wrist at torso half-width plus forearm radius and 70 mm from the midline. Add up to 0.50 rad of downward elbow swivel, fading as clearance falls or wrist bend rises from 0.76 to 0.98 rad.
- Preserve measured shoe depth. Otherwise use ankle-to-toe drop plus 15 mm, clamped to 25–250 mm,
  or 25 mm without toes. Native ankle and toe centres sit 25 and 15 mm above the sole plane with
  a 12 mm marker radius. Segment length and pedal socket stay fixed.

These visual heuristics apply to the selected rig. The planner checks posture and clearance on the reference body.
Measure markers and wrist angles on the selected rig. Accurate contact can coexist with excessive wrist angles
or clothing overlap. Check the rendered model and use fitted mode when necessary.

## Coordinate and tool contract

The numeric engine basis is metres, +Y up, +Z forward, anatomical left at negative X.
Native VRM left is positive X. Position conversion is `[-x, y, z]`; xyzw quaternion
conversion is `[x, -y, -z, w]`. Native skeletal roots remain positive-scale. Only the
legacy kit/debug display uses its reflected root.

The four tool quaternions transform local tool frames into engine world space. They
are not raw bone quaternions. Hand/socket orientation and the model's rest basis are
applied explicitly. The 77-float pose appends a coordinated torso quaternion at
offset 73; it describes spine facing, not a fifth tool. The humanoid adapter accepts
the older 73-float buffer without that rotation. The [engine contract](engine-contract.md)
owns the complete buffer layout. A [cross-stick regrip](performance-expression.md#stroke-articulation) moves the socket along the shaft using the wrist, rotation and tip in this same buffer.

Measure the transformed stick endpoint or foot-local sole socket against the target;
this does not measure every skin, glove or shoe vertex. Numeric skeletal-proxy
inspection is a separate boundary from these rendered attachment measurements.

## Numeric body geometry

`RigProfile.bodyGeometry` is an optional version-1 numeric contract. It carries
`source` (`mesh-estimate` or `skeleton-fallback`), seated engine-world torso
`center`, shoulder-right/up/forward `halfExtents`, left/right upper/lower
`armRadii`, `handRadii`, optional `legRadii` (left/right thigh/shin), `footRadii`,
`legBoxes`/`footBoxes`, `legRestFrames`, `handCenters`/`handCapsules`, and `sampleCount`, all lengths in metres. Hand centers and capsule endpoints are wrist-relative in the tool frame; the solver transforms them with the actual solved wrist and tool rotation. Capsules take precedence over offset spheres. Missing optional hand geometry uses the wrist-centered sphere fallback.
[body-geometry.ts](../../src/body-geometry.ts) derives it without avatar or material
name branches; Rust validates it independently. Seat translation moves the center,
and torso facing rotates it with the same shoulders used by the solver.

The adapter samples at most 12,000 vertices deterministically across skinned
meshes, considering only indices in the active draw ranges and visible material groups. Shared but unreferenced attribute vertices do not contribute. A semantic region needs at least 65% of a vertex's valid skin weight;
extra bones inherit the nearest mapped semantic ancestor. Head/hair are excluded;
legs and feet are measured separately. At least 24 torso samples within the pelvis-to-shoulder height band are
needed; otherwise the shoulder/segment-based fallback remains explicit. Torso
width/depth use the 1st–99th percentile plus 4 mm padding; limb radii use the 98th
percentile plus 3 mm, bounded to 5–250 mm. Sparse limb regions retain their
skeletal estimate even when another region is mesh-derived. Lower-limb measurements
are retained even if torso coverage is insufficient. Missing leg radii use 14% of
thigh length (25–90 mm) and 10% of shin length (20–70 mm); missing foot radii use
40 mm. Foot width is measured around the ankle-to-toes axis, or a sampled principal
axis when that segment has insufficient samples. These are explicit proxy defaults,
not measured shoe dimensions. Hand vertices are sampled after the normalized grip is applied to raw bones. A deterministic principal-axis capsule uses the 1st–99th percentile along its axis and the 98th-percentile radial distance plus 3 mm. Palm-direction changes transport the descriptor into the new tool frame; they do not remeasure an unrelated open-hand pose.

Measured lower limbs additionally provide offset boxes so hanging fabric behind a
leg does not expand an equal-radius tube in every direction. `legBoxes` pairs
left/right thigh/shin descriptors, each `{center, halfExtents}`. The origin is the
proximal joint; local Y points toward the distal joint, X is shoulder-right projected
perpendicular to Y, and Z is X × Y. `footBoxes` are ankle-relative in the neutral
tool frame. Every axis uses 1st–99th percentile bounds plus 3 mm. Centers have length
at most 3 m and half extents are 1–1000 mm. All four leg regions (or both feet) need
sufficient samples before the corresponding optional field is emitted.
`legRestFrames` optionally records the four measurement-frame unit quaternions
in the same side/segment order. The seated frame applies the minimum swing from
that frame's Y axis to the solved leg direction, then the original frame rotation:
`Qposed = Qswing(Yrest → Yposed) × Qrest`. This matches the adapter's leg transport
instead of independently projecting body-right again after bending. Older profiles
without rest frames retain the projected body-right fallback. Foot boxes use the
actual tool rotation directly. These measured boxes and radii remain advisory
inspection data; missing fields retain their explicit radius fallback. Hard
lower-limb layout acceptance uses separate bone-length-based structural cores,
with the same real joint lengths and sole/tool transforms. It does not use costume
width as anatomical thickness or discard measurements to manufacture a pass.

These are sampled **surface envelopes**, not an anatomical body segmentation or
containment proof. Torso/limb-weighted clothing can enlarge them, excluded outliers
can fall outside them, and skinning changes with pose. The raw mesh and textures
stay outside the Rust profile and saved project. Their overlaps guide visual
ranking and warnings rather than rejecting an otherwise valid physical-tool pose.
Rendering/visual checks remain separate; [calibration](calibration.md) defines
hard structural/tool constraints and the advisory-body policy.

## Ordinary upper-body core

`clearance::upper_body_core` derives a separate torso from semantic shoulders and pelvis,
regardless of measured sleeves or body mesh. Half-width is `clamp(0.44 × shoulderSpan, .055, .30)` m;
half-depth is `clamp(0.29 × shoulderSpan, .045, .20)` m. The cap extends from pelvis Y + .04 m
to mean shoulder Y − .025 m. Upper-arm radius is `clamp(.085 × upperLength, .015, .035)` m,
forearm radius is 80% of it, and wrist-to-grip hand radius is `clamp(.10 × lowerLength, .015, .030)` m.
The complete butt-to-tip stick uses its maximum physical profile radius.

Only a connected shoulder socket may overlap. An upper arm moving monotonically outward
on its own side has one proximal intersection interval in the convex torso; its elbow
must certify exit. Other directions exclude only the local socket of two upper-arm radii,
then check the entire remaining arm. Forearms, hands and tools have no socket exemption.
Body-relative forward/backward arm limits rotate with the shoulder frame. Core-aware
candidate selection and temporal diagnostics are separate from static fit completion;
failed finite fallback paths remain visible. The core is an engineering approximation,
not anatomical segmentation or skin collision. Measured garment fields are unchanged.
Hot candidate checks use analytic radial/vertical lower bounds only to prove a nonnegative result, including the full query’s Lipschitz/roundoff reserve. Possible intersections retain the exact refined query; inspection distances and negative costs are unchanged.

## Model import

[vrm-import.ts](../../src/vrm-import.ts) and
[model-import.ts](../../src/model-import.ts) own preflight checks.

| Input | Accepted boundary |
| --- | --- |
| Character | One self-contained VRM 0.0 or 1.0 `.vrm`, up to 256 MiB on input and 50 MiB after optimization |
| Required body | 15 required semantic bones, at most 10,000 nodes, valid references/hierarchy and finite transforms |
| Character images | Embedded PNG/JPEG; at most 64 images, 4096 pixels per side, 64 million pixels total |
| Drum component | Self-contained static `.glb`, at most 25 MiB; body-only geometry expected |

Choose an unencrypted ZIP up to 1 GiB to load just the VRM. If it contains several, select one by path. For VRMs over 50 MiB the browser removes shapes with zero default weight and no expression binding. The original file and textures stay intact. If it is still too large, export with smaller textures. To reopen a project, select the same original VRM or the same model in its ZIP.

Single-volume standard ZIPs have a 4 MiB central directory and 4,096 entry limit. A worker expands only the chosen stored or Deflate entry and verifies length and CRC32. Compaction requires a single embedded buffer, at most 8 MiB of JSON and no animation. Remap morph indices, names, mesh and node defaults, VRM 0/1 expression bindings, accessors and buffer views together. Validation and project hashes use the resulting VRM. Relinking runs the same preparation on the original input.

For VRM 0 MToon surfaces with explicit shade maps and `_IndirectLightIntensity = 0`, limit diffuse stage lighting to the lit paint at the current lighting level. Skip outlines and expression-controlled materials. Retain shade maps, rim light and emission.

Only explicit `VRM.specVersion = "0.0"` or `VRMC_vrm.specVersion = "1.0"` is accepted; unknown versions and files containing both extensions are rejected. `.vroid` is an editing source, not an imported runtime model. Generic humanoid GLB mapping is not implemented. FBX uses the separate boundary below. External resource references are rejected; metadata links are displayed without automatically fetching them. File metadata and source terms govern asset use, independent of the application's MIT license.

VRM 0.0's `humanBones` array is checked before loading, including duplicate names and node assignments. Legacy thumb `Proximal`/`Intermediate` map to normalized `Metacarpal`/`Proximal`; `Distal` is unchanged. A positive-scale +Y half-turn wrapper aligns the source roots from −Z to +Z **before** three-vrm captures rest transforms. The scene stays at identity for the normalized rig subsequently added by the loader, so both formats use the same coordinate, grip, fitting and evaluation path.

The inspection retains original metadata. VRM 0.0 uses `title`, `author`, `reference`, `allowedUserName`, `violentUssageName`, `sexualUssageName`, `commercialUssageName`, `otherPermissionUrl`, `licenseName` and `otherLicenseUrl`; no VRM 1.0 license defaults are applied. Missing/invalid metadata is reported without inventing permissions. Original strings and URLs are displayed as text and never executed or fetched.

Before three-vrm converts legacy materials, `vrm-materials.ts` applies UniVRM's [documented migration](https://vrm.dev/en/univrm1/migrate_vrm0/feature/) to VRM 0.0 `VRM/MToon` only: a valid `_MainTex` index becomes `_ShadeTexture` when that property is absent. Explicit shade maps (including index 0), colors, UV transforms, non-MToon materials and VRM 1.0 are untouched. The parser JSON changes in memory; source bytes/hashes remain identical. Invalid main indices are never repaired. The migration is idempotent, reported in model details, and shared by local, preset and project imports. MToon 1 shading remains in use; `v0CompatShade` is not also enabled, avoiding two overlapping compatibility policies.

### FBX import

[fbx-import.ts](../../src/fbx-import.ts), [fbx-config.ts](../../src/fbx-config.ts) and
[fbx-rig.ts](../../src/fbx-rig.ts) own the binary FBX boundary. The pinned Three.js
0.186.1 loader handles binary 7.4/7.5 here; ASCII and other versions are rejected.
No new dependency or third-party model is bundled.

| Resource | Limit / validation |
| --- | --- |
| FBX source | 50 MiB; bounded binary record offsets and safe integer IDs |
| Binary structure | 100,000 records, depth 128, 100,000 properties per record, 256 texture objects and 128 material objects; model-parent cycles and multiple parents rejected |
| Arrays | 4M entries per array, 16M aggregate entries, 128 MiB aggregate declared expansion; actual deflate output must match each declared size before loader allocation |
| Loaded scene | 10,000 nodes, 1M mesh position vertices, 128 materials; imported cameras/lights removed |
| Images | At most 64 selected PNG/JPEG companions totaling 50 MiB; selected and used embedded images share a 64-image / 64M-pixel budget, at most 4096 pixels per side |
| Unit mapping | Finite metres per source unit in [0.000001, 10], suggested as `UnitScaleFactor / 100` (fallback 0.01); common measured-limb limits still apply |
| Mapping identity | Known humanoid semantic names to child-index paths (at most 512 characters); no missing required, duplicate or invalid-ancestry assignments |

All selected companion basenames must be distinct after NFC normalization and case
folding. Referenced images resolve only to explicit local companions or embedded
PNG/JPEG data; no external fetch is allowed. Repeated image references share a decoded source. Decoded textures and embedded blob
URLs are disposed on failure/cancel/replacement. Manual base-color assignment is
by stable material traversal index, uses sRGB and a white diffuse tint, and is
saved with the original image identity. Original mode preserves other supported Phong/Lambert properties.
This does not reconstruct authoring-tool toon/node graphs or layered materials.

`fbx.materialMode` accepts `original` (default), `matte` or `unlit`; omission in
older settings means `original`. Original preserves supported Phong/Lambert
properties. Matte removes direct specular highlights and environment reflections.
Unlit displays base color/alpha and vertex colors without lighting, tone mapping
or fog. Opacity, alpha test, sidedness, depth and blending remain. Switching is
reversible; variants are shared across meshes and inactive variants are disposed
on cancellation/replacement. Preview, adoption and project restore apply the same
choice, also retained in the browser's successful-setting cache.

Explicit `Material/Properties70/SpecularFactor` must be finite in [0, 1]. The
bounded scanner collects material IDs and mesh connection order; the importer
multiplies the Phong specular color in linear space once, without confusing
same-named materials or multiplying shared materials repeatedly. Missing factors
preserve loader behavior (multiplier 1). Source bytes are unchanged. This is a
loader correction, not inference of toon graphs or Sketchfab viewer settings;
there are no avatar-name defaults.

Folder selection collects VRM/FBX models and PNG/JPEG companions recursively,
ignores unrelated files and asks which model to import when several exist. The
same aggregate resource limits apply; extract FBX archives before opening them.
Setup exposes unresolved required bones first. Dropdowns exclude used paths and
incompatible mapped ancestry, preserve the current selection for repair, and
show name-matching choices before an opt-in list of other eligible bones.
A separate rest-pose preview marks the selected bone without changing source
transforms. It owns and disposes its own renderer and controls; the source model
remains owned by the staged import. Preview failure does not prevent manual setup.

Unique generic material/image-name matches may propose base-color assignments;
ties and recognized non-color map tokens remain unassigned. Original texture
bindings and valid saved choices take precedence. Every preview update restores
original maps/tints before applying current overrides, so clearing a choice is
reversible. Adoption still validates and applies the explicit resulting config.
After successful adoption only, browser storage remembers the most recent 10
setups keyed by FBX SHA-256. Records contain settings and image names, never
asset bytes. Restored settings pass schema and scene mapping validation; absent
companions remain unassigned. Storage failure is nonfatal; project files remain
the portable record. Cancel/failure does not update this cache.

Conventional humanoid, Mixamo, suffix and Japanese bone names are suggestions,
never model-specific rules. Ambiguous names remain unassigned. Validate the 15
required bones and optional hierarchy before adopting. The rest head-to-hips and
right-to-left upper-arm directions establish an orthonormal +Y/+X body basis;
reject degenerate axes. A positive unit-scale/rotation wrapper is applied before
`VRMHumanoid` captures rest transforms. Its normalized root remains under an
identity scene. The shared solver receives only measured semantic geometry,
retains segment lengths and drives the actual hand/foot sockets.

Unmapped bones keep their local rest transforms and follow ancestors. FBX animation
clips, MMD/Blender constraints, expressions and secondary-motion physics are not
played. Head-descendant masking uses the same first-person helper; non-indexed
triangles receive identity indices without changing UVs, skin weights or order.
Complex auxiliary rigs can still deform differently from their source tool.
The existing fit/adoption transaction preserves the active character on cancellation
or failure. The [project contract](project-format.md) owns saved mappings/relinking.

The UI calls `original` **File settings (automatic)**. The persisted key stays
unchanged for existing projects/preferences. Automatic honors supported explicit
file properties and version compatibility; it does not infer a missing website
shader from avatar names, image filenames or a neighboring GLB. Explicit saved
matte/unlit choices remain overrides.

### Bundled character selection

`public/characters/*-provenance.json` records the file, creator, source and distribution terms. Fetch only the selected same-origin VRM and verify size and
SHA-256. Apply the usual import checks, adapter and motion mode without changing bone lengths or adding avatar-specific motion rules. The default skeleton
requires no download. Local uploads stay local.
AvatarSample_B, Seed-san and Twist retain their VRM Public License settings and additional terms. Model details show the conditions. Credit Seed-san when
required. The app does not export modified avatars. Keep Twist's bounded-fit limitation and approach-contact warnings visible. The
[model guide](../../docs/models.md#bundled-character-presets) links individual provenance records.

Seven VRM 0.0 presets use [pinned source and output hashes](../../scripts/character-rights.ts). Low-Poly Godette retains CC BY 3.0 attribution. AvatarSample_A and C
keep the VRoid sample conditions and use 2048-pixel versions of the 4096-pixel textures. The CC0 beta samples Vita and Victoria Rubin add the missing VRM 0.0
declaration. [Rebuilding the four variants](../../scripts/prepare-character-samples.mjs) does not change the importer budgets or the other samples.

### VRoid Hub library
Connect recommendations by picker or drop. My models retains catalog order and uses embedded images or a browser-local 88×88 portrait after adoption. Cached portraits must match the saved digest and are deleted with the file.
Jungle Pocket uses a single outfit pinned by Hub ID and original digest with noncommercial usage terms. Unity-chan · Sporty retains its Hub ID, original SHA-256, required credit and full UCL archive. Its saved copy must match the published digest. Both menus use the verified browser copy first and fetch the bundle if that copy is unavailable or damaged.

[Source listings](../../src/character-library.ts) contain public model IDs as strings. A source link opens only by explicit navigation. The app makes no automatic
Hub requests. Browser storage is opt-in. For one or more selected downloads, require a unique byte size per listing, the usual VRM preflight, matching version and
embedded Hub terms. Matching is a heuristic. It cannot authenticate the publisher or grant rights.

Each IndexedDB transaction refuses to overwrite a different digest and saves the file with its SHA-256 index entry. A single save applies the model. A batch leaves the active rig unchanged and reports
the saved count on failure. Startup reads only the library index unless a saved default selects a file. Reopening validates the digest before normal rig adoption.
Removing a library entry clears a default pointing to that entry in the same transaction and leaves the live rig in place. Clearing the default alone keeps the
library. A development preset may reference a listing by numeric string `hubId` to show credit without storing another copy.

### Private development presets

The optional [local catalog](../../docs/models.md#private-local-presets) uses the same import limits and validates per-file digests, companion names and FBX
configuration. The [Vite middleware](../../scripts/local-character-library.ts) requires explicit loopback hosting and matching same-origin HTTP POST requests. It
serves only registered digests, with no-store responses. Direct file serving of the library is denied. This boundary does not authenticate local OS users. The
production build includes no catalog assets or endpoint.

### Startup choice

[Character defaults](../../src/character-default.ts) are independent of motion plans. Browser storage holds one opt-in choice in IndexedDB for the origin. A skeleton
or catalog ID needs no saved file. An explicitly saved standalone VRM includes its bytes and SHA-256. Reopening checks the digest, size and normal VRM import rules.
A standalone FBX cannot be saved here. An FBX catalog choice requires validated companion configuration. Startup allows five seconds for the local catalog request
and twenty seconds for the selected model and companion transfers. Manual imports remain available.

The saved choice takes priority over a single `preferred: true` development entry. An absent choice and catalog, an ambiguous catalog preference or a failed import
leaves the native skeleton usable. Selecting another character or restoring a project leaves the preference untouched. Clearing it releases the stored copy and
preserves the live rig. The startup rig uses shared motion.

## Calibration

[kit-calibration.ts](../../src/kit-calibration.ts) validates contact layouts;
[rig-humanoid.ts](../../src/rig-humanoid.ts) measures and translates the seated body.

- Seat height: 0.30–1.20 m. Forward/back adjustment: −0.50–0.50 m.
- Automatic seat fitting gives a pedal-aware starting position, not collision-free fitting.
- Fitting first searches posture and bounded seat changes with the kit unchanged.
  Only if that fails does it adjust hand-played positions/shell radii within bounds;
  the kick stays fixed and the direct hi-hat moves as a coupled pedal/mast/cymbal
  assembly. Character scaling is not implemented. [Calibration](calibration.md)
  owns search bounds and the limited meaning of a complete proposal.
- Target X is bounded to ±2 m, Y to 0.02–2.50 m and Z to −0.50–2.50 m.
- Kick and hi-hat pedal height is further bounded to 0.04–0.20 m.
- Closed and open hi-hat share one movable upper surface; its opening and the
  mechanically connected pedal use the same deterministic control state.
- Kick's engine contact is the foot pedal, not the visible front drum head.
- Changing layout updates `plan.kit` and matching `hit.target` together, then replans
  with the measured profile. Preserve original MIDI data and audio.

Calibration is unavailable during conflicting operations.
Seat translation alone cannot accommodate every arm-to-leg ratio; retain reach
failures rather than altering limb lengths or source times.

## Hands, feet and repeatability

The shared matched-grip shaft is 30° from the measured hand-local forward direction toward the orthogonal across-palm direction: `shaft = cos(30°) × forward + sin(30°) × across`.
Finger curl, thumb opposition, the mount and physical grip/tool offsets are all measured against that same shaft. This is one authored grip rather than a universal anatomical angle.
The default `natural` palm preference uses the inward shaft-relative frame as its roll origin and allows the palm to open upward. Up, inward and down remain explicit alternatives.
For VRM 0.0 and 1.0, a missing non-thumb proximal mapping can be inferred only on an unbranched hand → unassigned base → mapped intermediate → mapped distal chain in one skin. The loader counts the recovered joints and leaves the source file intact. Other missing chains retain reduced detail.
Each finger bends from the previous segment around the shaft inflated by its estimated pad radius (0.24 × proximal length). The knuckles stay outside this radius. The first tangent allows up to 0.9 mm extra space to spread curl over the joints. The distal bend is capped at 70°. The thumb pad slides along the thumb side at the barrel radius plus 0.34 × proximal thumb length and aligns within the existing joint limits. These proportions approximate soft tissue. Optional measured `handFrames` let the common solver
orient the shaft toward each target, recover the wrist from the rotated grip/tool offset and solve the real two-bone arm. All hand modes use the established
body-relative anatomical elbow pole; changing the palm does not rotate that pole.
With optional `palmRollRange`, static fitting first tries a rigid twist around the
actual wrist-to-tip line. A feasible twist preserves the previous shoulder, elbow,
wrist and contact exactly. Shared `HandEnvironment` applies intended-piece whole-tool clearance inside candidate selection across contact, ready, cue, graph and route searches; an obstructed first witness cannot hide the existing alternatives. Otherwise a bounded ±45° shaft-yaw refinement searches
for a reachable posture using the same fixed-length arm and calibrated mount.
An overextended approach can first receive the shortest rigid rotation of its
actual wrist-to-tip offset onto the reach cone defined by the existing 165° elbow
bound; a remaining overextension after yaw refinement receives the same check.
This changes the initial pitch prior only through a real orientation witness,
accepted only with exact contact, the full anatomical limits and palm policy.
Reach and shared anatomical constraints outrank comfort preferences. Within feasible
static candidates, natural grip softly prefers 30° roll toward palm-up and limits the upward palm elevation to 60°; this is not a
global-optimum guarantee. The independent actual wrist-swing limit stays 0.60 rad. Shared anatomical acceptance uses a numeric norm tolerance of `1e−10`, above optimizer roundoff but far below a visible angle; the squared violation remains measurable and no joint bound changes. The shared grip does not guarantee thumb-up at every hit or a clear whole performance; high contacts can still require pronation.
During playback the natural grip rolls toward an inward palm, with slight pronation proportional to cross-body reach. The forearm rotation preserves the routed tip and the authored finger grip. The fixed-length arm seeks the original stroke’s wrist flexion around the new neutral bend, with bounded elbow swivel. Equipment, torso, paired limbs and anatomical checks limit the roll along the sampled path. Paired count-in contacts retain their authored grip.
During a change of surface, the grip blends the two normals at the current tip with normalized smoothstep interpolation over 40–60% of the transfer. The intended piece still switches at halfway. Repeats and actual impacts retain their own normal.
Keep wrist and target fixed as elbow solutions merge. For a free roll use width w = 0.2. Direction search retains the clamped inverse cosine. After [rebound selection](performance-expression.md#movement-between-hits), constrained rolls use w = 1/64 across the whole performance. For cosine c use π at or below −1−w and `acos((c+1+w)²/(4w)−1)` between −1−w and −1+w. Elsewhere retain the clamped inverse cosine.
At ±π the two elbow solutions exchange which is nearer. Ease the swivel to zero
without moving the wrist or tool. As the projected elbow lever divided by forearm
length decreases from 0.12 to 0.04, smoothstep widens the blend from 0.12 to
0.85 rad. Cap it at π minus the half-angle between solutions and skip zero width.
After fixing both grips, a right-hand crossover can shed extra elbow lift introduced by grip roll. The soft ceiling uses the higher of the routed elbow and the elevation of the upper arm at 42° from vertically down. Swivel around the shoulder–wrist axis preserves the hand and stick trajectories. The existing joint and clearance checks bound the correction.

Choosing the conservative contact route preserves the requested natural grip for subsequent motion. Preparation compares crossing-hand approach angles on representative strikes and rebounds. Between different surfaces a right-hand return can also use a forward arc joining the two contact poses. Candidate arcs retain source times, the rigid tool socket and segment lengths; they must pass sampled comparisons for joint limits, body, equipment and the other hand. Clearance can still limit inward roll.

For a constrained grip with a selected heading, a high outside target keeps forearm roll while reducing shaft steering. Multiply two smoothsteps, one from the same-side shoulder to one third of the shoulder span outward and one from half an upper arm below the shoulder to shoulder height. Blend the roll axis from the swung shaft to the actual wrist-to-tip line by the same factor. Free grips and existing lever-only rolls are unchanged.

When the right hand moves inward between surfaces, lowering the elbow alone must keep the wrist and tip each within 35 mm of their routed positions at every checked time. This matches the rise that triggers optional lowering. The limit does not apply to repeated hits, core interference or existing arm violations counted on that transfer. For core interference the solver also tries moving the grip 25, 50, 75 or 100 mm diagonally forward and outward at the peak of the arc, in the turned torso frame. These candidates preserve the routed height. They compete under the same contact, arm, palm, equipment and opposite-hand checks.

For repeated cross-body strokes on a conservative contact route, preparation also rotates the distal chain around the elbow-to-tip line. This preserves wrist flexion and the routed tip. During an inward surface change it can interpolate both arm segments between the actual contact poses at their calibrated lengths. A time-linked search chooses compatible poses against both hands, equipment and body proxies at inspection times and 120 Hz. The unmodified route is available at each sample.

After these passes, either arm can turn about the shoulder or elbow to clear
a stick or the ordinary torso core. Both arms can move together when one
cannot separate the sticks alone. The tip can move between strikes.
A recovery across a strike keeps the tip path fixed. It can swivel an elbow
at fixed wrist and tool, or pivot the chain about the shoulder-to-tip axis
at fixed wrist bend. A tilt about the tip can change wrist bend and refit
the elbow. All preserve segment lengths, grip and source contacts.
[The engine contract](engine-contract.md) defines the inspection grid,
correction limits and residual diagnostics.

Planner v45 / internal prepared format 11 stores one unit quaternion per selected
bounded-hand control. `OrientationControl` aliases a quaternion; the JSON value is
`[x, y, z, w]`, or `null` for a hand without a bounded palm policy. `Qapproach` is
the geometric target/pitch approach frame, and encoding is
`residual = inverse(Qapproach) × Qactual`. Older formats require rebuilding.
The ordinary path uses one sign-invariant shortest-arc slerp with smoothstep
weights and the existing elbow controls. Replay reconstructs
`Qactual = QcurrentApproach × residual`, without an intermediate legacy hand solve.
The base curves reproduce their selected endpoint poses before the natural forearm adjustment; the hit keeps its contact point. Static
arm-preserving witnesses retain the old arm at those controls; interpolation does
not guarantee preservation of the legacy arm or a pure wrist-only twist between them.
Playback evaluates the natural roll from its prepared weight at the requested time. No yaw search runs during playback. The planner
retains the original orientation controls rather than inserting isolated interior
repair anchors. Palm, wrist, reach and complete-tool checks still assess the actual
pose. Selected per-hand physical phase curves can replace a failing interval while retaining its routed tip and selected impact poses; they couple fixed-length elbow/wrist/tool reconstruction and undergo separate dense validation. The [engine contract](engine-contract.md) owns storage and restoration. Unresolved interiors remain visible in diagnostics.
Actual tool rotation, wrist displacement and body-relative upper-arm direction
receive duration-aware squared-rate costs at graph transitions and inspected
samples. Residual-quaternion changes are not a substitute for these
physical measurements. These are motion preferences, not hard physiological speed
limits; the relative swivel bound does not bound the complete moving elbow or
wrist. Playback uses no frame history, and final path inspection remains necessary.
`palmReference: shaftHeading` transports the natural preference with horizontal
shaft yaw; absence keeps a world-space preference. Legacy hands without a bounded
palm policy retain `None` orientation controls and the original four unconstrained
roll refinements.
`RigContactSample.palmNormal` measures the actual rendered hand normal in renderer
world coordinates (+Y up; reflect X when comparing with the engine profile);
its range is review evidence, not a universal technique threshold.
This is not a complete anatomical or skin-clearance model. Profiles without hand frames
retain the previous fixed-orientation path. [Calibration](calibration.md) owns the numeric rules.
With hand frames, bounded joint pitch/lift repair adjusts the shared tool path
before the precomputed two-arm swivel track coordinates elbow planes. Both retain
the calibrated hand/tool relationship and original contact times. Complete physical
tool clearance is required; measured body overlap is advisory. Fit and complete hit
assignment do not certify the resulting motion. [Calibration](calibration.md) and
[equipment contact](equipment-contact.md) define the limits and remaining collision scope.

Optional `torsoPivot` in the numeric profile is the measured normalized spine
position, translated with the seat. The evaluator uses it to coordinate shoulder
roots with a bounded facing curve. After both arms solve to world targets,
[continuous turns](shoulder-phrasing.md) refit the elbows around fixed wrists. Pelvis and leg roots remain stable. Profiles without the pivot
retain zero torso yaw. Exact bounds and proxy limitations belong to
[calibration](calibration.md).

The measured path uses instrument-relative ready tips and velocity-dependent lift/
pitch under the [engine contract](engine-contract.md). Phrase assignment considers
available hands for snare/tom fills, accent-to-tap doubles and groove-to-crash role
continuity. It preserves simultaneous source demands and does not recover an
original sticking style or guarantee clear arm paths.

Feet follow the calibrated footboard hinge/contact even without pedal notes.
The leg solves the moving sole marker without stretching bones; the renderer uses
the same foot quaternion for its board. One absolute-time hi-hat state controls
the foot, upper cymbal and stick target. Kick beater and sole contacts are separate.
[Equipment/contact](equipment-contact.md) owns the mechanism frames;
[calibration](calibration.md#feet-and-support) describes their support limitations.
This is kinematics, not full heel-up/down dynamics or measured shoe-surface support.

Each evaluation resets the normalized pose and spring state, applies torso rotation
before the solved limb pose, and updates VRM at delta zero. Optional [head and eye movement](studio-runtime.md#head-movement-and-gaze) and node constraints are
applied. A shared rig may use spring membership to select a lock for a stateless display correction.
Dynamic hair/clothing integration is outside this deterministic contract.

## Shared hardware and replaceable bodies

[equipment.rs](../../crates/drum-engine/src/equipment.rs) defines common numeric
bodies, supports and pedal boxes; [kit-hardware.ts](../../src/kit-hardware.ts)
renders those returned shapes. Appearance adapters replace shell/head/cymbal bodies
while preserving their role and hardware identity. Displayed static bounds preserve
the measured body axes through optional box rotation (missing means identity); the same oriented bounds feed fitting and final motion clearance. They are measured for planning; appearance replacement may therefore require a new layout
transaction, while original MIDI identity and audio remain unchanged. Deliberate
calibration can move/rebuild hardware with the bodies. The
[equipment/contact contract](equipment-contact.md) owns geometry validation,
playable-region targets, whole-tool queries and bounded routing. A completed fit
does not certify exact triangles, support-to-support crossings, skin or every frame.

Bundled adapters may use source geometry identifiers to normalize a model. Those
identifiers must not enter the Rust planner or avatar solver. Local GLB authors must
remove source stands/pedals; arbitrary geometry cannot be segmented reliably.

Optional hit feedback depends on absolute song time/velocity and preserves contact
at impact. It is separate from performer expression. Accurate clamps, telescoping
stands, skin collision, explicit crossed-arm styles and physical force simulation
are not established by this contract.
