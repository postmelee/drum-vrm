# Guitar and bass performance

**English** · [한국어](band-strings.ko.md) · [Architecture overview](overview.md)

These rules govern the string players in [Band Studio](band-stage.md).
The [contact checks](band-stage.md#checking-fretboard-contact) measure the resulting motion.

## String Studio

In the [web example](../../docs/band.md#try-it-in-your-browser), **String parts** passes the selected TAB part and song position from the band. Part files use the same validation as offline.

After `band:prepare`, run `npm run string:studio -- take --player 1`.
Open `.local/band.noindex/take/String Studio.html` in desktop Chrome.
The player number counts the prepared string parts from one. The editor
shows one player at a time, including the singing stance, instrument,
strap and amp. Playback uses the original full mix and sync map. Both
studios use [the same rig and motion](../../src/band/players.ts).
To reproduce body accents, use the same `--drum-part` in both builds.
String Studio embeds only the drum hit times, velocities and instruments
needed for [these accents](../../src/band/drive.ts).

Choose a TAB note or step with the arrows. Press **G** to find a grip
by number, power chord, palm mute, unpicked connection or edit. Loop the
bar or step through frames at 60 fps with **Shift + ←/→**. Orbit by
dragging and double-click to reset. **Pick grip** looks along the strings
from below, following a weighted average of the playing area over ±216 ms.
In Band Studio this is an optional camera for manual views and cut edits.
The automatic edit keeps its previous lenses. Use `--view grip --player 1`
for a close-up throughout a render.

Edit the fingers of a whole chord together. The dyad controls set index
plus ring or index plus little for eligible guitar power chords. Direction
controls apply immediately. Palm mutes remain downstrokes and ties and
pure slurs remain unpicked. Each track has up to 64 states for undo and
redo. Save each track separately before closing. Editing changes the
performance, preserving notes, frets, tempo, expression and audio.

Add `--with-strings` to `band:studio` to build both pages in one pass
through drum preparation. Keep the HTML files together. Each **String Studio ↗**
link under **String parts** carries the time, instruments, stage order and
language to the grip view. Changing a part in the tab hides its link until
the included version is active again. String Studio accepts a track number,
view and recording seconds as in `?player=3&view=grip&time=60.375`.
Playback opens paused.

### String part v1

The [part format](../../src/strings/part.ts) is a UTF-8 JSON object up to
2 MiB, normally saved as `.stringpart.json`. These are the only fields.

| Field | Meaning |
| --- | --- |
| `format`, `version` | `"stringpart"` and the number `1` |
| `track`, `kind` | Prepared score track ID and `guitar` or `bass`, independent of stage order |
| `source` | SHA-256 of the UTF-8 JSON array defined by `stringSource` |
| `edits` | Ordered list of differences from the original prepared part, possibly empty |

The digest covers the engine hash, track identity, tuning, course count,
capo, measured reach preferences and performed frames including timings,
fingerings, positions, strokes, techniques and bends. The audio map, stage
order, labels and drum corrections are independent. Treat a changed digest
as a different source. The file contains no recording or character assets.

Each edit has a strictly increasing zero-based `frame` in playback order
and one or both of `pick` (1 down, −1 up) and `fingers` (a nonempty list
of unique course assignments `[course, finger]`). The file counts courses
from the thickest as 1. The UI numbers them from the thinnest. Fingers
run from index 1 to little 4. Omit unchanged values. Linked ties and
slides move as a group. The editor checks hammer direction, order and
links, then [rechecks the complete fingering](../../src/band/assignment.ts)
with the Rust planner via WASM, holding untouched fingers fixed. A
direction-only change skips that search.

Open one or several files under **String parts** in Band Studio. The
[session](../../src/strings/session.ts) validates all inputs before fitting.
A duplicate track, invalid edit or failed fit leaves the previous set
active. Restore the original TAB or the included revision per track.
A tab keeps edits through a gear refit. To include them in a saved HTML,
pass one `--string-part file.stringpart.json` per track to `string:studio`
or `band:studio`. The latter feeds the audit and command-line renderer.
See the [round-trip checks](../../docs/verification/band-string-parts.md).

## Fingering and picking

- The [fret planner](../../crates/fret-engine/src/fingering.rs) searches
  across successive grips with physical spans, position changes, finger
  order and barre constraints. The planner respects written finger choices.
  Bass uses a longer scale and a different reach cost.
- During preparation, [hand span](../../src/band/hand-span.ts) reads the
  three rest joints of the left index, ring and little fingers in world
  space. Let `L` be the proximal link plus 1.83 times the next link.
  For each outer finger the estimated span is the distance between base
  knuckles plus `0.255 × (Li + Lo) − 0.45 × max(0, Li − Lo)`, with
  `Li` for index and `Lo` for the other digit. This is a grip preference.
  Bone lengths, neck width and frets remain fixed.
  The optional `plan_frets` input `powerGrip` contains `ring` and `little`
  in metres (0.01–0.25 each) and `tuning` (one MIDI pitch 0–127 per
  open course, lowest first). Omission retains the original search.
- Apply the preference to two newly stopped guitar notes on adjacent
  courses tuned five semitones apart, with the higher note two frets up.
  Exclude open, held, dead, tied, sliding, legato, hammer, bent and
  vibrato notes. Measure between fret wires including capo and tapered
  spacing. The extra cost is the squared excess over the span in 6 mm
  units, capped at 4. Use the little-finger span for index and little
  and the ring span for closer pairs. Compute both costs once per eligible
  chord. No new search states or per-frame finger reassignment are needed.
  A written finger or the neighbouring grips may favour another pair.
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
  In a free stroke apply 72% of the planned wrist sweep. At the
  bridge use 68% of the swing in the heel rotation. Turn the grip
  in the string plane by −0.24 radians in free playing, fading to
  −0.03 at a loaded mute, in addition to the local pick angle. Move
  the elbow back over the bridge phrase. Leave more of the return to
  the forearm on the side of the arc toward thicker strings. At the bridge,
  solve the approach to the measured wrist and turn the grip toward the
  forearm by up to 0.225 radians in the string plane. The elbow pole also
  follows the player's wrist-to-middle-knuckle line on both arms.
- Keep the hand near a palm mute for 300 ms on each side. Fade this
  preference out over the following 500 ms. Overlapping windows combine
  by multiplying the two release amounts. Only the actual mute loads the
  heel. The nominal stroke centre is 47 mm from the bridge for the mute
  and 51 mm for a nearby open attack. The free heel lifts about 6 mm.
  On a muted return, once the blade clears the string plane, add up to
  0.75 mm of heel clearance over the next 3.4 mm of pick lift. This
  protects the short returns behind the saddles.
- Estimate the elbow once from the intended wrist and arm lengths.
  Turn the hand, wrist offset and blade around the tip through 41% of
  the angle between the middle knuckle direction and forearm on guitar
  and 59% on bass. Recompute the elbow with that offset. Fade the
  correction out near the bridge. The 4001 uses shared [pickup
  clearance](../../src/band/gear/model-instrument.ts) before the arm solve.

## Pick contact

The [grip](../../src/band/pick-grip.ts) uses the thumb pad and side of a
flexed index on opposite faces of a [1 mm blade](../../src/band/gear/plectrum.ts).
Measure posed skin against its outline at fit time. Adjust the two contact
depths toward 0.08 mm of overlap, with an offset search up to 4 mm if
needed. If the thumb base sits over 3 mm below the reference plane,
test three other pinch directions. Aim for 9 mm of visible tip. Slide the
hand back along the blade by up to 3.8 mm, halving that shift until both
absolute gaps are below 0.25 mm or keeping the original pinch. The grip
stays rigid on the stroke and return. The little-finger side of the measured
hand supports the heel where available. Skin compression is not simulated.

At the base of the middle, ring and little fingers the reference flexions
are 23°, 28°, 7° in free picking and 6°, 11°, 4° at the bridge. Modulate
by pressure and effort. Curl the outer joints progressively and fan the
little finger at its base by 12.6° to 13.2° with up to −2° of axial roll.
[Predict clearance](../../src/band/grip-clearance.ts) by interpolating
six skin samples across effort and bridge load. Rotate around the tip
toward the heel axis when needed. Allow the guitar clearance plane to
follow 57% of pick lift. For the second tilt on bass, reserve room for the next
attack and lower the clearance plane by 68% of lift beyond 7 mm. To do this,
combine the thumb and index with the three free fingers. Each projected
vertex limits tilt about the tip in two directions. Target 0.62 mm of
extra room and limit rotation to 0.258 radians in free playing, falling
to 0.018 radians with full bridge support.

The frame audit records blade gap, overlap, missing projections and
exposed length by face in `blade`. It reports the maximum angle between
the forearm and wrist-to-middle-knuckle line in `pickingWristMaxDeg`
and its time in `pickingWristPeak`. `pickingStrings` counts wire
overlaps for every right digit including the thumb. A missing blade
projection, absolute blade gap over 1 mm or right finger penetration
over 1 mm is a finding. These checks do not establish grip force,
audible muting or collision clearance for the complete body.

## Strings and fretboard

- [Motion](../../src/band/motion.ts) and [geometry](../../src/band/gear/index.ts)
  share metres, tapered spacing and the bridge as origin. The nut lies on
  positive X, the lowest course on positive Y and the audience on positive Z.
  Internal string 1 is the lowest. The display uses conventional numbering
  with the thinnest string first. The wire lies at `scale × 2^(-fret/12)`.
  Slides retain contact where possible, bends move laterally and muted
  notes suppress vibration. Tied bend curves follow the playback duration.
  An unlinked entry or exit slide spans up to three frets during the
  first or last quarter of the note. Contacts sliding the same way travel
  the same number of frets. The earliest stop at fret one above the capo
  or the last physical fret limits the whole group. Linked slides keep
  their written destinations.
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

## Wrist and finger fitting

- [Players](../../src/band/players.ts) solve the two arms and individual
  finger joints from measured segment lengths. The [pad fitter](../../src/band/skin-fit.ts)
  clips a 6 mm bearing segment against deformed hand triangles at each
  distinct grip. The minimum gap over each clipped interval occurs at
  an endpoint. The fitter samples 32 additional positions in the first
  quarter of an incoming slide and in the last quarter of a release
  slide held by the grip. On a bent chord also check each eighth of
  its duration before the grip starts moving. Rank candidates by the
  worst sampled error using the live pressure correction. In rests over 1.42 seconds after an
  unconnected release, the free fingers spread over 120 ms and the
  wrist relaxes into a lightly arched posture over 200 ms. The hand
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
  Stagger stops within the available fret lane, accounting for hand width.
  For a dead stroke or a lower-numbered finger sharing the same fret,
  limit the normal release delay to 2 ms. A free little finger may
  approach a loaded pair from up to 1.8 mm farther outside.
  [Hand measurements](../../src/band/fret-profile.ts) include index and
  middle lengths, thumb-to-index ratio and index-to-little knuckle span.
  The span blends narrow and wide poses over 42–49 mm. A fitted thumb
  can adjust by up to 12 mm behind the neck. The pad can roll toward
  the edge of a stop to clear a neighbouring vibrating course. During a
  transition, allow up to three lateral corrections of at most 0.68 mm
  each per adjacent course and recheck depth on the written wire.
  The [hand solver](../../src/band/palm.ts) tests curved
  and flattened poses with the measured hand. It scores palm and thumb
  clearance against a tapered neck, wrist deviation, reach, pad pressure
  and contact with neighbouring wires. A better candidate also passes
  through the same [adjacent skin test](../../src/band/finger-audit.ts)
  as the frame audit, with a cost of 3 for an intersection. If a digit
  folds into another in a non-barred shape, try a slightly higher arch
  with two amounts of forearm alignment. If the regular poses still
  fail and a finger is free, try two lower positions with the knuckles
  turned 0.16 radians to give that finger a path around a held stop.
  The second position adds 0.2 radians of roll for closer stops. Check
  the palm, thumb, wires and pads at each position. A grip with
  all four fingers occupied can approach a ringing open string more steeply.
  When the index is free, move support up to 6 mm towards the nut for
  a loaded little finger. Turn the palm under a short index barre with
  loaded middle and ring fingers. Fade that support at a full barre.
  A feasible pose is cached per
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
  Draw a loose [outer cuff](../../src/band/sleeves.ts) back only over
  an underlying surface. A separate cuff gathers 10% of a forearm
  length behind the wrist or 33.5% on the picking side with extended
  coverage. In a merged mesh, group connected surfaces around the wrist
  and test the covering layer and underlying arm independently. Gather
  eligible cloth to 20.5% without rewriting skin, bone lengths or face normals.
  Finger coverage along a short wire segment cannot certify all skin,
  clothing and neighbouring string clearances.

## Phrasing and strap

- [Body phrasing](../../src/band/phrasing.ts) uses each part's accents,
  entries, rests, strum width and position changes. The gaze prepares
  for large shifts. The feet stay planted while weight changes sides.
  The nominal strap drop is 23.5% of fretting arm length on guitar and
  25% on bass, capped at 134 mm. Starting neck pitches are 0.679 and
  0.736 radians. Start bringing the neck toward the shoulder at 84% of
  arm reach, decreasing to 79.5% as the scale-to-arm ratio crosses
  1.89–2.13. The instrument follows weight transfer with a 92 ms lag.
  The jack and camera sample the same pose.
  Before suspension, sample the picking wrist at 6 Hz. Use a single
  upward and inward shift for the performance. Aim for 90% arm reach
  at the 98.5th percentile of required travel and 92.3% at the peak.
  Limit travel to 52 mm on guitar and 37 mm on bass.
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
