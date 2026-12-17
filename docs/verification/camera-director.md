# MIDI camera director review

Local work based on `1a3a171`, 2026-12-17. No public deployment. The isolated
checkout used a copy of the [v57 optimized WASM and four prepared inputs](roll-return.md#reproducibility).
The WASM SHA-256 was `65b2565d339d0dfd41b4cf997227c353a4596d16fdbf999647ab7491bd117103`.
No Rust or rig changes. Private assets, project downloads, test harnesses and
renders remain outside version control.

## Score matrix

Chromium on macOS, 70% intensity. Values are shot counts including the opening
shot. The same planner and body were used for all four styles on each score.

| Input | Hits | Live | Cinematic | Drum cam | Fixed | Shortest Live shot |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Transparent Girl 1 | 1,720 | 48 | 35 | 57 | 1 | 2.02 s |
| Andromeda | 677 | 36 | 30 | 45 | 1 | 2.08 s |
| Tunnel (7/8, 4/4, 7/8) | 978 | 31 | 20 | 36 | 1 | 1.76 s |
| Drummer 5 (5/8) | 1,641 | 29 | 21 | 39 | 1 | 2.02 s |

At all 5,016 hit times, serial and reverse evaluation gave identical camera
states for each style. The serialized plans remained unchanged. Repeated
accents in the 5/8 take originally suppressed bar cuts for long stretches.
Limiting this deferral raised Live from 13 to 29 shots. The final matrix
measured at most 0.5 ms per cut-list generation with a warm browser module.
That excludes framing, DOM work and motion preparation. The full export run
reached the configured preview at 26.0 s from navigation with a local WAV
and a private model. This single run is not a controlled timing comparison.
The worker's prepared performance matched the v57 demo JSON byte for byte.
The camera edits generated no new plan request.

## Browser and output

- Confirmed the preferred Jungle Pocket VRM in shared mode and selected Studio.
  Also checked all twelve views on Gold Ship and Almond Eye (FBX). Increased
  portrait headroom after reviewing ear and hat cropping. The sight-line
  tests use approximate bounds. Moving sleeves, hair and hardware may still
  obscure a detail. Character comparisons were stills at one playhead time.
- Checked Korean at 1320×870 and Korean and English at 390×844. Exercised
  collapse, zoom, pointer drag, keyboard cut adjustment, lens selection,
  split, delete, saved view, end key, lock, preset change and regeneration.
  Reopened a downloaded project after switching to Fixed. Cinematic and the
  36 edited-sequence entries returned. Removing the optional track and setting
  Front in a legacy fixture reopened Front with direction disabled. No new
  notifications were introduced. No screen-reader device test was performed.
- Compared returned camera and engine pose values in both orders at seven
  times including pre-roll and extended WAV tail. Playback wrapped from
  10.7 s into the 9.85–10.85 s output loop. Re-seeking the wrapped position
  after jumping ahead reproduced both values.
- Exported the full demo with the original local mix at +1.375 s and retained
  ending. Live used all twelve views. With blur on, recorded all 30,580
  stage draws grouped into 6,116 exposures. Zero groups crossed shots.
  There were 18 peripheral draws at center including pre-roll clamping.
  FFprobe counted 6,116 VP9 packets at 1280×720, 30 fps with 48 kHz Opus.
  Decoded and inspected a 16-frame sheet through the last frame. A private
  H.264/AAC viewing copy has 6,116 frames and 203.867 s video duration.
- Decoded the WebM audio and source to mono at 8 kHz. For one-second windows
  at source 10, 100 and 196 s, peak normalized correlations within ±100
  samples of the expected 1.875 s output shift were 0.997, 0.997 and 0.999.
  All three peaks had zero sample lag at that rate.

The other scores used prepared plans, without video encoding. Additional
[automated cases](../../tests/camera.test.ts) cover tempo and meter changes,
short input, rests, dense runs, custom keys, interval preservation, invalid
tracks and shutter boundaries. The web build passed with a chunk size warning.
The complete Vitest run passed 543 tests in 61 files. Owner review is pending.
