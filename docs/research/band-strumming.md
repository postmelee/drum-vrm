# Strumming and picked bass

This note updates the stroke precedence described in the earlier
[fretting study](band-fingering.md). The [stroke planner](../../crates/fret-engine/src/picking.rs)
receives the written TAB after fretting. It chooses one direction for each
existing attack and leaves the strings, contact times and left hand intact.

## Counting the unsounded strokes

[Patrick MacFarlane's picking lesson](https://www.guitarlessonworld.com/lessons/picking-techniques/)
describes how a downstroke on the count alternates with an upstroke between
counts. In a sixteenth-note passage the hand moves twice as fast, so the
halfway subdivision also falls on a downstroke. [Riff Ninja's fourth example](https://www.riffninja.com/beginner-strumming-patterns-for-guitar/)
demonstrates two successive sounding upstrokes with a silent downstroke
between them.

The six attacks in this common four-beat exercise follow from their
placement on the eighth-note grid. D and U describe the pick's travel.

| Count | 1 | 1 & | 2 | 2 & | 3 | 3 & | 4 | 4 & |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hand | D | U | D | U | D | U | D | U |
| Contact | D | · | D | U | · | U | D | U |

The planner omits silent passes from the attack list. The renderer can
return over the strings without sounding them. Six consecutive eighths
have six alternating contacts. Starting the same rhythm on an upbeat
also changes its direction sequence.

- The planner derives the phase from the performed quarter-note position.
  An attack at the first or third sixteenth within a beat, counting the
  beat itself as zero, signals a faster pulse. Nearby chords can maintain
  that pulse through a missing stroke when the pattern resumes promptly.
  A late swung eighth normally returns upward. Irregular quick notes can
  alternate from the last played direction.
- [Justin Sandercoe's strumming guidance](https://www.justinguitar.com/guitar-lessons/why-is-strumming-so-hard-aw-001)
  contrasts the usual bass-string emphasis of a downstroke with the lighter
  strings often caught on a return. Here a detached broad chord including
  the low courses can restart down after a rest. A pickup paired with the
  next count retains its offbeat phase. Every authored course stays in the
  strike.

## Muting, ties and bass

[Jamie Hunt on downpicking](https://www.guitarworld.com/lessons/techniques/downpicking)
describes clearing the wire on the return between successive downstrokes.
[Mike Stringer's technique demonstration](https://www.guitarworld.com/lessons/artist-lessons/mike-stringer-spiritbox-jaded)
also illustrates alternating fast pairs within a largely downpicked part.
Playing **every palm-muted attack down** is a deliberate performance style
in this project. Players can make other choices.

1. A tie or legato destination consumes no pick. A simultaneous new contact
   on another string still counts. A dead touch and palm muting have
   independent flags.
2. A palm mark on any newly attacked course makes the stroke down. If the
   input marks an upstroke, the original GP and the parsed input retain
   it. The performed frame gets a downstroke and a warning identifies the
   zero-based frame, score time and original direction.
3. Other written strokes take priority over inference. A sustained voice
   cannot dictate the direction of a different active voice.
4. [TalkingBass on plectrum technique](https://www.talkingbass.net/bass-technique-pick-for-beginners/)
   covers short picked runs, upstroke articulation and bridge-side muting.
   A single-note bass run alternates consecutive short attacks from the
   last performed stroke. A longer gap gives the hand a fresh downstroke.
   No chord sequence is imposed on the bass line.

## Grip during a stroke

Both [Fender's grip lesson](https://www.fender.com/articles/techniques/get-a-grip-how-to-hold-a-pick)
and the TalkingBass demonstration above place the pick against the side
of a bent index finger. The thumb bears on the opposite face. Keep some curl in the free
fingers and leave room for a palm mute. The [hand
solver](../../src/band/pick-grip.ts) places the index knuckle in blade
coordinates before solving both digits. Their contact points fall partway
along the distal segments, leaving the tips free to extend past the pick.
The little-finger edge takes the load at the saddles. Letting that edge
serve as a pivot allows the blade to clear the strings on a return
while the heel stays in place. The [clip comparisons](band-fingering.md#reading-movement-from-performance-clips)
also informed the division of travel between the wrist and forearm.

Free strokes and palm muting need different neutral poses. Turning the
grip in the plane of the strings about the pick tip reduces the lateral
angle of the wrist while keeping the tip trajectory and pinch intact.
Applying that turn after the palm landed lifted one edge off a muted
course in a comparison. Fade the turn out as the heel takes the load.
To reduce wrist bend on a muted return, let the forearm carry more
of the motion toward the bass strings. Check the blade against all
courses during the sweep, then check the heel against the marked courses
at the attack. A correct path for either contact alone misses the other.

[Yamaha's illustrated right-hand lesson](https://sheetmusic.jp.yamaha.com/blogs/how-to/ggg056)
compares grip depth and the effect of opening or closing the remaining
fingers. We use a rounded, relaxed shape between the two extremes. The
outer fingers open as the hand rests at the bridge. Check the exposed tip
and both bearing surfaces from the side and then follow the hand through
a return. A static front view can hide space between a pad and the blade.
On bass a clearance correction that disappears as soon as the tip clears
the wire has to be applied again on the next attack. Keeping clearance
through the return removes that extra rotation. The measured angles and
skin margins are engineering choices for the rigs under test.

Grid tolerance, neighbourhood size, arm recovery and the estimate of rest
length from local time and beat spans are engineering choices. The input
does not specify a unique player's gesture, accent or subdivision at every
instant. [Synthetic Rust tests](../../crates/fret-engine/tests/planner.rs)
exercise the direction rules and [GP7 round trips](../../tests/band-score.test.ts)
check the notation boundary. The implementation uses no recordings,
transcriptions or source code from these teaching materials.
