# Local band performance

**English** · [한국어](band-stage.ko.md)

[Quick start](../../README.md#band-studio-on-your-computer) · [Architecture](README.md)

Band Studio is an offline entry point for a recorded ensemble. The public
drum app keeps its own import, project and export contracts. The two reuse
the Rust MIDI reader, shared humanoid drummer, calibrated kit, stage clock
dispatcher, camera focus pass and browser encoders.
The [drum adapter](../../src/band/drummer.ts) loads the prepared performance,
fits the kit and drummer, and returns a track for the band clock. The two
studios have separate entry points, controls and builds. A validated
[drum part or saved project](drum-part.md) can replace that one track.
The inline worker and the private builder share the document reader.
The original score keeps its recording map and camera cut IDs.

## Inputs and ownership

| Input | Expectation |
| --- | --- |
| `--tab` | Local Guitar Pro score, up to 10 MiB. At most 2,048 source bars and 64 tracks. |
| `--midi` | Optional metrical SMF, up to 10 MiB, matching the track order, attack ticks and pitches of this arrangement. |
| `--audio` | Local MP3 or WAV, up to 160 MiB, 12–420 s. Use mono or stereo for browser export. |
| `--name` | Take directory under `.local/band.noindex/`. The default is `take`. Use 1–64 ASCII letters, digits, underscores or hyphens. |
| `--mapping` | Optional drum mapping override. Select `gm`, `logicDkdGm` or `songsterrDownloader` if automatic selection fails. |
| `--drummer` | Optional path to a local VRM. The default is the bundled Jungle Pocket in shared mode. |
| `--models` | Comma-separated model basenames under `public/characters`, without extensions. Slots 1–3 follow TAB track order. Slot 4 is used only for a separate singer. |
| `--player-vrm N=file.vrm` | Repeat once per local override. Each slot must exist. Local files take precedence over `--models`. Use slot 4 only with a separate singer. |
| `--vocalist` | At preparation, `auto` (default) assigns vocals to the first guitar, or to a separate singer if there is no guitar. `solo` requests the separate singer. A one-based string part number (`1`, `2` or `3`) requires that part and a vocal line. |

Each VRM is limited to 50 MiB. Standing players need normalized arm, leg and finger chains including thumb metacarpals.
Preparation matches bundled notices by digest and reads private model credits. Check [model terms](../../docs/models.md).
Choose a new take name to retain earlier work. The offline page embeds the recording, score data, engine and relevant assets.
Identical models share bytes within that page. Each role has its own skeleton, expressions and instrument fit.
Keep takes, pages and films private. The site builds independently.

## Instruments

Band Studio resolves the [catalogue](../../src/band/gear/catalog.ts) in string
part order. Each choice changes the stage geometry, arm fit, strap pins and
lead exit. Playback and video always use the supplied recording. In
**Stage & gear**, applying a model change reloads the page paused at the same time
and restores the selected view and edited cuts. A cut file contains only
camera choices. Changing models in the browser updates the URL and leaves
the file on disk unchanged.

**Stage order** lists the string players from audience left to right. The
[order](../../src/band/stage-order.ts) uses each one-based TAB part number
once. With three players, keep a singing player at the mic between the other
two. Put bass to the left when the two outer players are a guitarist and a
bassist. With a singing duo, the other player stays on the right. Without a
shared singer the default follows TAB order and every permutation is available.
Hide the choice when only one arrangement is possible.

For guitar 1 singing, guitar 2 and bass in that TAB order, `--stage-order 3,1,2`
is the default and `--stage-order 2,1,3` reverses the sides. The studio builder
embeds the resolved order. Audit and render inherit it, accept the same override
or `auto`, and report `roster.stageOrder`. Invalid orders fail before staging.
A change to order alone moves the players and their amplifiers, recalculates
the affected cable paths in place and saves `stage-order` in the URL. The
paused time, view and edits survive. Part cameras follow the original parts
and pair shots frame neighbours. The TAB, cast and cuts retain their indices.

Run `npm run --silent band:studio -- --list-instruments` without a take to
print the shared catalog and defaults as JSON. On a prepared take,
`npm run band:studio -- take --kit pearl --instruments jazzmaster,tl62b,4001`
sets the opening lineup for two guitars followed by bass. The builder checks
compatibility before writing the offline HTML. It embeds the resolved IDs
and leaves the prepared score and audio unchanged. The browser, audit and
renderer inherit these IDs. An explicit `kit` or `instruments` URL parameter
or matching CLI option replaces only that field. Rebuild without either
option for automatic selection. Supply `--audience` on each build that needs a crowd.
Audit and render reports include the chosen models and audience state.
The render report also records the camera mode and one-based player number.

| ID | Model | Scale | Strings × frets | Default board |
| --- | --- | --- | --- | --- |
| `tl62b` | Fender Japan TL62B-75TX | 648 mm | 6 × 21 | Uncoated rosewood |
| `jazzmaster` | Fender Jazzmaster | 648 mm | 6 × 21 | Uncoated rosewood |
| `4001` | Rickenbacker 4001 | 845 mm | 4 × 20 | Finished rosewood |

The builder, renderer and audit accept `--instruments` with one comma-separated ID per
part. `auto` alternates the two guitars in the order above and uses the 4001
for bass. This is the default. A mismatch in instrument family, string count
or highest fret including the capo selects `original` in auto mode.
Explicit incompatible choices fail. The original model fits up to 36 frets.
The 4001 keeps its pick on the bridge side of the pickup cover, maintaining
the string taper and stroke timing.

`--kit` selects a row below or `original` for the library shells and finishes.
The default is `ludwig`. The [reference notes](../../docs/research/kit-models.md)
explain the visual choices. Each cymbal finish is a studio pairing.
All six sets share the calibrated five-piece layout, playing surfaces,
pedal mechanisms, stand geometry and cymbal profiles. Changing the shells
preserves the prepared drum plan and its diagnostic warnings.

| ID | Shell family | Finish | Cymbal reference |
| --- | --- | --- | --- |
| `ludwig` | Ludwig Classic Maple | Black Oyster Pearl | Zildjian A |
| `gretsch` | Gretsch USA Custom | Satin Burnt Orange | Zildjian K |
| `tama` | TAMA Starclassic Walnut/Birch | Lacquer Ocean Blue Ripple | Meinl Classics Custom Dark |
| `yamaha` | Yamaha Recording Custom | Solid Black | Paiste 2002 |
| `dw` | DW Collector’s Series | Broken Glass | Sabian HHX Complex |
| `pearl` | Pearl Crystal Beat | Tangerine Glass | Meinl Byzance Dual |

```sh
npm run band:render -- take --instruments tl62b,jazzmaster,4001 --kit gretsch --label Custom
npm run band:instruments
```

The second command builds `.local/band.noindex/Instruments.html` with the
same geometry, materials, embedded kit and WASM, independent of a take.
Open in Chrome, drag to orbit, scroll to zoom or use the named views.
Switching drum models retains the selected view. Use **Snare**, **Wires**,
**Cymbal** and **Pedal** to compare the details. The acrylic and clear film
use alpha blending or masking, so visibility through overlapping surfaces
can vary by viewer. The guitar selector compares rosewood with a custom gloss maple board.
This option applies to the viewer and its static GLB export. The stage
uses the listed boards. GLB files use metres and exclude the light rig,
performers, moving leads, animation and sound. Surface highlights depend
on the viewing environment and support for glTF materials. Outlines,
transfers and material values are visual estimates. Across the board,
surface normals approximate the radius while all strings retain the
[shared contact geometry](../../docs/research/band-gear.md).

## Score and timing

1. The [score adapter](../../src/band/score.ts) uses the locked alphaTab
   importer and playback lookup to expand repeats, endings and pickups.
   With no SMF, it supplies a multitrack MIDI file to the Rust reader.
   With a supplied SMF, every score track must match the sorted multiset
   of attack ticks and pitches at the SMF division. Drums can match either
   exported GM or consistently written percussion values. A disagreement
   stops preparation. Velocity and duration are outside this equality check.
2. Rust owns SMF interpretation, tempo and drum planning. GP owns string,
   fret, capo, stroke marks and articulations. A [separate Rust crate](../../crates/fret-engine/src/lib.rs)
   plans each player independently through `plan_frets` in the same WASM
   binary. A round-trip check rejects changed contacts and timings.
3. Use a percussion staff plus one to three picked guitar or bass parts.
   GM programs and track names classify parts. A vocal line is optional.
   Use one staff per string player, at most eight strings and 16,384
   simultaneous-note groups per part. Capo plus fret must be at most 36.
   Combine voices only at equal starts and ends. Expand simile marks.
   Ties, hammer/pulls and connecting slides need adjacent notes on the
   same string. Supply a playable reduction for tapping, slap, harmonics,
   pick scrapes, notated arpeggio sweeps, fretting with the thumb and
   other rejected techniques. Playback uses a pick on bass too.
4. [Alignment](../../src/band/alignment.ts) compares 16 kHz mono analysis
   samples with the drum part and independent picked attacks. It builds
   a monotone map between score and recording seconds. An ambiguous initial
   alignment stops preparation. The recording keeps its speed and length.
   Its original leading silence and decay are included. Peak coverage is a
   mixed-signal diagnostic. Another instrument can produce the same peak.

## Performance at a requested instant

- The [stage](../../src/band/stage.ts) converts the requested recording
  position to score time once. All instruments, gestures, lighting and cuts
  evaluate that position before drawing. The common [stage dispatcher](../../src/studio-stage.ts)
  knows no strings, kit pieces or scene node names. The [lineup](../../src/band/lineup.ts)
  places each amplifier outside the riser and spaces the front line for
  the number of available parts and the presence of a singer. A singing
  instrumentalist takes the front position. The other parts keep their
  score indices and move to the wings. The camera pairs physical neighbours
  and counts each performer once. On a shared lead, repeated vocal, pair,
  portrait and pick shots alternate sides per view and part.
- The [backline adapter](../../src/band/backline.ts) measures the same
  Innerscene kit for planning and display, including a radial ride profile.
  All finishes, including `original`, use the [same hi-hat seating](../../src/band/kits/hihat.ts).
  The bells face outward. At the source radius the level rims have 2 mm of
  clearance when closed to allow for impact motion. The lower cymbal is fixed.
  The upper cymbal and its grooves rise together by up to 25 mm. For a take
  prepared with the older geometry, rerun `band:prepare` and rebuild the
  studio or render to pick up both the measured body and the visible kit.
  The local CLI checks assignments and kit overlap before full planning.
  It can raise the high tom, enlarge the ride or move the middle tom.
  For remaining clearance or posture warnings, it tests additional spacing
  with the full solver. A change must preserve hit identities and times.
  Diagnostics can remain. Inspect the performance at output times as well.
- The original take fits paths automatically. A [drum part](drum-part.md)
  repeats this fit only when the user applied it in Drum Studio.
  After fitting a measured shared drummer, the band stage checks the
  [displayed stick paths](../../src/rig-flight.ts) once for this cast,
  kit and response setting. Use the measured wrist, grip depth and tool
  rotation even beyond arm reach. Test a full-radius shaft and butt
  against the other stick, hand and arm, plus face and torso capsules.
  The scan uses score seconds at 120 Hz, adding 480 Hz samples after
  a gap below 65 mm. Group gaps under 3 mm within 65 ms and consider
  a turn when the smallest gap is under 1 mm. Count intervals longer
  than 360 ms and candidates beyond the first 96 groups as unresolved.
  These limits bound the search for short crossings.
- Turns rotate the distal chain rigidly around one wrist, elbow or
  shoulder. Try 140 ms and 420 ms of lead and recovery, protecting
  19 ms on either side of that hand's hits. The ramp needs at least
  18 ms. Recovery starts within 46 ms of entering the group. Keep the
  added angular speed at or below 8 rad/s. A planar search in 2° steps
  up to 42° can expand to 610 axes and 58°. Test both ramps and the
  crossing at 480 Hz, including joint limits, the other arm, expanded
  instrument boxes and stand capsules. Keep special grips and intentional
  contacts under the [phrase guard](../../src/rig-phrase.ts). A failed
  search leaves the path in place. Playback and seeks use the same
  absolute-time curves. Recalibration invalidates them. These sampled
  proxies cannot guarantee continuous garment or hardware clearance.
- Measure the stick butt against an elliptical waist using the measured
  torso width and depth. Its band spans 34–102% of the vertical half
  extent below the centre. Allow the shaft radius plus 1.5 mm. If an
  ordinary turn fails at the waist, try a 1–6° swivel in either direction
  around the moving line from the shoulder to the tip, with 86 ms ramps.
  This can span a hit because every tip coordinate stays fixed. The whole
  interval must pass the phrase guard. The swivel may preserve an existing
  tip contact with an expanded kit box only without increasing the length
  inside it. Check both arms and stand capsules as above.
- For a remaining torso crossing, try a 1–15° swivel with 120, 86, 64 or 50 ms ramps.
  For a positive gap below 1 mm near a special grip, allow one 2° turn only at ≥95% arm freedom, trimming one 480 Hz step inside the guard.
  As a last resort, [pivot around the bead](../../src/rig-flight-tip.ts) by 1–16° and solve the elbow in its original plane.
  Reject clamped wrists. The other arm can help with a small turn clear of hits. Retain joint, hardware and speed checks.
  For an actual crossing, allow the outer tail of an isolated bell transfer beyond 160 ms from the hit.
  Protect the space between nearby bells and the full 480 ms around paired tools, regrips and chokes.
- [Guitar and bass performance](band-strings.md) preserves the written
  courses and frets, plans fingering and picking across the phrase and
  fits each player. Load String Studio edits under **String parts** or repeat
  `--string-part file.stringpart.json` alongside any drum part at build time.
- A prepared `vocalPlayer` is a zero-based index into the string parts.
  The drummer occupies model slot zero. For a shared role the singer is
  already at model index `vocalPlayer + 1`. A vocal line without that
  field retains the separate [singer](../../src/band/vocal.ts) in older takes.
  Without a vocal line neither mode adds a person or a microphone.
- [Singing while playing](../../src/band/front.ts) keeps both playing arms
  and updates one humanoid. Pitches and durations drive mouth opening.
  Same-pitch ties with a gap of at most 60 ms share an envelope. Gaps above
  1.07 s start a new phrase. The head approaches the mic up to 740 ms early
  and relaxes over the following 770 ms. No lyric or phoneme analysis runs.
  A neutral `aa` morph estimates the lips in head space, with an eye or
  head-height fallback. The strap sampling pass sets the fixed boom position.
  Filter the stance over five samples, shifting hips, instrument and jack
  together by at most 81 mm sideways, 13 mm down, 9 mm up, 40 mm back or
  49 mm forward. Plant the feet again and aim obliquely across the mic.
- The instruments and amplifiers have cable sockets. Each [lead](../../src/band/gear/cable.ts)
  uses 48 constrained links with a 120 Hz gravity and friction solver,
  deck, shoe, cabinet and riser proxies. Interpolate 30 Hz stored positions
  and pin both live sockets on every seek. Self-collisions and collisions
  between leads are unmodelled. The fixed microphone has a separate lead.

## Audience loops

Run `npm run audience:build` with the installed packages. No recording,
take or WASM build is needed to make the GLBs. The [builder](../../scripts/audience/build.mjs)
writes self-contained assets in `.local/audience.noindex/Show/`. Import
the whole scene including the skinned meshes and joints. Set the chosen
action to repeat in the host. Do not hold the duplicate end pose for an
extra frame. The floor is Y = 0 in metres. The dancers face positive Z.

| Asset | Action | Duration |
| --- | --- | --- |
| `Pit.glb` | Six dancers with independent phase and facing in one action | 4.8 s, 8 beats |
| `Duel.glb` | Two dancers who alternate in the reference order | 44 s, variable timing |
| `Cap.glb`, `Beanie.glb` | Seven selectable actions per rig | One at a time |
| `Loops/NY_TwoStep.glb`, `Loops/FL_TwoStep.glb` | Two-step | 2.3 s, 4 beats |
| `Loops/NY_Stomp.glb`, `Loops/FL_Stomp.glb` | Stomp | 2.6 s, 4 beats |
| `Loops/NY_Mosh.glb`, `Loops/FL_Mosh.glb` | Kicks and arm sweeps | 4.8 s, 8 beats |
| `Loops/Pulse.glb` | Standing bounce | 2.4 s, 4 beats |

The [rig](../../scripts/audience/rig.mjs) has 22 joints per dancer.
The hips translate within a bounded space. Twenty joints rotate and
the toes follow the feet. [Cyclic curves](../../scripts/audience/curves.mjs)
drive weight transfer, compression and follow-through. The leg solver
reaches the sole targets with fixed bone lengths. The [baker](../../scripts/audience/bake.mjs)
samples at 120 Hz and at 240 Hz for the retimed duel. These are manually
keyed interpretations. Depth, obscured limbs and transitions are estimates.

Open `Loop Room.html` offline with WebGL 2. Compare the two styles,
select the group or the duel, toggle **Joints** and drag to orbit.
Space plays or pauses. Arrow keys step at 60 Hz. Speeds are 0.25×, 0.5×
and 1×. Run `npm run audience:check` to reload all 11 files, check
endpoints within 0.000001 per component up to quaternion sign and
require less than 1 mm of shoe corner penetration and less than 1 mm
of deviation from each planted ankle target. See the [measurements](../../docs/verification/audience-loops.md).

### Crowd driven by a recording

Run `npm run band:studio -- take --audience` on a prepared take. The
[builder](../../scripts/audience/live-assets.mjs) embeds both the meshes
and motion data. It needs FFmpeg and no separate loop build. Rebuild
without `--audience` to restore the empty floor and original camera choices.

1. The [response](../../src/band/crowd/drive.ts) combines energy in the
   16 kHz mono recording with the existing drum plan and picked notes.
   It scores 50 ms windows with weights of 64%, 20% and 16%, respectively.
   Both score inputs follow the take's clock mapping. The recording and
   MIDI hit times stay intact. In each audio band, automatic gain tapers
   off when the 12th and 92nd percentiles differ by less than 1.2 dB.
   This keeps steady background noise from opening the pit.
2. A sustained rise starts a passage. A lower exit threshold and a hold
   through brief lulls prevent rapid reversals. A qualifying passage lasts
   at least 2.15 s. Gaps under 3.25 s join passages. The offline plan lets
   people start moving up to 1.55 s early and settle over 3.45 s after
   the release. A quiet take can keep the pit closed.
3. The [floor solver](../../src/band/crowd/flow.ts) samples 228 paths at
   12 Hz. It keeps dense front rows, expands an uneven oval and reserves
   room for four dancers. Each person has a seeded position, response
   lag, stride, side preference and style. The four take turns crossing
   the middle. Other people fill the gap when the passage ends.
4. [Foot placement](../../scripts/audience/tread.mjs) compares rounded
   footprints at 60 Hz and adjusts a whole step before it lands. The
   same offset is used until toe-off. A swinging foot can clear a nearby
   shoe. Each nine-second block includes 1.2 s of overlap at either end.
   A contact belongs to the block containing the midpoint of its stance.
5. [Body motion](../../src/band/crowd/choreography.ts) uses alternating
   world-space foot plants, a jump arc with gravity of 9.81 m/s², trunk
   rotation, delayed head motion and asymmetric arm swings. An offline
   [forearm pass](../../scripts/audience/guard.mjs) predicts proximity to
   other faces before tucking an arm. The renderer samples these poses at
   the recording time, with 12 instanced meshes and 22 joint matrices per
   person. Seeking and skipped close-ups do not advance a simulation.
   Collision checks use simplified volumes. Clothing, fingers and
   neighbouring shoes can overlap.

**Pit overview** holds a high view of the opening. **From the stage**
looks out over the front rows. **In the crowd** lowers the camera into
the open space and lifts it as people return. The renderer accepts
`--view pit`, `--view rail` and `--view floor` on these takes. Adjacent
matching views on the same side share a continuous sweep across the edit
boundary. **Side view**, **Full band** and **Orbit · drag** also show the
crowd. Close shots and fretboard comparisons skip it. Audience-only
lenses require a populated take when loading a saved cut list.

After rebuilding, run `npm run --silent audience:audit -- take` to
[inspect the floor](../../scripts/audience/audit.mjs) without playback.
The optional `--start` and `--duration` are recording seconds. Choose
30 or 60 for `--fps` (default 60). The JSON separates full-take counts
from the sampled interval. It lists the threshold, exception count,
worst value in metres, recording time and zero-based person IDs for each
check. Body-marker distances use the pair's mean scale. Placement and
ground checks use world metres. A reported exception is a review point.

### Portable audience

Run `npm run audience:live` for the [standalone files](../../scripts/audience/live.mjs)
in `.local/audience.noindex/Live/`. These contain original rigs and
silent actions. Set playback to repeat in the destination application.
The floor is Y = 0. The stage is in the +Z direction, in metres.

| File | Action |
| --- | --- |
| `Club.glb` | 228 people, one 40 s cycle of opening, dancing and closing |
| `Loops/Quartet.glb` | The four dancers from that cycle |
| `Loops/Windmill.glb` | Alternating full arm circles and weight transfers |
| `Loops/Slam.glb` | Trunk drops, a planted stamp and a double downstroke |
| `Loops/Rebound.glb` | A loaded jump, knee lift and landing |

The three solos each cover eight beats in 4.4 s. The group uses its own
two-beats-per-second demonstration clock. To follow another song, rebuild
the studio with that recording. The [loop baker](../../scripts/audience/club-bake.mjs)
warms up a cycle, joins paths before leg IK and reduces keys. It samples
the four dancers at 180 Hz and the other listeners at 60 Hz. Solos use
240 Hz. Open `Pit Room.html` in a WebGL 2 browser to inspect the exported
files offline. Choose a group or a solo, orbit, toggle **Joints** and
step with the arrow keys. The full crowd takes more memory to load.

Run `npm run audience:live:check` to reload the five GLBs. The tests
require a loop seam below 0.000001 per component up to quaternion sign,
less than 1 mm of shoe penetration and planted ankle error at the sampled
times, and more than 0.45 m between group placement points. See the
[performance checks](../../docs/verification/club-floor.md) and
[concert references](../../docs/research/club-floor.md).

## Working with a take

Use **Camera** for automatic cuts, a fixed subject, **All fretboards** or
free orbit. Drag and zoom in orbit. Double-click the picture for fullscreen.
**TAB** opens the scrolling string lines. Click a number to pause on that
attack. Open strings use 0, dead notes use × and parentheses show the
finger. Read the arrows under the notes for upcoming pick directions.
A tie or a pure slur has no arrow. **PM** beside an arrow indicates a
palm mute when space permits. Select **Follow fretboard**
to switch the close-up with the selected part. **All fretboards** renders
each neck from a single shared pose, with the same TAB markings.

Space toggles playback on the stage. Left and right arrows step on a 60 Hz
grid. Shift plus an arrow moves to an adjacent cut. The preview supports
0.25×, 0.5×, 0.75× and 1×. The recording is the transport clock.

The [director](../../src/band/director.ts) balances ensemble shots with
vocal entries, fills, playing density and fretboard gestures. The first
featured run with six or more palm-muted strokes making up at least half
the attacks can receive a bridge close-up. A full D D U U D U chord rhythm
on the eighth-note grid gets extra weight for a pick view. The lens
looks along the strings from below the neck to show the blade.
**Edit cuts**
changes the view and side of the current interval. Loop, reset, save or
reload cuts there. Save before a manual reload. Language and instrument changes
restore edited cuts automatically, including the optional audience views. A cut file
contains version 1, the MIDI identity and the ordered starts, lens, player
and side. Import requires the same edit boundaries and available views.
The browser limits the file to 512 KiB. The JSON contains no audio or poses.

## Video paths

- **Export video** saves a cut or a full song with the current view at
  1280 × 720, 30 fps and 1×. The browser tests H.264/AAC and WebM/Opus
  profiles. If none works it reports the failure. The shared exporter's
  recording clock adds no count-in. The last partial frame is padded
  with silence. Cancel to return to the playhead without changing the cuts.
- [The local renderer](../../scripts/band-render.mjs) uses installed Chrome
  with Playwright Core and WebCodecs. FFmpeg muxes H.264 with AAC from
  the recording. Default output is `Live.mp4` at 1920 × 1080 and 60 fps.
  Each frame samples `start + i / fps`. Packet timestamps, frame count,
  dimensions, presence of audio and duration are checked before delivery.
  A pre-existing label stops the export. Intermediates and the browser
  profile remain in a private `export-*` folder. Add `--pipe` to stream
  batches straight to FFmpeg on a small volume. This skips the separate
  `video.h264` file. It requires FFmpeg during capture. Verification
  and delivery still wait for the MP4 index to be complete.
- For motion blur, pass `--motion-blur` to the local renderer. The
  [shutter](../../scripts/band-shutter.mjs) samples five poses centred
  on each frame over a 180-degree exposure and averages them in linear
  light. Samples outside the export range or across a cut use the centre
  pose. This needs a second WebGL 2 context and increases rendering time.
  Frame timestamps, audio and the interactive preview are unchanged.

```sh
npm run band:render -- take --cuts my-cuts.json --label Edit
npm run band:render -- take --view pit --motion-blur --label Pit
npm run band:render -- take --view boards --label Fretboards
npm run band:render -- take --view fret --player 1 --start 20 --duration 8 --height 720 --fps 30 --label Left
```

Use seconds of the recording for `--start` and `--duration`. Choose 720 or
1080 for height and 30 or 60 for fps. Manual subjects include `wide`,
`room`, `pair`, `vocal`, `drums`, `overhead`, `hands`, `pedal`, `portrait`,
`pick`, `fret` and `grip`. The last four use a one-based `--player` index.
Omit `--view` to follow the director. Rebuild the studio after preparing
a take or changing the viewer. Rebuild WASM before re-preparing Rust changes.

## Checking fretboard contact

Run `npm run band:audit -- take` after building the HTML. This uses the
same rig, calibrated instruments and timing as playback. The private
`audit-*/contacts.json` contains the model identities, per-part counts,
distances in millimetres, findings at recording times and the original
drum planner diagnostics. The optional `drumClearance` field in this
report and `render.json` records the number of post-fit turns and
unresolved groups. Inspect the findings even when the command exits
successfully.

[The audit](../../src/band/audit.ts) samples every grip start. For slides,
bends and vibrato it also tests 4%, 8%, 13%, 17%, 21%, 25%, 35%, 50%,
65%, 75%, 82%, 86%, 91% and 97% of each duration. This includes adjacent
fingers that remain loaded in the same grip. Missing projections, absolute
gaps over 1 mm and crossings by other digits are reported. The first two
checks compare triangle surfaces against the top of the wire in a 6 mm
window. The third clips the speaking length against projected triangles
of the four left fingers, excluding the thumb and the assigned finger.
Open strings have no assigned finger. The report also counts skipped
courses, checks the inferred mute touches, and gives palm and thumb
vertex distances to a simplified neck surface. Negative distances indicate
overlap. The measurements exclude full mesh intersections, mute quality,
the pick and sound synthesis.

Use `npm run band:audit -- take --frames` to add a [frame pass](../../src/band/frame-audit.ts).
The optional `--fps`, `--start` and `--duration` select the render grid for
this pass. The grip checks above always cover the full score. The frame
pass measures the rendered poses of loaded fingers. It counts releases
separately and excludes released fretted notes. It checks sounding wires
for unrelated fingers and separately records any early seating by the
incoming digit on an open string. A pad gap, incoming penetration or
palm or thumb overlap above 1 mm, a missing pad or a crossing is a finding.
The JSON records counts and up to the first 100 examples per part. It
also reports maximum arm reach and pick pinch errors at output times.

[Adjacent finger checks](../../src/band/finger-audit.ts) include rests.
Both hands include index–middle, middle–ring and ring–little in order.
`pickingAdjacent` adds thumb–index before the three pairs in `adjacent`.
See [pick contact and wrist measurements](band-strings.md#pick-contact).
The tester omits each triangle whose centre
is less than 12 mm from its own base knuckle to exclude the shared web.
For faces with overlapping bounding boxes, test all edges against the
opposite triangle in both directions. Ignore near-parallel determinants
below 10⁻¹⁶ m³ and the first and last millionth of each segment. Count
each intersecting pair of triangles once. An empty surface on either
side leaves the frame unsampled for that pair. Each entry reports the
sample count, frames with an intersection, a histogram of counts per
frame and the first maximum or `null` when there was no intersection.
`maxAdjacentPairs` and `maxPickingPairs` are the largest counts for a
single finger pair in one frame on the respective hands. Compare the same rig across versions. Counts depend on mesh
density and do not measure contact depth. They are separate from the
wire and neck findings.

## Research and checks

See [fingering and reference footage](../../docs/research/band-fingering.md),
[strumming](../../docs/research/band-strumming.md),
[instrument and cable design](../../docs/research/band-gear.md),
[recording alignment](../../docs/research/band-alignment.md),
[local validation](../../docs/verification/band-stage.md),
[hand, strap and stick checks](../../docs/verification/band-motion.md) and
[combined playback checks](../../docs/verification/band-playing-fit.md).
