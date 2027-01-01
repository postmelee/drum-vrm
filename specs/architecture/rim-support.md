# Two-hand catches at the pit edge

**English** · [한국어](rim-support.ko.md)

[Band Studio](band-stage.md) · [Architecture](README.md)

## Watch a catch

Use a local [prepared take](band-stage.md). Reuse the same motion bank
when rebuilding a studio that uses `--motion`. Keep the recording, models,
extracted poses, exported scenes and any captures private.

```sh
npm run band:studio -- take --audience
npm run audience:rim -- take
npm run --silent audience:rim:check -- take
npm run --silent audience:sleeves:check -- take --fps 240 --group
npm run band:render -- take --view rim --label Catches --motion-blur
```

Open `.local/band.noindex/take/Hands.html` in a WebGL 2 browser. An optional
second argument to `audience:rim` selects a different HTML path. A quiet
take can have no catches. The builder will then explain why no viewer is
available. A rebuild uses the current code and the numerical floor in the
studio. Rebuild both together after a change.

| Control | Action |
| --- | --- |
| **1**, **2**, **3** | Inspect the palms, the pair from the side, or the chain of people behind them. |
| **Space**, **←**, **→** | Play or pause, step by 1/60 s on the recording clock. |
| **Shift + ←/→** | Select the previous or next encounter in time order. |
| Drag, wheel, reset | Orbit, zoom, restore the planned view. |
| **Touch**, **Compression**, **Release** | Pause at first load, deepest arm compression or last load. |
| Purple delay buttons | Show the chain at the first visible reaction at each depth, timed from first touch. |
| **Nearby**, **Original colors** | Show nearby people in translucent clothing or restore garment colors. |
| **GLB** | Save just this group at original speed with the current shirt colors. |

The [viewer](../../scripts/audience/rim-controls.mjs) opens on a deep chain
with few branches and high impulse. Append `#t=20&view=relay&lang=en` to
choose the event nearest recording second 20 in English. View values are
`palms`, `side` and `relay`. Add `&at=20.4&nearby=1` to pause at 20.4 s
within the selected event and show neighbours. Without `t`, `at` also
selects the closest event. The preview loops back to the approach.
The [side camera](../../scripts/audience/side-frame.mjs) samples both rigs
at 30 Hz and allows for the depth of the nearer hand. It begins to widen
before an arm extends, holds the clearance through the reach and follows
the aspect ratio when resized. An orbit or manual zoom may change the framing.

The studio's **Follow catches** lens uses [sightlines](../../src/band/crowd/rim-camera.ts)
to select unobstructed back and shoulder views at least 5 s apart. The
automatic edit can reuse a wide, pair, room, floor or rail shot with at
least 0.5 s before the catch and 0.69 s after release. It keeps existing
cut times, protects vocal and instrument close-ups, and spaces these
inserts by at least 32 s.

## Follow a listener

Run `npm run audience:focus -- take` and open
`.local/band.noindex/take/Focus.html`. An optional second argument selects the
HTML path. Works with any prepared audience, including a floor with no
catches or captured moves. The offline page needs WebGL 2 and gzip
decompression. It uses the numerical crowd and omits audio and performers.

Select a person by number or pick their visible clothing in the scene.
Changing people keeps the recording time. The [moment list](../../src/band/crowd/moments.ts)
combines assigned central solos, visitors, surrounding gestures, catches,
rebounds, rear supports and balance steps. Each catch number matches the
one in the catch viewer. Choosing a moment while paused seeks to the
middle of a phrase, the last load of a hand or the time of a step. When
playing, it loops with the surrounding movement. **Full performance**
restores the recording range. The mint bar shows the assigned interval.
Limited space can reduce the amplitude or prevent visible movement.

Drag to orbit, zoom with the wheel or pinch, or use **Upper body** to
follow the chest. Use **Space** and **←/→** for playback and 1/60 s steps.
The displayed elbow angles are the changes of direction from upper arm
to forearm in degrees. Straight is 0°. **Faded** keeps the subject visible
through nearby people. Choose **Solid** to check occlusion. **Bones** shows
the evaluated skeleton. Switch **Arm fit** off to compare the same paths
and planned palm seats without approach, withdrawal, shoulder-turn,
free-gesture and idle arm corrections. It keeps each neighbour’s guard
stance and removes the fitted bends and relative offsets. This control is disabled without
fitted curves. The comparison uses the same version of the planner.

**Compare** shows the same recording instant before and after the fit.
The first pane is uncorrected. Both panes share the camera and zoom.
On a portrait canvas the uncorrected pose appears above the fitted one.
Read the left and right elbow angles in each pane or select a neighbour
in either. Closing the comparison restores the previous **Arm fit**
setting. Append `&compare=1&upper=1&bones=1` to the fragment to start
with the two upper bodies and their skeletons in view.

A fragment such as `#p=2&t=15.3&lang=en` selects the second listener
at 15.3 s. If several review windows overlap, the closest active interval
wins, then the closest anchor time. With no matching interval the viewer
follows the person over the full take.

## Motion and contact

1. At each 36 Hz [floor step](../../src/band/crowd/flow.ts) the
   [pressure solver](../../src/band/crowd/rim-pressure.ts) looks for an
   outward-moving visitor and a free spectator facing the approach. The
   opening must be at least 0.55. The normal closing speed must be
   1.05–3.25 m/s, with up to 1.31 m/s sideways drift. Reject blocked
   returns, planted turns, occupied hands and glancing passes. Retain
   contact intervals of at least 165 ms. Ordinary shoulder contacts and
   the [single-arm gesture](../../scripts/audience/pushes.mjs) still apply
   elsewhere.
2. A one-sided spring and damper brake the approach. A timed extension
   adds a shove through the knees and arms. Apply equal and opposite
   impulses to the bodies, limiting tangential impulse to 29% of the
   normal impulse. Never pull the visitor after separation. The next
   inward stride remains subject to the floor solver and other people.
3. Trace compression through actual [body contacts](../../src/band/crowd/contact.ts).
   Each person has one incoming link per encounter. Branches share a
   budget. A neighbour can pass along at most 86% of the assigned load.
   Record links of at least 3.2 N·s through three further contacts. Keep
   the physical hit time separate from the visible response, which occurs
   no earlier than the hit and at least 51–86 ms after the parent response,
   according to the person's timing. This trace never applies an impulse
   twice. [Balance recovery](../../src/band/crowd/recovery.ts) uses the
   delayed direction and load for torso recoil and the next support step.
4. Fit both palms against the [actual upper-back triangles](../../scripts/audience/back-contact.mjs),
   including the hood and raised print. The target is a wrist transform
   in the recipient's upper-chest space. [Paired motion](../../src/band/crowd/rim-motion.ts)
   samples that person's body at the same instant without recursively
   requesting their hand targets. [Arm IK](../../scripts/audience/rig.mjs)
   uses the original upper-arm and forearm lengths. Three extra joints per
   hand open the fingers and thumb before the loaded phase.
5. [Fit a stance](../../scripts/audience/front-support.mjs) for the whole
   hold with an 84.5° wrist limit. If either target stays out of reach,
   keep the balance response without a paired hand cue.
   [Rear supporters](../../scripts/audience/rear-support.mjs) use one
   available hand when the load is at least 13 N·s and posture and reach
   permit. Others absorb the contact with their bodies. A second
   [clearance pass](../../scripts/audience/rim-clearance.mjs) tests free
   elbows, forearms and knuckles against neighbouring body and locked-arm
   volumes at 24 Hz. It chooses a single fold for a sweep and checks the
   changed shoulders again. Corrections remain sparse and seekable.
6. Check each reaching arm against bystanders at 24 Hz during the hold
   and 0.33 s to either side. Choose the lift, rotation and inward motion
   of the approaching and withdrawing arm separately. During contact the
   initial pass can swivel the elbow by up to 28° around the shoulder-to-wrist axis without
   changing the palm's position or orientation. A new swivel must retain
   a forearm-to-hand direction dot product of at least 0.12 throughout
   the hold, sampled at intervals up to 1/120 s and at peak compression.
   A free-arm correction fades out as the palm takes the load.

## Making room to withdraw

The [offline planner](../../scripts/audience/withdrawals.mjs) searches the
space around each two-hand catch and each later, single-hand support.
It also checks the unused arm. The floor paths, foot plants, load times
and pressure links stay fixed. The result travels in `withdrawals`,
indexed by listener. Older takes without these rows keep the original reach.

- [Garment envelopes](../../scripts/audience/cloth-envelope.mjs) group
  triangles from the actual outfit by connected component, bind height and
  distance along the arm. Pose the vertices with their skin weights and
  scale them with the listener. A separating projection proves a gap.
  A negative estimate is a search cost. It can overstate penetration,
  particularly at the armhole or between the fingers.
- Test a whole sweep at 30 Hz, refine at 60 Hz and sample loading through
  peak compression. A [first pass](../../scripts/audience/sleeve-fit.mjs)
  varies the elbow pole around the wrist (−49° to +46°), the shoulder
  and the free arm. Try other upper-back tangents on the same shirt.
  A terminal supporter with a clear choice of hands can switch sides.
  Check the reach, wrist angle and dressed palm again. When changing the
  contact patch, track the original pair of surface points on the new
  patch at 60 Hz and at peak compression. Reject a separation above
  0.85 mm. A bystander can begin folding earlier or hold a fold longer.
- In a narrow gap, [move both elbows](../../scripts/audience/sleeve-return.mjs)
  with the shoulder line. [Refine](../../scripts/audience/sleeve-detail.mjs)
  the short sleeve after the cuff clears. If a fixed pose cannot follow
  the opening, [fit a cubic B-spline](../../scripts/audience/sleeve-arc.mjs)
  at 150 ms knot spacing. Measure how the posed gaps respond to small
  changes in arm and torso angles and the wrist path. Project bounded
  changes onto the local separation planes and evaluate the new poses.
  Preserve the sleeve clearance while opening a second gap to nearby
  people. This catches a newly crowded path after moving a palm.
  Recheck the first arm if both needed a curve.
- If a sleeve is still pinched, [split the curve](../../scripts/audience/sleeve-lane.mjs)
  to 75 ms spacing without changing its shape. Add half-frame samples
  through 0.65 s. Test a small extension of the blocking elbow's existing
  fold only for a bystander with a free arm. Include the entire blend in
  and out, checking the bystander's arm against their body and neighbours
  at 60 Hz with a 1.5 mm margin. Refit the first person's arm against
  this proposal and keep the bystander change only when the remaining
  cost is below 30% of the earlier cost. The fit can still leave contacts.
  Use the independent check below.
- When the wrist still has no way through, try [lifting the blocking
  forearm](../../scripts/audience/sleeve-lift.mjs). Only a bystander with
  a free arm can do this. Sample the lift and return at 120 Hz. During
  the other person's reach and recovery the lifted arm needs 1.5 mm of
  estimated clearance. During the transitions reject new overlaps and
  any increase in the accumulated proximity cost for each person.
- When both sleeves need the same gap, [fit their curves together](../../scripts/audience/sleeve-passage.mjs).
  Sample both listeners on the recording clock at 120 Hz. Include the
  actual touch, load and release times in the search interval. The second
  arm can be a supporter's spare arm or a neighbour's folding arm.
  Use the gain of the playing gesture. Protect a planted hand and
  recheck a loaded palm and its reach after a trial.
  [Project](../../scripts/audience/sleeve-project.mjs) the remaining gaps
  onto both sets of controls. Aim for 2 mm in the passage and preserve
  up to 1 mm of existing space around the other arm. Start with at least
  21 controls and refine to at least 45 for a tight fit. The two arms
  can start and finish at different times.
- [Prepare the reach](../../scripts/audience/sleeve-entry.mjs) against the
  planned returns. Begin blending the ready stance 0.85 s before touch.
  Fit the elbow and shoulder against moving neighbours over the final
  0.55 s. Release the stance as the wrist approaches its fixed seat.
  When an earlier catch is still in progress, let the next elbow take
  a detour during the initial 0.30 s. The extra motion has zero offset
  and velocity at both ends. A planted hand keeps its support.
  If a high guard cannot clear a neighbour, try another starting height
  even when no initial curve survived. Refine a shared approach at 300 Hz.
  Follow a neighbour's fold for 0.41 s past the new touch or an adjoining
  supporter's return for 0.24 s when their return is the second curve.
  Recheck a persistent pinch at 480 Hz. A nearby free arm can give up
  to 6° per channel relative to the ongoing beat. Use nine controls over
  0.654 s. Leave grips, pushes, face guards and solos alone. Check this
  neighbour's shirt and other people before keeping the motion.
- [Playback](../../src/band/crowd/withdrawal.ts) lets the wrist follow the
  departing back briefly. It limits the continuation to 41 ms of the
  partner's movement. Lower the wrist on a curved path as the elbow closes.
  Start the torso turn at least 37 ms after the last contact on this person.
  In a crowded return, try the next swing with both elbows folded and a
  second shoulder turn. The local return fades by 1.35 s after release.
  When the elbow alone is blocked, a fine pass on just this listener can
  append lateral and forward pelvic travel to one arm's 14 channels.
  Limit each new control to 28 mm sideways and 27 mm fore and aft in rig
  space. Ease in over 137 ms after the turn becomes available. Ease out
  over the final 270 ms of an 880 ms window. Keep both foot targets and
  the crowd path fixed. A 14-channel curve supplies no pelvic movement.
- [Fit the adjoining gestures](../../scripts/audience/sleeve-swing.mjs)
  across the whole group, including each free arm. Join the loaded motion
  0.36 s before touch and 0.72 s after release. Fit cubic splines to the
  arm and clavicle at 16, 34, 76 and 168 Hz, reversing the order on
  alternate passes. If one elbow remains blocked, try a turn of the chest
  and head with both arms, outside other loads and featured phrases.
  When two people need the same space, let the constrained elbow go first,
  refit the other arms in that chain and roll back an unsuccessful trial.
  Include low bent-elbow paths. Prefer a return near the recorded arm
  as it approaches the beat. If a large impulse meets a high arm, try
  a shorter reach with a torso turn and test both sleeves together.
- [Rejoin the beat](../../scripts/audience/sleeve-fade.mjs) with a blend
  lasting up to 0.428 s on the way in and 0.432 s on the way out.
  Shorten the blend near another catch, keeping at least 0.36 s.
  Test the withdrawing arm with the next anticipation already blended
  over it when the two strokes overlap. A raised forearm first folds
  to clear a face. Compare with the original dance, keeping the full
  separation target for active catches. Aim for a scale-adjusted
  wrist-to-head distance of 0.186 m both in the adjoining gesture and
  throughout the blend. These are planning targets.
  The ordinary dance can still include overlaps.
- After fitting both blends, check the first free stroke on a 120 Hz
  grid aligned to the recording. The group window extends through
  1.792 s after the last release or response. A narrow exit can use a
  relative correction after the two strokes are combined. Fit a second
  receiver on the same clock or let an unoccupied arm yield by up to
  6° per channel. A correction can overlap the outer 85 ms of an
  existing fold's easing. Recheck a previously adjusted participant
  at 480 Hz against their own sleeves and other neighbours. The last
  ease into ordinary dance can extend beyond the group window.
- One row can still be taking the load as another releases. Compare
  the moving sleeves across groups at 240 Hz over each blend. First
  refit the obstructed arm at 240 Hz. If it already has a return curve,
  steer its four controls around the active arm and head while preserving
  clearance to other surfaces. If the crossing persists, try
  preparing earlier or staying folded longer, allowing 40 ms past
  the other group's edge and up to 1.65 s of extra time. Keep the
  catch, release and propagation times. Preserve other holds, pushes,
  solo intervals and existing torso turns. Refit both arms and check
  wrist clearance at 120 Hz before accepting the change. This extra
  preparation or recovery can extend beyond the exported group clip.
  [Runtime curves](../../src/band/crowd/swing.ts) use absolute recording
  time. Seeking requires no simulation history.

## Free arms and portable layers

The [gesture planner](../../scripts/audience/gesture-room.mjs) measures
the shirt and sleeve on the rig. For visitors and other dancers, include
200 ms before and after the assigned phrase. Try elbow positions around the
shoulder-to-wrist line, a change of shoulder angle and a tighter fold.
Score the joint travel and estimated clearance along the whole gesture.
Check the resulting path against the posed clothing before keeping it.
Use separate arcs for the two sides, with control points at 20 Hz,
angles in tenths of a degree and up to 180 ms of easing at each end.
For arcs shorter than 360 ms, the two ramps meet at full weight
with zero slope halfway through the available time. The
[player](../../src/band/crowd/gesture-room.ts) evaluates them at absolute
recording time. The corrections leave planted feet and root travel intact.

Protect the whole catch interval with 460 ms on each side and include
longer arm preparations and recoveries. At floor samples, reserve the
same interval for anyone approaching within 2.15 m of a participant.
Also leave room for solos, balance responses, face guards, pushes and
folds that give a neighbour space. Where two face guards overlap, blend
their weights near the crossover. Do the same when raising an arm during
a jump. A full guard keeps its weight. Free dance can still include
contact with a shirt or another person.

Between phrases, the same [sleeve and wrist model](../../scripts/audience/arm-space.mjs)
works on either arm at 8 Hz, including when no motion bank is loaded.
It tests a small outward adjustment with compensating elbow flexion and
upper arm rotation. The angle limit varies from 10° to 13° with handedness,
energy and elbow bend. Compare both the original and proposed postures
of both people within 1.35 m. Start with 16 mm of extra clearance,
allow at least 130 mm beside a timed action and increase the margin up
to 170 mm when the head, hip or arm is moving quickly. A blocked arm
loses the current control and two controls on each side. Drop isolated
controls. Save the remaining triples in tenths of a degree and blend
them with a cubic B-spline. Allow the full two-knot support and 5 ms
of clearance before a protected interval. These margins are planning
estimates. They do not set a measured minimum distance between meshes.

If the sleeve still presses into the ribs, a second 8 Hz fit can move
the clavicle forward. Estimate the path of the inner hem around an
elliptical chest section. Stop when the sleeve clears. Use the original
wrist path to guide elbow flexion and rotation about the upper arm.
Recompute a shorter reach if needed. Reject a candidate that moves the
elbow over 138 mm or the wrist over 142 mm in unscaled rig space, costs
more joint motion than the estimated gain, or worsens an already close
cuff by over 5 mm.

Check both directions of an approach. For another dancer within
0.89 m, test their arms against the moving upper arm with an 8 mm
allowance. The forward test keeps 16 mm, or 27 mm beside a reserved
action, and grows to 170 mm with speed. If only the proposed motion
is blocked, try four paths that vary shoulder lift, opening, clavicle
rotation and wrist position, then try 66.5% of the original adjustment.
When the hand is near a thigh, retain only the shorter option. For
the other slow reaches (up to 0.37 m of sampled travel in a knot),
a padded approach can be cleared by measuring the posed sleeve against
the neighbour's clothing. Check the forearm and fingers separately from
the upper sleeve before accepting a detour. Keep two knots
free on each side of an existing close pass and one beside a nearby
approach. Taper all five channels together where the rotation grows by
more than 29° from the quieter adjacent control in the same direction.
Store pitch, lateral angle, elbow flexion, upper arm turn and clavicle
yaw separately in `idleReach`. Use the same cubic interpolation and protected intervals
as the first fit. The player still accepts takes without this track.
Both the concert and the looping club export use these passes. During
the final 1.08 s of the club loop, blend the clavicles with the other
posture channels into the matching lead-in. A missing side is neutral.

[Individual loops](../../scripts/audience/solo-sleeves.mjs) use their
own outfit. Test the input pose at the sampling rate of the movement.
Check skinned playback after quaternion interpolation at the exported
keys, their midpoints and an independent 480 Hz grid. Spread the
correction along a periodic cubic B-spline with knots approximately
58 ms apart. Open the arm by up to 18°. If the forearm or hand still catches
a trouser leg, allow up to 18° of additional elbow flexion, stopping at
145°. If the upper sleeve still meets the chest, protract the clavicle
by up to 16° to bring the elbow forward. Preserve the arm
supporting the body on the floor and ease the adjustment over 84 ms
beyond its neighbouring sample. A failed fit stops the export.

For `upperOnly` clips the [exporter](../../scripts/audience/live.mjs)
writes `Layers/<name>.glb` instead of a full-body solo. The 19 local
rotation tracks start at the spine. The preview uses a stationary stance.
The rig stores `coverage`, `recordedSeconds` and `returnSeconds`. The
0.36 s return follows the observed interval. The show uses the original
gesture on each person's own steps.

On the same rig, remove the layer's track names from the base action
and play the remaining hip and leg tracks alongside the layer. Track
names must match. Retain a full-body action for a planted hand. A new
combination needs its own checks for garment and limb clearance.

### Combine a step and an upper-body movement

Replace the example path and names with entries from your own bank. Repeat
`--mix` to export multiple combinations in one run.

```sh
npm run audience:live -- --motion .local/Motion.json --mix TwoStep+TuckBack --mix TwoStep+BraceDrop
npm run audience:live:check -- --motion .local/Motion.json --mix TwoStep+TuckBack --mix TwoStep+BraceDrop
```

In this mode the exporter writes only `Pairs/<step>-<upper>.glb` and
`Pairs.html` inside the output folder. The [combiner](../../scripts/audience/motion-bank.mjs)
takes a full-body step without a planted hand and an `upperOnly` movement.
It preserves the hip and leg timing. Starting at one step cycle, it finds
the first whole number of cycles that fits a whole number of upper-body
repetitions at a playback rate within 15% of the original. The rig's
`pair` metadata records both names and counts (`steps`, `gestures`).
Sleeves are fitted again on the combined pose. The check reads the GLB
back and tests the fitted arms at 240 Hz and the feet at about 480 Hz.

Open `Pairs.html` offline. Pause, choose a step or upper-body movement,
and compare at the same phase of the unchanged part. The view keeps
the camera and joint overlay. When neither movement is shared the new
pair starts at its first frame. Only the requested pairs are listed.
Use **GLB** to save the selected combination. A link ending in
`#TwoStep-TuckBack` opens that pair if it is present.

## Exchange and measurement

[Catch clips](../../scripts/audience/rim-clip.mjs) contain one silent
`Catch` action. Play once. For a continuous 40 s loop use `Club.glb`.
Each participant has 28 joints, 26 rotation tracks and one pelvis position
track. The first pair faces toward the pit, with the pressure axis along
+X and the floor at Y = 0 metres. The clip includes up to 0.85 s before
touch and 1.792 s after the last release or response, bounded by the take.
Scene extras include `recordingStart` in recording seconds. `contact`,
`compression`, `release` and the times in `relays` are clip-relative seconds.
`from` and `to` identify the prefixed rigs. A support with an open palm
adds `palm`, `touch` and `release`. Playback speed and camera choices never
change the saved poses. The [track baker](../../scripts/audience/body-tracks.mjs)
keeps dense keys for the participants on each side of a palm contact
throughout the group interval. The group loop also retains the keys
of an adjacent raised arm through both transitions.

The [audit](../../scripts/audience/rim-audit.mjs) samples at 120 Hz and
adds exact boundary and compression times. [Skin checks](../../scripts/audience/palm-audit.mjs)
evaluate deformed triangles independently of the IK targets. Limits include
1 mm palm-pad gap, 1 mm penetration, 0.1 mm wrist target error and 85°
wrist bend. At first load, fix a point on the palm and a point on the
shirt using their triangle indices and barycentric weights. The same two
points must stay within 1 mm of each other even when another face becomes
closer. The club GLB check uses this test at 480 Hz. The report includes
delayed transfers, the inward response and
free-arm proximity. The last measure counts possible overlaps above 9 mm
in simplified volumes. A camera can still be obstructed and loose clothing,
arms and shoes can intersect. The dynamics describe stage animation only.

The [sleeve audit](../../scripts/audience/sleeve-audit.mjs) uses deformed
triangles independently of the planner. Run at 60 Hz through 0.6 s after
release by default. Choose 60, 120 or 240 with `--fps` and a one-based
encounter number with `--event`. Use `--group` for the complete group
interval above. This covers every supporter from before the first catch
through the last recovery. For individual holds, omit `--group` and use
`--before` for 0 to 0.85 s before touch (default 0) and `--after` for
more than zero and up to 1.792 s after release. Include touch, compression,
release and both ends of the window. Count crossings against other people for both arms. Against the wearer's body,
head and opposite arm, interpolate the bind coordinate at the crossing.
Count the moving arm from 0.356 m off the centreline. This includes the
entire 22 mm hem of a short sleeve, the elbow and all more distal parts
while excluding the sewn shoulder area. Expand the tested region by
[one micrometre](../../scripts/audience/sleeve-limits.mjs) towards
the shoulder in both fitting and measurement so rounding the mesh to
Float32 cannot drop an edge ring.
Allow only the assigned hand on its partner's upper back, up to 1 mm deep
through 30 ms after release. With approach samples enabled, allow the same surface pair
to meet up to 1/240 s before the scheduled load. Report the number of
early contacts, maximum lead and depth separately. A counted crossing
sets a failing exit code.
The sample grid can miss between-frame contacts, complete containment and
coplanar faces. The test does not measure cloth tension or resolve all
contacts elsewhere on the floor.

The [loop check](../../scripts/audience/live-check.mjs) repeats the crossing
test at 120 Hz over each group interval on the reimported 40 s loop.
It checks the skin topology and joint order against
the original costume, then evaluates actual interpolated GLB vertex
positions. This also tests interpolation and animation key reduction.
For individual movements, layers and combinations, check the decoded
surface at every key, between successive keys and at 480 Hz.

See [withdrawal checks](../../docs/verification/arm-recovery.md),
[local evidence](../../docs/verification/rim-support.md) and the
[earlier crowd references](../../docs/research/club-floor.md).
