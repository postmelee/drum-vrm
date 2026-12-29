# Studio 0.6.0 integration checks

On 2026-12-29 the [integration issue](https://github.com/postmelee/drum-vrm/issues/77)
combined the completed work on top of v0.5.1 (`50cccd4`). The last
application revision tested locally was `2152b476fff0e6b459c0d80997b1cc4a30bafb73`.
Later edits in this review cover documentation and existing attribution.
See the [publication record](../approval.md) for deployed versions.

## Clean build and inputs

- macOS, Rust 1.94.1, Node 24.15.0 and wasm-pack 0.15.0. Used the locked
  Cargo workspace, `npm ci`, `npm run build:wasm -- -- --locked` and
  `npm run build:web`. The web build included type checking and reported
  the existing large chunk advisory.
- Formatting, Clippy with warnings denied, 532 Rust tests, 1,032 browser-side
  unit tests in 116 Vitest files and documentation checks passed. License
  regeneration reproduced the notices for 20 npm and 21 Rust packages,
  three drum assets, ten character samples and two demo files.
- The 114-file static output contained 16 MIDI, video, VRM and GLB files
  with matching source hashes. The public asset tree, CI workflows and
  dependency versions are unchanged from v0.5.1. Excluded private catalogs,
  captures, local account experiments and alternative download guides.
- The local WASM SHA-256 was
  `a65f7d97f8a9b463fa0fb2d740099870c2e8e48d1b93bb8d3b8060a2c4f5547d`.
  Local builds can embed build-machine paths. Use the clean GitHub workflow
  output for publication and verify its own hash. Exact project reopening
  requires the matching engine binary and original inputs. See the
  [project guide](../projects.md).

## Browser checks

Used the production build under `/drum-vrm/` with fresh headless Chromium
156.0.8078.4 contexts and Metal. The selected Jungle Pocket asset matched
the single preferred catalog entry. Confirmed the displayed model and
shared mode. Keep all test captures local.

### Start, recover and finish

1. In English, Korean and Japanese at 1440 × 860 and 390 × 844, checked the
   five-chapter guide, video playback, navigation to the last chapter,
   draggable bookmark, invalid MIDI recovery, automatic playback, pause
   and the bottom-left sync controls. A bad replacement preserved the
   previous 135 hits and camera track. A valid replacement cleared the
   error indicator. Observed no horizontal overflow or page errors.
2. Selected the reviewed Transparent Girl 1 MIDI as a direct import.
   The playhead passed 0.3 s at 4.359 s after selection. Full preparation
   was confirmed at 29.434 s with playback at 25.4 s. Direct import used
   literal hi-hats, no note-75 count-in conversion and no omissions,
   yielding 1,757 hits. These are single-run observations. See
   [first playback](first-midi-playback.md) for the preparation design.
3. Chose the [arranged demo](../../public/demos/transparent-girl-1-provenance.json).
   Its note-75 count-in, short open/close policy and omitted event
   `23:237` produced 1,720 hits and 59 camera shots, eight with focus.
   Sought to song times 75.404, 21.250, 121.679, 34.013, 75.404 and
   192.800 s with 0.5 s of pre-roll. The saved hit array was identical
   after seeking and playing the tail.
4. Played the arrangement from the start through 193.8 s. Among 11,634
   animation-frame playhead readings there were zero backward steps over
   2 ms and a largest forward step of 23 ms. All 19 ten-second checkpoints
   were reached. The transport stopped at the tail with the hit list
   intact. This measures playback continuity. It cannot establish natural
   movement or garment clearance for other characters. Retain the
   [v73 motion evidence](sleeve-strain.md) and the wider
   [performance review](https://github.com/postmelee/drum-vrm/issues/71).

### Align, edit, save and render

- Used the native rig with the generated two-tempo 30 s fixture, 135 hits
  at 90 distinct times. A locally synthesized 32 s stereo PCM pulse track
  at 24 kHz placed each onset 380 ms after its source time. The alignment
  began at 375 ms and produced 90 anchors. The [correction review](recommended-corrections.md)
  offered 132 accents and zero new notes. Focus moved to the action
  without a blocking dialog.
- Set a locked [right crash shot](crash-focus.md) at 1.075 s for 0.65 s,
  79% blur and cinematic lighting at 0.95. Saved at 1.85 s, changed the
  scene, removed the WAV and reopened with the original files. Compared
  audio, camera track, correction, view, selection, stroke edits and
  source hits after saving again. All matched, including playhead position.
- Exported from the browser with audible WAV and motion blur disabled.
  Decoded all 975 frames of the 1280 × 720, 30 fps, 32.5 s VP9 stream
  and the 48 kHz stereo Opus stream (32.5135 s). Inspected frames near
  1.85, 16.4 and 32.4 s.
- Measured the exported mono downmix at 24 kHz in 1 ms blocks. Searched
  from 25 ms before to 29 ms after each expected onset (source time plus
  380 ms and 0.5 s pre-roll) for mean square above 0.0005. Found 90 of
  90 onsets, from 0.880 to 30.380 s, with residuals from −3 to 0 ms
  and median 0 ms. This result covers the controlled recording only.

### Bookmark timing and remaining limits

Used a local 128-hit practice input, intercepted the external response and
simulated the iframe at 1420 × 840 and 390 × 844. Checked fragment removal,
drums before video, explicit 380 ms first-hit timing, dock transition,
a native pause held for over two seconds, one explicit resume and saved timing.
No live third-party service was required. The earlier
[external player measurements](pages-youtube-playback.md) still apply.
Physical phones, live embed availability and the entire nine-rig,
four-song evaluation remain outside these checks.
