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
- [Classical Guitar Academy](https://www.classicalguitaracademy.co.uk/left-hand-position-and-technique)
  and [Classical Guitar Shed](https://classicalguitarshed.com/left-hand-guitar-position/)
  demonstrate how curved fingertips and thumb support behind the neck
  work together. Treat the long index barre separately from a curved
  single stop. During a change of barre width, allow the knuckles and
  wrist to turn while a shared stop can remain down.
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
  from the quarter-note grid and nearby attack spacing. [Strumming rules](band-strumming.md)
  retain written strokes except for the requested palm-muted downstroke.
  A tied or legato-only frame has no pick stroke. A dead touch and a
  palm mute remain independent.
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

## Separating the little finger from a loaded ring finger

The pad can land in the right place while the middle joint passes
through its neighbour. We compared bending directions with the same
stops and checked adjacent finger triangles away from their shared web.
Moving the ring finger toward the middle finger sometimes transferred
the contact there. Directing just the little finger slightly outward
preserved the stop. A little clearance helps during the approach,
then the offset can grow as the finger curls under load. Fade that
offset away as the ring finger lifts or the little finger lies across
several strings. The [direction function](../../src/band/motion.ts)
uses continuous pressures so the change is reversible on a seek.

A neighbouring pad can force a shared stop to move along the same
fret. A test based solely on millimetres between old and new pad
positions treated some of these rolls as releases. Use the assigned
digit, first course and fret to identify an ordinary shared stop,
and move the loaded point with the finger. Keep separate treatment for
slides and rests. On approach to a held ring finger, a small outward
arc of the little finger also reduces contact between their middle
joints. Measure it during the change, even when both endpoints look
clear.
See the [measured trade-offs](../verification/band-motion.md).

## Balancing strap length and neck pitch

- [Portnoy, Cohen & Ratzon, 2022](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0262207)
  measured 25 guitarists playing the same passage seated and standing.
  Sitting involved greater right shoulder abduction and left wrist radial
  deviation. This supports checking both arms and the torso together.
  The study does not establish a preferred strap length.
- [Genani, Dekker & Molenbroek, 2013](https://www.humanfactors.nl/artikel/download/66)
  discuss the tendency of a long strap to let the neck dive, particularly
  with the longer bass neck. Their prototype also changed the instrument
  geometry. The wrist results cannot be attributed to strap length alone.
- [StudyBass on holding the bass](https://www.studybass.com/lessons/bass-technique/holding-the-bass/)
  recommends finding a neck angle and then adjusting height to let the arms
  hang easily while maintaining access to the first positions.

In the animation, lowering the bridge can let the picking elbow descend.
It can also force the fretting hand to reach farther. Compare several
drops with a steeper neck, measuring both wrists, upper arm inclination,
wrist reach, contacts at the nut and clearance around the body. Our
wrist measure is the angle between the forearm and the line from the
wrist to the middle knuckle. It combines several anatomical motions.
Upper arm inclination is measured from the downward vertical. Neither
proxy is directly comparable to a clinical joint angle in a paper.

The [strap](../../src/band/strap.ts) bears on the moving torso and holds
both buttons. It estimates a load-bearing length over the performance
before playback. A small height correction follows the player's shoulder.
The hand can still guide the neck through a reach. The same transform
drives the sockets, camera and hand targets even on a backward seek.

A level strap fitted to the torso alone can bury an edge in a sleeve
or leave it suspended outside the shoulder. Include the upper sleeve
in the bearing measurement with the elbow lowered. Compare the heights
needed for several crosswise slopes over the full width. Fix the seam
and adjuster by distance from that bearing so they do not slide with
each stroke. The padded underside can sink slightly into a jacket.
This is a visual approximation of a loaded strap. The electrical leads
retain their separate gravity and contact simulation.

## Reading movement from performance clips

We looked at short, silent sequences alongside the rig, frame by frame.
A point in a recording has no known physical scale. These comparisons
test the direction and relative distribution of movement. They provide
no prescription for joint angles, travel in millimetres or timing at a
particular tempo.

| Reference and inspected frames, starting at zero | Observation | Application |
| --- | --- | --- |
| [Troy Grady's wrist demonstration](https://troygrady.com/reference/motion-mechanics-reference/identifying-wrist-motion/), Andy Wood loop, 0–3 | The bridge stays put and the back of the hand travels farther than the forearm. | Rotate the hand around the wrist on a compact stroke. Transfer more travel to the forearm when sweeping a chord. |
| [Picking and strumming close-up](https://tenor.com/view/playing-electrical-guitar-tim-henson-guitar-solo-performing-guitarist-gif-26204414), 0–8 | A narrow hand motion opens into a wider stroke carrying the forearm. | Vary sweep width, turn and pick angle with course count and available recovery time. |
| [Fretting close-up](https://tenor.com/view/rocking-out-cole-rolland-playing-guitar-plucking-chords-making-music-gif-26835690), 9–20 | While one finger stays near its stop, the other digits approach and curl at different times. | Hold common stops, separate release and placement and leave spare fingers near the board. |
| [Bass performance](https://tenor.com/view/bassist-playing-bass-guitar-electric-bass-might-be-right-white-reaper-gif-14364232), 0–11 | The hand rolls near the pickups while the headstock has a wider arc than the instrument body. | Couple the bridge to the strap and let the neck respond to a shift and recoil. |
| [Bass and gaze](https://giphy.com/gifs/polyvinylrecords-generationals-gatekeeper-reader-as-detective-lP3x2fssVQnoiiuD3a), 2, 7, 12, 17, 22, 27 | The low-position grip changes before the player's head finishes turning. | Give the gaze, torso and hands separate timing. |

We checked the two clearest examples by matching square patches of
luminance to frame zero with zero-mean normalized cross-correlation.
Coordinates are pixels from the upper left. Each tuple gives the centre,
patch radius and search radius. The ranges below are peak to peak on
the image's vertical axis.

- In the 480 × 270 wrist loop, the bridge (257, 228, 10, 8) moved 0 px,
  the cuff (137, 164, 16, 7) and forearm (194, 163, 17, 7) each moved
  1 px, the hand (306, 169, 13, 15) moved 10 px and the knuckle
  (294, 204, 14, 19) moved 9 px.
- In the 498 × 280 bass excerpt the body (200, 193, 10, 10) moved
  3 px and the headstock (342, 101, 9, 12) moved 13 px. By frame 9
  they were moving in opposite directions relative to frame zero.

Perspective, occlusion, camera movement and editing can all change
those measurements. The motion planner does not fit a skeleton to a
performer. [Anchor fingers](https://www.justinguitar.com/guitar-lessons/how-to-use-anchor-fingers-b1-109)
and [bass pick technique](https://russrodgersbassguitar.com/blog/using-a-pick)
provide independent teaching context. The mute uses the edge of the
hand near the saddles as its pivot. A returning pick passes above
the string plane. Downstrokes and upstrokes on an even grid can
sound a syncopated pattern by missing selected passes.

The scale lengths, span thresholds, transition weights and subdivision
tolerances are engineering choices. The sources above inform the design.
No third-party recordings, exercises, code, weights or motion datasets
enter the planner. The [synthetic tests](../../crates/fret-engine/tests/planner.rs)
check preservation and continuity independently of a recording.

## Reach, bridge contact and a shared mic

- The [Sound House power chord lesson](https://www.soundhouse.co.jp/en/contents/column/index?post=2478)
  demonstrates both ring and little finger options. For an undecorated
  fifth on neighbouring strings, compare the actual separation at the
  written frets to two estimates from the player's rest hand. A longer
  finger can help offset a narrower gap between the base joints. Share
  this cost with the existing search so a later change of position can
  still influence the choice. Preserve explicit fingers and the common
  scale, string paths and hardware of the selected instrument.
- In [Punkettaro's palm mute demonstration](https://commons.wikimedia.org/wiki/File:Palm_mute_by_punkettaro.gif)
  the spare fingers open as the side of the hand comes to rest by
  the bridge. The [Guitar World lesson](https://www.guitarworld.com/lessons/techniques/palm-muting)
  describes how the bearing point changes the result. Separate pressure
  on the strings from distance along them. Between alternating muted and
  ringing notes, lift the heel while keeping the wrist in the same area.
  Measure each course on the actual mesh. The edge of the palm can move
  when a joint that shares its skin rotates, even with an identical wrist.
- In the [White Reaper close-up](https://tenor.com/view/bassist-playing-bass-guitar-electric-bass-might-be-right-white-reaper-gif-14364232)
  the hand rolls relative to the cuff in a confined arc. Compare that
  with the [Andy Wood wrist loop](https://troygrady.com/reference/motion-mechanics-reference/identifying-wrist-motion/)
  above. Let the pick stay at the string crossing and allow the elbow
  to share the turn. A straight line throughout a sweep would remove
  useful wrist motion. Check both the peak and the distribution over all
  strokes, including the return from the lowest course.
- In the [fretting close-up](https://tenor.com/view/rocking-out-cole-rolland-playing-guitar-plucking-chords-making-music-gif-26835690)
  the idle fingers approach in stages. Inspect their path between
  attacks, including releases, grouped slides and the final approach
  from a rest. Two fingertips can be clear while their proximal segments
  cross. Measure the deformed surfaces on each side of the hand.
- In [this singing bass player excerpt](https://tenor.com/view/bassist-bass-guitar-rickenbacker-bass-music-performing-gif-14311141)
  the head and shoulders change their relation to the fixed microphone
  while the hands continue to play. Apply the approach to the torso
  and rig before solving either arm. Use note activity to time the
  movement and leave the microphone in the same place through the break.

These are qualitative observations from public player demonstrations.
The numerical fit and checks are specific to the [local study](../verification/band-playing-fit.md).
No footage or performance data from those clips is included.
