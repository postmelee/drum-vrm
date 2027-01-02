# String parts and pick grip

Local checks on the integration baseline `be17708a60b3`. The input was a
private three-part Guitar Pro performance with a matching MIDI, recording,
four VRMs and a shared Drum Studio part. All takes, screenshots and source
files stay outside the repository. See the [part contract](../../specs/architecture/band-strings.md)
and [drum hand-off](band-drum-part.md).

## Round trip

Read the source Guitar Pro file again and check all five tracks against
the supplied MIDI across 136 bars. Remeasure the guitar players, run
the fret planner and compare all three prepared parts. The complete
serialized parts, their edit source IDs and the vocal timeline matched.
The recording and MIDI bytes matched the supplied files.

Save different edits on the two guitars and bass. Test per-track imports,
a batch in reverse order, files included by the command line, and single
track resets. Compare the two arms and all finger joints, the instrument,
pick, rig root and fret target in world space. At 32 samples per player,
including reverse seeks, all 40 matrices matched between the editor and
stage with the included edits. A paired page opened on the bass at
60.375 s after exchanging the two guitar models and changing the stage
order. All 640 matrix components matched there as well.

## Editing a held dyad

Replace a middle and little finger grip on the second guitar with
index and little. The little finger stays on the same string as the
other finger changes back. Initially the free ring finger intersected
the little finger at 11 samples. Lowering the knuckles reduced this
to three. Turning the knuckles as well cleared the transition.
Compare the direct edit, the reopened part and the same part loaded
into Band Studio. Over 145 samples at 120 Hz, all 5,800 world matrices
matched exactly. Render 108 frames around the change using the fret
camera and inspect the finger exchange. The render manifest matched
all three exported part digests and the imported drum motion.
None of these edits went into the default performance.

Apply each power chord shortcut across both guitars, propagating ties
and connected slides as in the editor. The test covers 256 dyads on
one guitar and 10 on the other. With index and little forced throughout,
three grips in the tighter part of the neck needed additional palm roll.
The two extra poses are tried only after the regular search encounters
an intersection and cannot find a clean grip. Repeat with index and ring
at 24 Hz and with index and little at 60 Hz. Both passes had zero fit
fallbacks and no detected finger intersections.

## Hand contact

For the 168 downpicked palm mutes, project the posed hand triangles
onto each marked course in the first 30 mm from the bridge. Sample the
wire top with local taper and gauge at the attack. The two-course mutes
gave 336 samples. The range was −0.28 to −0.06 mm. This small geometric
overlap is consistent with the intended contact. It does not quantify
muting or pressure. A trial that minimised wrist angle alone lifted
the heel off one of the two courses, so the elbow now moves back over
the phrase and the loaded wrist retains its bridge alignment.

Check the same mutes with the actual band accents by bisection within
each downstroke. At each course, find the time when the tip crosses its
centre line. The crossings can be 18.1 ms either side of the chord time.
In all 336 cases the heel reached that course between 3.22 and 7.56 mm
from the bridge. The signed distance there was −0.35 to −0.15 mm.

## Motion comparison

Use the same four rigs, gear, input times and recording map in both
versions. At 60 Hz, sample the full 15,456 frames. Bend is the unsigned
angle between the elbow-to-wrist and wrist-to-middle-knuckle vectors.
Step is the shortest rotation of the wrist relative to its parent from
one sample to the next.

| Player | Peak bend, before → after | Peak step, before → after | Shortest exposed tip |
| --- | --- | --- | --- |
| Guitar 1 | 36.99° → 28.60° | 12.72° → 6.97° | 8.44 mm |
| Guitar 2 | 32.33° → 21.20° | 12.90° → 6.96° | 8.55 mm |
| Bass | 15.06° → 11.69° | 2.14° → 1.83° | 6.02 mm |

The elbow carries more of the return. The largest elbow speed increased
from 0.95 to 1.35 m/s on the first guitar and 0.98 to 1.55 m/s on the
second. On bass the peak step of the blade in instrument space rose from
2.40° to 3.55° while the wrist step fell. Compare the blade from the side
as well as the front. Examine the thumb and index across a return, then
the free fingers while the bridge takes the load.

Across 1,931 grips the existing attack checks reported no unresolved
contacts. Over the film grid the maximum absolute fretting pad error
was 0.395 mm or less. The grip retained contact with both pick faces.
Maximum overlap with either face was below 0.089 mm. The three
fretting-side pairs, four picking-side pairs and picking fingers
against the strings had no detected intersections. The adjacent-digit
test excludes the web and the first 12 mm around each knuckle.
These are geometric observations for this cast. The tests cannot
establish playing comfort or rule out collisions elsewhere.

Repeat the audit with the audience and a half-frame offset of 1/120 s.
Another 15,456 samples gave no findings. The largest bends on this grid
were 28.64°, 21.26° and 11.69° respectively. The two grids both preserved
the 27 imported stick adjustments with zero unresolved paths.

Compare the default performance before and after extending the search
for manually edited grips. Hash the 40 world matrices for each of the
three players in 22 consecutive batches over the 15,456 film frames.
All 1,854,720 transforms matched exactly. Repeat the 60 Hz contact check
with four changes spread across three imported parts and the same
drum corrections. That run also had no findings or finger intersections.

## Playback

Exercise Korean and English layouts down to 320 CSS pixels. Check the
power chord shortcut, mute locks, search, undo, reload with different
gear and both file-based and included edits. Compare 64 camera cues per
room, manual pick close-ups, reverse seeks and the restored drum part.
Both full films have the original cue order, default instruments and
the lead guitar singing. An additional 24-second edit follows all three
players through the transition into palm muting.

Decode both 1920 × 1080, 60 fps films and the close-up. Each video
packet maps to its frame time within 5 μs. All three decodes had zero
flat or adjacent duplicate 96 × 54 luma samples. Check the midpoints
of all 64 shots per room and 64 evenly spaced close-up frames visually.
The stereo decodes of the full films matched the preceding performances.
Neither channel had a lag in any of 256 active one-second windows against
the supplied recording. Two quiet windows were excluded. The track is
the original mix and all edits are visual.
