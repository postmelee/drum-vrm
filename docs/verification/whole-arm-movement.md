# Timing the complete arm movement in v48

Local review on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65).
Compare [v47 at 2064c03](phrase-continuity.md) with v48 WASM SHA-256
`79df421de6f5f5b232f7f86ffdffadc9b2eb025716f4c423fa60cd611d0e5db1`.
The [input record](../research/drummer-midi.md) identifies recordings
and licenses. MIDI provides the onsets and dynamics. Hands and poses
are inferred. No time or song identifier selects a correction.

## Which movement improved

[The arm path check](../../specs/architecture/performance-expression.md#movement-between-hits)
looks for sudden changes between hits. At the receiving hat the shaft
can turn toward the wrist position at contact. An initial native trial
lowered the wrist change at impact but increased nearby peak wrist
speed from 4.54 to 7.13 m/s. Including peak wrist speed in the cost
and shortening the pivot brought it back to 4.54 m/s. The elbow can
move along its existing circle while the tip and wrist stay fixed.

The first two numeric columns below give the norm of the
change in WASM velocity across the exact hit. Each velocity uses
1/256 s. The last column covers a quarter second on either side,
including preparation and recovery. It is the largest norm of the
second difference of position at 120 Hz for the indicated joint.

| Joint | v47 (m/s) | v48 (m/s) | 120 Hz peak (mm), v47 → v48 |
| --- | ---: | ---: | ---: |
| Tunnel left wrist, 58.285656 s | 2.730 | 1.067 | 23.25 → 20.18 |
| Andromeda left elbow, 107.700 s | 5.412 | 0.352 | 49.24 → 23.42 |
| Human 5/8 left wrist, 131.269159 s | 3.055 | 1.113 | 18.71 → 8.58 |

At the two Tunnel hat transfers the left hand still takes the final
hat before the right crash and snare chord. The largest right elbow
step at 3,840 Hz around 58.286 s fell from 10.01 to 7.34 mm. The left
elbow still jumps 5.61 mm around 58.351 s. The right elbow's worst
120 Hz second difference remained 31.89 mm. At the earlier transfer
around 52.286 s it fell from 51.26 to 16.73 mm. The left crash at 66.429 s
retained a wrist change of 1.409 m/s. Around the Andromeda
snare the right elbow still has a brief discontinuity. Its peak speed
at 3,840 Hz fell from 52.72 to 44.30 m/s. These spikes indicate
solver transitions and should not be interpreted as human speeds.

In the human 5/8 take, three side-stick targets turn outward on the same
radius at 33.505, 131.091 and 131.269 s. The first trial stopped the
check at the first rim stroke. A right elbow step near 131.475 s grew
from 3.13 to 8.32 mm. Following both hands back to the head brought
it down to 0.26 mm in the same 500 ms window around 131.269 s.

| 5/8 window center | Left elbow peak speed (m/s) | Right elbow peak speed (m/s) | Left wrist peak speed (m/s) |
| --- | ---: | ---: | ---: |
| 33.197 s | 1.167 → 1.292 | 2.672 → 1.144 | 1.025 → 1.074 |
| 130.809 s | 2.899 → 0.907 | 3.710 → 0.688 | 1.171 → 1.163 |
| 131.269 s | 3.196 → 1.910 | 10.645 → 0.979 | 3.036 → 1.583 |

The speed windows extend 250 ms in each direction at 3,840 Hz. Near
33.197 s the right wrist's 120 Hz second difference rose from 17.53 to
21.69 mm. At 131.269 s the right elbow's 120 Hz second difference fell
from 28.26 to 5.04 mm. Recheck the preparatory wrist rotation before expanding
these rules. Keep the early roll contacts at 3.655 and 6.390 s.

## Coverage

The public MIDI suites retained 2,915 assigned hits on three songs,
2,580 on nine human takes and 2,919 CC4 messages. All assignment
hashes matched v47. At 120 Hz all three gap checks passed across
46,979 song and 36,151 human samples. The four-score by four-profile
native matrix passed 3,778,972 samples for 8,192 hits.

Dense WASM scans use 3,840 Hz with 0.001 mm tolerance for the stick
pair, stick to kit and upper-body core. The posture and wider proxy
warnings remain separate. The latter include forearms and supports.

| Input | Samples | Failed gaps | Posture v47 → v48 | Equipment | Body or stick |
| --- | ---: | ---: | ---: | ---: | ---: |
| Andromeda | 572,545 | 0 | 56 → 56 | 5 → 5 | 0 → 0 |
| Tunnel | 506,470 | 0 | 145 → 143 | 49 → 49 | 2 → 2 |
| 5/8 | 643,826 | 0 | 102 → 103 | 0 → 0 | 36 → 36 |
| Transparent Girl 1 | 744,100 | 0 | 661 → 661 | 172 → 172 | 3 → 3 |

Forward and reverse sampling matched for all four WASM performance
buffers. The private video uses the preferred Jungle Pocket in shared
mode, confirmed in each scene. It shows v47 on the left and v48 on
the right at quarter speed and normal speed. Decoded frames from
Tunnel, the first roll, Andromeda and the second roll were checked.
The silent video has 720 frames at 30 fps, 1,536 × 740 pixels.

## Shared arms and sleeves

The 1,720-hit demo preparation matched v47 except for the planner
version and checksum. At 120 Hz the evaluated baseline differed only
in the right elbow in 75 of 23,254 poses. Around the 26.115 and 36.493 s
crashes its peak second difference fell from 38.18 to 19.36 mm and
42.05 to 25.70 mm. At 31.304 s the peak remained 42.78 mm.

The [shared rig](../../specs/architecture/rig-contract.md) carries
elbow clearance across neighboring strokes. On nine rigs, 19 of 11,763
hand impacts had a negative sleeve estimate, down from 194. Gold Ship
Race went from 75 to zero, Happy Meek from 94 to three, and Aston
Machan Casual from 25 to 16. Jungle Pocket stayed at zero. Worst depth
fell from 27.92 to 1.72 mm, now on Happy Meek at 31.628 s. These
estimates cannot certify skin or fabric geometry.

Across 209,286 shared frames, elbow and wrist peak speeds held at
7.731 and 7.193 m/s. The counts of second differences above 20 mm rose
from 427 to 443 and 729 to 742. The number of wrist angles above 60°
rose from 36 to 47. All 15,534 marker checks passed with zero reverse
bone error. Each profile kept 153 central and four edge rimshots.

## First playback

Each grip distributes up to three additional rounds of midpoint
queries to the same equipment workers. Rust still builds and checks
the full path. The final equipment, stick pair and torso checks reuse
the same packed poses. Posture retains its full precision pass.
See the [engine contract](../../specs/architecture/engine-contract.md).

Fresh Chromium profiles on the M4 Pro reported 12 logical processors
and a 16 GB memory hint. Timing starts at demo selection after loading
Jungle Pocket and the private WAV. The first three times are cumulative.
Play and project save must both become available. Re-selection starts a
separate timer. With the mix offset set to +1.375 s, playback reached
the audio ending at 203.866 s.

| Run | Inspection | Plan | Play enabled | After plan | Re-selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| Concurrent checks | 0.052 s | 38.431 s | 42.746 s | 4.315 s | 0.171 s |
| Idle A | 0.031 s | 31.836 s | 35.635 s | 3.799 s | 0.157 s |
| Idle B | 0.026 s | 31.722 s | 35.520 s | 3.798 s | 0.155 s |

The [v47 runs](phrase-continuity.md#first-playback) took 39.896 and
39.800 s. Before extending the rim return, idle runs took 35.495 and
35.601 s. Both final idle runs matched the concurrent run's prepared
bytes. Their mean time to Play fell from 39.848 to 35.578 s.
These are local measurements and exclude loading the model and audio.

Formatting, Clippy with warnings denied, 435 Rust release tests, the
WASM rebuild, TypeScript, the web build and 463 tests across 54 web
test files passed. This review did not publish code or assets.
