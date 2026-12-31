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

## Hi-hat seating follow-up, 2026-12-31 UTC

This check used the local band worktree based on `7216299` and the same
WASM, pinned kit, four performers and timing map as the previous take.
The band renderer used a shared Jungle Pocket drummer and the Ludwig kit.
All media stayed local.

- Before calibration, both bells rose 41.1 mm above their own rims.
  The closed rim gap was 28.4 mm. The new [mesh test](../../tests/band-kits.test.ts)
  initially failed the lower bell direction check. It now checks both shells
  and their grooves through open, intermediate and closed states in a
  non-monotonic order. All six finishes retain the opposing profiles.
- Comparing the two prepared plans preserved the identities, times and
  assignments of all 1,609 hits, including 271 closed, 95 open and two
  pedal hi-hat events. The opening track matched exactly. The largest
  change in a target or contact point component was below 4 × 10⁻¹⁴ m.
  No planned hits were unassigned. The displayed stick solver reported
  zero unresolved groups for this cast.
- At each of the 15,456 output times, a separate scene pass measured the
  lowest upper rim and highest lower rim using 328 transformed vertex
  entries per plate. The lower rim stayed fixed. The minimum vertical
  clearance varied from 1.940 to 27.000 mm with hit response enabled.
  There were 8,242 closed, 7,068 open and 146 intermediate samples, with
  24 crossings of half travel. The 2 mm nominal gap permits rocking.
- Reviewed the same side camera at recording seconds 35–41 before and
  after the correction. The comparison decoded to 360 frames at 1080p60.
  Both channels aligned to the original audio in all six one-second
  windows. The 26 focused test files passed with 226 tests. Type checking
  also passed.
- The full 1080p60 movie retained all 64 camera cuts. The 15,456 decoded
  frames had no flat or consecutively identical 96 × 54 luma samples.
  Reviewed a decoded view from each cut. Each channel had 256 active
  one-second windows with zero measured sample lag against the input
  and two quiet windows. The decoded stereo matched the previous movie.
  Checked two-way seeking between the excerpt and concert, frame stepping,
  speed and the English and Korean layouts from 320 to 1,360 CSS pixels.

This verifies the plate geometry at the output times. The clutch,
pull rod, elastic contact and acoustic response remain simplified.
