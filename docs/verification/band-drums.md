# Six acoustic kits in Band Studio

The local instrument branch started this change at `95936dd`. The checks
used the existing band WASM, the pinned library, Node 24.15.0 on macOS and
Chrome on 2026-12-30 UTC. See the [reference choices](../research/kit-models.md)
and [selection contract](../../specs/architecture/band-stage.md#instruments).
All personal inputs, comparisons and video remain private.

## Boundaries exercised

- The six fitted kits kept the library surface centres, radii, orientations,
  body bounds, ride profile and hi-hat travel within the existing test
  limits. An early Gretsch floor tom exceeded the one-micrometre bound.
  Adjusting its fittings resolved that discrepancy. The reference layout
  with the 10 mm high-tom correction routed all supports.
- The [mechanism checks](../../tests/kit-mechanisms.test.ts) verified both
  strap endpoints in the mirrored scene through changes of pitch and
  out-of-order samples, including a yawed hi-hat. The hinge, beater and
  pedal boxes retain the original numerical frames. Visible straps and cams
  add no collision targets.
- Type checking and the full Vitest run passed, with 1,142 tests in 127 files.
  The tests include material ownership, deterministic switching and identical
  geometry after remeasurement.

## Offline review

- Built the instrument viewer and Band Studio. Captured all nine presets
  on all six kits, including the two snare angles. Tested switching from
  the pedal view and checking the retained preset. Reviewed the controls in
  English and Korean at 320 × 628, 390 × 844, 744 × 418 and 1024 × 768.
- Saved each kit through the GLB button, then loaded all six offline with
  Three.js GLTFLoader. Each had 68 meshes, 19 base maps, 15 meshes with
  packed metallic and roughness maps and five bronze surfaces with normal
  maps. No external images or buffers were required. A separate viewer
  can order blended surfaces differently. The Pearl snare uses a masked
  lower film so the wires remain visible through the orange shell.
- In the private take, switching from Ludwig to Pearl, editing the guitar
  order and restoring the camera cut retained the 1.250 s playhead and
  the same 1,609 planned hits. Switching languages and selecting DW also
  retained the camera edit and playhead.
- Rendered six adjoining six-second excerpts with the preferred local
  drummer in shared mode. The first join included AAC priming from the
  separate clips. Joining the original video packets and encoding audio
  once from the supplied recording at 7.250 s yielded 2,160 decoded H.264
  frames at 1920 × 1080, 60 fps. Both tracks start at zero and run 36 s.
  Inspected two decoded frames per kit across the twelve camera shots.

The [previous full performance review](band-instruments.md) remains the
source for the complete song and its stick-path warning. The montage is
a model comparison. It does not remeasure the entire performance or
establish unrestricted stick clearance.
