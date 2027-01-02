# Free elbow, first preparation and Studio shading in v57

Local comparison with [v56](arm-transitions.md) at `050c984` on 2026-12-17
for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#20](https://github.com/postmelee/drum-vrm/issues/20) and
[#23](https://github.com/postmelee/drum-vrm/issues/23). The
[wrist and sleeve checks](roll-return.md) give both WASM hashes and the
four prepared file hashes. Rebuild from MIDI for planner v57. The transfer
format is still 11. Pages and the release archive are unchanged.

## Repeated toms

During consecutive strokes on one tom the free arm travels across the kit.
Its wrist and stick can follow a smooth path while the elbow switches
between solutions near a shoulder constraint. The [new guide](../../crates/drum-engine/src/tom_transfer.rs)
uses the free elbow at the first hit and at 75 ms as endpoints. The solver
projects onto the original arm lengths, then blends into the existing
trajectory. The guide starts immediately, because fading in let the first
abrupt change through. The [acceptance tests](../../specs/architecture/performance-expression.md#movement-between-hits)
include the motion on both sides of the interval.

On Transparent Girl 1, scan one step at 3,840 Hz and subdivide steps over
3 mm to distinguish fast travel from a jump. Follow the larger half until
the step is at most 0.005 mm or 16 divisions have been made. Count a
remaining step over 0.05 mm. The three qualifying common elbow jumps in
v56 were 4.935 mm on the right at 97.578311 s and 6.537 and 6.829 mm on
the left at 97.758311 and 97.781243 s. None qualified in v57. The largest
single right elbow step elsewhere, 6.481 mm near 110.552 s, was continuous
under subdivision in both builds. Smaller jumps below the initial 3 mm
screen can still exist, including motion near 97.569 s.

Peak change between successive displacement vectors in mm at 120 Hz
on a grid anchored at song time zero follows. Measure the vector difference
at each sample in the closed interval, including the two endpoint centres.

| Elbow and interval | Common v56 → v57 | Jungle Pocket | Maximum of nine attachments |
| --- | ---: | ---: | ---: |
| Right, 97.550–97.700 s | 41.670 → 13.950 | 39.007 → 22.236 | 40.948 → 23.516 |
| Left, 97.700–97.850 s | 36.879 → 20.244 | 9.524 → 8.923 | 14.342 → 10.323 |

The other three scores retained their common trajectories. The public
Andromeda score still has a left elbow and wrist change near 103.149 s.
The recorded 5/8 take has several left elbow changes at 102–103 s.
The [wrist report](roll-return.md) distinguishes this common motion from
the attached wrist at 166.70 s and records increases in some other wrist
counts. The correction has no song, time or character lookup.

## Whole-score checks

Source events, 5,016 hits, 6,317 contact records and diagnostics matched
v56 across all four inputs. No hit lost its limb. All 5,022 sampled common
event poses matched. Reverse evaluation matched forward at 77,095 common
poses and on the preferred attachment, with eight more on the demo.
Across 2,466,941 samples at 3,840 Hz, tool pair, tool against equipment and
upper-body core checks had no gap below −1 µm. The demo still reports 166
equipment proxy samples, 649 posture samples and three body proxy impacts.
These geometric tests have different coverage from skinned triangles.

The optimization in [hand coordination](../../crates/drum-engine/src/hand_coordination.rs)
retains the unique predecessor for a zero-step transition. With no edge
penalties and equal failure counts, the comparison can use cost alone.
The order of addition, tie order and failure priority stay fixed. An
isolated replay on the previous planner alternated order at 2,991 controls
and matched the selected paths. The two v57 builds before and after this
optimization produced byte-identical prepared data, event poses and common
120 Hz tracks for each score.

## First preparation

Use the [previous browser procedure](arm-transitions.md#browser-selection-to-play)
on the M4 Pro in fresh Chromium profiles. Each batch ran v57, v56, v56,
v57, v57 and v56. Start with the preferred shared VRM and WAV loaded,
offset +1.375 s and ending enabled. Require four consecutive 1.25 s
samples over 65% CPU idle before selecting the demo. Time until Play
and Save are enabled. Every worker response matched the corresponding
serial prepared data. A repeat selection never started a second plan.

In the first batch both versions redrew the idle performer continuously.
v56 took 24.256, 30.447 and 25.178 s (mean 26.627). v57 took 29.526,
25.741 and 22.303 s (mean 25.857).

In the second batch only v57 used the new 100 ms interval while the app
was busy with no prepared plan. The v56 comparison used its original
WASM and continuous draw loop in the same browser harness. Count WebGL
renderer frames during the first selection, including the final pose.

| Planner | First selections (s) | Mean (s) | Median (s) | Mean worker reply (s) | Frames per trial |
| --- | --- | ---: | ---: | ---: | --- |
| v56 | 26.415, 36.531, 28.011 | 30.319 | 28.011 | 27.008 | 1,387 / 1,981 / 1,499 |
| v57 | 24.217, 34.113, 30.434 | 29.588 | 30.434 | 25.858 | 204 / 275 / 258 |

The final build drew 85% fewer frames while waiting. The mean fell by
0.731 s, but the median rose by 2.423 s. The samples vary too much to
establish faster first preparation. The low twenties target remains open.
The repeat selection took 0.152–0.159 s in v57. Keep measuring worker
and restoration time separately. Preserve candidate order and the work
limit when investigating the cost of two-stick path repair.

## Studio appearance

The [owner's reference viewer](https://hub.vroid.com/en/characters/8662418909988554552/models/6065850769869039752)
showed brown hair and a lemon jacket that remained distinct from the
skin when rotated. It did not expose numeric light settings. The Studio
values are a local visual match chosen from eight light and shader trials.
The local model had five VRM 0 MToon surfaces with white light and shade
factors, a base texture and no separate shade texture. After the existing
import migration, both sides of the toon mix had the same inputs.

Use the [MToon material controls](https://pixiv.github.io/three-vrm/docs/classes/three-vrm.MToonMaterial.html)
only on the [eligible surfaces](../../specs/architecture/studio-runtime.md#studio-and-instruments).
Adjusting the shadow input and transition recovers directional shading.
The existing hemisphere, key and rear light use a more neutral balance.
There is no extra render pass. Painted textures, hair geometry and
FBX skinning still limit the resemblance to a physical rendering.

In Chromium on Vite, check the preferred shared VRM first. Hold the 10.1 s
pose, 720 × 600 camera, blue-gray background and 100% lighting constant.
Compare Jungle Pocket and the original-material Agnes Tachyon FBX before
and after. Clean captures were byte-identical across versions. The
Almond Eye Casual FBX started in Unlit. Switch to original, matte, Unlit
and matte in the character inspector and verify the active project mode
after each change. Review the field and attribution help in both languages.
All three Clean captures matched after a round trip through Studio in the
same material mode. The captures and source assets stay private.
