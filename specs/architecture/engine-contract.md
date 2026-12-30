# Engine contract

**English** · [한국어](engine-contract.ko.md)

## Authoritative implementation

[model.rs](../../crates/drum-engine/src/model.rs),
[midi.rs](../../crates/drum-engine/src/midi.rs), [motion.rs](../../crates/drum-engine/src/motion.rs), [sticking.rs](../../crates/drum-engine/src/sticking.rs), [body_motion.rs](../../crates/drum-engine/src/body_motion.rs), [hand_coordination.rs](../../crates/drum-engine/src/hand_coordination.rs), [rig.rs](../../crates/drum-engine/src/rig.rs) and [the WASM exports](../../crates/drum-engine/src/lib.rs) own the executable contract.
[src/types.ts](../../src/types.ts) mirrors its browser data boundary.

## Input and time

Accept strict SMF formats 0 and 1 with PPQ timing. Reject asynchronous format 2 and
SMPTE division with a visible diagnostic. Tempo events from all tracks form the time
map; the selected track/channel determines the performed notes. Preserve source
ticks and use integer microseconds for timing. Velocity-zero note-ons do not trigger
strikes. Note-off duration does not define arm hold time.

The [MIDI interpretation contract](midi-interpretation.md) owns source-event
retention, profile selection, physical-piece mapping and intent/control semantics.

| Bound | Value |
| --- | --- |
| MIDI file | 10 MiB |
| Tracks | 512 |
| Total parsed events | 200,000 |
| Selected supported hits | 50,000 |
| Selected duration | 420 seconds |
| Serialized plan loaded by the evaluator | 128 MiB |
| Serialized numeric rig profile | 64 KiB |

These limits constrain input and memory exposure. They are not a measured guarantee
that every maximum-size input encodes successfully on every device.

## Plan and assignment

`PerformancePlan` schema 2 includes source events and their interpretations, hits,
kit contacts, diagnostics, duration, version identifiers and tempo/meter data.
Hits retain source identity, integer time and track/channel/note/velocity; their
`pieceId` identifies a physical contact separately from the musical `instrument`.
Contact targets and limb assignment are derived values that may change during
calibration/replanning. A limb is either assigned or explicitly absent. Source-event
scope, mapping options and schema 1 migration are defined in
[MIDI interpretation](midi-interpretation.md).

Derived `contactEvents` and `hihatMotion` share planned surface contact and
absolute-time mechanism state across motion, feedback and separate actual-marker
inspection. The [equipment contact contract](equipment-contact.md#shared-contact-records-and-hi-hat-state)
owns their fields, regeneration and capability limits.

Planner `phrase-beam-8-beat-horizon-24-posture-v74` uses an eight-candidate beam with lookahead
up to 24 events and two local quarter notes, with the time horizon clamped to
0.35–1.20 s. The current simultaneous
group can extend that horizon, capped at 32 events. Future hits consume limbs in each
candidate; only the current group is committed before looking ahead again.

Candidate costs retain a bounded eight-hand-event history. Rapid snare/tom runs and
mixed fills discourage extended one-hand repetition. A strong hit followed by a
weaker hit on the same surface can instead favor a two-hit rebound candidate.
Single, double and paradiddle sequences provide weak preferences, including mirrored
and cyclic variants; they do not identify the original drummer's technique.
Candidates first minimize unassigned events, then contacts without a complete
ordinary-body approach witness, then deviations from default right-handed groove
roles, then transfer, clearance and rudiment costs. Hi-hat/open
hi-hat/ride belong to the right hand; sparse snare backbeats near a groove belong to
the left. Head strikes within 0.8 quarter notes (clamped to 0.15–0.4 s) remain fill/run
candidates, free to alternate or use doubles. These windows are engineering choices,
not recovery of a player's intended style. Explicit hand overrides take precedence;
reach, same-limb occupancy and transfer bounds still determine feasibility.

A nearby single crash continues the right-hand groove role unless the most recent
head strike occurred after the last groove strike: that head-led exit releases the
crash-hand preference. A simultaneous backbeat and hat do not break the groove.
Post-fill candidates retain both hands and compare their previous contacts and the
next destination; a left crash may use the left hand while the right prepares the
hat. Do not change a source left crash into a right crash to shorten a path. In an isolated, unedited run of center snare, crash, hat and center snare, prefer the right hand for both cymbals and the left for the snare if both cymbals lie more than 180 mm left of their respective snare targets. Require at least 45 ms between hand strokes, at most 150 ms to the crash and at most 420 ms from crash to snare. Reach and body clearance still take priority.
For a pair of crashes or a crash with a snare or tom, prefer the leftmost target for the left hand along the shoulder axis. Ignore feet and MIDI order. A snare/crash going directly to a solo hat inside the lookahead keeps the normal groove choice. When the same crash repeats with a snare within the horizon after a crash/hat pair, prefer lateral order even on an immediate hat return. Allow only solo hits on the same hat in between. For a solo left crash followed after a rest longer than the horizon by the same crash with a hat, favor the left hand on the solo accent. Recognize the crash/hat pair at offsets under the 45 ms hand interval without merging strikes. Skip these preferences across explicit hand edits. For single head or crash strokes separated laterally by at least 180 mm within 0.4 quarters (80–150 ms), favor an open approach to the next instrument. Bias up to eight preceding repeats toward alternating leads when the penultimate hand can reach the exit at ≤3 m/s. Otherwise keep doubles available without that bias.
A left crash with a simultaneous left-side hat can end a two-handed pickup. With measured approaches, work back over 3–8 identical closed-hat targets 45–110 ms apart. The right hand stays on the final hat. The left uses the outside sector of the same bow radius with the original opening. Preserve explicit edits, source times, pieces and articulation. Style selection remains future work.
For the same fast pickup before a right crash plus a snare or tom, consider handing the last hat to the left. Allow 45–250 ms to the chord. If staying on the hat would require more than 3 m/s to reach the crash, compare leaving one subdivision earlier with the left hand’s return from the outer bow to the head. Prefer the change only when both transfers require less speed than the direct path and all contacts are reachable. Keep the bow radius and opening. Compare two sectors in the shoulder frame, one unit left with √3 units forward or 0.5 back.
Solve the receiving hand at each candidate and at the next head. Prefer a clear sleeve and torso estimate, then minimize the sum of squared elbow, wrist and tip travel distances. Rank missing pose pairs last. Final path checks still apply.
[Instructional rationale](../../docs/research/ergonomics-and-sticking.md#groove-ownership-and-post-fill-crashes).

The body-witness tier searches the existing pitch/swivel families at impact and
both preparation probes, including alternatives beyond the first valid arm pose.
It prefers a clear opposite hand over an unsafe cross-body fill. A neutral-torso
search miss remains available when no better assignment exists: later torso motion
may clear it, and source hits must not disappear because this bounded preference
has no witness. Explicit hand overrides remain authoritative. Final physical path
inspection still owns acceptance; a neutral witness is not a trajectory certificate.
Costume clearance guides contact choice. Events beyond the candidate cap retain sound and diagnostics.
The bounded search cannot guarantee an optimal arrangement or collision-free paths.
The usual 45 ms re-strike interval and 12 m/s straight-line target speed are assignment heuristics. Curved tip and joint speeds can differ. Use the supplied body for reach.
After assignment, [separate left and right center contacts](../../crates/drum-engine/src/snare_roll.rs) on a measured snare for three or more unedited alternating strokes at velocity ≤48 with adjacent gaps ≤70 ms. Move each by the smaller of 16 mm and 12% of head radius along the projected shoulder axis. Require playable, reachable points and feasible transfers at both ends. Keep the original points on failure. If the finishing hand next plays an unedited side stick on that snare within 350 ms, aim its repeat point halfway between its outward axis and the projected direction to the rim target. Preserve the radius. Retain the split on turns over 120° or failed checks. See [movement between hits](performance-expression.md#movement-between-hits) for rim targets and both arm paths.
For three alternating center strokes on the same snare, with identical same-hand points and the other hand within 32 mm, all at velocity ≤48, allow a 35 ms return when both gaps are at least 12 ms. Require the actual intervening opposite hand during planning and restore.
For two isolated, simultaneous crash strokes on one measured cymbal with identical targets and no hand overrides, preserve the plate and playing radius. Offset the observer from the shoulder midpoint by ±220, ±350 then ±120 mm along the shoulder axis. Choose the first valid pair at least 40 mm apart that the corresponding hands can reach. For an isolated, unedited tom and ride or crash less than 45 ms apart, if only the same hand can reach both, try the other hand at 90% of the measured head radius. Bisect the inward shoulder axis and the direction to the free shoulder in the head plane. Keep the cymbal point fixed and require a valid playable point and approach.
For two distinct unedited toms in the same isolated timing window, if both centers allow only the same hand, split the heads along the shoulder axis. Probe the free hand's side of its nearer head at 35%, 55%, 70%, 80% and 90% of the radius along the same bisector. Accept the first playable target with a reachable approach and a clear body probe. Preserve the other head, timing, manual choices and the normal interval and speed checks. This rule uses measured geometry across mapping profiles. It does not certify the entire path. For a Songsterr unison of up to 32 events, share one hand path only for distinct keys on the same track, channel, tick, time, velocity and measured point, with neither hand edited. The two hand events must be center hits on the same tom, or a closed and open hat must coincide alongside a third hand event. Retain both source events, sounds and limb assignments.
For a tom and a hi-hat under the same conditions, leave the tom fixed and try hat sectors on the free side. Aim one shoulder-axis unit outward with forward components 1.25, √3, −0.5 and 0 in order. Retain the articulation radius and pedal height. Also try an open-handed sector for a hat paired with a ride to its right or a crash beyond the right shoulder. For a same-side ride and inner crash, test a diagonal crash sector toward the player and the opposite hand. For a floor tom followed by an isolated outside crash on that side within 45–150 ms, prefer the same hand at an inward rim sector with a clear body approach. Respect explicit edits. Before a cymbal stroke 45–150 ms later (up to 200 ms for a crash or multi-hand accent), move a centered floor-tom hit outside the shoulder line diagonally forward and inward by 40% of head radius projected onto the playing plane. Require a valid target and a clear same-side approach. Keep a previously adjusted point and skip either chord with explicit hand edits.
On a measured kit, inspect up to 64 affected transfers per hand between different pieces at least 140 ms apart involving a tom or crash. Preserve 8 ms at each end. Test shoulder, elbow and wrist turns within 160 ms each side of the peak and refine residuals within 105 ms per side. Reject increased posture, palm, equipment, body or stick deficits on the inspection grid and a 240 Hz sweep. Remaining failures still produce diagnostics.
After choke planning, inspect every interior grid sample of same-hand gaps ≥65 ms, including repeated strokes. Skip gaps adjacent to a side stick and protect the catching hand during its approach and return. For the first 64 affected gaps per hand, correct the worst remaining arm, palm, equipment, torso core or whole-stick pair deficit up to four times. Try windows extending 90, 48, 24, 160 or 12 ms each way, clipped at the hits. For simultaneous elbow and wrist strain, try extending the elbow while releasing wrist flex. If standard turns fail, test both directions on 24 hemisphere axes at the wrist, elbow and shoulder, up to 0.5 rad. Require the peak to clear before testing the entire window. Allow small turns inside the previous 8 ms buffer. Each turn fades to zero at the endpoints. Cap the angle at 4 rad/s times the shorter half-window. Require at least one failing check to clear and apply the same clearance and speed tests. After this pass on each hand, add uniform 240 Hz samples to the original grid and allow one more turn in each of the first 64 remaining affected gaps. Rebuild these layers from the verified tracks on restore.
Check each hand’s final return separately from the 64-gap budgets, from its last hit to the earlier of the planned ready pose and the playback tail. Keep the same 65 ms minimum, side-stick and catch exclusions, and safety checks. Include 1 ms samples for the first 16 ms. Allow up to five corrections and try 240 and 160 ms half-windows before the shorter ones. Both the strike and settled pose stay fixed. A fixed-tip pass considers up to 64 residual clusters per hand, splitting gaps of at least 50 ms. Try shoulder-to-tip pivots, shaft rolls, grip changes around the tip or elbow swivels in 120, 60 or 30 ms half-windows. Keep the entire tip path and bone lengths fixed. Check the inspection grid plus 240 Hz for a resolved deficit and no worse interference, including torso contact at impact. Resample the resulting path and group up to 64 remaining clusters per hand at gaps of at least 45 ms. For each peak, try rotating the grip about the tip on both sides of 24 hemisphere axes while solving the wrist and swiveling the elbow by zero, half or all of the angle in either direction. Test half-windows of 100, 60, 140, 36 and 200 ms. Bound each rotation by the smaller of 0.72 rad and 4 rad/s times the half-window. Reject an invalid peak, lost reach or worsened posture or clearance anywhere on the same combined grid. Protect side sticks and choke catches. Restore recomputes these corrections. A separate final pass repeats this search on the union of the original times and the uniform 240 Hz grid. Keep its lane separate so a short peak cannot displace a correction on the original grid.
[Choke planning](../../crates/drum-engine/src/choke_grab.rs) considers the first 64 chokes. Require a free opposite hand from 175 ms before to 455 ms after the catch. Place a marker 35 mm beyond the grip along the hand direction on the rim. The striking arm can sustain its rebound to clear the return. Rebuild successful `chokeGrabs` on restore. In shared mode, aim the wrist so a point 16 mm beyond the grip in the hand direction meets the rim, with up to 0.32 rad of additional torso rotation and 0.85 rad of clavicle rotation. Blend in and out over 150 ms each around the 70 ms hold. The thumb and index aim 6 mm to either side of the rim using four bounded joint sweeps. An omitted index knuckle can be inferred from a single unmapped link between the wrist and the mapped middle phalanx. This does not certify skin contact.
Unsupported notes and supported-but-unassigned hits are different diagnostics.

## WASM API and pose buffers

| Entry point | Meaning |
| --- | --- |
| `inspect_midi(bytes)` | Return inspection/track metadata as JSON |
| `plan_midi(bytes, selectionJson)` | Interpret and assign a source plan without constructing runtime motion tracks |
| `fit_kit(profileJson, kitJson)` | Return a bounded static kit-fit proposal without changing source events |
| `ready_pose(profileJson, kitJson)` | Return a validated dual-snare reference pose without a score |
| `Performance(bytes, selectionJson)` | Build the retained legacy performance path |
| `Performance.from_json(planJson)` | Load the legacy primitive comparison path |
| `Performance.from_json_with_profile(planJson, profileJson)` | Reassign and evaluate for a measured numeric body |
| `Performance.compares_grips`, `Performance.equipment_slice`, `EquipmentSearch.start/sample/advance/finish`, `begin_route/route_slice/begin_routed_curves`, `begin_curves/curve_slice/finish_curves`, `Performance.from_grip_candidate`, `grip_comparison`, `prefers_open_grip` | Internal worker calls for eligibility, solving one grip, reporting fallback coverage and ranking both paths in Rust |
| `prepared_json()` | Serialize validated plan/profile and precomputed motion tracks for a Worker handoff |
| `Performance.from_prepared_json(json, expectedMidiHash, expectedProfileJson)` | Validate and install a prepared runtime without repeating planning |
| `plan_json()` | Return the validated resulting plan |
| `evaluate_at(songTime)` | Return 57 world-position floats |
| `evaluate_rig_at(songTime)` | Return 57 positions, four xyzw tool quaternions and one torso quaternion: 77 floats |
| `evaluate_hihat_at(songTime)` | Return shared absolute-time hi-hat openness from literal notes and explicit controls |
| `inspect_pose_at(songTime)` | Return numeric skeletal-proxy clearance and bone-length measurements as JSON |

The first 48 values contain four limbs in LH/RH/LF/RF order, each with root, middle,
end and tool-contact XYZ points. Pelvis, chest and head occupy offsets 48, 51 and 54.
Tool quaternions start at offset 57 in the same limb order; the torso quaternion
starts at offset 73. The retained 57-position API truncates this buffer. The humanoid
adapter also accepts the older 73-float buffer, with no torso rotation. Arrays are
owned values; consumers do not retain an undocumented view into WASM memory.

`RigProfile` schema 1 contains a coordinate-system tag, roots, segment lengths,
bend poles, rest tips, grip/tip offsets, contact rotations and torso reference points.
Optional `handFrames` provide measured forearm/palm axes and a desired palm direction
for the common target-dependent wrist solver. Older profiles without them retain
the fixed-orientation behavior. Optional `torsoPivot` supplies the measured spine
pivot for coordinated facing; without it, torso yaw remains zero. Both fields keep
schema 1 compatible. The profile is supplied separately from the plan.
A plan's `calibrationId` alone cannot
reconstruct the profile. The [rig contract](rig-contract.md) defines coordinate and
attachment semantics.

`fit_kit` also returns `seatOffset` (metres in profile coordinates) and bounded
`searchFailures` entries `{stage, pieceId, branches}`. Apply a nonzero seat offset
only with a complete proposal, regenerate the profile through the same adapter,
and prepare the plan before committing scene state. A failed proposal preserves
the input layout and zero seat offset; search-stage evidence does not replace
layout-specific reach/clearance diagnostics. Optional `advisoryLayoutViolations: string[]` contains
measured leg/foot envelopes and broad `head-approach:<head>:<obstacle>` warnings, excluding hard failures in
`layoutViolations`. Actual contact, whole-stick and required-pair checks still gate completion. It does not affect `complete`; an absent legacy field means unreported, not clear.
The [calibration contract](calibration.md) owns search bounds and static/motion acceptance.

## Preparation and Worker boundary

Cancellable workers handle browser fitting, planning, calibration changes and project reconstruction.
Keep the previous setup until a replacement passes validation and commits. Loading a different MIDI clears the old score first.
The main thread installs, evaluates at absolute times and renders.

`plan_midi` parses and interprets the source without constructing a motion evaluator. The worker applies the measured body and kit before motion preparation.
Keep an initialized worker after completion. Cancellation or replacement of an active request terminates it. Request IDs and generations reject stale replies. An exact
source/profile match can reuse the single validated prepared candidate. After
MIDI planning, that candidate also owns the exact input produced by resetting its
derived targets to the captured request layout. Each key includes the complete
plan, layout and numeric profile. Changes to source directives, geometry or body
data require preparation again.

For 512–4,096 hits and a comparable grip, the planner can start one [child worker](../../src/parallel-grip.ts) on devices reporting at least four logical processors and at least 4 GB of memory if reported.
It waits for the child's WASM startup, then solves the open and conservative paths concurrently. A valid open path with complete contacts and no failures can finish early. Otherwise Rust compares the same per-class counts, depths, source assignments, contact diagnostics and palm policy as sequential planning. Completion order does not affect ranking. The parent terminates the child and uses sequential planning on worker failure.

Where supported, [send the compiled WebAssembly module](../../src/wasm-runtime.ts) with a worker job. Each worker creates an independent instance and memory. Missing module exports, clone failures and unsuccessful module initialization fall back to ordinary loading.
With 1,024–4,096 hits, ≥8 reported GB and ≥8 logical processors, split the initial 30 Hz and exact strike grid across three workers per grip. Use four with ≥10 processors and five with both ≥12 processors and ≥16 reported GB. The [Rust instance for each grip](../../crates/drum-engine/src/equipment_rounds.rs) selects additional midpoints for up to three rounds on the same workers. [Interleave pitch and lift choice indices by time](../../src/equipment-slices.ts) and validate lengths and choices on every round. The grip owner initializes its grid while the workers sample theirs.
After torso planning, these workers can [precompute elbow swivel choices](../../crates/drum-engine/src/tool_pair_slices.rs) in alternating one-second bands. Divide up to 250,000 speculative evaluations and 65,536 choices per grip evenly among workers. Limit the route input and combined response to 8 MiB each. Verify the grip inputs, checksums, partition order and choice bounds. Workers can return the winning approach yaw for each of 33 swivel angles per hand and control time. Each row must match the hand, time, three tip coordinates and pitch in that job exactly. The owner solves the wrist at that yaw, retains the normal pair and source checks and searches locally for missing entries. Drop the optional rows if a partition exceeds its share of the response budget.
Discard trial paths. The owner repeats the original repair order with its full evaluation budget. Only an exact match of time, hand, target height and pitch under the same inputs can reuse a swivel index and its optional winning wrist approach yaw (within ±π/4). Each partition stores distinct angles by their exact bits and uses a checked 16-bit index, reserving zero for an absent angle. Reconstruct the hand, check both tools together and search normally on a miss. Without this worker API the owner computes all choices locally.
Reuse the same workers for [physical hand curves](../../crates/drum-engine/src/curve_slices.rs). Each validates the plan, profile, equipment, torso and hand controls. Divide the shared time grid into equal bands. Compute an extra 450 ms on each side and report fits by interval start.
The owner checks input and result checksums, partition order and the 8 MiB combined response limit per grip. Replay in pass, limb and interval order. Reuse a result only if overlapping curves for both hands match bit for bit throughout the possible merged interval, including both endpoints. Recompute misses, rebuild keys locally and validate the full physical grid. On worker or validation failure solve that grip locally from scratch.

Keep the [grip transfer](../../crates/drum-engine/src/grip_transfer.rs) candidate order. For repeated hits, sum palm gain in time order using wrist rotations alone. Reconstruct fixed-length arms and test geometry for every candidate that can strictly improve that score. Check the last rejected sample first for minimum gaps, violation counts and peak lift. Every accepted candidate passes the full sample set. In the [rebound search](../../crates/drum-engine/src/rebound_path.rs), skip a predecessor only when zero travel would already tie or lose to the best valid connection. During [forearm roll](../../crates/drum-engine/src/forearm_roll.rs) planning, reuse the accepted hand at the same time and weight. Check wrist and palm limits before equipment. Skip settling candidates that cannot win even with zero torso penetration.
For a fresh MIDI request with 512–4,096 hits, `worker_memo()` may attach [one-use scan results](../../crates/drum-engine/src/worker_memo.rs) to the worker reply. Only the live planning worker supplies this data. Never import it from a file or reuse it from a cache. Limit it to 8 MiB. `Performance.from_worker_json` checks the ordinary prepared tracks, the supplemental checksum and its binding to the full prepared bytes. Only a grip owner that validated the full merged 480 Hz lattice records a fingerprint of the curve inputs at validation. A matching fresh reply can reuse that interior scan after rechecking the shape, canonical intervals, keys and both endpoints. Missing or mismatched evidence always triggers a full scan.
Regenerate the roll grid locally. Check the approach index (0–63), up to 128,000 weight pairs (0–1, rate ≤8/s) and signed elbow angles within π radians. Per hand check up to 400 clearance arcs and 80 socket swivels for order, overlap, duration, axis and turn-rate limits. Reconstruct regular strokes from at most 8,192 decisions (reject, use original, remove pivot, full snap, half snap). Recompute arm continuity and snare techniques.
Compare the resulting prepared bytes and the 77-float pose at every hit and ±4 ms by checksum. On a mismatch or missing data, use ordinary `from_prepared_json` and repeat the scans. These checks detect stale or damaged replies. They do not authenticate an untrusted sender.

Rust validates each worker transfer when constructing a WASM evaluator. Audio or project preflight may keep one inactive evaluator beside the active one. An exact match transfers ownership at commit without a second motion search or restoration.
Use the canonical plan from the evaluator even if the caller edited its copy. Cancellation, abandoned preflight, supersession and failed replacement release the pending evaluator and discard its cached data. An obsolete audio callback can release only its own pending candidate.

Identical MIDI bytes, selection, profile and kit allow reuse of the active evaluator in one client.
At commit verify the complete normalized plan and profile and return a fresh canonical copy. Only the
owner may free the live evaluator. Clearing the performance drops the cache. During reimport of the identical file, the previous evaluator stays detached until inspection, exact settings comparison and audio preflight succeed. Cancellation or a different input releases it. A second client needs its
own evaluator even when it reuses the transfer.

Static hand queries share a bounded cache owned by one immutable equipment context.
Its key includes the complete numeric profile bit pattern, limb, target, pitch,
swivel, search mode and intended piece. Signed zero and optional fields remain distinct;
profile names never affect selection. At most 32,768 query results and 1,024 profiles
are retained, including failed and diagnostic fallback results. When only elbow swivel varies, share the initial approach and cache the shaft orientation and projected neutral forearm for up to 256 exact yaw angles.
For a tool pair repair, check each swivel once with a local cache and reuse the complete one-hand result for repeated queries. A fixed pitch and roll range share the inclination and both roll endpoint directions and half-angle rotations.
Reuse reachable transitions between consecutive knots during graph refinement. Store left predecessors contiguously while retaining right-then-left accumulation, source failure priority and the original tie order. First solve without edge penalties. A zero-step band only allows the same predecessor. If all predecessors have equal source failure counts, compare costs alone and carry that count to the destination. Nonnegative penalties can change a destination only when its selected edge has a positive penalty. Rescan its full band with all penalties in that case. Once a complete path has zero source failures, later refinements can mask nodes with source failures by infinite cost. If no finite complete path survives, repeat the ordinary search including failed sources.
Only for the advisory body penalty, skip capsule pairs whose boxes are separated beyond the 2 mm margin plus 1 nm. Keep physical tool and final clearance checks intact.
For the initial roll and both limits, wrist position, reach and elbow circle stay fixed.
Each swivel selects an elbow, refines roll and checks physical acceptance. For a rigid twist,
reject arms that fail even with a straight wrist. Filter impossible half-planes and failing angles
before sorting, preserving tie order. Eviction repeats an identical query with the same order and
limits. Within one hand graph retain the last checked pose per inspection time, reusing it only for the same two adjacent control states. Recompute motion between samples. Preparation and restoration discard temporary caches before returning. Plans and transfers omit them.

Equipment queries may cap distances at penetration (0 mm), feasibility and penalties (2 mm)
or extra tool sampling (3 mm). Visit radius-expanded support boxes highest first, in original
order on ties. Stop only when lower boxes cannot improve the signed minimum, with a 1 nm guard.
For drum bodies and pedals, precompute the box projection axes and test height first. Skip an exact test only when both segment ends are beyond the same face by more than the radius plus the current minimum and 2 nm. Torso bounds preserve all smaller distances. Deficit-only queries can cap skin and core gaps at zero.
Reports, signed residuals for motion refinement and positive-gap sorting use full distances. Each hand curve sample reuses its shoulder-to-tip frame. When scoring constraint violations alone, cap equipment gaps at 2 mm. Recheck the last rejected sample first and stop if it alone exceeds the limit. Otherwise sum in the original order. Restore full signed residuals before each motion projection. Candidate arc and arm corrections compare only deficits, so cap their gaps at zero and compute posture once using the unrounded pose. Extra hand samples and stroke checks use the same packed hands as full replay, including any previously accepted stroke in the latter checks.
At 240 Hz share the torso measurement for penetration and proximity. Cap upper arm, forearm, hand and tool gaps at 0.05, 2, 1 and 1 mm respectively. Keep negative gaps exact. Stop a transfer candidate if its running minimum torso gap and peak lift can no longer beat the current choice, in that order.

[prepared.rs](../../crates/drum-engine/src/prepared.rs) owns internal transfer format
11, containing the plan, numeric profile, torso, elbow/orientation, physical hand segments and equipment-approach tracks,
and an FNV-1a integrity checksum. The worker includes the selected grip transfer ordinals (up to 6,000 phrases) and one rebound choice per applicable sample (up to 128,000). The receiver rebuilds grip weights, elbow swivel and the original contact poses. It validates the chosen transfers and rebounds on the original time grid, including the preceding pose, endpoints, arm and tool geometry and requested palm policy. The ordinals cannot supply custom poses or sample times. This avoids rerunning the full transfer search and rebound optimization. Repeated strikes may share a neutral grip and transport its wrist pitch with the actual tip rise. A transfer to another piece may move the tip between source contacts. Planner version `phrase-beam-8-beat-horizon-24-posture-v74` identifies
coupled count-in transitions, ordinary-body-aware hand assignment and selected
fixed-bone hand curves, crash recovery, [accent-dependent preparation and rebound on snares and toms](performance-expression.md#stroke-articulation), [wrist-led hi-hat and ride repeats](cymbal-strokes.md), [continuous torso turns](shoulder-phrasing.md) and [wrist and elbow continuity](performance-expression.md#movement-between-hits) through rebound, hats, crash returns and repeated toms. Rebuild earlier prepared candidates. If the open grip has missing contacts or sampled path failures, the planner also tries the previous grip with identical equipment and body geometry. It retains the conservative plan for the song when opening the grip loses contacts or worsens a sampled failure count or depth in any class. Prepared data binds the requested profile and the selected grip.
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
For a fit between two source impacts, retry at half the plane/twist seed when the two absolute plane coefficients sum to at least 0.25 rad and either joint peaks at 3.5 m/s or more at the boundaries. If that fails with a wrist peak of at least 3.5 m/s and nonzero flex, try half the wrist seed alone, then 70% of all coefficients. If flex is zero and the elbow peaks at 6 m/s or above, retry at 30% plane/twist after the half seed fails. When both peaks are below 3.5 m/s but the wrist reaches 3 m/s and any absolute flex coefficient reaches 0.5 rad, try only 75% plane/twist with the same 0.25 rad plane trigger. Start from the original fit each time. Accept the first physical fit reducing both peaks and dense motion cost. When the plane sum is below 0.25 rad, any absolute flex coefficient reaches 0.3 rad and wrist speed reaches 1.25 m/s and exceeds four times elbow speed, retry with 20% of all coefficients.
On an approach to an impact starting away from a source hit, restart at 5% of all coefficients once if both speeds reach 3.5 m/s and any flex magnitude reaches 0.5 rad. For a source-to-source transfer with a plane sum of at least 0.25 rad, examine the fit after the regular retries. Reserve any reversal against the preceding selected strike for the paired pass. If the first minus second plane coefficient has magnitude at least 0.5 rad, flex is nonzero, the elbow reaches 3 m/s and the wrist stays below 75% of the elbow speed, try half of all eight coefficients once. Retain the same physical checks, lower peaks and lower dense cost.
Before the per-phase speed gate below, use the paired plane coefficient test (0.5 rad) and require zero flex and a simultaneous twist reversal using the same sum and difference test (1 rad). When the incoming and outgoing velocity vectors differ by at least 4 m/s at the elbow and 3 m/s at the wrist, refit each phase with both plane and twist seeds scaled to 75%. On failure retry with only the twist seed scaled to 65%. Both phases must improve both peak speeds and dense cost, pass the physical checks and jointly reduce both velocity changes.
Across three adjacent same-hand source hits, compare the incoming plane coefficient sum with the outgoing difference (first minus second). If both have the same sign, both magnitudes reach 0.5 rad and both phases peak at 3 m/s or more at the elbow, retry both at half plane/twist. Replace them together only if each passes the same improvement and physical checks against the selected opposite arm. Reuse each interior torso-relative elbow direction across adjacent costs. Ordinary fitted paths consume the routed tip directly. Cue connectors still solve the original hand for their target. Each solve has at most 48 feasibility and
16 motion iterations, 12 backtracks, a 0.15 trust step and four collocation rounds.
Each round reuses fixed interpolation terms and selected poses at the active samples. Only positive feasibility residuals need finite differences. Within one round, reuse the motion cost from a full probe only for a bit-identical parameter vector. Try the last nearest equipment body first on the next probe, recomputing distances and contact exceptions.
Backtracking can stop once a trial’s partial sum of squared violations exceeds its acceptance limit. Accepted trials, the motion Jacobian and dense validation still use every relevant sample. Both search spaces and restart ranking share the initial measurement. Restarts and rebound trials measure their own curves.
Endpoint residuals can be reused because corrections vanish there.
Near a protected contact the curve coefficients have little influence. Feasibility damping is bounded by the largest active diagonal of the normal matrix so a small correctable wrist error can still converge.
A single certified restart reuses the same static witness family. Both hands and
restoration share the absolute 480 Hz lattice, canonical boundaries, control times
and known inspection times. Non-source joins align outward to feasible existing controls; overlapping coverage is united and split at source/held-cue boundaries, while raw stroke breakpoints remain sampled. Adjacent ordinary phases may coalesce once without
crossing an own source contact or held cue. A failed phase is retried once only
when a newly accepted opposite-hand curve overlaps it. Simplification requires a lower dense motion cost and all physical checks.
The cost alone cannot establish physiological limits or natural movement.

For an isolated strike at a strict positive minimum of [forearm roll](../../crates/drum-engine/src/forearm_roll.rs) weight w, limit the approach and release weights to w + (1 − w) × smoothstep of distance in time over 1.5 × (1 − w) / 8 seconds. Require at least 400 ms to adjacent strikes of that hand and no opposite-hand strike within twice that window. Retain the rate limit of 8 per second and certify the resulting poses.
During roll smoothing, reuse a successful hand check only at the same sample and unchanged weight. Recheck the pair when either weight changes. The stick-pair rejection pass tries its most recent failure first within a search. Passing candidates retain the original sample order for scoring and ties.
After grip and rebound preparation, [clearance arcs](../../crates/drum-engine/src/clearance_arc.rs)
can correct residual whole-stick or ordinary torso intersections. Planning and
restoration use the same deterministic search on calibrated hands with measured
equipment. The engine scans final f32 poses at inspection times and 240 Hz.
Around each original hand impact it checks the nearest tick and five
ticks on either side at both 960 and 3,840 Hz. Each 240 Hz sample can
trigger local checks at 3,840 Hz for an elbow within 8 mm of the shoulder
plane, an upper-arm endpoint gap under 50 µm, an inward upper arm within 50 µm of the core boundary anywhere along its length, forearm gap under 2 mm, hand or tool gap to the torso under 1 mm or tool clearance
from equipment under 3 mm. The scan stops adding these subdivisions once
3,200 extra violations have been recorded. A late correction fits
between previously accepted arcs. Extra triggers for the same obstacle
less than 10 ms apart can share a search
only within one stroke of the affected hand. Every detected time stays in
the validation grid even if no separate search starts there.

Each search window stops at the nearest count-in boundaries. Its dense
ticks and corrections stay outside the active cue. A nearby cue leaves
the free side available for the approach or return. If another torso
penetration on the same stroke lies 17–23 ms from the deepest sample,
the search tries 36 ms ramps before the usual 20 ms ramps to avoid a
gap between short corrections. Contact and rotation limits still apply.

The search reserves 320 windows for equipment penetration beyond 1 µm
or stick separation under 6 mm, plus 80 for torso penetration beyond 1 µm.
Each window adds a 480 Hz grid and checks 48 ticks on either side of the
nearest 3,840 Hz tick. Stick-pair and torso windows also check
36 ticks either side of the nearest 960 Hz tick. A correction requires
penetration beyond 1 µm within 30 ms of a pair trigger or 100 ms of an
equipment or torso trigger. The latter two must be in the same interval
between the affected hand's source contacts. These local refinements do
not cover the whole song.

A short shoulder or elbow rotation can move a stick around an obstacle.
For stick pairs and torso clearance the search checks up to 265 ms on
either side of the trigger. A single-arm peak can lead or trail by
20, 40 or 80 ms and must be at least 16 ms from both endpoints. If the
primary directions cannot clear the torso, a fallback checks 128 more
axes with leads up to 60 ms. If neither arm can separate crossed sticks
alone, both arms can move with a shared peak shifted by up to 80 ms in
20 ms steps. Each arm stays between its own contacts and outside active
count-in. Both pass the whole-window checks together.
If a shared peak fails, each shoulder may peak independently within its own free interval. Crossings 80–210 ms apart may share one or two elbow sweeps, with peak delays up to 120 ms and at least 16 ms left after the second crossing.

If a shoulder or elbow turn cannot clear the torso or equipment, a
fallback preserves the entire tip trajectory and can span a strike.
For the torso it swivels the elbow about the shoulder-to-wrist axis,
keeping the wrist and stick fixed. For equipment it pivots the chain
about the shoulder-to-tip axis. This can change wrist position and shaft
direction while preserving wrist bend. These turns peak at the deepest
sample, extend up to 100 ms on either side, avoid count-in and earlier
corrections, and pass the same physical and posture checks.

For core overlap above 1 µm and up to 5 µm, try elbow swivels of ±0.00005, ±0.0001 and ±0.0002 rad over at most 20 ms per side. After ordinary turns, recheck unresolved torso windows within one 240 Hz tick. For a remaining overlap with the elbow within 0.5 mm of the shoulder plane, try those swivels plus ±0.0005, ±0.001, ±0.002 and ±0.004 rad about the final shoulder-to-wrist line. Keep the wrist and stick fixed. Check the combined motion at 3,840 Hz and existing inspection times. These 20 ms ramps may span a stick correction but cannot overlap one another or the count-in.
Ordinary rotations range from 0.003 to 0.42 rad. Each ramp lasts longer than
15 ms. The added rotation is limited to 7 rad/s. If cubic smoothstep
would exceed that rate, the turn accelerates, coasts and decelerates.
The first and last 15% of each ramp change speed linearly, or 4% each
for turns below 0.1 rad or a return shorter than the outward ramp.
Both profiles preserve pose and velocity at free joins.
For an unresolved equipment approach less than 10 ms before a source hit, a 0.01 or 0.02 rad shoulder turn can peak 18 ms before impact with up to 18 ms of preparation. Its return uses `u(2−u)` for normalized time remaining. The angle reaches zero at impact with incoming speed bounded by 7 rad/s.
If rigid pivots fail, the solver can tilt the grip 0.02–0.09 rad about the tip on 64 axes. It offsets the peak by 0 or ±10 ms and caps each ramp at 18 ms. It projects the elbow back to the two-bone circle and rejects wrist clamping or overlap with known core penetrations.

An equipment repair must clear the affected stick on changed samples, a pair repair must restore 2 mm of separation and a torso repair must clear the affected arm and tool from the ordinary core. Reject worse sampled physical penetrations, arm or requested palm violations. Remaining torso penetration contributes 16 times its square to the cost alongside extra squared arm and costume proxy overlap. These advisory overlaps can increase at this stage. Failed searches leave the original route in place.

After fixed-tip recovery, planning and restore [check the composed swings](../../crates/drum-engine/src/tool_detours.rs) before fitting torso tangents. Use the inspection grid plus 240 Hz. Use the full tapered stick from the butt through the grip to the tip. For each opposite arm, test the upper arm, elbow-to-wrist capsule and hand volume with the same terminal subdivisions as the stick pair. Keep the separate wrist-to-tip proxy for inspection. Subdivide a cell to 3,840 Hz when either endpoint is within 12 mm of a stick, arm or equipment collision. Check at 15,360 Hz around stick-pair and stick-arm gaps under 2 mm, equipment gap changes over 4 mm and within four ticks of each hand impact. Retain up to 4,096 probes deeper than 1 µm for each of five cases, the stick pair and each stick against equipment or the opposite arm. Try the first 64 clusters, separated by at least 24 ms or an intervening strike of the affected hand.
Each arm stays between its own hits and outside count-ins, side sticks and catches. The stick pair and equipment share one correction lane per hand. A second lane rechecks their combined path against the opposite arm. Corrections in the same lane cannot overlap. For two sticks, try shoulder and elbow turns within 240 ms on each side. For an opposite arm, try 280 or 240 ms each side, clipped to 280 ms from the crossing. Also try moving the peak 32 ms earlier or later. Search the nine fixed axes and 24 hemisphere directions for all obstacles, adding 128 hemisphere directions for the opposite arm. Prefer smaller rotations on the hand with more time. For hardware, try shoulder, elbow and wrist turns within 40 or 90 ms per side. The apex stays at least 16 ms inside the free interval. If the rounded lower bound exceeds the upper bound, skip that interval. Cap the angle at 4 rad/s times the shorter ramp and at 0.8 rad for a stick or arm crossing or 0.2 rad for hardware. An upward transfer may instead pitch the stick up to 0.23 rad under the same rate rule while drawing the wrist back by at most 90 mm and 1.5 m/s times the shorter ramp. Refit the elbow at the original bone lengths. For crossings 200–600 ms apart, the waiting hand may hold an earlier pose while the other forearm rises after its strike. Accept both changes together.
Check the affected interval at the original grid, 3,840 Hz and 15,360 Hz within 24 ms of the trigger. Require 2 mm separation for a corrected stick pair or stick against the opposite arm. Require physical tool clearance for a hardware correction. All three searches reject any increase in each stick’s worst overlap with the opposite arm at each sample. Reject lost reach, worsened posture, palm or clearance deficits, or a changed tip step longer than 12 m/s times the step plus 1 µm. Source hits and final inspection remain unchanged. These sampled checks do not certify continuous mesh clearance.

The transfer shape remains format 11. Planner v74 retains the v64 rebuild of [articulation, snare returns, wrist and elbow timing, rebound and accents](performance-expression.md#stroke-articulation) after routing. Recompute turn tangents after recovery. Rebuild v73 and older buffers. The [saved project](project-format.md)
also checks the exact engine module hash. Reopen an old project with its matching
build or prepare a new performance from the original MIDI.

Installation checks engine/planner versions, expected source/profile
identity, finite values, ordering, track bounds and mandatory control times. The separate
`handOrientations` track retains every original swivel-time orientation exactly, stays within
the original endpoints and has at most 6,000 sorted anchors. Each
`SwivelSample.orientations` / `OrientationSample.orientations` value is a single finite unit quaternion (squared norm within
`1e-8` of one), or consistently `None` for a hand without a bounded palm policy. Decoded
orientations at control times must satisfy that policy. Assigned hand impacts and retained
count-in contacts are rechecked with stored/interpolated swivel and actual
orientation, including the deterministic cue overlay, torso yaw and equipment/stroke pitch.
Count-in validates both measured shaft surfaces and full physical stick clearance. Pedal feasibility is also retained. A reachable
alternative pose cannot validate an unreachable stored impact. Equipment tracks additionally require bounded lift/pitch,
rate limits and zero lift at each source impact. All mandatory equipment times must
survive exactly; sorted extra controls may lie only within the original endpoints.
Installation uses these validated samples without repeating equipment-path search
on the main thread. The checksum
detects stale or damaged data; it is not a
cryptographic signature. Payloads are capped at 128 MiB. Exact float round trips
preserve primary poses and numeric inspection. This ephemeral handoff is separate
from the [saved project format](project-format.md).

The joint motion planner has a separate 6,000-control-time budget, including its
0.1-second grid, exact assigned hand impacts and explicit count-in boundaries after
deduplication. Original impact times take precedence over almost-equal floating-point
grid times. Exceeding it
returns a preparation error before allocating the search tables; shorten the
selected passage or reduce selected tracks. The 50,000-hit parsing limit does not
guarantee that a score fits this motion budget. Sampling and memory bounds are
specified in [calibration](calibration.md). The independent equipment-approach track
retains its mandatory 30 Hz grid and exact assigned hand impacts. Up to three
midpoint-refinement passes add failing interiors of intervals at least 1/240 s long,
within a total of 16,000 controls. Preparation and transfer deserialization enforce
the same total bound. [Equipment contact](equipment-contact.md) defines the subsequent
bounded joint pitch/lift repair. Discrete checks cannot certify the continuous path.
For each [repair](../../crates/drum-engine/src/tool_pair_path.rs) copy the controls around both possible lift anchors out to the larger of the full pitch and lift ranges divided by their respective rate limits, plus 10 ns. Include the adjacent controls and the knots bracketing the 1 ns inspection tolerance. Preserve exact locks, candidate order and the 250,000 evaluation budget.

## Deterministic evaluation

A pose is a function of the validated plan, profile and absolute song time.
Sequential playback, shuffled seeks and fixed-frame export must produce the same
major pose. No frame-history randomness or accumulated secondary physics may
silently change that result. The temporary [opening display](audio-export-contract.md#first-playback-of-a-long-midi) is separate from this validated output.

Static fitting and contact candidates use [calibration](calibration.md)'s bounded optimizer:
retain the legacy anatomical arm using a feasible rigid wrist-to-tip twist, otherwise search
shaft yaw within ±45° with twelve golden-section steps. Each step compares the new candidate with the best so far. The retained candidate has already been ranked.
For the initial arm and each yaw candidate, roll refinement stops when the quaternion repeats bit for bit. A roll endpoint
with that same quaternion keeps the earlier result and its priority.
When the desired roll lies outside a half-plane containing the permitted arc,
the two endpoints still compete in their original order. A reachable roll at
the same yaw always outranks an unreachable one. If all rolls are unreachable,
the solver retains their full diagnostic ranking.
Overextended approaches may use the
existing 165° elbow reach cone via a shortest rigid tool-offset rotation, retaining exact contact
and the full posture/palm gates. Static contact/probe and ready/pair searches exhaust the existing pitch range with arm-preserving witnesses before their full fallback families; a fixed-pitch query keeps its original coarse-first full search. There is no runtime cone search.
Shared `HandEnvironment` gives contact, ready, cue, graph and route searches the intended-piece whole-tool gate before a static candidate is chosen; a colliding first witness continues through the existing bounded alternatives.
Each selected original control stores one quaternion `inverse(q_approach) × q_selected`.
Edge checks/replay use `q_currentApproach × slerp(residual)` with smoothstep weights.
Selected endpoint wrist/elbow/contact remain exact; intermediate legacy-arm or pure wrist-twist preservation is not guaranteed. No isolated anchors or graph dimensions are added.
Runtime performs one fixed-length arm solve; it does not repeat the ordinary roll refinements, project the palm/wrist or search shaft yaw. Unresolved
interpolated poses retain their diagnoses. Legacy hands keep `None` and their existing solve.
Actual tool rotation, wrist displacement and body-relative shoulder-to-elbow direction
receive integrated squared-rate soft costs at graph transitions and inspected edge samples.
The costs use actual poses, not residual quaternion changes. The 2 rad/s relative-swivel
knot limit and smoothstep's 1.5 factor remain; neither these bounds nor the soft costs certify
physiological limits on the complete arm/tool motion. There is no added graph dimension or
frame history. Inspected samples do not certify the entire continuous path.

Measured hands wait 35 mm above and 35 mm outward from snare (left) or hi-hat (right), or the last
piece for repeats. Fall back to measured rest when unreachable. The primitive retains generic rest. If a hand starts on a low tom farther from home than the sum of its arm segments, try a validated ready point above that tom for the opening only.
Restoration rebuilds repeat feasibility (including failures) by limb, piece and exact target bits, and the nearby waiting point by preceding hit ID.
For a repeat at least 2 s later with no intervening opposite-hand hit, a contact at least 180 mm above measured rest may settle 60% toward that rest, then 20% toward the shoulder horizontally. Both legs must fit within two thirds of the arm length each and the waiting point must pass the ready-pose test. Otherwise retain the usual repeat fallback.
For ready distance d in metres, divide by 2.5 m/s and clamp to 0.22–0.65 s for preparation or 0.18–0.65 s
for recovery. Gaps within these base windows plus 20 ms connect directly. For separated hits on different
pieces 0.8–2 s apart, prefer waiting near the departure if both legs via home exceed the direct chord and
together exceed twice the chord by over 250 mm. Try 30% toward measured rest horizontally and 100 mm up,
then measured rest, then repeat ready, checking each before falling back to home. After a snare hit, avoid a crossed home beyond the opposite shoulder when the next target is outside the playing shoulder and the other hand needs a crash or ride beyond the opposite shoulder in between. For gaps of at most 2 s that exceed the two base windows by more than 20 ms, test a point 25% from measured rest toward the destination before the ordinary rest search.

Each hand requests its minimum plus `0.65 × max(0, d − 0.06)` seconds. Limit this to 0.60 s between
strikes or 0.65 s for the initial approach and final return, always respecting the distance minimum.
Keep cue boundaries and final paired recovery. A simultaneous opposite hit within 60 mm of the waiting point
keeps recovery at its base. Share up to 85% of slack beyond both bases and 120 ms in proportion to requested
extensions, including pre-roll and tail on outer gaps. Extended lift
and pitch peak 110 ms before and 90 ms after impact. Use a quarter sine between impact and peak and
smoothstep to ready. Count-in retains the larger of its distance floor and half the available time
after wrist rebound, capped at 0.65 s and the free interval. All source times remain fixed.
Velocity scales lift and wrist pitch; short intervals reduce both to fit available
time. Current/next velocity also moves the peak of a direct transition earlier after
an accent and later before an accent, leaving both endpoints fixed. Exact impacts
retain their targets and zero added stroke pitch. These are procedural strokes, not
learned push-pull, force simulation or complete joint limits.
Transfers between distinct surfaces also use a bounded smooth tip arch informed by
nearby equipment bounds, retaining larger authored stroke lift. Its added height
is limited to 0.20 m and the available endpoint travel budget; endpoints and source
times are unchanged. This guide does not replace whole-tool collision inspection
or establish a speed bound for the final solved pose.
Hand transfers retain the coherent chord/arch or complete waypoint route. They do
not apply a separate, framewise clipped outward shoulder-radius expansion: it can
create sharp tip/elbow motion at grazing obstacle boundaries. Common arm/core and
whole-tool planning assess the resulting route without moving source contacts.

With `torsoPivot`, the planner computes a 12 Hz facing curve bounded to ±0.24 radians.
Yaw balances hand targets, torso/forearm clearance and change from the previous sample.
Both passes share hand costs only at the same sample and bit-identical yaw. Facing cost bounds
the total from below, so search may skip angles that cannot win, retaining original tie order.
Route at smoothstep yaw, then [continue safe turns](shoulder-phrasing.md) through monotone knots. Both elbows refit to fixed world wrists. Pelvis and leg roots stay fixed, independent of playback order or frame rate.
Check assigned hand impacts at the interpolated yaw. Attenuate adjacent knots only when that pose fails and a neutral pose reaches the same contact.
During repair, remember each contact's neutral result and reuse its last valid yaw on a bitwise match. Propagate the rate bound and fall back to zero yaw if repair fails.
The [calibration contract](calibration.md) defines the shared target-oriented shaft/wrist solve and bounded torso planning.

For profiles with `handFrames`, a separate precomputed elbow-swivel track coordinates
both arms against torso, arm and stick proxies. It uses the turned profiles and
existing contact paths; it changes neither hit assignment nor source timing. The
[calibration contract](calibration.md) owns its sampling and angular bounds.
Absolute-time interpolation preserves seek determinism; proxy costs do not certify
collision-free motion.

`inspect_pose_at` reports `scope: "skeletal-proxies"`, `torsoClearanceMeters`,
`armClearanceMeters`, `stickClearanceMeters`, `crossClearanceMeters`,
`geometrySource`, `boneLengthErrorMeters`, `upperBodyCoreClearanceMeters` and `poseFloats`. Cross clearance is the
minimum stick-to-opposite-arm/hand clearance; own-hand grip attachment is permitted.
Negative measured-body clearance is an advisory numeric overlap. `upperBodyCoreClearanceMeters` separately measures ordinary torso versus arms/hands/tools; measured clothing cannot enlarge it. The historical
`equipmentClearanceMeters` remains the combined arm/hand/tool minimum; it must not
be interpreted as the physical-stick acceptance result. Optional fields
`toolEquipmentClearanceMeters` and `toolPairClearanceMeters` separately report
whole-stick/equipment and whole-stick/stick clearance, including only the explicit
playing-surface or count-in contact exceptions. Missing fields mean unmeasured, not
zero clearance. Bone error is the maximum segment-length deviation across four
limbs. These values inspect the evaluated numeric pose, not rendered attachment
markers, skin or exact triangles.

Browser review keeps the raw proxy minimum/count fields and additionally aggregates
optional `toolSamples`, `toolEquipmentMinimumMeters`, `toolPairMinimumMeters`,
`toolIntersectingSamples` and `firstToolIntersectionSeconds`. Raw signed minima
remain unchanged. Browser and script review share a 1 µm f32 packing tolerance:
either tool metric below −1 µm counts as an intersecting tool sample. Acceptance
requires present, finite whole-tool measurements within that tolerance. This does
not change the planner's 2 mm free margin or grant another contact exemption.
Advisory body minima cannot substitute for or invalidate the tool result. Frame
samples still do not prove the continuous path.

Final engine inspection evaluates the same quarter/mid/three-quarter interval
times as tool-route repair, plus the path knots, hand controls and count-in controls.
It checks the final pose after torso and hand coordination. Pair scoring reuses each arm’s shaft axis and the pair gap. The final pass solves both hands once, using full precision for posture and Float32 for equipment and core distances. A missing solve counts as a posture failure and uses playback fallback geometry for distances. `POSTURE_LIMIT`
counts affected times across preparation, contact, recovery and rest. An arm
limit or missing solve and a violation of the requested palm range have separate
counts. A time can appear in both counts but contributes once to the total,
even when both hands fail. Grip selection compares both counts and the maximum
violation in each category as well as the total count. The narrower contact
route does not override the requested palm range during final checks.
Path diagnostics keep signed song time, including negative pre-roll times.
These sampled checks cannot certify continuous motion or clothing clearance.

The [reference-layout review](../../scripts/reference-layout-review.mjs) separately
gates assignment coverage, tool paths and motion validity. `POSTURE_LIMIT`,
`CONTACT_PITCH_LIMIT`, `COUNT_IN_GESTURE_UNAVAILABLE`, `TOOL_EQUIPMENT_PATH_CLEARANCE`
`TOOL_PAIR_PATH_CLEARANCE` and `UPPER_BODY_PATH_CLEARANCE` block motion validity: clear review-grid samples
cannot erase a physical failure found at an internal refined time. Each source
count-in must retain two planned hand contacts at its original time, so omitting
an unavailable cue cannot pass. Successful fit and full hit assignment alone do
not establish temporal acceptance. Existing review
times also receive primary-pose finite-difference measurements at ±1/240 s: sampled
tip/wrist speed, tip acceleration and tool angular speed. These diagnostics are not
a dense 240 Hz scan or a continuous speed certificate; f32 quantization affects
derivatives, especially acceleration. No final-tip speed threshold is asserted.
Actual adapter bone angles and these motion metrics are summarized globally and
around semantic landmarks. Missing angle measurements remain unmeasured. The script
still requires separate textured visual review of posture, skin and clothing.

`BODY_PATH_CLEARANCE` reports advisory body overlap. `UPPER_BODY_PATH_CLEARANCE` reports ordinary-core intersections, using a 1 µm packing tolerance on evaluated f32 poses. Browser aggregation retains its own minimum, measured/intersecting counts and first time; missing legacy fields remain unmeasured.
`TOOL_EQUIPMENT_PATH_CLEARANCE` and `TOOL_PAIR_PATH_CLEARANCE` identify sampled
physical-tool intersections; `EQUIPMENT_PATH_CLEARANCE` retains the combined
historical report. These diagnostics preserve source hits/times and expose an
imperfect motion result rather than asserting that every path is clear.

The [calibration contract](calibration.md) explains target-dependent hand frames;
[MIDI interpretation](midi-interpretation.md) owns hi-hat state and source semantics.
Playback and export share the selected audio buffer under the
[audio/export contract](audio-export-contract.md).
