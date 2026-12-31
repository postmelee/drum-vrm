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
`palms`, `side` and `relay`. A repeated preview jumps back to the approach.
The studio's **Follow catches** lens uses [sightlines](../../src/band/crowd/rim-camera.ts)
to select unobstructed back and shoulder views at least 5 s apart. The
automatic edit can reuse a wide, pair, room, floor or rail shot with at
least 0.5 s before the catch and 0.69 s after release. It keeps existing
cut times, protects vocal and instrument close-ups, and spaces these
inserts by at least 32 s.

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
   elbow may swivel by up to 28° around the shoulder-to-wrist axis without
   changing the palm's position or orientation. A new swivel must retain
   a forearm-to-hand direction dot product of at least 0.12 throughout
   the hold, sampled at intervals up to 1/120 s and at peak compression.
   A free-arm correction fades out as the palm takes the load.

## Exchange and measurement

[Catch clips](../../scripts/audience/rim-clip.mjs) contain one silent
`Catch` action. Play once. For a continuous 40 s loop use `Club.glb`.
Each participant has 28 joints, 26 rotation tracks and one pelvis position
track. The first pair faces toward the pit, with the pressure axis along
+X and the floor at Y = 0 metres. The clip includes up to 0.74 s before
touch and 0.9 s after release or the last response, bounded by the take.
Scene extras include `recordingStart` in recording seconds. `contact`,
`compression`, `release` and the times in `relays` are clip-relative seconds.
`from` and `to` identify the prefixed rigs. A support with an open palm
adds `palm`, `touch` and `release`. Playback speed and camera choices never
change the saved poses. The [track baker](../../scripts/audience/body-tracks.mjs)
retains dense keys through each hand hold on both rigs.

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

See [local evidence](../../docs/verification/rim-support.md) and the
[earlier crowd references](../../docs/research/club-floor.md).
