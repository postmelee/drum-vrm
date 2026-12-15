# Elbow continuity and snare roll wrists in v49

Local review on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65).
Compare [v48 at 01f6a48](whole-arm-movement.md) with v49 WASM SHA-256
`0e67fa2f182be8c652614dc2e2fd0cd8b17acb066780ef5bb3afefd64540150b`.
The [input record](../research/drummer-midi.md) identifies the source
performances and licenses. The drummer supplied timing and dynamics
through MIDI. The engine inferred hands, posture and stick motion.

## Elbow jumps

Native replay isolated two causes in the [grip solver](../../crates/drum-engine/src/hand_solver.rs).

- At 58.351 s in Tunnel the cosine used to constrain the left wrist
  crossed −1. The two elbow solutions were separating at the steep end
  of the inverse cosine. The left elbow could jump while the wrist and
  stick continued smoothly.
- With a palm-down grip, clearance was scored on a circle around the
  shoulder–wrist axis. The right elbow switched directly from step 5 to
  6 near 58.355 s and from 7 to 8 near 107.671 s in Andromeda. Each step
  spanned 0.08 rad times the grip weight.

The [hat transfer rules](../../specs/architecture/performance-expression.md#movement-between-hits)
soften the tangent and subdivide the winning angle five times. Keep the
original grip and rebound search. An unrestricted trial changed the
route at 66.46 s in Tunnel. The final rule follows the two-hand pattern,
with no checks for song, avatar or timestamp. The release ends at the
crash with a 50 ms fade. For a simultaneous backbeat the subsequent
elbow pass also covers up to 200 ms of recovery.

The table reports the largest distance between adjacent elbow samples
in a 500 ms window at 3,840 Hz on a grid anchored to song zero. This
measurement detects one-sample discontinuities in generated motion.

| Window center and joint | v48 (mm) | v49 (mm) |
| --- | ---: | ---: |
| Tunnel 52.286 s, left | 5.67 | 1.27 |
| Tunnel 58.286 s, left | 5.61 | 1.27 |
| Tunnel 58.286 s, right | 7.34 | 1.50 |
| Andromeda 107.700 s, right | 11.54 | 0.67 |
| Andromeda 108.000 s, right | 11.41 | 5.84 |

Repeating the same check through the shared Jungle Pocket adapter,
Tunnel's right elbow changed from 1.900 to 1.132 mm and the left
held at about 1.27 mm. Andromeda's right elbow went from 4.934 to
0.557 mm at 107.700 s and 2.554 to 1.141 mm at 108.000 s. The adapter
solves the measured arm again. Compare its results separately from
the common rig.

The 11.00 mm step at 108.155 s also occurred in v48. Shortening the
release left that problem in place. Checking recovery moved the largest
remaining step in the window to 108.090 s. The Tunnel 66.429 s window
kept its 0.76 and 0.26 mm elbow peaks. The left wrist's velocity change
at 58.285656 s stayed at 1.067 m/s.

## Movement between video frames

At 120 Hz measure the peak norm of the difference between successive
displacement vectors over the same half-second windows. This is a
second difference in millimetres. A small step at 3,840 Hz does not
guarantee a small direction change over adjacent video frames.

| Joint and time | Common rig, v48 → v49 (mm) | Shared Jungle Pocket, v48 → v49 (mm) |
| --- | ---: | ---: |
| Tunnel 58.286 s, left elbow | 37.48 → 24.29 | 43.39 → 42.38 |
| Tunnel 58.286 s, right elbow | 31.89 → 16.80 | 19.19 → 14.18 |
| Andromeda 107.700 s, right elbow | 12.38 → 17.98 | 6.17 → 9.19 |
| Andromeda 107.700 s, right wrist | 9.91 → 11.51 | 9.15 → 11.20 |
| Human 5/8 33.197 s, left wrist | 7.53 → 4.87 | 7.49 → 4.46 |
| Human 5/8 33.197 s, right wrist | 21.69 → 9.15 | 21.34 → 8.07 |
| Human 5/8 130.809 s, left wrist | 6.30 → 5.27 | 6.02 → 5.11 |
| Human 5/8 131.269 s, left wrist | 8.58 → 8.58 | 8.51 → 8.51 |
| Transparent Girl 1 36.493 s, right elbow | 25.70 → 33.15 | 6.77 → 12.14 |

The [roll wrist pass](../../crates/drum-engine/src/arm_continuity.rs)
keeps the wrist at impact and allows it to travel with the tip between
hits. The right wrist's incoming to outgoing velocity change over
1/256 s on each side of the 33.166634 s snare fell from 2.657 to
0.045 m/s. Peak right wrist speed near 33.197 s rose from 1.765 to
1.850 m/s. The right elbow's second difference fell from 8.47 to
4.58 mm. The later 131.269 s window retained its 5.04 mm right elbow
peak. In Andromeda the right wrist peak near 107.700 s rose from 1.666
to 2.736 m/s. Check the grip during the approach and the elbow on the
return before broadening the release rule.

## Shared posture

Across nine private profiles the [wrist adjustment](../../src/rig-wrist.ts)
turns the grip about the tip in free travel. It fades out at impact
and close stick approaches. A 65 ms trial yielded 462 elbow changes
above 20 mm. The 95 ms window and gentler turn reduced that count to
444, compared with 443 in v48. Wrist changes above 20 mm fell from
742 to 730. Elbow and wrist peak speeds remained 7.731 and 7.193 m/s
over 209,286 shared frames.

Wrist bends over 60° fell from 47 to nine samples, with three on Gold
Ship Race, one on Happy Meek and five on Tamamo Cross Festival.
Peak bend fell from 70.195° to 65.257° overall and from 57.555° to
54.845° on Jungle Pocket. The [clavicle correction](../../src/rig-shoulder.ts)
accounts for the difference between forearm and upper arm radii.
Negative sleeve estimates at 11,763 hand contacts fell from 19 to zero.
Happy Meek at 31.628 s went from −1.716 to +0.203 mm. Aston Machan
Casual at 86.918 s retained only 0.029 mm clearance. These proxy distances
cannot certify the mesh or cloth between hits.

## Coverage

All three independent songs and nine human takes retained their assignment
hashes and zero unassigned hits. The suites covered 2,915 song hits and
2,580 human hits with 2,919 CC4 messages. Stick pair, physical stick
to equipment and upper body core gap checks passed at 120 Hz across
46,979 song and 36,151 human samples. The native four-score by four-profile
matrix also passed 3,778,972 samples. Dense WASM checks at 3,840 Hz used
0.001 mm tolerance. Posture and broader proxies including arms and
supports still produce warnings.

| Input | Dense samples | Failed gaps | Posture v48 → v49 | Equipment | Body or stick |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tunnel | 506,470 | 0 | 143 → 143 | 49 | 2 |
| Andromeda | 572,545 | 0 | 56 → 61 | 5 | 0 |
| Human 5/8 | 643,826 | 0 | 103 → 104 | 0 | 36 |
| Transparent Girl 1 | 744,100 | 0 | 661 → 663 | 172 | 3 |

All four evaluated buffers matched in both seek directions. On the
1,720-hit demo only right elbow coordinates changed in 157 of 23,254
reference frames. All nine models kept 153 center and four edge
rimshots. All 15,534 contact marker checks passed, with zero reverse
bone error. These checks are independent of the sleeve estimates.

## Preparation

The [route cache](../../crates/drum-engine/src/tool_pair_path.rs)
can retain 65,536 one-hand entries per invocation, up from 16,384.
This can increase peak memory use. [Equipment queries](../../crates/drum-engine/src/equipment_motion.rs)
reuse box projection axes and test height first. Candidate arm and
clearance corrections only need negative deficits. They retain full
distances for sorting the original witnesses and use the unrounded
pose for posture. The [engine contract](../../specs/architecture/engine-contract.md)
describes planner versioning and the checks during installation.

Timing starts at demo selection on the M4 Pro with Jungle Pocket and
the local WAV already loaded, using a fresh Chromium profile. The
browser reported 12 logical processors and a 16 GB memory hint.
The first three columns of measurements are cumulative. Play and save
must both be enabled. Re-selection starts its own timer.

| Run | Inspection | Plan | Play enabled | After plan | Re-selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| Concurrent checks | 0.072 s | 36.512 s | 40.524 s | 4.012 s | 0.228 s |
| Idle A | 0.031 s | 30.808 s | 34.445 s | 3.637 s | 0.151 s |
| Idle B | 0.028 s | 30.924 s | 34.566 s | 3.642 s | 0.155 s |

The mean time to Play fell from 35.578 to 34.506 s. The low thirties
target remains open. Both idle runs matched the concurrent prepared
bytes and reached the audio ending at 203.866 s with +1.375 s mix
offset. Profile physical hand curve fitting and clearance selection
during evaluator installation before adding more parallel work.

The local silent comparison shows v48 on the left and v49 on the
right in shared mode with Jungle Pocket confirmed in all three scenes.
Each excerpt plays at quarter speed then normal speed. The 24-second
video contains 720 frames at 30 fps and 1,536 × 740 pixels. Decoded
frames from all four excerpts confirmed the matching camera views,
version labels and the right arm framing for Andromeda.

Formatting, Clippy with warnings denied, 441 Rust release tests, a fresh
WASM build, TypeScript, the web build and 465 tests in 55 web test files passed.
No code or assets were published.
