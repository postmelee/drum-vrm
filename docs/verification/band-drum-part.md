# Drum performance transfer into Band Studio

2026-12-31 UTC. Local macOS builds based on `b595aa9` in
`codex/band-integration`. See the [contract](../../specs/architecture/drum-part.md)
and [studio boundary](../decisions/0007-band-studio-boundary.md).
The inputs, models, documents and media stay private.

## Source and method

- Integrated the band work, rebuilt drum and fret WASM and ran 559 Rust
  tests on that baseline. The transfer does not change the Rust code.
  Used the same drum WASM bytes in both studios. Prepared a new take with
  the supplied multitrack MIDI, Guitar Pro score and stereo recording.
  Verified the MIDI and recording byte for byte, 136 bars, 1,007 sync
  anchors, 1,609 assigned drum strikes and 64 camera cuts.
- In Drum Studio selected the preferred VRM in shared mode, set the hit
  response to 55% and ran **Adjust stick paths**. Saved the project and
  exported the part through the UI. These are settings for this test.
  The owner did not supply a corrected solo project. The 2,246,434-byte
  part has no embedded model file, recording or serialized worker state.
- Reopened the project in a production solo build and relinked the same
  MIDI and VRM. Verified the exported motion and path digests. Changing
  the response to 60% invalidated the stored fit. Restoring 55% restored
  its applicability. Checked that the local launcher only serves the web build.
- Used a private observer of the solo evaluator to sample both sides of
  each attack, the attack itself and 70 other positions, including seeks,
  repeats and the ending. Applied the recording map once for the band.
  Compared the same local rig markers after restoring the solo project,
  opening the part in Band Studio and rebuilding the standalone HTML.
- The [independent fixture](../../tests/band-drum-part.test.ts) covers
  a hand override, omission, calibration, altered profile, tampered motion,
  saved project, presentation changes, ending kick and time preservation.
  The [response test](../../tests/hit-response.test.ts) uses a deliberately
  different stage pivot and a fixed cymbal. The [clearance tests](../../tests/rig-clearance.test.ts)
  include a reach-limited hand and the grip end of a stick.

## Results

Across 4,897 times the three runs agreed exactly on 279,129 numeric
values. These include score time, tip and sole coordinates, shaft directions,
palm normals and arm angles. At each strike the corresponding marker
reached its target within 0.001 mm.

| Limb | Strikes | Maximum absolute marker error in mm |
| --- | ---: | ---: |
| Left hand | 352 | 0.000102 |
| Right hand | 828 | 0.000172 |
| Hi-hat foot | 2 | 0.000036 |
| Kick foot | 427 | 0.000021 |

A separate project with two snare choices, an accent and an added movement
matched the solo reference at 70 times and 3,990 scalar values. These
edits are absent from the delivered song. A fitted performance with the
same VRM also matched at all 70 times. It retained the source contact-pitch,
posture, body-path and equipment-path diagnostics. Fitted and shared
performances were compared against their own references.

### Stick clearance

Sampled the shafts actually held in the VRM hands at all 15,456 output
times. Used a 6 mm radius for each stick, extending to the butt.

| Run | Frames with overlap | Minimum gap in mm |
| --- | ---: | ---: |
| 55% response without solo path adjustment | 8 | −10.736 |
| First fit using requested tips | 2 | −10.292 |
| Final fit in Drum Studio | 0 | 1.261 |
| Same fit in Band Studio | 0 | 1.261 |

The first fit missed two frames because the arm could not reach its ideal
free-flight target. Reconstructing the stick from the solved wrist,
orientation, grip and slide fixed both. At zero-based frame 4,991 the
gap changed from −2.464 to +12.027 mm. At frame 10,517 it changed from
−10.292 to +15.144 mm. The minimum in the final take was at frame 4,938.
The sequence of distances matched across studios. The accepted fit had
27 adjustments and zero unresolved groups. Restoring the original band
take brought back its 22 automatic adjustments and zero unresolved groups.

An earlier 0.0175 mm stick-tip discrepancy came from response pivots on
different cymbal models. Following the performance's pivot kept the same
poses when changing the band kit finish.

### Controls and restore time

- Tested button and Escape cancellation, MIDI and VRM mismatches, a changed
  stick-path digest and an inconsistent seat. The previous part, playhead at
  61.79 s, edited camera and pose samples survived rejection. Verified switching
  back to the included part and changing language, kit, stage order and cameras.
- A project with reordered geometry keys previously caused a full rebuild
  even when every number matched. One local run took 99 s. The corrected
  code requires the same validated source, plan, rig and exact physical
  dimensions. Even a radius change of 1e-12 m is a cache miss.
- In three alternating trials the project with the path fit took 3.07–3.25 s.
  The expression-only project took 0.62–0.64 s with the motion already
  loaded. These wall times include the UI. First-time conversion and a
  changed underlying plan can take much longer.
- Checked Korean and English controls, including 320, 390 and 1,360 px.
  Both private builds worked offline with 16 seek positions, zero differences
  in 19,559 compared values and four repeatable camera views per build.
  Changing positions preserved the instrument, performer, lens and cut edits.

### Band and movies

- Kept the TL62B guitarist on vocals, the 4001 on audience left, Jazzmaster
  on audience right and the Ludwig kit behind them. Checked one vocal mic,
  three cables and three straps. Both stages passed the 1,931-grip audit.
- On the regular stage checked both hands of each string player on every
  frame. Across 61,114 pad samples the largest measured gap was below 0.395 mm.
  No missing projections, intercepted sounding strings or intersecting
  adjacent finger pairs were recorded. Palm and thumb contact proxies can
  overlap the neck slightly, by up to 0.736 and 0.921 mm respectively.
- Rendered the regular stage and a 228-person venue with the same part.
  Checked H.264 1920 × 1080 at 60 fps, 15,456 video frames, 64 cuts, timing,
  stereo AAC and decoded both movies fully. Reviewed all cut samples.
  The 96 × 54 luma checks found no flat or adjacent identical frames.
  Relative to the supplied recording, both channels had zero sample lag
  across all 256 non-quiet windows of one second. The lowest correlation
  was 0.9939373. Two quiet windows were excluded. The decoded sound was
  identical to the previous concert. AAC added 384 trailing samples.
- The final improvement to reusing a part changed the player after encoding.
  Compared the embedded assets, cut list, poses and full sequence of shaft
  distances with the builds used to render. All matched. Compared the
  camera matrices, rig contacts and player measures in 27 fixed 1080p
  captures. All numeric comparisons matched. The 12 stage captures were
  pixel-identical. Five of the 15 crowd captures differed by 1–39 pixels
  per image, out of 2,073,600. Reopening the same original crowd HTML twice
  reproduced a 39-pixel difference in the vocal view. File-level JPEG
  equality between browser runs is therefore not assumed.
- Verified the private viewer offline in both languages, including seeking,
  frame advance, switching movies at the same time and links to the hands
  camera at the three measured frames.
- Passed TypeScript checking, 214 band tests in 25 files and all 1,255
  tests in 141 files. Ran the documentation checks.

## Interpretation

The sampled gaps describe the stick shafts at video times. They cannot
establish continuous collision clearance for skin, clothing or tools.
Outside contact frames an unreachable requested point differed from the
held stick by up to 21.416 mm. The tests measure the actual marker in
each studio. Corrections change the displayed performance. The supplied
mix still determines what is heard. This record covers local builds only.
