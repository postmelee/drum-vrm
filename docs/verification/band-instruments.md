# Instrument viewer and band stage

Local model work on the Band Studio base `5c86c55`, 2026-12-29 UTC.
These checks used the pinned dependencies on macOS with Node 24.15.0,
Chrome, the existing band WASM and an offline private take. See
[model selection](../../specs/architecture/band-stage.md#instruments),
[historical references](../research/band-gear.md#historical-instrument-studies)
and the [kit studies](../research/kit-models.md). No media is part of the change.

## Model checks

- The [string tests](../../tests/band-instruments.test.ts) cover automatic
  and explicit choices, capo, unsupported sizes, transfer of view edits,
  alignment at each fret, finite buffers, scale, bounds, wire surfaces,
  the pickup guard and material contrast. The [kit tests](../../tests/band-kits.test.ts)
  compare actual kit surfaces, fittings and switching behaviour.
- Built `band:instruments` and opened the result in an offline Chrome
  profile. Inspected front, body, head, bridge, back, tuners and board.
  The Telecaster outline was compared with the requested red specimen.
  Front and rear peghead photographs informed a second round of contour,
  button, shaft, gear, retainer and neck-transition changes. The second
  board option was tested under the same environment.
- Viewed each kit from five angles and inspected the contact shadows,
  support geometry and shell detail. The Korean and English layouts were
  exercised at 320 × 628, 390 × 844, 744 × 418 and 1024 × 768.
- Saved the six stock GLBs and two optional maple variants through the
  viewer. Each was reloaded offline with Three.js GLTFLoader. All buffers
  and images were embedded. Mesh counts were 14, 16 and 18 for the stock
  string models, 59 per kit and 13 and 15 for the maple versions.
  The largest deviation of a normal length from one was under 0.000001.
  This check does not establish matching colour across third-party renderers.

## Stage checks

The recorded take contains two guitar parts and one bass. Jungle Pocket
was selected in shared mode. The default band used the two rosewood Fenders,
the Jetglo 4001 and Ludwig shells. Switching the two guitars, selecting TAMA
and then Gretsch, restoring a shot-direction edit and reopening a manual
view preserved the playhead and the 1,609-hit plan.

`band:audit -- instruments --frames` sampled 15,456 instants at 60 Hz.
The largest loaded pad gap in each part was 0.912, 0.673 and 0.076 mm
respectively. No projected pad was missing and the frame checks reported
zero unintended crossings. The largest palm proxy overlap was 0.989 mm.
The pre-existing `TOOL_PAIR_PATH_CLEARANCE` warning remains at 52.358 s.
Two sampled stick paths had a worst signed clearance of −6.1 mm. No notes
or timings were changed to resolve it.

A separate local probe checked right-arm, sleeve and pick vertices against
the projected front surfaces in this cast. A loose sleeve reached into
the original TL62B fit at two times. With the adjusted elbow direction
the probe found no penetration over the 15,456 samples. Minimum arm and
sleeve clearances were 4.16, 6.97 and 18.16 mm. Minimum pick clearances
were 1.60, 3.10 and 12.40 mm. The moving strings were excluded. The probe
cannot detect all edge crossings, between-frame contact or collisions
for another avatar or picking solver.

The rendered concert used the stock models and the adjusted fit.
FFprobe reported 15,456 H.264 frames at 1920 × 1080 and 60 fps, 257.600 s
of video and 257.593 s of AAC. FFmpeg decoded the streams. Twelve decoded
frames were inspected across the opening, individual players, the kit,
close-ups and ending. Later changes separated the model choice from the
existing arm solver and improved narrow-screen controls.
