# Solo crash, snare return and parallel preparation in v51

Local checks on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18)
and [#23](https://github.com/postmelee/drum-vrm/issues/23). The
[v50 baseline](crash-recovery.md) at `2222183` used WASM SHA-256
`2d063c3d99184777747d661b70565d0e277c6805482cb41d92fe19e475ed55e9`.
The final v51 engine and production bundle used
`43f4ab472342a22efa458ce918d79921d7aade82fa0c930fa963edfd01bd4c78`.
The public app and downloads are unchanged.

## What caused the abrupt movements

On the way from hi-hat through crash to ride in Andromeda, the right
elbow switched between discrete swivel choices while the wrist and
stick moved continuously. Near 69.471 s, bisecting the interval left a
13.806 mm change in the elbow alone. The earlier continuity pass covered
two-handed releases and rolls. The left hand rested through this phrase.
The [arm solver](../../crates/drum-engine/src/arm_continuity.rs) now uses
remaining slots for solo releases with a quiet left hand on both sides.
It guides the elbow through recovery with the original grip and wrist path.

In Transparent Girl 1 the sharpest wrist change at 181.45 s was on the
**left**. Forearm rotation briefly stopped and resumed during the return
from crash to snare. The [movement rules](../../specs/architecture/performance-expression.md#movement-between-hits)
ease this reversal away from contacts. Keep the change only when it
reduces the peak by over 10% without increasing peak speed and passes
the geometry checks. An early trial left only 1.675 mm between the
sticks on Tamamo Cross Festival. Halve the correction along close
crossings and preserve up to 2 mm of the existing physical clearance.

The [shared attachment](../../src/rig-shared.ts) now turns the wrist
gradually as the arm approaches full reach on a lateral return. It keeps
room for forward rebound. After an alternating edge rimshot, keep the
grip open into the crossing and release it by the next hit. The
[rig contract](../../specs/architecture/rig-contract.md) describes the
profile and motion measurements. No rule selects a song or avatar by name.

## Motion measurements

For each listed time, inspect 250 ms on either side, rounding the ends
outward. At 120 Hz take the peak norm of the difference between successive
displacement vectors. This measures abrupt changes in speed or direction
in millimetres. At 3,840 Hz measure the largest single step separately.
Reapply the shared rig with contact response for each profile.

| Andromeda right elbow | Common step, mm | Jungle Pocket step, mm |
| --- | ---: | ---: |
| 69.300 s | 13.465 → 0.737 | 3.273 → 0.328 |
| 69.471 s | 14.742 → 0.767 | 3.554 → 0.610 |
| 69.600 s | 14.832 → 1.115 | 3.554 → 0.642 |

To distinguish a jump from fast travel, take common joint steps above
3 mm at 3,840 Hz and bisect up to 16 times, keeping the larger substep.
Count the remaining steps above 0.05 mm. Right elbow counts from
69 to 70 s fell from 19 to zero. Across both elbows on the four scores
the count fell from 1,389 to 1,321. Three wrist jumps remained. Large right elbow
steps remain in Tunnel at 100.823 s (65.029 mm), Andromeda at 28.966 s
(49.996 mm) and the demo at 106.846 s (49.127 mm).

| Song and center | Rig | Side | Elbow change at 120 Hz, mm | Wrist change at 120 Hz, mm |
| --- | --- | --- | ---: | ---: |
| Andromeda 108.175 s | Jungle Pocket | Right | 22.382 → 8.621 | 26.994 → 13.037 |
| Tunnel 52.286 s | Jungle Pocket | Left | 41.594 → 14.513 | 48.661 → 21.167 |
| Tunnel 52.286 s | Jungle Pocket | Right | 19.789 → 16.164 | 18.043 → 18.043 |
| Demo 86.850 s | Jungle Pocket | Right | 26.664 → 16.331 | 33.524 → 20.460 |
| Demo 181.450 s | Common | Left | 41.277 → 41.277 | 21.649 → 17.646 |
| Demo 181.450 s | Jungle Pocket | Left | 20.274 → 20.274 | 21.133 → 17.846 |
| Demo 181.450 s | Aston Machan Casual | Left | 20.547 → 19.022 | 20.621 → 15.565 |
| Demo 181.450 s | Tamamo Cross Festival | Left | 33.013 → 18.695 | 30.082 → 15.366 |

Peak left wrist speed at 181.45 s fell from 5.393 to 5.283 m/s on
the common rig, 4.592 to 4.561 on Jungle Pocket and 4.853 to 4.709
on Tamamo Cross Festival. Some short steps grew. At 3,840 Hz the
common left elbow step there rose from 4.171 to 4.182 mm. The Jungle
Pocket right wrist near 86.769 s rose from 6.462 to 6.491 mm.

## Sleeves, wrists and contacts

Repeat the [skinned triangle checks](crash-recovery.md#individual-builds-and-sleeves)
on the right forearm and torso at 120 Hz within 125 ms of the hit.
Each cell covers 31 poses. The gap is the smallest measured v51
distance in the second window. Mixed seams and cloth dynamics are excluded.

| Profile | Crossings at 31.628 s | Crossings at 86.918 s | Gap at 86.918 s, mm |
| --- | ---: | ---: | ---: |
| Jungle Pocket | 0 → 0 | 5 → 0 | 11.665 |
| Aston Machan Casual | 0 → 0 | 2 → 0 | 0.262 |
| Happy Meek | 0 → 0 | 0 → 0 | 43.236 |

Across nine demo profiles, 23,254 frames per profile gave 418,572 arm
samples. Elbow changes over 20 mm fell from 401 to 304, wrist changes
from 737 to 646. Peak wrist bend went from 59.187° to 59.185°, with no
samples above 60°. Peak elbow speed fell from 7.515 to 6.555 m/s. Peak
wrist speed held at 7.144 m/s. Negative sleeve estimates fell from
13,775 to 13,588. None of the 11,763 striking-hand samples had a negative
estimate. The minimum was 0.203 mm. Away from the demo, Jungle Pocket
still has negative estimates on 61 of 402 hand strikes in Andromeda,
30 of 588 in Tunnel and one of 1,037 in the 5/8 take.

Each profile retained 153 central and four edge rimshots. All 15,534
non-beater contact markers had errors below 0.000685 mm. Arm bone
position errors stayed below 0.000239 mm. After song zero, stick
centerline gaps under 12 mm at 120 Hz rose from 55 to 56. The extra
sample had 6.075 mm of surface clearance. Checking the 124 pairs
under 16 mm gave a minimum mesh gap of 2.361 mm and no intersections.

In a separate 3,840 Hz sweep centered at 181.466667 s with 62.5 ms
on either side, nine profiles gave 4,329 pairs. The minimum gap between
the tapered stick surfaces was 4.051 mm, down from 4.270 mm in v50.
Checking the rendered triangles of the 162 pairs with centerlines under
18 mm gave a minimum of 4.057 mm. These measurements cover the sampled
poses. They cannot establish natural motion by eye or rule out all
intersections during the entire song.

## Regression coverage

The [MIDI runner](../../scripts/drummer-midi.mjs) retained all assignment
hashes in the quick, full and songs runs. Three independent songs with
2,915 hits and nine human takes with 2,580 hits and 2,919 CC4 messages
had no unassigned hits or failed physical gaps at 120 Hz across 83,130
samples. Five inputs still report posture blockers.

The four full WASM comparisons kept all 5,016 hits, times, limb assignments,
targets and 6,317 contacts. Forward and reverse evaluation agreed on
77,095 frames each for the common rig and Jungle Pocket. The common pose
buffers for Tunnel and the 5/8 take matched v50 exactly. In Andromeda
only the right elbow changed in 301 frames. In the demo only left arm
and stick fields changed in 22 frames.

| Score | 3,840 Hz samples | Failed gaps | Posture samples | Equipment proxy | Body or stick proxy |
| --- | ---: | ---: | ---: | ---: | ---: |
| Andromeda | 572,545 | 0 | 56 | 5 | 0 |
| Tunnel | 506,470 | 0 | 143 | 49 | 2 |
| Human 5/8 | 643,826 | 0 | 104 | 0 | 36 |
| Transparent Girl 1 | 744,100 | 0 | 663 | 172 | 3 |

These gap checks cover stick pairs, sticks against equipment and the
ordinary torso core with a 0.001 mm tolerance. The native four-score,
four-profile matrix passed 3,778,972 samples at the same rate. The posture
and proxy diagnostics remain visible. Rust formatting, Clippy with warnings denied,
450 release tests, a fresh WASM build, type checking, production bundling
and 496 web tests in 56 files passed.

## Browser selection to Play

The [worker pool](../../src/equipment-slices.ts) stays active after equipment
planning to fit physical hand paths on overlapping time intervals.
The [owner](../../crates/drum-engine/src/curve_slices.rs) checks dependencies
on both hands before reuse. It recomputes mismatches in score order and
validates the complete path. A failed worker or invalid result falls back
to serial preparation. The [engine contract](../../specs/architecture/engine-contract.md)
lists the device and score thresholds.

Use fresh headless Chromium profiles on the M4 Pro with 12 logical processors, a 16 GB
memory hint and four workers per grip on the local Vite app. Wait for
four consecutive 1.25 s intervals above 80% idle. Load Jungle Pocket in
shared mode and the local mix at +1.375 s before timing. Start on demo
selection and stop when both Play and Save are enabled. The historical
[v50 results](crash-recovery.md#browser-selection-to-play) used the same
protocol. Asset loading is excluded. The time columns through Play are
cumulative seconds. Measure re-selection separately.

| Trial | Inspection | Plan return | Play | After plan | Re-selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| v50 first | 0.041 | 29.673 | 33.315 | 3.642 | 0.160 |
| v50 second | 0.039 | 30.123 | 33.821 | 3.698 | 0.147 |
| v51 first | 0.040 | 26.305 | 29.992 | 3.687 | 0.164 |
| v51 second | 0.032 | 25.920 | 29.588 | 3.668 | 0.165 |
| v51 third | 0.034 | 25.856 | 29.538 | 3.682 | 0.162 |

Mean time to Play fell from 33.568 to 29.706 s, a 3.862 s reduction
(11.5%). Almost all of the difference occurred before plan return.
The slowest trial cleared the 30 s target by just 8 ms. Results apply
to these idle runs on one machine. The trials were separated by version,
and devices with fewer cores or no memory hint may use the serial path.

All three v51 runs reached the 203.866 s audio ending after seeking to
203.4 s, reused the plan on re-selection and matched the serial demo bytes
with SHA-256 `d0c1b2bec434270cf046f5a3cf50a41335fb3e6e630684e34b75f595f8aaac0d`.
All 1,496 physical hand segments matched v50. Across the four scores
only the checksum and planner version changed in the prepared data.
The evaluator reconstructs the updated motion from those tracks.

For an independent check, Node 24.15.0 with eight logical processors
and an 8 GB memory hint used three workers per grip on the 5/8 input.
All 1,641 hits and 1,012 physical hand segments produced identical serial
and parallel bytes with SHA-256
`1d5e21cd6fb7f9d0de7bb7e71f0423eadd0a9ccdd95dce9c826f5681f20cc123`.
