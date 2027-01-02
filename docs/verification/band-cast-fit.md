# Band cast and hand fit

Local verification, 2027-01-01 UTC. The code under test is
`905045e76b2660e459e20b8c584bb9b2d80b70e4` on top of
`bbd3ffc2fb23bd8c0fd464debd2b313f807ecfce`.
The three commits cover cast loading, string performance and shared drum
flights in that order. No engine binary or asset update is required.
The [stage](../../specs/architecture/band-stage.md) and
[string](../../specs/architecture/band-strings.md) specifications describe the runtime.

## Repeating the test

Use a fresh take for each cast. Pass a local drummer and the three string
players in score order. Keep the same recording, TAB and MIDI. Keep all
private inputs, offline HTML, editor files and renders outside version control.

```sh
npm run band:prepare -- --name cast --tab score.gp --midi score.mid --audio mix.mp3 \
  --drummer drums.vrm --player-vrm 1=lead.vrm --player-vrm 2=voice.vrm \
  --player-vrm 3=bass.vrm --vocalist 2
npm run band:studio -- cast --instruments jazzmaster,tl62b,4001 \
  --with-strings --drum-part fitted.drumpart.json
npm run band:audit -- cast --frames
npm run band:render -- cast --label Film --pipe
```

For a recast, verify the drummer's fit against the new VRM before
including the part. Re-export any string edits against the newly
prepared parts and include each with `--string-part`. To reproduce
a camera edit, pass `--cuts` to the renderer. Run an audience check
in a separate copy with `--audience`.

## Six rigs across three parts

Each of six private VRMs played both guitar tracks and the bass.
The set included VRM 0 and 1, two costumes with similar proportions,
different hands and joined garment meshes. Upper arm plus forearm ranged
from 393 to 433 mm. The index to little finger base separation ranged
from 42 to 50 mm. The actors and instrument scales remained fixed.

The comparison used the default TL62B, Jazzmaster and 4001. Each of
the 18 assignments ran through the score at every attack and through
3,092 uniformly spaced poses at 12 Hz. No missing loaded pads, obstructed
speaking strings or frame findings were reported. The adjacent digit
tests on each hand counted zero intersections. The right wrist proxy
is the angle of the forearm to the wrist-to-middle-knuckle line.
Its peak across the bass assignments was 21.1 degrees. The highest
left proxy was 72.0 degrees in a guitar pose. A contact pass can
still include a demanding reach.

For a full-rate check, a four-person cast placed the Jazzmaster on
part 1 and the TL62B with the singer on part 2. The bass was on
the audience's left. The Ludwig kit used the shared drum performance.
A second test gave two pairs of roles identical model bytes. The
string-only page starts at the first string slot, so the drummer
can share a file without requiring a drummer asset on that page.

| 60 Hz check over 15,456 frames | Lead | Guitar and voice | Bass |
| --- | ---: | ---: | ---: |
| Loaded pads at attacks | 1,793 | 1,474 | 485 |
| Additional samples in loaded gestures | 461 | 1,128 | 310 |
| Loaded pad samples on the frame grid | 30,214 | 24,181 | 6,690 |
| Peak absolute pad error in mm | 0.446 | 0.526 | 0.077 |
| Peak arrival error in mm | 0.740 | 0.367 | 0.374 |
| Distinct grips using a fallback | 1 | 0 | 0 |

All 62 skipped courses had damping contact. The audit reported zero
findings and zero adjacent intersections on either hand, including
the transitions. All blade projections were present. Maximum sampled
blade overlap was below 0.083 mm, with at least 9 mm exposed on the
index side to the precision reported. The duplicate-asset run also
passed the complete frame and hand checks.

Changing the cast again exposed short transition contacts that lower
rates missed. Inspect the exact frame times and recheck the affected
passages after an edit. The private revision uses the existing part
format for those changes. The planner rechecked the complete fretting,
and a field comparison kept courses, frets, timings, strokes and
articulations intact. None of these changes requires a song or character
condition in the shared code.

## Drum clearance

Two different drummers used the same 1,609-hit motion. The fit was
run twice for each and the recorded result replayed with its own rig.
In addition to the production checks, sample at 240 Hz, increase to
1,920 Hz within 10 ms of a turn and throughout it, and sample all
1,180 exact hand attacks. Compare planned positions, the physical
bead and limb lengths with their original values at the same time.

| Drummer | Turns | Samples | Minimum tested clearance | Unresolved |
| --- | ---: | ---: | ---: | ---: |
| First | 34 | 78,837 | 1.219 mm | 0 |
| Second | 35 | 79,271 | 1.208 mm | 0 |

Planned attack points were unchanged. Peak physical bead displacement
at hand attacks was below 0.00004 mm. Peak segment length change was
below 0.00014 mm. These are finite samples of the collision proxies.
Garment and hair motion, body volumes between samples and musical
intonation require separate evaluation.

## Playback, delivery and checks

Offline Chrome with Metal on macOS 26.5.2 loaded the intended gear
and three independent string rigs, one shared vocal rig, three straps
and three cables. The out-of-order seek check compared 19,559 values
at each of 16 times, including hands and camera. It found no changes.
Five repeated view captures matched in each room. The audience test
used 228 listeners. Changing the order retained the rigs. A gear refit
preserved edits, view and time. The part and gear panels were inspected
in English and Korean down to 320 CSS pixels. String Studio was also
checked offline by switching through all three players and revisiting
each at a different angle.

The 64-cut film was decoded at 1920 × 1080, 60 fps. Its 15,456 frames
had continuous timestamps and no flat or repeated luma samples.
For each stereo channel, cross-correlation with the decoded local
recording peaked at lag zero in all 256 active one-second windows.
Encoder padding added 384 samples at the tail. The comparison checks
media alignment. The original performance map still has 931 of 974
drum groups close to a detected mix attack. Other instruments can
create those peaks.

Node 24.15.0 passed type checking, 262 band and rig checks, and
the full 1,284-test suite. One kit test timed out during an earlier
concurrent render. Its ten-test file passed separately, followed by
the complete run with one worker. No public build or upload was made.

### Technique references

The review used [Fender's pick guide](https://www.fender.com/articles/techniques/get-a-grip-how-to-hold-a-pick)
for thumb and index placement and [StudyBass on holding the bass](https://www.studybass.com/lessons/bass-technique/holding-the-bass/)
for support and hand access. A [guitar posture study](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0262207)
motivated checking several joints together. The numeric controls here
are animation settings fitted against the measured rigs.
