# Equipment geometry and musical contact

**English** · [한국어](equipment-contact.ko.md)

This contract connects visible drum bodies, shared hardware, playable regions and
the performer's complete tools. [Calibration](calibration.md) owns body fitting;
[MIDI interpretation](midi-interpretation.md) owns source meaning. A geometrically
valid layout is one prerequisite for a performance, not a certificate that every
motion frame or item of clothing is clear.

## One numerical geometry boundary

[The default kit](../../shared/default-kit.json) is the single seed used by Rust,
the browser and default pedal contacts. It retains nominal 14-inch snare/hi-hats,
12/13/16-inch toms, 16/18-inch crashes and a 20-inch ride/kick. The measured Studio
appearance reports physical body bounds, head-approach advisories and generated
supports, including the directly connected hi-hat pedal. This physical seed is
not a universal avatar fit: changed bodies or proportions still require inspection.

[instrument-body.ts](../../src/instrument-body.ts) measures the static displayed
body after its appearance transform and before cosmetic hit response. It excludes
markers and the source model's designated hardware/pedals. Its planning-coordinate
descriptor travels with `KitPiece.geometry`; the Rust engine never reads scene or
avatar names. [equipment.rs](../../crates/drum-engine/src/equipment.rs) owns generated
equipment, and [kit-hardware.ts](../../src/kit-hardware.ts) renders its returned
supports and pedal boxes rather than maintaining another routing algorithm.

| Descriptor | Meaning |
| --- | --- |
| `version`, `source` | Version 1, `mesh-bounds` or `procedural`; neither means exact collision triangles |
| `referenceRadius` | Radius at which local dimensions were measured, in metres |
| `body.center`, `body.halfExtents`, `body.rotation` | Body-box centre relative to the planning anchor, local half-extents and optional unit xyzw rotation from box axes to planning axes; absent rotation is identity |
| `surface.center`, `surface.normal`, `surface.radius` | Playing-plane centre/normal and radius measured in that plane; a radial profile supplies its authoritative outer radius |
| `surface.radialProfile` | Optional native cymbal surface: local origin, unit quaternion, increasing radius/height samples and an optional explicit `bellRadius` |
| `surface.motion` | Optional semantic translation capability: unit axis and absolute travel in metres, independent of shell fit scale |

For anchor `p` and scale `s = piece.radius / referenceRadius`, a local point becomes
`p + s × localPoint`; box centre/half-extents and surface radius scale by `s`, while body rotation and surface normal do not. The centre is already in planning axes and is not rotated again. A body-local point `u` becomes `p + s × body.center + body.rotation × (s × u)`.
Descriptor validation requires a finite unit body quaternion when present and rejects nonfinite values,
unknown versions/sources, reference or surface radii outside 0.01–1 m, body
half-extents outside 0.001–2 m, local centres beyond ±3 m, and scale outside 0.05–5.

Semantic planar surfaces use their mesh-aligned plane radius; radial profiles use
their authored outer radius. Unlabelled imports retain the approximate world footprint. A downward ray samples the displayed surface's
contact and transformed interpolated normal (face normal fallback), and the descriptor's centre lies on that
plane. A missing intersection falls back to the anchor-height horizontal plane.
The static scale/rotation and sampled tilt are retained. Native acoustic cymbals
also supply the lathe profile that generated their mesh. Articulation contacts use
that profile's piecewise-linear height and normal after the same rigid transform;
a single sampled bow plane no longer substitutes for its bell or edge. The profile
has 2–32 increasing radius/height samples, a finite local origin within ±3 m, and a
unit quaternion. Radii lie in 0–1 m and heights in ±1 m before fit scaling.
When present, `bellRadius` must be positive and no larger than the profile's outer
radius. Native geometry supplies its bell boundary; unknown imported profiles do
not acquire an inferred bell region.
Imported surfaces without this semantic profile remain an explicit planar
approximation; this field does not infer arbitrary curved geometry from a box.
Legacy entries without a descriptor use documented procedural dimensions; this
fallback declares a flat cymbal profile and a bell boundary at 24% of its radius.
It does not identify their imported appearance or add that boundary to an explicitly
measured planar import. Historical projects do not acquire
new measured geometry without a new measurement transaction.

## Layout, hardware and access

The shared result contains `bodies`, `supports`, `pedals`, `mechanisms` and
`unresolvedPieceIds`. Boxes use metre-valued world `center` and local `halfExtents`.
Body and pedal footboard/base boxes carry optional xyzw `rotation` (identity when absent). Measured static body bounds preserve the display frame instead of inflating a tilted shell to a world-axis box. Segment queries transform into that local
frame, and box separation uses the oriented axes. Fitting, lower-limb checks and final complete-tool validation share these boxes.
World-axis bounds may still provide conservative routing guides and broad-phase rejection; they never replace the final oriented clearance query. Supports are finite capsules
with endpoints and radii. Closed/open hi-hat aliases share one
body; pedal contacts remain distinct. Own mount attachments and linked hi-hat
hardware are intentional overlaps, not blanket exclusions for nearby instruments.

Hard static geometry checks combine:

- A 5 mm body separation margin and ground bounds.
- Generated stand, basket, collar, tripod, pedal and kick-hardware capsules against
  other bodies, pedal boxes and unrelated supports. An expanded-box broad phase
  precedes exact segment-distance checks. Intentional common-holder joints are
  explicit exemptions; an accidental shared endpoint is not one. A bounded
  mast/boom search may find a clear route; failure retains `unresolvedPieceIds`
  rather than hiding a support.

The broad head-access capsule extends 0.12 m along the head normal, with radius
`min(0.45 × headRadius, 0.09 m)` against nearby body boxes. Its blockage is a fit
`head-approach:<head>:<obstacle>` advisory, not a veto of a valid angled stick path.
Complete contact/whole-stick and required-pair certificates remain mandatory.

One kick-mounted mast carries a receiver centred between the facing shell bounds, with up to 140 mm
of lateral offset from the mast. Its parallel posts sit 40 mm apart and rise 55–300 mm to level balls.
Each ball feeds one straight 36–380 mm arm outward to the shell clamp. The clamp can shift up or down
by 35% of the shell box's local half-height to keep the arm level. A lone tom uses one post on the
receiver. A standalone rack tom can use a stand without a kick. Blocked mounts remain unresolved.
Floor-tom brackets connect three legs to the shell. The snare basket has a neck and tilter above its tripod.
Stand candidates use offsets up to 0.30 m and bounded tripod rotations. Failed routes remain unresolved.
Fewer collisions cannot certify stability.

Snare baskets use a 225 mm tripod radius; boom cymbal and direct hi-hat stands
use 300 mm. These are shared engineering dimensions. Optional
`KitPiece.standRotation` fixes the first tripod leg's absolute world-Y phase in
radians (`−π…π`), with X/Z direction `[sin(phase), cos(phase)]`. It is supported on
snare, hi-hat, crash and ride stands, and three-leg floor toms. Floor rotation
moves the brackets and all three legs together; a suspended tom cannot carry it.
If absent, routing selects a bounded phase;
if present, it cannot silently select another phase. A tripod base may still move
within its existing limits; floor-tom brackets remain shell-mounted. Fitting tests this adjustment against
seated legs while preserving the instrument's position. It is not a collision
exemption. Saved layouts retain the accepted phase. Switching to the suspended
floor preset removes the obsolete floor-leg phase. See the [hardware transaction](project-format.md#hardware-changes).

An optional `mount: {kind: 'standClamp', supportPieceId: 'ride'}` selects a
suspended floor tom. Only `tomLow` may depend on a distinct ride/crash stand
without its own mount; absence retains the three floor legs. Dependency order
routes that host before the tom. A physical clamp, 50 mm socket, ball joint,
horizontal/vertical L-rod and shell bracket replace the legs. The clamp accepts
15.9–28.6 mm pipe diameters; the arm is bounded to 25–380 mm horizontally,
80–300 mm rise and 35 mm receiver insertion. Only the clamp sleeve and short
socket may overlap their named host's vertical tube. Both the cymbal and tom
body-centre projections must lie inside the host tripod triangle. Other supports,
the shell and the rod retain collision checks. A failed route stays unresolved;
the preset does not hide legs and draw an unchecked connector.

Boom stands have three nested tube diameters, collars, memory locks, a pivot, a straight boom with a rear tail,
a separate tilter, sleeve and felt, and double-braced rubber-footed legs. The bounded tripod rotation search
points one leg toward the boom. The projected cymbal centre must lie inside the support triangle.
This geometric check omits mass, torque and tipping. Native spindles align with the bell hole
using the radial profile's axis independently of the sloped bow's contact normal.

[Manufacturer references](../../docs/research/drum-hardware.md) separate published dimensions from our
engineering bounds. [equipment_hardware.rs](../../crates/drum-engine/src/equipment_hardware.rs) routes
the supports. [hardware-parts.ts](../../src/hardware-parts.ts) uses each `role` to draw details within
the routed capsule. Batching fixed parts per instrument and material avoids a draw call per screw.
The kick beater moves separately. The kick-mounted `tomSocket` flares at the shell.
The `tomMast` meets the `tomYoke` block. Each `tomPost` runs from a block sleeve to its `tomBall`.
Procedural shell caps sit 4 mm below the playing plane to prevent competing faces on snare and tom heads.

Orthogonal, equal-radius `tomArm` runs sharing an endpoint on one piece each draw a 45° arc inside
their own capsule. The bend radius equals the capsule radius and the rod radius is 90% of it.
Short or unmatched runs stay straight. The receiver locks outward. A gasket faces the shell radially.
Tripod bars and pins follow the leg. Procedural acoustic lugs carry narrow tension rods to the hoops.
The tapered footboard and rounded base fit the pedal boxes. The centre tread preserves the sole plane and hinge.
Felt, washer and wing nut fit the cymbal support capsule. The kick has a rounded felt face within the beater
sphere and rubber spur tips. The [pedal linkage](../../src/pedal-drive.ts) follows heel pivot and board yaw.
Its strap joins the moving toe to the fixed axle at each pitch. The heel bracket, strap and cam are visual only.
These details add no planner queries or contact targets. Belt winding, linkage collisions and load capacity are unmodelled.

The direct hi-hat mast is constrained to the pedal's toe-side axis, 0.12 m ahead
of the sole anchor **along its own horizontal direction**. Hi-hat tripod legs
rotate with this frame: one leg points toward the toe side, leaving a gap toward
the heel rather than running a leg through the footboard. The bounded route
search may rotate the tripod further; body/leg clearance remains a separate test.
Measured body offsets determine the corresponding hi-hat
contact anchor. A mismatch above 3 mm remains unresolved; no long lateral linkage
or implicit remote hi-hat conceals it. Common fitting keeps this relationship.

Native defaults tilt the snare 4°, rack toms 25°, ride 10°, left crash 12° and right crash 15° toward the player.
The default ride anchor is (0.78, 1.15, 0.58) m. The floor tom and hi-hat stay level. Right crash Y is 1.30 m. High and mid tom Y stay at 1.105 and 1.075 m when tilted.
Linked closed and open hi-hat Z is 0.43 m and pedal Z is 0.4466294836 m.

The left crash starts at (−0.49, 1.17, 0.70) m. The reference rig can continue from the hi-hat with its
right hand while the left stays over the snare. [Sticking](engine-contract.md) still accounts for fills,
simultaneous hits, manual choices and reach. Defaults are editable. Saved layouts retain their own anchors.
Body measurements and project files include tilt within ±30°. Older projects without a tilt field retain 0°.

Top-view overlap is acceptable when bodies, supports and whole-stick paths stay clear. The broad head-access
corridor along the surface normal is advisory. Self-collision beyond the constructed joints, load stability
and swept volumes of moving parts need separate verification.

Replacing a mesh preserves the instrument and source events. Recheck its geometry and layout because bounds
can change. Fitting can move bodies and rebuild supports together. Resizing the visible mesh alone leaves
planning collisions unchanged.

## Deterministic pedal and cymbal mechanisms

[kit-mechanisms.ts](../../src/kit-mechanisms.ts) binds semantic moving parts to
Rust's numerical `mechanisms` frames. Each frame supplies a rear footboard hinge,
a transverse axle, a physical contact and normal, and bounded travel. It is a
kinematic mechanism evaluated at absolute song time, not a frame-integrated
physics simulation.

`KitPiece.pedalForward` is an optional horizontal unit vector on `pedalHat`.
Omitting it preserves the legacy world +Z direction. Values must be finite,
have `abs(y) ≤ 1e-8` and unit-length error ≤ `1e-6`; a kick cannot carry this
field because its beater and bass assembly retain their common fixed axis.
The direction maps semantic local +Z from heel toward mast and local +X to the
transverse hinge. Automatic placement derives it from the seated left leg and
mast, without avatar-name rules. Saved layouts preserve it; score changes and
seeking do not reorient the accepted setup.

- With sole anchor `T` and horizontal yaw `Q`, the footboard hinge is
  `H = T + Q · [0, −0.012, −0.13]`. At pitch `θ`, the shared sole point is
  `H + Q · Rx(θ) · [0, 0.012, 0.13]`. `mechanisms.boardRotation` carries `Q`.
  The engine rotates the sole contact about the same hinge and solves the leg
  without changing bone lengths. At zero pitch, the original contact is exact.
  The renderer consumes the semantic foot quaternion rather than inventing a
  second foot animation. Neutral profile foot rotations remain unchanged;
  evaluation composes layout yaw once. Automatic seat height, ready pose,
  contact feasibility, footboard rendering and collision boxes use that frame.
- The kick's beater sphere has radius 28 mm. At impact its front surface meets the
  batter plane, separately from the footboard contact. Its shaft and sphere share
  a pivot at the pedal axle. A smooth 70 ms approach and 100 ms recovery envelope
  reaches contact at the original assigned kick times, with a 0.45 rad rest angle.
  The measured rendered surface marker is distinct from the intended contact.
  Arbitrary imported batter planes still use the body's rear bound approximation.
- Native hi-hat bells face outward, with a 2 mm closed rim gap. Only the upper
  cymbal translates along the shaft, by up to 25 mm from the common hi-hat state.
  The lower cymbal stays fixed. Library adapters retain their existing semantic
  upper-cymbal identification through material batching, so the two parts are not
  welded together at runtime. Measurement emits `surface.motion` only for a
  separated semantic upper part. Electronic pads and unknown imported bodies
  without that capability remain static; planning does not lift a contact off an
  immovable mesh. A unit motion axis and travel in 0–25 mm are validated. Native
  geometry-less legacy layouts use the native 25 mm fallback; measured imports
  do not gain mechanism compatibility from successful file loading.

The same hi-hat state moves the planned contact and the upper rendered surface.
Static equipment bounds describe the closed/impact arrangement; animation does
not turn them into a continuous collision certificate for every moving assembly.
Cosmetic feedback is separate from physical pedal movement and cannot move an
immutable source hit to conceal contact error.

## Shared contact records and hi-hat state

[contact_events.rs](../../crates/drum-engine/src/contact_events.rs) derives
`PerformancePlan.contactEvents` from validated hits, assignment, equipment and
accepted count-in cues. Source identity, microsecond time and velocity are retained;
loading an old or prepared plan does not make an imported contact record authoritative.
Preparation regenerates the records. The same geometry and state first resolve
motion targets, then supply feedback and inspection through
[contact-events.ts](../../src/contact-events.ts).

| Contact field | Contract |
| --- | --- |
| `sourceEventId`, `hitId`, `timeUs`, `time`, `velocity` | Original event identity and timing; count-in has no invented hit ID |
| `limb`, `toolPart`, `role` | Assigned limb, tool part (`stickTip`, `stickBead`, `stickShoulder`, `stickShaft`, `sole` or `beater`) and role (primary, mechanism or paired tool) |
| `pieceId`, `surfaceId` | Physical piece and intended head, bow, bell, edge, pedal or batter surface; paired tools have no instrument |
| `frame`, `localPoint`, `localNormal` | Reference-scaled piece point and unit normal, or a world point for paired tools; paired tools do not invent an instrument surface normal |
| `mechanismOffset` | Full translation vector already included at impact, in absolute metres |
| `status` | `planned` or `unassigned`; neither asserts measured mesh contact |

Kick events distinguish the sole on the footboard from the beater at the batter
head. A count-in supplies two paired shaft-surface contacts at one common world point.
Only assigned stick/beater surface events create feedback. The ring follows the
resolved point and normal with a 3 mm offset and a scale-independent radius.
Drum pulses pivot at contact. [Cymbal motion](performance-expression.md#cymbal-hit-response)
rotates the surface and ring around the mount, including at repeated hits. The inspector
rotates the point and support normal with the mount and measures shaft elevation
against the moving plane. The point and mount already include pedal lift.

The actual rendered stick, sole or beater marker is measured separately at the
event's exact time. The resulting distance, normal and tangential error have scope
`actual-marker-to-planned-contact`. A small error proves agreement of those markers;
it does not certify skin clearance, triangle contact or a complete striking technique.

[hihat_motion.rs](../../crates/drum-engine/src/hihat_motion.rs) derives a single
absolute-time opening track. Literal open notes request full opening, half-open notes request 50% travel, closed and
pedal-close notes request closure. Explicit short-open controls retain their release,
open and close endpoints and chosen openness. A simultaneous closure takes priority.
Changes use smoothstep interpolation over at most 100 ms. An isolated pedal close
can prepare an opening within the preceding 160 ms, bounded after the previous
authoritative endpoint; its peak is `0.35 + 0.65 × velocity / 127`. These are procedural
motion defaults, not measured acoustic openness or recovery of a player's technique.

The shared opening drives the left foot pitch, rendered upper cymbal and impact
target. `surface.motion` determines whether and how far that actual surface moves;
the track does not grant movement to a fixed electronic pad or an unknown imported
mesh. `HIHAT_SURFACE_STATIC` reports a requested opening without that capability.
The contact's impact displacement is included once, and a fading marker follows
the same surface as it closes. Playback, shuffled seeking and prepared restoration
sample the same track; source note times never move.

## Articulation chooses a region, not a universal nearest edge

[contact.rs](../../crates/drum-engine/src/contact.rs) projects the seated shoulder
midpoint toward each playing plane. This player-facing direction chooses a sector
within the articulation's region. For a planar centre `c`, normal `n`, observer `o` and radius
`r`, let `u = normalize((o − c) − n × dot(o − c, n))`; the target is `c + α × r × u`.
The degenerate direction uses a fixed fallback. Kick and pedal contacts retain
their existing sole-contact anchors.

| Articulation | Engineering radial fraction `α` |
| --- | --- |
| Snare/tom `center` | 0 by default, up to 0.07 for quieter phrases as below |
| Ride `bell`, `inner`, `outer` | 0.12, 0.38, 0.64 |
| `edge`, `rimshotEdge`, `sideStick` | 0.86 |
| `crash`, `china`, `splash` | 0.88 |
| Other stick-played hi-hat articulations | 0.62 |

For measured planar heads, group centre and rimshot hits on each piece across hands with gaps ≤450 ms.
A run containing a rimshot stays centred. Otherwise mean MIDI velocity below 80 gives α = 0.07 on snare
or 0.035 on toms. From 80 to below 96, only snare shifts (0.035). Limit displacement to 12 mm.
These project heuristics add no random scatter and preserve source times, IDs, velocities and pieces.
Restoration accepts legacy anchors or bounded surface points. Profile preparation recomputes the region.

For a measured ride, aim at the player-facing slope by raising the nominal radius to at least 75% of the declared bell radius, capping this correction at 18% of the cymbal radius. For any radial profile declaring `bellRadius`, then move the target outward as needed for fixed felt, stick radius and posture clearance, capped at that scaled radius.
The mounting hardware stays fixed. An undersized bell still fails equipment checks. Other profiles keep their approximate nominal target.

The primary event owns the actual intended marker. For a [shoulder strike](performance-expression.md#stroke-articulation),
`hit.target` retains the tip routing anchor. The event records the upper lip and supporting normal.
Subtract 70 mm along the rendered shaft and 6 mm along the normalized projection of the
normal perpendicular to that shaft. The pedal displacement enters once. For this intended
contact only, a separating plane per tapered section can certify zero clearance at the lip.
The entire tool must pass, including the tip.

The procedural acoustic snare supplies optional `geometry.hoop` in reference metres. Its center lies 3 mm below the anchor along the head normal and its 7 mm tube meets the head radius. Fitting scales the entire torus. Imported bodies and electronic pads supply no hoop.
[Snare constraints](../../crates/drum-engine/src/snare_hoop.rs) keep the original head point and time for rimshots. Match head and hoop with the tip and taper for `rimshotEdge`, or the bead surface (`stickBead`) and shaft for `rimshot`. Keep the routed stroke if approach, release, reach, anatomy, tool or equipment checks fail.
For `sideStick`, a dedicated grip hinges at the primary `stickBead` event point and strikes the hoop with the shaft behind the grip. A fallback candidate can plant the tip through the inner fifth of each window and [hold it between strokes](performance-expression.md#stroke-articulation). At exact hits, `inspect_pose_at.snareHoopContact` reports the native `headMarker`, `headPoint`, its error (`tipErrorMeters`), whole-tool signed gap, closest points and distance from the tip. This model excludes mesh faceting and avatar retargeting.
`dualContact` requires head and hoop errors within 1 µm and rim contact at least 20 mm back. A side stick also requires the independent `butt` query from `gripFromTipMeters` through the end cap. Its gap and closest points are specific to that section. Its `status` reports `headMiss`, `hoopOverlap`, `buttClear`, `tooNearTip` or `contact` in that order.
With bead support and the shoulder over the head, `butt.beadGripLimitMeters` bounds grip distance from the tip. For lip height H in mm, the current profile gives a limit of `70 + H / sin(atan((6 − 4.65) / (70 − 14)))` mm. A negative H or non-increasing radius yields null. This estimate does not drive the pose or certify reach.

## Complete-tool approach and motion

[equipment_motion.rs](../../crates/drum-engine/src/equipment_motion.rs) checks arm
capsules, the measured/fallback hand volume, and the stick from its butt to its tip.
`assess_hand` keeps physical-tool and measured-body results separate: the whole
stick/equipment result is a hard candidate condition; arm/hand/equipment and
stick/body envelopes are advisory costs and warnings. A large sleeve cannot veto
an otherwise valid tool contact. The raw combined query is retained for inspection.
The executable [shared stick profile](../../shared/stick-profile.json) owns both
rendering and queries. The butt extends 105 mm behind the ordinary grip, plus any cross-stick slide to preserve total length. At 0, 8, 12, 14, 16, 20, 25 and 70 mm
back from the axial endpoint the radii are 0, 3, 4.42, 4.65, 4.36, about 3.706, 4 and 6 mm,
then 6 mm through the butt. This piecewise taper is an engineering approximation.
The rendered endpoint coincides with the ordinary tip marker. The bead marker is
the point nearest the head on the 14 mm section. Own hand/tool attachment is permitted;
other equipment is still an obstacle.

Only the terminal 20 mm can enter the explicitly intended approximate playing
surface. The target piece comes from the active stroke/hold branch, never from
spatial coincidence with an arbitrary nearby surface. Open hi-hat aliases resolve
only to a closed hi-hat at the same physical anchor and radius. The remaining shaft
continues to check that same body using the shared taper. Intended approaches use
the common playable frame (radial-local XZ or declared plane) within 96% of its
radius. A planar approach clips the body by its surface plane, avoiding empty rim
box corners. A declared radial profile instead uses the complete upper surface,
as described below. The intended surface permits tangent contact without a free-space margin;
other obstacles retain the complete stick and 2 mm safety margin.
The terminal exception remains explicit: it does not prove tangent contact of a
rounded tip, actual rim/bell clearance, or exact triangle contact along the shaft.
Unrelated bodies with an authored radial profile first test a conservative full-radius capsule against that curved surface. A bound below the required 2 mm is refined with the complete authored taper and no terminal exemption; the point tip does not become a 6 mm cap merely because it leaves the intended region. Flat heads retain their
full body boxes, including the rim; unknown bodies, hardware and pedal boxes also
retain their full envelopes. World surfaces are cached per equipment context.

[radial_clearance.rs](../../crates/drum-engine/src/radial_clearance.rs) queries a
tapered shaft against the authored cymbal profile in its rigid local frame. It
does not extend the tangent at one bell contact across the bow. For local height
`h(r)`, outer radius `R` and maximum profile slope magnitude `L`, each shaft
interval obtains this conservative clearance lower bound:

`max((min(y) − max(h(r))) / sqrt(1 + L²), min(r) − R, box-face bounds) − max(shaft radius)`.

Radial extrema are exact along the segment; maximum profile height includes all
knots in that radial range. Box-face bounds retain the measured body envelope.
The centre hole and space under the upper profile are deliberately filled, so
an underside approach cannot pass as a valid strike. Intervals subdivide only
within depth 16 and 256 visits to prove the caller’s required clearance: zero for intended tangent contact, 2 mm for unrelated obstacles. A loose nonnegative bound below that threshold still needs refinement; unresolved bounds never
become clearance. This may conservatively reject near-tangent paths. The query
does not infer curvature for planar imports, change arm/hand body-box checks,
or certify triangle, skin, clothing or continuous motion clearance.

Fitting and score assignment share one neutral-torso feasibility query. It checks
impact, 55 mm preparation and 110 mm recovery probes with the same bounded pitch
and elbow candidates, anatomical limits and complete-tool equipment query.
Measured body proxies rank candidates but do not veto reach. Distinct
playing regions are checked separately: snare centre/rim and ride bell/bow/edge
cannot inherit each other's reach result. A static witness does not certify the route between contacts.
Optional torso turns must preserve the actual selected impact pitch.
Source-pitch certification and source-preserving torso checks also
require an ordinary-core-clear witness. Joint tool routing must preserve that source certificate. After final coordination, only provisional unsupported source-pitch warnings whose actual target, reach, anatomy, palm, equipment, core and simultaneous-source pair checks all pass are retired; unrelated warnings remain. A hypothetical different pitch or turn cannot validate stored motion.

[motion_transfer.rs](../../crates/drum-engine/src/motion_transfer.rs) shapes travel before
scalar corrections. To limit rebound under an obstacle, measure vertical gaps from a plane 12 mm below its underside.
Use the smaller gap at the smoothstep chord's entry and exit as R and the gap above the higher contact as H. When R is positive, the soft compression ceiling is `min(R, max(H, 110 mm))`. A tight gap still limits the rebound. Moving the edge horizontally over the lower end of a sloping path leaves the rebound unchanged while R exceeds the height-based limit.
For a waypoint leg crossing a radial surface’s box, skip the empty corner if the segment stays outside the horizontal projection of a sphere enclosing all profile rings plus 8 mm. Whole-stick and hardware checks still apply. Different-height contacts may use two smoothstep legs through a body-face waypoint,
chosen for the complete interval, independent of playback phase. Candidates preserve
both contact points/times, add at most 0.20 m vertically, and obey the 12 m/s tip
speed budget. The coherent route has no additional framewise clipped radial
expansion near obstacle boundaries. Common arm/core and full-shaft checks remain authoritative; source contacts and obstacle checks are preserved. There is no additional departure-boundary route selector.
Raw underpass ceilings also bound scalar rate projection and prevent later repair
increases above the cap. Rotated boxes are supported. The intended physical surface
and already-overlapping raw points do not define an underpass; all physical queries
remain active. These are prepared track constraints, with no playback-time clamp.

Bounded lift and wrist-pitch candidates seek a clear approach. Lift is zero at
an actual impact, so a correction cannot move a source hit into the air or shift
its time. Both torso/elbow coordination and equipment inspection use these
absolute-time samples. Failed searches remain diagnostics; a least-bad trajectory
is not a collision-free result. Available motion depends on the measured body, target region and complete shaft approach; no rule raises every elbow.
The five coarse swivel states suppress the existing 28 finer states only if an
anatomical, complete-shaft witness is clear. Shared `HandEnvironment` supplies the intended piece and `tool_clearance >= MARGIN` to the bounded solver, so an obstructed arm-preserving candidate continues through its existing alternatives. A valid arm alone is insufficient
because the bounded wrist solver can change shaft heading with swivel. Nonnegative
fixed/comfort and physical-penalty lower bounds skip candidates that cannot improve
the winner; advisory body queries run only afterward. Exact ties retain their order. Joint routing memoizes one-hand witnesses/deficits/equipment clearance within one invocation using immutable input index, limb and exact effective target-Y/pitch float bits. The 65,536-entry limit clears the memo deterministically when full; pair clearance is recomputed with the current opposite hand. This changes neither candidate order, source times nor the 250,000-evaluation budget.

Impact pitch is scheduled before projecting the intervening samples onto the
2 rad/s correction limit. A nine-state bounded search first maximizes the number
of retained neutral posture/equipment witnesses. Unsupported ties minimize reach misses,
physical-tool deficit and anatomical deficit, in that order, before comfort/pitch cost.
If coarse scheduling leaves unsupported hits, only adjacent supported/unsupported pitch boundaries receive three bisections; at most 33 individually witnessed pitches per contact are retried. Already successful schedules keep the original nine choices. Repeated identical target/piece queries share both coarse and refined ranks.
An incompatible fill therefore does not discard valid anchors elsewhere in the
song. `CONTACT_PITCH_LIMIT` reports unsupported impact witnesses from their first
source time; it does not certify the retained trajectory as clear. If no reachable
pitch path exists, the previous diagnosed track is retained. Torso preservation
checks the same fixed-pitch anatomical/tool-equipment witnesses at correction
samples, reducing yaw where it would destroy an existing valid neutral candidate.
Measured-body overlap remains advisory in both paths. A candidate elbow still needs the later joint temporal planner; interpolation and
skin/clothing remain separately inspected.

The correction track retains its mandatory 30 Hz grid and exact hand impacts.
Up to three refinement passes inspect interval midpoints, adding failed samples
when the interval is at least 1/240 s long, within the same 16,000-sample total.
Lift stays in 0–0.20 m and pitch offsets in ±0.60 rad; adjacent corrections are
limited to 1.2 m/s and 2 rad/s before linear interpolation. These limits bound the
added correction, not the velocity of the complete musical stroke. Source impact
time wins over an almost-equal grid time. The [prepared Worker transfer](engine-contract.md#preparation-and-worker-boundary)
preserves mandatory times and bounded extra controls, so installation does not repeat search.

After torso planning and before elbow coordination,
[tool_pair_path.rs](../../crates/drum-engine/src/tool_pair_path.rs) jointly repairs
both tools through the existing pitch/lift track. It inspects each control and the
quarter, half and three-quarter points between controls. At a failure it tries
16 pitch/lift delta pairs per hand, for at most four passes and 250,000
changed-region sample evaluations. Minimal rate-limited envelopes retain the same
amplitude/rate limits, exact targets and zero lift at impacts; even roundoff-sized
changes cannot overwrite a locked impact lift. If the nearest interior control is locked
or lacks lift rate budget, its free bounding neighbour carries that lift; exact impacts and
intervals with both ends locked stay fixed. A candidate must improve the inspected result without turning a previously valid anatomical,
equipment or tool-pair sample into a failure. This introduces no new transfer field.
Each static state retains its actual hand and shaft witness; the later joint elbow
planner still owns continuous hand coordination. Identical scalar samples reuse
metrics only within one candidate selection, with fixed profiles, obstacles and
opposite-hand witnesses; evaluation counts and limits stay unchanged. Either search
can retain diagnostics; refined samples are not a continuous-path certificate.

## Explicit stick-to-stick count-in

[count_in.rs](../../crates/drum-engine/src/count_in.rs) uses retained events explicitly
interpreted as `CountIn`; it neither guesses from note number alone nor adds drum
`Hit` entries or synthesized audio. The left hand holds a crossed stick; the right
snaps 30° about its actual wrist, deriving tip and orientation from the same rigid
mount. Both complete butt-to-tip shafts meet at their midpoints, separated by their
actual radii and a 1 µm numerical reserve. A cubic rebound, short raised hold and accelerating downswing make contact with nonzero approach speed; this is kinematics, not force simulation.
Each source cue reserves the immediate ±0.22 s interval. Cues at most 1.2 s apart
share a held phrase when no real hand hit intervenes. Actual hand hits, including
unassigned hits, have priority; nonduplicate cues closer than 0.12 s are diagnosed.
The last rebound takes at most 0.11 s. Common settling uses spare time before either
hand's next preparation, the next cue phrase or the authored ending plus tail. Only each hand's first upcoming hit reserves home-to-target preparation;
later hits transfer from their preceding strike. If that preparation already overlaps the cue, the exit blends directly into the moving stroke and ends by its original hit, without an unnecessary home visit.
An unavailable pose or real-hit exclusion still retains the source with `COUNT_IN_GESTURE_UNAVAILABLE`.
Preparation tests bounded body-relative crossings and the existing 0.05 rad elbow
grid. One common swivel per hand must satisfy anatomical, ordinary torso-core and whole-tool checks at
all 40 pulse phases. The temporal graph retains these witnesses during the held
phrase; its neutral torso roots are reserved at both bracketing body knots, with
existing yaw-rate propagation. No post-graph elbow override or bone stretching is
used. Natural-grip cues reserve 15° toward palm-down within the declared policy.
Entry/exit blend actual wrist positions and tool quaternions together, then derive
the physical tip from the interpolated rigid mount; independently blending tip and
rotation would bow the wrist path. Source cue contacts remain exact. Entry, rebound
and settling boundaries enter the hand graph; restore validates held roots/swivels.
Underlying equipment corrections fade out at cue contact and return on exit. Pulse
witnesses do not certify entry/exit interpolation; inspection retains unresolved transition diagnostics.
Inter-stick checks use complete butt-to-tip profiles from the rendered taper,
without trimmed shafts or terminal exemptions. During the close cue the ordinary
2 mm pair margin may shrink to zero, never below. Intentional-contact inspection
requires full cue blend and an actual contact lever within 2 mm of the closed pulse.
Equipment retains its 2 mm margin without an intended surface exception;
measured garment/opposite-hand envelopes remain advisory; the ordinary torso core is checked separately.
Paired `stickShaft` records retain the common world contact point and source time.
Adapter measurements use rendered full-shaft midpoints and both actual axes;
missing/parallel markers are unavailable. Source cue start/contact/end remain on the
bounded timeline even when unavailable. Absolute-time replay and prepared restore
validate actual shaft contacts, never substituting tips or planned points.

## Inspection categories

`inspect_pose_at` retains `equipmentClearanceMeters`, the combined minimum across
arms, hands and tools. Its optional `toolEquipmentClearanceMeters` reports only the
complete physical sticks against equipment; `toolPairClearanceMeters` reports
complete stick pairs. Sampled review requires present, finite whole-tool checks
within the shared 1 µm packing tolerance; raw signed minima remain unchanged.
Missing optional fields are unmeasured, not a pass.
Advisory body overlap can coexist with a valid tool sample, and a clear body proxy
cannot hide a stick intersecting a tom or another stick.

`TOOL_EQUIPMENT_PATH_CLEARANCE` and `TOOL_PAIR_PATH_CLEARANCE` distinguish residual
physical-tool intersections from the retained combined `EQUIPMENT_PATH_CLEARANCE`
and advisory `BODY_PATH_CLEARANCE`. Bounded motion search may still report failures
after static calibration succeeds. The [engine contract](engine-contract.md) owns
inspection/review fields; none is a continuous triangle-level collision proof.

## Evidence and next constraints

[Articulation research](../../docs/research/articulation-and-tool-contact.md)
separates primary teaching sources from engineering choices. Source material is
linked and credited, not bundled or relicensed. Tests cover region distinctions,
blocked access, shaft contacts and count-in source/timing/restore invariants.
Actual body/skin and rendered-tool comparisons remain necessary across presets
and VRM proportions. Sampled proxy checks are not continuous swept-volume or
triangle-level collision certificates.
