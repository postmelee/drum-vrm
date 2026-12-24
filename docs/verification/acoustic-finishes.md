# Acoustic finishes and lighting checks

Local review on 2026-12-22 from `64719f2`. The [renderer contract](../../specs/architecture/overview.md)
covers the spaces and the [export guide](../export.md) explains selection.

- Chromium headless shell 1248 loaded the preferred local VRM in shared mode.
  All 1,720 hit times, instruments and velocities matched the previous demo.
  Switching spaces retained the plan object. The final build of the renderer
  reproduced the three sampled Studio frames byte for byte.
- A second local VRM ran three cycles of Studio, Concert, Cinematic and Clean
  at zero and 95% light. The renderer reported 76 textures after each switch,
  no WebGL errors and an unchanged kit layout. The number of materials with
  the new finishes returned from 28 to zero in Clean. These figures describe
  this fixture, not a GPU memory or frame rate guarantee.
- A private capture harness rendered two 1,575-frame sequences from the same
  continuous 52.5 seconds, using Studio at 95%. The promotional edit reused
  the browser chrome, timeline, captions and audio from the preceding cut.
  FFmpeg encoded 1920 × 1080 H.264 at 30 fps. Both AAC streams matched the
  preceding cut by SHA-256. Reviewed the pedal, hand, overhead and ending
  frames and a six-second side-by-side comparison. These files are private.
- Type checking, the production web build and 134 tests across 12 suites
  passed. Coverage included material lifetime, measured contact geometry,
  preset switching, project round trips, cameras and motion blur.
