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

## Instruments

Band Studio resolves the [catalogue](../../src/band/gear/catalog.ts) in string
part order. Each choice changes the stage geometry, arm fit, strap pins and
lead exit. Playback and video always use the supplied recording. In
**Instruments**, **Apply & refit** reloads the page paused at the same time
and restores the selected view and edited cuts. A cut file contains only
camera choices. Give the renderer its own model selection.

| ID | Model | Scale | Strings × frets | Default board |
| --- | --- | --- | --- | --- |
| `tl62b` | Fender Japan TL62B-75TX | 648 mm | 6 × 21 | Uncoated rosewood |
| `jazzmaster` | Fender Jazzmaster | 648 mm | 6 × 21 | Uncoated rosewood |
| `4001` | Rickenbacker 4001 | 845 mm | 4 × 20 | Finished rosewood |

The renderer and audit accept `--instruments` with one comma-separated ID per
part. `auto` alternates the two guitars in the order above and uses the 4001
for bass. This is the default. A mismatch in instrument family, string count
or highest fret including the capo selects `original` in auto mode.
Explicit incompatible choices fail. The original model fits up to 36 frets.
The 4001 keeps its pick on the bridge side of the pickup cover, maintaining
the string taper and stroke timing.

`--kit` selects a row below or `original` for the unmodified library.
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
  the number of available parts and the presence of a singer.
- The [backline adapter](../../src/band/backline.ts) measures the same
  Innerscene kit for planning and display, including a radial ride profile.
  The local CLI checks assignments and kit overlap before full planning.
  It can raise the high tom, enlarge the ride or move the middle tom.
  For remaining clearance or posture warnings, it tests additional spacing
  with the full solver. A change must preserve hit identities and times.
  Diagnostics can remain. Inspect the performance at output times as well.
- The [fret planner](../../crates/fret-engine/src/fingering.rs) searches
  across successive grips with physical spans, position changes, finger
  order and barre constraints. Authored strokes and finger choices take
  priority. Missing ones are estimates. A tie or pure slur has no new pick.
  Bass uses a longer scale and a different reach cost.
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
  end. A shift releases the old stop and seats the incoming wire without
  adding a stroke. A transfer to a dead touch progressively reduces the
  string's displacement.
- [Players](../../src/band/players.ts) solve the two arms and individual
  finger joints from measured segment lengths. The [pad fitter](../../src/band/skin-fit.ts)
  samples triangles of the deformed hand around each pressed wire at
  distinct grips. The [hand solver](../../src/band/palm.ts) tests curved
  and flattened poses with the measured hand. It scores palm and thumb
  clearance against a tapered neck, wrist deviation, reach, pad pressure
  and contact with neighbouring wires. A feasible pose is cached per
  rig and grip. If all candidates violate a constraint it retains the
  lowest penalty and counts a fallback. It never edits a score position.
  During a change, slide, bend or vibrato each loaded finger can receive up to
  five corrections. A barre uses both extremes of the measured gap.
  The instrument anticipates a long reach with a smoothed 60 Hz support
  curve. The scalar reach adjustment changes by at most 0.21 m/s.
  A separate, loose [outer cuff](../../src/band/sleeves.ts) can be drawn
  back from the wrist if an underlying surface covers the joint.
  Finger coverage along a short wire segment cannot certify all skin,
  clothing and neighbouring string clearances.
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
finger. The arrows show the pick direction. Select **Follow fretboard**
to switch the close-up with the selected part. **All fretboards** renders
each neck from a single shared pose, with the same TAB markings.

Space toggles playback on the stage. Left and right arrows step on a 60 Hz
grid. Shift plus an arrow moves to an adjacent cut. The preview supports
0.25×, 0.5×, 0.75× and 1×. The recording is the transport clock.

The [director](../../src/band/director.ts) balances ensemble shots with
vocal entries, fills, playing density and fretboard gestures. **Edit cuts**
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
  profile remain in a private `export-*` folder.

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
drum planner diagnostics. Inspect the findings even when the command exits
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

## Research and checks

See [fingering](../../docs/research/band-fingering.md),
[instrument and cable design](../../docs/research/band-gear.md),
[recording alignment](../../docs/research/band-alignment.md) and
[local validation](../../docs/verification/band-stage.md).
