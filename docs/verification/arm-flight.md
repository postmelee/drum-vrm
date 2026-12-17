# Wrist travel, elbow continuity and seated clothing in v58

Local checks on 2026-12-17 against [v57](tom-transfer.md) at `1a3a171`
for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#20](https://github.com/postmelee/drum-vrm/issues/20) and
[#23](https://github.com/postmelee/drum-vrm/issues/23). Planner
`phrase-beam-8-beat-horizon-24-posture-v58` keeps transfer format 11.
Rebuild older plans from MIDI. Pages and the release archive are unchanged.

## Common arm motion

On Andromeda the left stick crossed the bell boundary about 160 mm above
the hi-hat during a 75 ms lift to a crash. Its grip still used the local
surface normal. At 103.149421 s the change in slope produced a 3.747 mm
wrist step and a 2.717 mm elbow step after subdivision. Extending the
bow slope toward the spindle in flight removed both steps. This alone
raised the peak wrist travel per 120 Hz frame from 45.422 to 49.839 mm.
The [lift guide](../../crates/drum-engine/src/hat_approach.rs) now turns
the shaft around the travelling tip. Peak wrist travel fell to 42.485 mm
and elbow travel fell from 38.082 to 36.910 mm over 103.125–103.200 s.
Physical normals and both strikes stay intact.

During soft alternating strokes on Drummer 5's 5/8 take, the elbow switched
bend planes several times while the wrist stayed smooth. The
[snare guide](../../crates/drum-engine/src/snare_exchange.rs) interpolates
the elbow pole across each cluster, holding the solved wrist and stick.
All seven qualifying left elbow jumps at 102.048 and 103.199–103.221 s
disappeared. The [motion limits](../../specs/architecture/performance-expression.md#movement-between-hits)
test both joins and multiple frame rates.

For each joint, measure the length of the change between successive
displacement vectors at 120 Hz, in mm. This second difference reacts to a
change in speed or direction. It is separate from travel per frame.

| Take interval (s) | Peak left elbow, v57 → v58 | Peak left wrist, both |
| --- | ---: | ---: |
| 102.020–102.074 | 23.041 → 12.381 | 16.990 |
| 103.158–103.277 | 16.900 → 10.420 | 6.611 |
| 105.908–105.960 | 25.392 → 6.599 | 4.410 |

Use the [v57 subdivision screen](tom-transfer.md#repeated-toms) at 3,840 Hz.
The four remaining qualifying right elbow jumps on Andromeda are unchanged
at −0.183891, 4.015953, 55.315995 and 148.385151 s. The screen starts
with steps over 3 mm and cannot rule out smaller discontinuities.
The 120 Hz common buffers changed in eight frames of Andromeda and
26 on the take. Both the demo and Tunnel buffers matched byte for byte.

Across all four scores the only plan field that changed was the planner
version. All 5,016 hits, 6,317 contact records, assignments, targets,
diagnostics and 5,022 event poses matched. Reverse evaluation matched at
77,095 common poses. At 2,466,941 samples at 3,840 Hz the tool pair,
tool against equipment and upper-body core checks found no gap below
−1 µm. Broader proxy diagnostics remain, including 166 equipment samples,
649 posture samples and three body impacts on the demo.

## Nine shared profiles

Start with Jungle Pocket in shared mode. Repeat the [v57 checks](roll-return.md)
on both arms. Coarse counts sum the two sides at 120 Hz.

| Score | Elbow second differences over 20 mm | Wrist second differences over 20 mm | Wrist bend over 60° |
| --- | ---: | ---: | ---: |
| Drummer 5, 5/8 | 190 → 189 | 263 → 255 | 0 → 0 |
| Transparent Girl 1 | 229 → 228 | 446 → 443 | 0 → 0 |
| Andromeda | 107 → 100 | 551 → 540 | 1 → 1 |
| Tunnel | 497 → 495 | 677 → 677 | 16 → 16 |

The low outward wrist turn now releases over more reach for flared cuffs.
The forward fold eases over more distance when the shafts diverge.
On the take at 59.925 s, the right wrist and elbow on Agnes Tachyon fell
from 27.529 and 26.883 mm to 19.934 and 19.922 mm. On the demo at
64.508 s, Tamamo Cross Festival fell from 30.288 and 21.805 mm to
16.706 and 12.996 mm. Peak wrist bend reached 59.53° on the take and
59.09° on the demo. The remaining peaks reached 60.57° on Andromeda
and 68.37° on Tunnel.

Long cuffs can reach the torso past the measured wrist. Between strikes
the [shared attachment](../../src/rig-wrist.ts) can rotate the forearm,
hand and tool together around the elbow-to-tip axis. The skinned triangle
test sampled ±125 ms around 10.80, 33.20, 50.73, 119.45 and 166.70 s
on the take and 70.041980, 86.918364 and 181.450000 s on the demo.
On Agnes Tachyon the counts of intersecting poses fell from 2, 1 and 6
to zero at 10.80, 50.73 and 166.70 s. The other windows and profiles
stayed clear. Mixed seams, cloth dynamics and unsampled intervals remain
outside this test. All 14,769 strike markers on the take and 15,534 on
the demo passed, with maximum errors below 0.000304 and 0.000696 mm.

## Studio seat

The [seat fit](../../src/studio-drape.ts) measures the skinned accessory
branches once per calibration. It swings the upper segments clear and
lets the lower segments hang. Color and shadow draws share the temporary
matrices. The renderer restores them after the draw.

Use the common demo buffer shared by both builds. Check the nearest
120 Hz poses to 0, 10.1, 53, 70.8, 93, 97, 98.205, 101, 155, 178 and
191 s and repeat 98.205 s after seeking. Count triangles with over 5%
garment or tail influence intersecting the rendered 32-sided cushion.
At each pose Jungle Pocket went from 183 garment and 31 tail triangles
to zero. Across nine models the total per pose fell from 2,082 to 29.
All remaining intersections belonged to the casual Almond Eye FBX
(175 → 29). All human joint matrices matched before and after. Review
captures from four angles are private.

On Jungle Pocket six forced fits took 3.9–6.2 ms each. The cached lookup
and seat update averaged 9.94 µs over 5,000 calls, excluding rendering.
This approximation needs independent accessory bones. It cannot ensure
cloth clearance for every costume or simulate fabric dynamics.

## First preparation

Repeat the [browser procedure](tom-transfer.md#first-preparation) on the
M4 Pro with a fresh Chromium profile per trial. Confirm Jungle Pocket
in shared mode, preload the WAV with +1.375 s offset and the ending
enabled, and wait for four consecutive 1.25 s samples over 65% CPU idle.
Measure from selecting Transparent Girl 1 to both Play and Save enabled.
This excludes page startup, avatar loading and audio decoding.

The [worker change](../../crates/drum-engine/src/tool_pair_slices.rs)
reuses the five equipment workers per grip to try candidate elbow turns
for two-stick paths. The owner checks both tools and retains the original
order and work budget. Compare v58 with just this route step switched
back to serial processing in the same Vite harness.

| Preparation path | First selections (s) | Median (s) | Median worker reply (s) |
| --- | --- | ---: | ---: |
| v57 reference | 25.638, 24.356, 23.451 | 24.356 | 21.280 |
| v58, serial two-stick routing | 23.456, 23.599, 23.486 | 23.486 | 20.506 |
| v58, parallel two-stick routing | 22.408, 22.404, 22.483 | 22.408 | 19.439 |

The v58 order was parallel, serial, serial, parallel, parallel, serial.
The last parallel trial also logged five nonempty replies for each grip.
Its prepared bytes, like the other five, matched the serial WASM result.
The median difference was 1.078 s (4.6%). Roughly three seconds remained
after the worker reply. Repeat selection took 0.142–0.163 s in the
parallel runs with no second plan. Playback reached the 203.867 s ending.
Two v57 trials preceded this batch and one followed it. The earlier
reference timings varied with machine load. The v58 comparison controls
for the planner change, but three trials per path on one machine cannot
establish a speedup on other machines or songs.

## Local artifact hashes

All hashes are SHA-256. The [v57 reference](roll-return.md) lists the
earlier inputs. The private media and character catalog stay local.

| v58 artifact | SHA-256 |
| --- | --- |
| WASM | `0aee66084212a272979fab4338609fd85deca87b57d574e0c3fda0f88a6be34c` |
| Transparent Girl 1, prepared | `4b73f3e9899293adf907b383f82441fec48fc4f179c3839c1d67cbc0f3977108` |
| Drummer 5, 5/8, prepared | `d2c58cd276550052bb09df1c0a6e24eb527b3dd7eebd992c70ba4afdc3b6afea` |
| Andromeda, prepared | `f39c4923bbf1144d5aa0610896c98248f19e6f1b3c6be75200e94adce6dd5e56` |
| Tunnel, prepared | `5ee8a87b04c3fdbdae95efea483f050367fbd0749388977f707ad61c56949831` |
