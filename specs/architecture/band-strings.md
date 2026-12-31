# Guitar and bass performance

**English** · [한국어](band-strings.ko.md)

These rules govern the string players in [Band Studio](band-stage.md).
The [contact checks](band-stage.md#checking-fretboard-contact) measure the resulting motion.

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
  The thumb pad and the outer edge of the curled index bear on opposite
  sides of the pick. The knuckle and wrist blend into the mute together.
  Curl the outer two joints progressively from middle to little. At
  the base joints, blend from 24°, 28° and 26° in free picking to 5°,
  12.4° and 3.8° in the bridge posture before pressure and force offsets.
  Fan the little finger out by 12° at the base only. Roll that joint
  around its own axis by up to −2° as the hand moves into the bridge
  posture to maintain contact along the heel. In a free stroke the grip turns by
  −0.24 radians around the pick tip in the instrument plane. Fade this
  turn to zero as the heel takes the load. The heel uses the little-finger
  side of the measured skin where available, with a 41.2 mm nominal
  lever. Schedule less wrist rotation on the side of the arc toward the
  thicker strings. The soft pads can overlap the blade slightly. Skin
  compression is outside the model.
- Keep the hand near a palm mute for 300 ms on each side. Fade this
  preference out over the following 500 ms. Overlapping windows combine
  by multiplying the two release amounts. Only the actual mute loads the
  heel. The nominal stroke centre is 47 mm from the bridge for the mute
  and 51 mm for a nearby open attack. The free heel lifts about 6 mm.
  On a muted return, once the blade clears the string plane, add up to
  0.75 mm of heel clearance over the next 3.4 mm of pick lift. This
  protects the short returns behind the saddles.
- For a free bass stroke, estimate the elbow once using the intended wrist
  and arm lengths. Rotate the hand, wrist offset and pick together about
  the tip through half the angle between the middle knuckle direction and
  the forearm. Recompute the elbow with that offset. Fade out the correction
  as the grip takes up its bridge posture. The 4001 still uses the shared
  [pickup clearance](../../src/band/gear/model-instrument.ts) before the arm solve.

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
  slide held by the grip. It checks the landing and approach with the
  live pressure correction. In rests over 1.42 seconds after an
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
  The [hand solver](../../src/band/palm.ts) tests curved
  and flattened poses with the measured hand. It scores palm and thumb
  clearance against a tapered neck, wrist deviation, reach, pad pressure
  and contact with neighbouring wires. A better candidate also passes
  through the same [adjacent skin test](../../src/band/finger-audit.ts)
  as the frame audit, with a cost of 3 for an intersection. If a digit
  folds into another in a non-barred shape, try a slightly higher arch
  with two amounts of forearm alignment. A grip with all four fingers
  occupied can approach a ringing open string more steeply.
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
  A separate, loose [outer cuff](../../src/band/sleeves.ts) can be drawn
  back from the wrist if an underlying surface covers the joint.
  With continuous inner coverage further up the forearm the picking
  cuff gathers 33.5% of forearm length behind the wrist. Otherwise
  an eligible cuff draws back by 10%. Skin and bones keep their lengths.
  Finger coverage along a short wire segment cannot certify all skin,
  clothing and neighbouring string clearances.

## Phrasing and strap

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
