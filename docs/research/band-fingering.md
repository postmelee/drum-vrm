# Fretting and picking evidence

The [fret planner](../../crates/fret-engine/src/lib.rs) takes authored string
and fret pairs and fills in missing fingers and pick direction. Several grips
can produce the same written chord. Treat these assignments as performance
choices until the player confirms them.

## Why solve a sequence

- [Itoh & Hayashida, 2004](https://doi.org/10.1541/ieejeiss.124.1396)
  formulated a multistage search for single-note guitar fingering. They
  considered finger order and travel between strings and frets. Our
  [search](../../crates/fret-engine/src/fingering.rs) keeps strings fixed
  and evaluates simultaneous grips. A short shift now may avoid a much
  longer one at the next attack.
- [Heijink & Meulenbroek, 2002](https://pubmed.ncbi.nlm.nih.gov/12446249/)
  recorded classical guitarists' left-hand movement and sound together.
  Joint posture, timing and finger placement affected performance. Here
  the score clock stays fixed. We penalize spread in metres using the
  instrument scale and capo. Rig reach still needs separate measurement.
- [ElKoura & Singh, Handrix, 2003](https://www.dgp.toronto.edu/papers/gelkoura_SCA2003.pdf)
  address interacting fingers and multi-target contact, including the
  index barre. A planner finger can span multiple strings at one fret.
  A barre cannot cut across an intervening sounding open string or a
  lower stopped note. A repeated finger label alone cannot establish
  that the rendered pad covers all of its targets.

## Player technique and interpretation

- [StudyBass, fretting](https://www.studybass.com/lessons/bass-technique/fretting/)
  explains placement close behind the wire, relaxed shifts, and the
  index–middle–little alternative to one finger per fret. The bass model
  favors that shorter span near the nut. The fret gaps narrow toward
  the body. During an open-string interval the hand can approach the
  next position without pressing the open string.
- [Mike Stringer on shifting barre chords](https://www.guitarworld.com/lessons/artist-lessons/mike-stringer-spiritbox-video-lesson-shifting-barre-powerchords)
  demonstrates shared-finger grips while changing position and applying
  hammer-ons. Preserve the finger on a tied or sliding string when feasible.
  A [hammer-on or pull-off](https://www.justinguitar.com/guitar-lessons/legato-experiments-mm-012)
  changes the stopped length without a fresh pick. A mixed chord can still
  require a pick on another string.
- [Guitar Lesson World, picking techniques](https://www.guitarlessonworld.com/lessons/picking-techniques/)
  describes the downbeat and subdivision relationship in alternate strumming.
  [Yamaha's bass guidance](https://hub.yamaha.com/guitars/bass/seven-ways-to-become-a-better-bass-player/)
  distinguishes picked attacks and unused-string muting. We infer pick phase
  from the quarter-note grid and nearby attack spacing. Explicit directions
  take priority on attacks. A tied or legato-only frame has no pick stroke.
  Palm muting, dead notes and string choice remain separate fields.
- [JustinGuitar, deliberate muting](https://www.justinguitar.com/guitar-lessons/muting-strings-deliberately-b2-804)
  illustrates selective damping. One implementation here estimates a
  spare-finger touch when a pick sweeps over an omitted middle course.
  This is a visual choice. It cannot establish how a particular player
  muted the instrument or whether the recording used a continuous stroke.

## From targets to movement

- [Pérez-Carrillo, 2019](https://www.frontiersin.org/journals/computer-science/articles/10.3389/fcomp.2019.00008/full)
  studies picking gestures using motion and sound. Approaching a string,
  making contact and leaving it are separate events. Our right hand
  follows an arc across the selected courses and clears them on its
  return. The pick trajectory is a geometric estimate. A shared attack
  across several courses still takes a finite time.
- [Forearm mechanics, Troy Grady](https://troygrady.com/reference/motion-mechanics-reference/forearm-mechanics/)
  shows the combination of forearm rotation and wrist movement. Split the
  pose between the elbow, forearm and hand while constraining the thumb
  and index finger to the rotating pick. At a double-stop, let common
  vibrato motion move the wrist and preserve the spacing between pads.
- [Instructed timing and body posture in guitar and bass playing in groove performance](https://doi.org/10.1177/10298649231182039)
  treats sound-producing and ancillary movement separately. The standing
  rig anchors the feet, anticipates shifts and lets changes in performance
  density affect the torso. Body sway alone cannot identify the timing
  of an attack. The solver never moves a score event to follow a gesture.

The scale lengths, span thresholds, transition weights and subdivision
tolerances are engineering choices. The sources above inform the design.
No third-party recordings, exercises, code, weights or motion datasets
enter the planner. The [synthetic tests](../../crates/fret-engine/tests/planner.rs)
check preservation and continuity independently of a recording.
