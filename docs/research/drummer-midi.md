# Human performances and independent full-song MIDI checks

## Scope and source

The [GMD v1.0.0 release](https://magenta.tensorflow.org/datasets/groove)
from Google LLC is available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The requested citation is Jon Gillick, Adam Roberts, Jesse Engel, Douglas Eck and
David Bamman, *Learning to Groove with Inverse Sequence Transformations*, ICML 2019.
This extends the earlier [R07 review](references.md#r07-groove-midi-dataset-gmd)
and [motion adoption review](motion-adoption-gates.md) with local input checks.

The MIDI-only archive contains 1,150 performances by ten drummers in 18 primary
genres. The performers played an electronic Roland TD-11 against a metronome.
This gives us real timing, accents, orchestration and pedal data. The files do
not identify hands, joint trajectories, exact contact geometry or complete
band arrangements. No model was trained. No audio, MIDI or archive is bundled.

The [kinematic study of repetitive drumming](https://doi.org/10.3389/fpsyg.2020.538958)
measured shoulder, elbow, wrist, finger and stick markers at 300 Hz. The more
skilled groups used distal joints extensively. The task was repetitive pad
playing. For the engine this motivates measuring elbow and wrist separately
while preserving the strike and rebound. It supplies no universal angle, strike
velocity or limit for a kit transfer. See also the [marker-data review](stick-articulation-and-motion.md).

## Selection and limits

The [runner](../../scripts/drummer-midi.mjs) uses complete, unchanged files from
the published archive. There is no clipping, quantization, pitch substitution,
velocity scaling or controller filtering. Track 0 and channel 9 are zero-based.
The [mapping](../../specs/architecture/midi-interpretation.md) is explicitly
`logicDkdGm` with literal hats and count-in disabled. This selects a useful
subset of the device's notes while a dedicated TD-11 profile remains future work.

- Excluding takes containing any of 22, 26, 47, 50, 52, 55, 58 or 59 leaves
  381 takes with 19,166 positive note-ons. This screen favors short fills.
  It avoids conflating hi-hat and cymbal edges or tom rims with other sounds.
  The nine selected takes use only 36–38, 40, 42–46, 48 and 51.
- Pitch 37 means cross-stick. Pitch 40 records a snare rim trigger. Its
  interpretation as a rimshot is an approximation. MIDI does not establish
  simultaneous head and rim contact. The engine retains CC4 pedal data but
  does not yet use it for continuous aperture. Its open, closed and foot
  actions come from 46, 42 and 44.
- `softSnare` counts 38/40 with velocity below 45 as a reproducible description
  of dynamics. Calling an individual hit a ghost note requires musical context.

### Input register

Paths below are relative to `groove/` inside the ZIP. Splits come from
`info.csv`. Counts are positive note-ons read directly from the files.
Each hash covers the uncompressed MIDI bytes as published.

| File | GMD split | Count | SHA-256 |
| --- | --- | ---: | --- |
| `drummer1/session2/166_afrocuban-rhumba_110_fill_4-4.mid` | train | 11 | `a91507bfc37bd90126e5cc1c7f374b9805ba26a0719dc5ed68aabbe16b7ea5d6` |
| `drummer7/session3/31_hiphop_67_fill_4-4.mid` | train | 40 | `df7eeee22b5218982d4232bcacc0d8a4eb78159836f71b591867729ab4430b7d` |
| `drummer1/session1/60_jazz_125_fill_4-4.mid` | validation | 20 | `3387c78fd61fe6d8b79ea182f8e2b82e276b0e84ce8d771da41f05a4451fa61a` |
| `drummer1/session2/34_punk_128_beat_4-4.mid` | train | 75 | `ebe4be0a0f9614a4727df6b9aeee7deee85f3542ce9d31bcf52506c72b296237` |
| `drummer3/session1/5_rock_105_beat_4-4.mid` | train | 132 | `98b061256bef6b44a8b6e02ae88a7ac0607fb7c2476af82f43dda481e5c2da90` |
| `drummer7/eval_session/2_funk-groove2_105_beat_4-4.mid` | test | 254 | `b9b75dee2c266057675621bddff2c6a5405fdc7efa3dd15d58246877d21ab9ea` |
| `drummer1/eval_session/7_pop-groove7_138_beat_4-4.mid` | test | 210 | `d65fbd6b773c84859701167094952464632575ccc2a35c7442d457dc5d2e4745` |
| `drummer8/eval_session/7_pop-groove7_138_beat_4-4.mid` | test | 197 | `e374db71ee5861723e8e017311a8924f8d58e1612dd922198179320ef8e737db` |
| `drummer5/session1/8_latin-venezuelan-merengue_162_beat_5-8.mid` | train | 1,641 | `c77e5d03adc1daad2f1e88670262fe4704b7c3cc98cc527934640560f3acecd9` |

The first eight takes form `quick` with 939 notes. Rhumba has seven
cross-sticks in eleven notes. The hip-hop fill has 24 strikes across
three toms. Jazz combines ride and pedal, punk mixes ride and
low tom, rock has 64 quiet snare hits, and funk has 18 open hats plus
16 foot closures. The two pop takes share a 138 BPM brief. Drummers 1 and 8
played 128 and 125 closed hats with respective median velocities of 59 and
111. The difference illustrates how much information a single fixed stroke
height per instrument would miss.

The final take is reserved for `full`. This 166.9-second Venezuelan merengue
in 5/8 introduces a fifth drummer outside the quick set, 166 cross-sticks,
532 quiet snare triggers and 370 pedal hats. Its GMD split is train. The
separation here is a project convention for testing changes across performers.
For future rotation, `drummer2/session3/1_rock-shuffle_85_beat_4-4.mid`
offers 203.4 seconds and 2,439 notes with 267 open hats. The 176 BPM
`drummer1/session2/8_jazz-march_176_beat_4-4.mid` has 1,297 notes over
143.1 seconds. These two candidates are outside both checks.

## Reproduction

Run from the repository root with the usual project dependencies, a built
WASM package, Node with TypeScript stripping and the system `unzip` command.
Keep all downloads and JSON reports in ignored local storage.

```sh
out=.local/drummer-midi
mkdir -p "$out"
zip="$out/groove-v1.0.0-midionly.zip"
curl -fL https://storage.googleapis.com/magentadata/datasets/groove/groove-v1.0.0-midionly.zip -o "$zip"
node scripts/drummer-midi.mjs "$zip" quick src/wasm > "$out/quick.json"
node scripts/drummer-midi.mjs "$zip" full src/wasm > "$out/full.json"
```

The runner verifies the published ZIP SHA-256
`651cbc524ffb891be1a3e46d89dc82a1cecb09a57c748c7b45b844c4841dcc1e`
before reading individual files into memory. Supply an archived WASM directory
as the last argument to compare engines against the same checkout's measured
native Studio setup. Check the setup and runner hashes before comparing.

- Failure of the source-event, note count, tick, velocity or time assertions
  ends the run. Motion diagnostics remain visible in successful reports.
  Inspect all diagnostics, unassigned counts and assigned limb hashes before
  attributing changes to movement quality.
- `prepareMs` times a single synchronous WASM solve including input serialization.
  Browser startup, fitting, parsing and sampling are outside that number.
- Each clearance is sampled at 120 Hz through pre-roll and tail using the
  shared packed-pose tolerance. Sampled gaps cannot rule out between-frame
  intersections, planner warnings or clothing collisions.
- Elbow and wrist Δv report the norm of the difference between incoming and
  outgoing mean velocity vectors in m/s over equal 15/3840 s windows around
  each assigned hand impact. The 95th percentile and maximum are screening
  metrics for abrupt changes. They have no human acceptance threshold.

## Independent arrangements

For full songs use the [Freedoom v0.13.0 MIDI directory](https://github.com/freedoom/freedoom/tree/v0.13.0/musics)
with the [corresponding credits](https://github.com/freedoom/freedoom/blob/v0.13.0/CREDITS-MUSIC)
and [license](https://github.com/freedoom/freedoom/blob/v0.13.0/COPYING.adoc).
These are authored arrangements. Use them to check a drum track in context
and retain a separate human timing benchmark. Keep the source files private
to the local review and retain the original notices with the download.

The first scan covered 111 MIDI files verified against the tagged Git blobs.
Two had no channel 10 track and three exceeded the 300 s selection limit.
Of the other 106 files, 13 had no initial mapping or assignment diagnostics.
This first screen precedes body fitting. The following trio deliberately
includes both sparse and dense orchestrations. Track indices are zero-based.

| Source and composer | File | Track | Seconds | Hits | Coverage |
| --- | --- | ---: | ---: | ---: | --- |
| Shoot 'em All by rostuhan | `d_dm25.mid` | 4 | 109.71 | 1,260 | Kick, snare and sustained closed-hat repetition |
| Andromeda by ZeMystic | `d_e4m6.mid` | 2 | 148.35 | 677 | Pedal, open hat, ride, two crashes and multi-tom transfers |
| Tunnel by Anthony “Ajanddino” Pierce | `d_dm06.mid` | 8 | 131.14 | 978 | Tom runs, ride bell, splash, china and crash changes |

Use GM, channel index 9, literal hi-hat interpretation and no count-in.
Each complete file is checked by SHA-256 before use. No files are distributed
through the application or committed to the repository.

```sh
out=.local/drummer-midi
mkdir -p "$out/songs"
base=https://raw.githubusercontent.com/freedoom/freedoom/v0.13.0
for item in COPYING.adoc CREDITS-MUSIC musics/d_dm25.mid musics/d_e4m6.mid musics/d_dm06.mid
do
  curl -fL "$base/$item" -o "$out/songs/${item##*/}" || exit 1
done
node scripts/drummer-midi.mjs "$out/songs" songs src/wasm > "$out/songs.json"
```

Rotate in `d_dm27.mid` (White Lights, 248.6 s, 1,415 hits) for endurance
and `d_e4m9.mid` (180 s, 827 hits, tracks 3 and 11) for multi-track drums.
Retain failure cases such as `d_dm04.mid` and `d_e1m4.mid` for separate
assignment work. Never discard their unresolved events to obtain a clean run.
