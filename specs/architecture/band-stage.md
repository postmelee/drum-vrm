# Local band performance

**English** · [한국어](band-stage.ko.md)

[Quick start](../../README.md#band-studio-on-your-computer) · [Architecture](README.md)

Band Studio plays recorded ensembles offline. It shares the Rust MIDI reader,
humanoid drummer, calibrated kit, stage clock dispatcher, camera focus pass
and browser encoders with the public drum app. The app keeps separate import,
project and export contracts.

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

The [rig](../../scripts/audience/rig.mjs) has 28 joints per dancer.
The hips translate within a bounded space. Twenty-six joints rotate and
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
3. The [floor solver](../../src/band/crowd/flow.ts) advances 228 bodies at
   36 Hz and saves 12 positions per second. [Admission](../../src/band/crowd/admission.ts)
   depends on the opening, each person's position and recent turns. Some
   visitors cross or circle, others perform a four- or eight-beat phrase.
   Blocked entrances can be skipped. Each participant can leave and return.
4. [Contacts](../../src/band/crowd/contact.ts) transfer equal and opposite
   impulses using the pair's effective masses, closing speed, restitution
   and sliding friction. The extra clearance around a planted turn only
   steers passers away. While openness exceeds 0.13, an approach at least
   0.85 m/s with normal impulse above 18 N·s can trigger a visible response.
   The pair shares a 430 ms cooldown.
5. [Recovery](../../src/band/crowd/recovery.ts) uses the change in velocity,
   body orientation and leg length to place the next support. The shoulder
   yields first, the head follows, and the free arm counterbalances. A
   [reachable hand](../../scripts/audience/pushes.mjs) can follow the other
   torso through the hit. Rear impacts allow less anticipation. The
   [two-hand catch](rim-support.md) loads both palms on the upper back
   and follows pressure through up to three more rows.
6. [Foot placement](../../scripts/audience/tread.mjs) compares rounded
   footprints at 60 Hz and applies a correction to the whole stance. The
   predicted travel at touchdown sets the toe-off time. Each nine-second
   block includes 1.2 s of overlap at either end. The block containing
   the nominal mid-stance owns that step.
7. [Body motion](../../src/band/crowd/choreography.ts) combines alternating
   steps, jumps under 9.81 m/s² gravity, trunk rotation and arm swings.
   A [forearm pass](../../scripts/audience/guard.mjs) anticipates close
   passes near other heads. Twelve instanced meshes use 28 joint matrices
   per person. Seeking to the same recording time recovers the same pose.
   Simplified body volumes allow some overlap of clothes, fingers and shoes.
   These choices describe an animation and cannot predict injuries or
   crowd safety.

**Pit overview** holds a high view. **From the stage** looks out over the
front rows. **In the crowd** descends into the gap. Use `--view pit`,
`--view rail` or `--view floor`. **Follow collisions** (`--view contact`)
tracks selected pairs from approach through recovery. **Follow dancer**
(`--view dancer`) checks sightlines and the projected reach of the free
foot. **Follow catches** (`--view rim`) looks across both arms toward
the visitor’s back. All three pull back between subjects. Automatic choices retain
the score's edit boundaries. **Side view**, **Full band** and **Orbit · drag**
also show the crowd. Close shots of the band and fretboard comparisons
skip it. Audience-only lenses require a populated take when restoring edits.

After rebuilding, run `npm run --silent audience:audit -- take` to
[inspect the floor](../../scripts/audience/audit.mjs) without playback.
The optional `--start` and `--duration` are recording seconds. Choose
30 or 60 for `--fps` (default 60). The JSON separates full-take counts
from the sampled interval. It lists the threshold, exception count,
worst value in metres, recording time and zero-based person IDs for each
check. Body-marker distances use the pair's mean scale. Placement and
ground checks use world metres. A reported exception is a review point.

The [traffic report](../../scripts/audience/traffic.mjs) separates invitations
from actual visits. The count region is an ellipse centred on (0, 7.95)
in floor XZ with radii 2.65 and 2 m. Any sample inside during a visit
counts it once. A complete crossing starts and ends outside and reaches
a normalized radius below 0.84 at a stored sample. Count central impacts
by the midpoint of the two paths. Two reports of the same contact count
as one pair. Neither a crossing nor a hit guarantees an unobstructed view.

Run `node scripts/audience/impact-study.mjs take ".local/Impact Study.html"`
to isolate pairs in a WebGL 2 browser. The [replay](../../scripts/audience/impact-study.mjs)
uses the studio paths and cues with the current rig code. Rebuild the studio
after changing the solver. The two shirt colours identify the pair. Rings
indicate sole contact and arrows show the directions of the normal impulse.
**Nearby** adds people who contacted either participant from 360 ms before
to 680 ms after the hit. Hidden bodies still contribute to the motion.
Choose a speed, drag the camera, seek the hit or step at 60 Hz. The
`#t=12.5` URL fragment selects the featured event nearest 12.5 s.

Select **Visits** or use `#group=visits&t=12.5` to follow an entire
crossing with at least one recorded impact. The mint shirt marks the
visitor. Orange identifies the other person at the largest normal impulse
on that visitor, with the first occurrence breaking ties. The time
parameter selects the nearest such hit. **Nearby** includes other people
who hit the visitor during the trip. The mint spans show time in the
counting ellipse, split on a recorded re-entry. Grey ticks show other
hits. **Above** frames the path and the ellipse.

For a silent side-by-side MP4, use
`npm run band:render -- take --replay auto --replay-lang en`. The default
label is `Replay` and the default language is Korean (`ko`).
The [selector](../../src/band/crowd/replay-plan.ts) samples up to six
evenly spaced entries in the **Featured** list with at least 0.8 s of
lead and 1.2 s of recovery. To choose shots, count from one in that
list and pass distinct positions in edit order, such as `--replay 3,1`.
Use a fresh label for each file. Select the frame rate and size as for
the main film. The replay owns its camera, range and sampling. Run it
separately from cuts, trim, camera overrides, motion blur and audits.

Each six-second [shot](../../scripts/audience/replay-canvas.mjs) runs
at one-third speed. Dots above the pair in the crowd match the shirt
colours on the right. Both cameras use the same recording time. The
crop anticipates heads and shoes approaching the edge. Bars show contact
for each shoe. The vertical gold line marks the selected impact.
Triangles indicate subsequent contacts with other people. Labels mark
phases of the replay. They do not measure stability. Regenerate the
studio after a code change to keep the embedded performance current.

Use `npm run band:render -- take --visits auto --replay-lang en` for
`Visits.mp4`. The [visit camera](../../scripts/audience/visit-camera.mjs)
follows up to four different entrants at half speed. Selection favours
re-entry, different contacts, a sustained stay and time between visits.
Take one-based positions in the **Visits** list for `--visits 3,1`.
Each [shot](../../scripts/audience/visit-canvas.mjs) includes up to 450 ms
of lead and 650 ms after the visit, rounded out to whole samples when
available. The strongest hit falls on an exact frame. The strips mark
presence in the ellipse and left and right support. Orange marks the
main contact, gold the other contacts. This uses the replay options
above. Choose one of `--visits` and `--replay` for each export.

### Motion from a local video

Start with one clearly visible, full-body dancer per continuous shot.
Use footage you are allowed to process. Keep the outputs, including
landmarks and all exports containing the motion, private. The core studio
runs without Python, detector weights or captured clips.

Use Python 3.12. Obtain the [Heavy float16 v1 task](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task)
separately and put it in the session directory before tracking. The
[detector](../../scripts/audience/capture/track.py) checks its SHA-256.
It reads frames through OpenCV and stores two sets of MediaPipe landmarks
per frame when available, using the original image and its mirror.
On macOS 14 or later, optionally compile the [Vision helper](../../scripts/audience/capture/vision.m)
with `clang -fobjc-arc -framework Vision -framework Foundation "$p/vision.m" -o "$c/vision"`
and add `--vision "$c/vision"` to the tracking command for two more estimates.

Create `cuts.json` in that directory before fitting. This example requires
two seconds of continuous observations. Use fresh output paths.

```json
[{"name":"Swing","move":"Windmill","beats":4,"start":0,"end":2}]
```

```sh
p=scripts/audience/capture
c=.local/audience.noindex/session
mkdir -p "$c"
python3.12 -m venv "$c/env"
. "$c/env/bin/activate"
python -m pip install -r "$p/requirements.txt"
python -m unittest discover -s "$p"
python "$p/track.py" input.mp4 "$c/observations.ndjson" --model "$c/pose_landmarker_heavy.task"
python "$p/retarget.py" "$c/observations.ndjson" "$c/cuts.json" "$c/Motion.json" --evidence "$c/joints.json"
node "$p/study.mjs" "$c/Motion.json" "$c/joints.json" "$c/Motion Study.html"
npm run band:studio -- take --audience --motion "$c/Motion.json"
npm run audience:live -- --motion "$c/Motion.json" --output MyLoops
npm run audience:live:check -- --motion "$c/Motion.json" --output MyLoops
```

- Specify 1–48 clips of 0.65–12 s with 4 or 8 beats. Give each a unique
  name ignoring case. Start with an ASCII letter, then use up to 30 letters,
  digits or underscores. Reserve `Entrants` and `Club` for the group exports.
  Slots are `Windmill`, `Slam`, `Rebound`, `NY_Mosh`, `FL_Mosh`, `NY_TwoStep`
  and `FL_Stomp`. The [selector](../../src/band/crowd/reference.ts) matches
  full-body solos by slot and beat count. Unmatched solos use the authored motion.
- The [fitter](../../scripts/audience/capture/retarget.py) needs at least
  12 timestamps per clip, no gaps above 250 ms and a usable scale with
  3D estimates for at least 45% of frames. It resolves side swaps,
  smooths confidence-weighted positions and fits a fixed-length rig.
  The bank holds up to 12 MiB. Each 30 Hz sample has 38 channels for
  pelvis, chest, head, arms and shoes. The fitter keeps adjacent stances
  separate during a pivot. Import rejects horizontal ankle travel above
  1 mm between consecutive flat-footed samples of the same shoe. Monotone
  interpolation preserves the plant. The performance follows the selected beat span.
  Solo timing can vary by 165 ms. A monotone curve preserves both ends and
  the full transition to and from a supporting hand.
  [Passers](../../src/band/crowd/ensemble.ts) retain their steps. Every two beats in the open pit,
  energy, rest, nearby arms and [pressure](rim-support.md) shape the timing of gestures.
  With `upperOnly: true` only the upper body moves. Keep shoes fixed and flat
  with zero lift. Omit floor-hand support.
- Optional `direction` gives a base heading in degrees. `facing` is a series
  of increasing `[sourceSecond, unwrappedDegrees]` pairs for a turn.
  For an obscured elbow, wrist, knee or ankle, a `gaps` entry specifies
  `joint` (left/right pairs 5–6, 7–8, 11–12 or 13–14) and `keys` of
  `[sourceSecond, x, y, z]` in pelvis-relative camera metres, Y up.
  `extension` lists `[side, on, off]` airborne intervals. `hand` takes one
  `[side, on, off, x, z]` floor support with 0.61 s of room at each end.
  Side 0 is left, 1 is right. Times are in source seconds.
- Compare smoothed tracks before gap edits with the rig in `Motion Study.html`.
  Append `?lang=en#ClipKey` or `?lang=ko#ClipKey` to open a keyed clip.
  Hollow dots have low weight. Highlights flag edits. The builder prints
  median, 95th percentile and peak angular differences from the inferred
  segment directions. It excludes gap edits and low-weight endpoints.
  Inferred depth, support and occlusion remain uncertain. Keep the fit
  diagnostics and source permissions separately from the exported motion.

### Portable audience

Run `npm run audience:live` for the [standalone files](../../scripts/audience/live.mjs)
in `.local/audience.noindex/Live/`. These contain original rigs and
silent actions. Set playback to repeat in the destination application.
The floor is Y = 0. The stage is in the +Z direction, in metres.

| File | Action |
| --- | --- |
| `Club.glb` | 228 people, one 40 s cycle of opening, dancing and closing |
| `Loops/Entrants.glb` | Everyone scheduled to enter during that cycle |
| `Loops/Windmill.glb` | Alternating full arm circles and weight transfers |
| `Loops/Slam.glb` | Trunk drops, a planted stamp and a double downstroke |
| `Loops/Rebound.glb` | A loaded jump, knee lift and landing |

Default solos span eight beats in 4.4 s. With `--motion`, each full-body
loop keeps its duration with a 330 ms weight transfer at the edges.
For `upperOnly`, [Layers](rim-support.md#free-arms-and-portable-layers) stores
19 local rotations with a separate 0.36 s return. Match `--motion` and
`--output` for export and verification. Groups use a two-beats-per-second demo.
To follow another song, rebuild the studio with that recording. The
[loop baker](../../scripts/audience/club-bake.mjs) warms up a cycle, joins
paths before leg IK and reduces keys. It samples entrants, hand contacts,
individual loops and layers at 240 Hz, others at 120 Hz. Open `Pit Room.html`
offline in a WebGL 2 browser to orbit, toggle **Joints** or step with the
arrow keys. The full crowd takes more memory to load.

Run `npm run audience:live:check` to reload the GLBs (five by default).
Require a seam below 0.000001 per component up to quaternion sign, shoe
penetration and planted ankle error below 1 mm and group placement over
0.45 m apart at sampled times. Club palms must stay within 1 mm of the shirt.
Check sleeves on the club, solos and upper layers. See the [contact checks](../../docs/verification/crowd-contact.md),
[earlier floor measurements](../../docs/verification/club-floor.md) and
[concert references](../../docs/research/club-floor.md).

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
  profile remain in a private `export-*` folder. To put these folders and
  `audit-*` reports elsewhere, set `BAND_RENDER_SCRATCH` to an existing
  private directory on the same volume as the destination.
- For motion blur, pass `--motion-blur` to the local renderer. The
  [shutter](../../scripts/band-shutter.mjs) averages poses in linear light
  over a centred 180-degree exposure. It samples five poses per frame.
  **Follow dancer** uses 15 during a featured phrase and 45 within 0.55 s
  of a featured peak. Two alternating buffers hold running averages.
  The render report counts frames by sample count. Samples outside the
  export range or across a cut use the centre pose. This needs a second
  WebGL 2 context and increases rendering time.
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
