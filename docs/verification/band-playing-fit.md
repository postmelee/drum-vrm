# Four-player band and hand fit

Local measurements on 2026-12-31 UTC. The comparison starts at `fe1d23a`,
which brings the motion from `059e0cd` into the `f51d28b` integration
catalog. The candidate is the hand and vocal work following that merge.
The previous [motion study](band-motion.md) tested a different instrument
set. Use the paired numbers here for this hardware. Private scores, audio,
actors, analysis traces, browser captures and movies stay outside Git.

The review used arm64 macOS 26.5.2, Node 24.15.0, Rust 1.94.1, installed
Chrome and FFmpeg 8.1. The catalog's single preferred rig matched the
drummer. Compare these [technique observations](../research/band-fingering.md#reach-bridge-contact-and-a-shared-mic)
with the [motion contract](../../specs/architecture/band-strings.md) and
the [contact checks](../../specs/architecture/band-stage.md#checking-fretboard-contact).

## Input and timing

- Prepare the same Guitar Pro, optional MIDI and recording on both sides.
  Select TL62B, Jazzmaster, 4001 and Ludwig for both takes. Use the same
  instrument builds, three string players and drummer on both sides.
  On the candidate the first guitarist sings into a stationary boom mic.
  The baseline has a separate fifth actor. Render the same performance
  times, using the supplied recording as the sole audio source.
- Independent preparation from the score and preparation with its companion
  SMF matched all 6,744 note-ons across 136 bars. The rebuilt time map
  contained 1,007 points including 974 drum anchors. Of those groups 931
  were near recording transients. This records coverage of the alignment
  procedure. It does not guarantee that every recorded string attack is
  sample-aligned with its score counterpart.
- All 1,609 drum hits survived with their original timing. The shared
  clearance pass reported 23 turns, zero unresolved pairs and no drum
  diagnostics. Comparing all 77 output fields at 30,912 times at 120 Hz
  in reverse order reproduced the prior drum poses after the WASM rebuild.
- All 168 muted attacks were downstrokes. At bar 65 the six attacks
  starting at 120.84 s followed down, down, up, up, down, up.
  The comparison used the recorded subdivisions and retained the
  silent strokes in the motion. No new audio was synthesized.

## Choosing the chord

The two guitar rest poses gave index–ring and index–little span estimates
of 58.21 and 67.93 mm on the first instrument and 57.69 and 67.31 mm
on the second. These estimates inform the planner. They do not measure
the maximum stretch of the performers in the reference clips. The engine
retained the instrument dimensions and existing set of finger candidates.

On the first guitar the 256 eligible dyads changed from 203 index–ring
and 53 middle–little to 98 index–ring, 105 index–little and 53
middle–little. These were the only changes to finger assignments.
The second guitar kept all ten middle–little dyads. The bass retained
its earlier assignments. Synthetic checks cover an explicit fingering,
different reach and tuning, the capo, the G/B break and the arrangement
of joints under rotated and scaled parents in both VRM versions.

A local preparation benchmark read the two rigs 15 times. Median elapsed
time for the pair was 5.29 ms. After eight warmups, 42 paired WASM runs
alternated order, passing prepared JSON for both guitar parts at 784
and 492 frames. The median paired difference with reach scoring enabled
was +1.84 ms. Individual differences ranged from −43.92 to +87.79 ms
on the shared host. These observations describe one run. No additional
search occurs in the playback loop.

## Checking the hands

At 60 Hz the complete take has 15,456 output instants. At each one,
evaluate both hands on all three actors including rests. For each hand
compare adjacent non-thumb digits on the skinned geometry. Omit the
shared web within 12 mm of the base joint as defined in the contract.
A count in the following table is one pair of neighbouring fingers at
one sampled time with at least one crossing. The same instant can count
for multiple pairs. Use the same mesh for both sides of each comparison.

| Instrument | Fretting hand before | After | Fretted pad samples | Worst pad gap after | Largest early seating |
| --- | ---: | ---: | ---: | ---: | ---: |
| TL62B | 984 | 0 | 30,223 | 0.229 mm | 0.753 mm |
| Jazzmaster | 1,249 | 0 | 24,201 | 0.394 mm | 0.368 mm |
| 4001 | 1,231 | 0 | 6,690 | 0.078 mm | 0.596 mm |

All 18 pairs, nine on each side, had all 15,456 samples on the candidate.
All 208 distinct fretting shapes fitted without fallback. No pad missed
its projection, no unrelated finger obstructed a sounding wire and all
62 skipped inner courses on guitar two had an inferred damping touch.
The maximum gap for those touches was 0.038 mm. Peak wrist reach error
and pick pinch error were below 0.001 mm. Left palm and thumb overlap
with the neck stayed below the 1 mm reporting threshold.

A separate pass on the first revision exposed ring–little crossings in
the picking hands on all three players. On the first player's hand at
38.233 s, eight index–middle triangle pairs had no shared vertices.
Changing which faces counted would have hidden the problem. We opened
the middle knuckle during a bridge approach and splayed the base of
the little finger. All three picking hands now had zero adjacent
crossings across the full output grid. The tests exclude thumb contact
with the blade, coplanar contacts and intentional skin overlap at the grip.

The focused retest included 1,296, 105 and 140 poses respectively on
the three instruments. Without a small roll about the first segment of
the little finger, 64 of the 168 muted attacks missed at least one
intended contact. At −2° in the bridge posture all 336 intended contacts
were present. The 66 immediate releases had at least 5.66 mm of heel
clearance. A hardware subset of 611, 42 and 51 poses found no free
digit crossing a string or static metal part. The closest measured
clearance along the TL62B surface normal at the heel was 0.16 mm.
These are finite geometry checks with a rigid skin model.

We also sampled six passages at 240 Hz starting at recording times
37.3, 45.8, 81.4, 112.2, 124.8 and 133.6 seconds. The respective frame
counts were 504, 216, 288, 336, 312 and 408. The same hand, pad and wire
checks passed at those times.

We repeated the whole grid with a 1/120 s offset. The resulting 30,912
combined instants cover every frame and midpoint. All three hands on
each side passed the same adjacent-pair checks. The offset grid alone
had no wire or pad findings. Every pad error was below 0.395 mm.
These checks are discrete. They do not cover continuously swept volumes
or prove clearance against all clothing, props or other skin.

## Where a release happens

For the 132 adjacent muted and ringing changes (66 each way), compare
strike-centre locations and rotations in the instrument frame. With
the same attacks, the median change along the strings fell from 52.36
to 4.24 mm, wrist displacement from 79.25 to 14.92 mm and rotation
from 77.15° to 10.36°. The two techniques still have distinct heel
pressure, pick angle and wrist position. The free hand recovers more
of its usual stroke position when no nearby note calls for muting.

The right wrist measure is the unsigned 3D angle from elbow–wrist to
wrist–middle knuckle. The two segments point in the same direction
at 0°. This projection is useful for comparing the same rig and
instrument. It does not isolate an anatomical flexion axis.

| 4001 right wrist | Median | 95th percentile | Maximum | Frames over 20° |
| --- | ---: | ---: | ---: | ---: |
| Before | 26.13° | 41.16° | 52.17° | 11,755 |
| After | 6.78° | 11.24° | 15.06° | 0 |

The largest bend in the main grid occurred at recording time 125.400 s.
The offset grid peaked at 15.01°. The hand and pick rotate together
about the same tip. The elbow travels more. Over the complete take
the maximum change in local wrist orientation between adjacent 60 Hz
frames fell from 6.08° to 2.14°. The largest instantaneous wrist speed
rose from 0.59 to 0.64 m/s, while its 95th percentile fell from 0.32
to 0.29 m/s. The arm still has to reach the strings.

## Singer, stage and seeking

The score provided 296 vocal events. One singer shared the first guitar
rig and one stationary mic. Over 5,687 active vocal samples the estimated
neutral lip point was 38.1–54.0 mm from the outside of the grille
(median 47.0 mm). The grille centre stayed fixed and the feet stayed
planted. The mouth follows a pitch and duration envelope using the VRM
`aa` expression. It does not use lyric phonemes or isolate a recorded voice.

In an offline browser both the stage and the crowd version opened with
the four expected performers, three cables, three straps, the same
default instruments and 64 cuts. The camera menu offered 20 choices
or 23 with an audience. We revisited 16 out-of-order recording positions
and compared 19,535 values per pose, including finger transforms, moving
jack locations, grille and mouth, cable and strap vertices.
All values repeated exactly. Four selected camera images per variant
matched across a seek away and back. We swapped the guitars, selected the
original bass and Gretsch kit and reopened in the other language. The lens,
shot side, manual view and playback time survived in both variants.

The floor had 228 people and seven openings. The separate marker audit
checked 3,523,968 audience poses and 34,751,956 pairs over the take
with zero reported exceptions. This measures the selected points and
contact proxies in the [floor study](club-floor.md).

Two additional takes exercised the optional configurations. Selecting
the second player on a score-only import gave four actors. Requesting
a separate singer on the paired import gave five. Both used a single
microphone and preserved the 296 vocal events and the three string parts.

## Output checks

- Decode three full-length H.264 files at 1920 × 1080, 60 fps. Each
  contains 15,456 frames over 257.6 seconds. The stage camera and the
  fretboard view use one sample per frame. The audience version uses
  five poses per frame within a 180° shutter and substitutes the centre
  pose at cut boundaries. The render reports have matching input hashes,
  player roles and initial instruments.
- Compare the sorted packet times with the 60 Hz grid. The largest
  difference was under 1 µs. A 96 × 54 luma pass found zero flat frames
  or identical adjacent frames. We inspected 64 frames per film plus
  three samples from the last few cuts. The extra samples include a
  1.89 s cut that the initial grid had skipped. We also checked
  the bridge, bass wrist, chord changes and sung passages in detail.
- The three AAC tracks decode to identical stereo PCM. Compare each
  channel with the supplied MP3 in one-second windows using a ±50 ms
  search. For each channel, all 256 windows above the activity threshold
  peaked at zero sample offset. Two quiet windows were excluded. The
  minimum normalised correlation exceeded 0.993. Audio transcoding and
  the final 384 samples of decoder padding preclude bit identity with
  the input. This comparison measures the exported soundtrack only.
- Decode the separate 3,032-frame comparison against its 14 matching
  excerpts. In the offline viewer we checked both languages, widths
  from 320 to 1,440 px, speed and loop controls, frame steps, the time
  mapping between views, the final frame and the links to and from the
  hand comparison and chart. The stage and audience studios restored
  their respective 64 cuts and refused a mismatched take identifier.

Rust formatting, Clippy, 539 drum and 20 fret tests, rebuilt WASM,
TypeScript and the web build passed. Five Vitest cases
timed out during a concurrent run. The focused rerun passed. The
final single-worker suite passed all 1,238 tests across 139 files
with the existing timeouts.
