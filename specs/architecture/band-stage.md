# Local band performance

**English** · [한국어](band-stage.ko.md)

[Quick start](../../README.md#band-studio-on-your-computer) · [Architecture](README.md)

Band Studio is an offline entry point for a recorded ensemble. The public
drum app keeps its own import, project and export contracts. The two reuse
the Rust MIDI reader, shared humanoid drummer, calibrated kit, stage clock
dispatcher, camera focus pass and browser encoders.

## Inputs and ownership

| Input | Expectation |
| --- | --- |
| `--tab` | Local Guitar Pro score, up to 10 MiB. At most 2,048 source bars and 64 tracks. |
| `--midi` | Optional metrical SMF, up to 10 MiB, matching the track order, attack ticks and pitches of this arrangement. |
| `--audio` | Local MP3 or WAV, up to 160 MiB, 12–420 s. Use mono or stereo for browser export. |
| `--name` | Take directory under `.local/band.noindex/`. The default is `take`. Use 1–64 ASCII letters, digits, underscores or hyphens. |
| `--mapping` | Optional drum mapping override. Select `gm`, `logicDkdGm` or `songsterrDownloader` if automatic selection fails. |
| `--drummer` | Optional path to a local VRM. The default is the bundled Jungle Pocket in shared mode. |
| `--models` | Comma-separated model basenames under `public/characters`, without extensions. Slots 1–3 follow TAB track order. Slot 4 is the singer. |

Each model is limited to 50 MiB. The standing players need normalized arm,
leg and finger chains, including the VRM thumb metacarpals. The models have
[separate terms](../../docs/models.md). When preparing again, use a new name
to retain an earlier take. Preparation replaces the take's working files.
The HTML embeds the mix, score-derived data, kit, characters, notices and
engine. Keep it and the films private. The ordinary site build has no
dependency on a prepared take.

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
  the number of available parts and the presence of a singer.
- The [backline adapter](../../src/band/backline.ts) measures the same
  Innerscene kit for planning and display, including a radial ride profile.
  The local CLI checks assignments and kit overlap before full planning.
  It can raise the high tom, enlarge the ride or move the middle tom.
  For remaining clearance or posture warnings, it tests additional spacing
  with the full solver. A change must preserve hit identities and times.
  Diagnostics can remain. Inspect the performance at output times as well.
- After fitting a measured shared drummer, the band stage checks the
  [displayed stick paths](../../src/rig-flight.ts) once for this cast,
  kit and response setting. A full-radius shaft and butt are tested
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
- The [fret planner](../../crates/fret-engine/src/fingering.rs) searches
  across successive grips with physical spans, position changes, finger
  order and barre constraints. The planner respects written finger choices.
  Bass uses a longer scale and a different reach cost.
- The [stroke planner](../../crates/fret-engine/src/picking.rs) treats
  a palm mark on any newly struck course as a downstroke. A conflicting
  upstroke generates a warning. Other written directions take precedence
  over inference. A tie or pure slur consumes no stroke. On guitar the
  local pulse distinguishes eighth notes, sixteenths and swung upbeats.
  In a picked bass run consecutive short attacks alternate and a rest
  allows a fresh downstroke. The planner never adds attacks to complete
  a rhythmic pattern.
- The [pick path](../../src/band/picking.ts) centres each sweep on the
  attack, limiting travel to the indicated courses. A silent return
  clears the wires. For example the eighth-note slots **1, 2, 2&, 3&,
  4, 4&** can yield **D D U U D U** with passes in the air on **1&**
  and **3**. A different rhythm can yield a different pattern.
  The [picking arm](../../src/band/picking-arm.ts) rotates about the
  wrist on narrow strokes and shares wider motion with the forearm.
  A mute moves the pivot to the little-finger edge at the bridge.
  The thumb pad and the outer edge of the curled index bear on opposite
  sides of the pick. The knuckle and wrist blend into the mute together.
  Curl the idle fingers progressively from middle to little. Open them
  away from the strings during a mute. Both joints of each free finger
  retain their own angles. In a free stroke the entire grip turns by
  −0.24 radians around the pick tip in the instrument plane. Fade this
  turn to zero as the heel takes the load. The heel uses the little-finger
  side of the measured skin where available, with a 41.2 mm nominal
  lever. Schedule less wrist rotation on the side of the arc toward the
  thicker strings. The soft pads can overlap the blade slightly. Skin
  compression is outside the model.
- [Motion](../../src/band/motion.ts) and [geometry](../../src/band/gear/index.ts)
  share metres, tapered spacing and the bridge as origin. The nut lies on
  positive X, the lowest course on positive Y and the audience on positive Z.
  Internal string 1 is the lowest. The display uses conventional numbering
  with the thinnest string first. The wire lies at `scale × 2^(-fret/12)`.
  Slides retain contact where possible, bends move laterally and muted
  notes suppress vibration. Tied bend curves follow the playback duration.
  For a pick crossing one unwritten course between stopped notes, a free
  finger can rest lightly on the skipped string. This inferred gesture
  never changes the displayed TAB, attacks or score. During a change, a
  finger can keep the first end of a barre loaded while lifting the other
  end. When two adjacent grips use the same finger on the same first
  course and fret, the bearing point can roll within that fret as other
  fingers join or leave. The wire follows the loaded pad. This rule
  covers ordinary stops without an entry or exit slide. A rest still
  unloads the wire. A shift releases the old stop and seats the incoming wire without
  adding a stroke. A transfer to a dead touch progressively reduces the
  string's displacement. Moving digits lift independently. A guide
  travelling along a string stays lower than one skipping across the
  board. A new chord can settle up to 33 ms early for the leading
  course of a strum. This silent approach leaves the written clock intact.
  A change in the number of courses held by a barre allows extra wrist
  rotation time. A short dead touch and a hammer-on have preparation
  windows of up to 102 and 103 ms respectively, combined with the time
  needed for the grip change. During an ascending hammer-on the lower
  finger can support the string behind the higher stop. Two pads may
  touch the same wire without an additional stroke.
- [Players](../../src/band/players.ts) solve the two arms and individual
  finger joints from measured segment lengths. The [pad fitter](../../src/band/skin-fit.ts)
  clips a 6 mm bearing segment against deformed hand triangles at each
  distinct grip. The minimum gap over each clipped interval occurs at
  an endpoint. The fitter samples 32 additional positions in the first
  quarter of an incoming slide and in the last quarter of a release
  slide held by the grip. It checks the landing and approach with the
  live pressure correction. In rests over 1.42 seconds after an
  unconnected release, the free fingers spread over 120 ms. The hand
  settles toward the middle of the neck over 540 ms after an 80 ms delay.
  It changes shape there in at most 480 ms and starts approaching the
  next grip 515 ms before its entry. The original timing still governs
  string pressure and the pick. A connected slide keeps its own path.
  During shorter changes, adjacent airborne fingers can separate by up
  to 8 mm per side per pair, scaled by travel and remaining load.
  On approach or release the free little finger can make extra room
  beside the ring finger. Its outward arc is at most 7.5% of knuckle
  span or 3 mm, whichever is smaller. It scales with ring pressure
  and peaks at half load on the little finger. When
  the index rolls into or out of a barre, the free little finger can
  arc outward up to another 7 mm along the neck and 3 mm across it.
  These offsets disappear at the seated endpoints and skip planted pads.
  The [hand solver](../../src/band/palm.ts) tests curved
  and flattened poses with the measured hand. It scores palm and thumb
  clearance against a tapered neck, wrist deviation, reach, pad pressure
  and contact with neighbouring wires. A feasible pose is cached per
  rig and grip. If all candidates violate a constraint it retains the
  lowest penalty and counts a fallback. It never edits a score position.
  During a change, slide, bend or vibrato each loaded finger can receive up to
  five corrections. Travelling fingers can also lift over ringing open
  strings. A barre uses both extremes of the measured gap. The wrist
  interpolates the seated grips while the distal joints bend in a
  common plane. A loaded ring finger moves the little finger's bend
  direction outward. Its extra lateral component grows from 0.01 to
  0.04 as the little finger takes weight and fades to zero when the
  ring finger releases or the little finger flattens into a full barre.
  The contact targets stay fixed. Forearm twist stays continuous through
  a half turn.
  The instrument anticipates a long reach with a smoothed 60 Hz support
  curve. The scalar reach adjustment changes by at most 0.21 m/s.
  A separate, loose [outer cuff](../../src/band/sleeves.ts) can be drawn
  back from the wrist if an underlying surface covers the joint.
  With continuous inner coverage further up the forearm the picking
  cuff gathers 33.5% of forearm length behind the wrist. Otherwise
  an eligible cuff draws back by 10%. Skin and bones keep their lengths.
  Finger coverage along a short wire segment cannot certify all skin,
  clothing and neighbouring string clearances.
- [Body phrasing](../../src/band/phrasing.ts) uses each part's accents,
  entries, rests, strum width and position changes. The gaze prepares
  for large shifts. The feet stay planted while weight changes sides.
  The nominal strap drop is 23.5% of fretting arm length on guitar and
  25% on bass, capped at 134 mm. Starting neck pitches are 0.679 and
  0.736 radians. The support curve starts drawing the neck toward the
  shoulder around 84% of arm reach. The instrument follows weight
  transfer with a 92 ms lag. The jack and camera sample the same pose.
- The [strap](../../src/band/strap.ts) follows the left shoulder in a
  frame aligned with the upper torso. To measure the shoulder once, aim
  the left upper arm down and slightly back, then restore its rotation.
  The crown includes vertices with at least 42% combined torso, shoulder
  and left upper arm influence. Use at least 52% torso and shoulder
  influence for the back, ribs and front contour. Try eleven slopes
  from 0 to 0.60 in steps of 0.06. Choose the lowest supporting plane,
  add 0.12 to the slope up to 0.60 and leave a scaled 5.7 mm allowance
  above the bounded support height. The webbing is up to 50 mm wide
  and runs through both button faces. The buckle and stitching use
  distance along the band from the shoulder. A 3.9 mm soft lining
  tapers away between 64 and 123 mm from the crown, before the buckle
  at 136 mm. These distances scale with the arm. The lining can
  compress into clothing.
  A 30 Hz pass estimates the median length of the control polygon and
  the effect of lifting both ends by 8 mm. Divide the length error by
  the estimated gain, with a minimum gain of 0.75. Clamp vertical
  corrections to ±26 mm and smooth over five samples. This geometric
  fit permits some length variation and has no cloth simulation.
- The [vocal module](../../src/band/vocal.ts) owns the microphone, stand,
  lead and phrase-based gestures. The singer uses pitch and duration
  without lyric or phoneme recognition.
- The instruments and amplifiers have cable sockets. Each [lead](../../src/band/gear/cable.ts)
  uses 48 constrained links with a 120 Hz gravity and friction solver,
  deck, shoe, cabinet and riser proxies. Interpolate 30 Hz stored positions
  and pin both live sockets on every seek. Self-collisions and collisions
  between leads are unmodelled. The fixed microphone has a separate lead.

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
reload cuts there. Save before reloading or changing language. A cut file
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

```sh
npm run band:render -- take --cuts my-cuts.json --label Edit
npm run band:render -- take --view boards --label Fretboards
npm run band:render -- take --view fret --player 1 --start 20 --duration 8 --height 720 --fps 30 --label Left
```

Use seconds of the recording for `--start` and `--duration`. Choose 720 or
1080 for height and 30 or 60 for fps. Manual subjects include `wide`,
`room`, `pair`, `vocal`, `drums`, `overhead`, `hands`, `pedal`, `portrait`,
`pick` and `fret`. The last three use a one-based `--player` index.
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
The three entries in `adjacent` compare index and middle, middle and ring,
then ring and little finger. The tester omits each triangle whose centre
is less than 12 mm from its own base knuckle to exclude the shared web.
For faces with overlapping bounding boxes, test all edges against the
opposite triangle in both directions. Ignore near-parallel determinants
below 10⁻¹⁶ m³ and the first and last millionth of each segment. Count
each intersecting pair of triangles once. An empty surface on either
side leaves the frame unsampled for that pair. Each entry reports the
sample count, frames with an intersection, a histogram of counts per
frame and the first maximum or `null` when there was no intersection.
`maxAdjacentPairs` is the largest count on any one interface in one
frame. Compare the same rig across versions. Counts depend on mesh
density and do not measure contact depth. They are separate from the
wire and neck findings.

## Research and checks

See [fingering and reference footage](../../docs/research/band-fingering.md),
[strumming](../../docs/research/band-strumming.md),
[instrument and cable design](../../docs/research/band-gear.md),
[recording alignment](../../docs/research/band-alignment.md),
[local validation](../../docs/verification/band-stage.md) and the
[hand, strap and stick checks](../../docs/verification/band-motion.md).
