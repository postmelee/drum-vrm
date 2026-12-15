# Hand transfers and roll clearance in v46

Local comparison on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and [draft #65](https://github.com/postmelee/drum-vrm/pull/65).
The reference is [v45 at 5f84ba9](lead-hand-and-rest.md). The rebuilt v46 WASM SHA-256 is
`469960056c832df5b9276ba6e5a48a06462cba9e0a191f56328d670779e33e39`.
The [MIDI record](../research/drummer-midi.md) covers source versions and rights.
Recording onsets and dynamics are measured. Hands and joint paths are inferred.
The [engine contract](../../specs/architecture/engine-contract.md) defines the rules.
Times and song names below identify reproduction points only.

## What changed at the hits

Sample the WASM evaluator one 256th of a second before and after each exact
source impact. The norm of the difference between the two velocity vectors
is in m/s. A smaller number indicates less sudden redirection. It does not
guarantee realistic anatomy or specify the speed of the stick.

| Case | Elbow v45 → v46 | Wrist v45 → v46 |
| --- | ---: | ---: |
| Andromeda, left at 19.200 s | 5.703 → 3.017 | 4.480 → 3.385 |
| Tunnel, right at 58.285656 s | 6.762 → 0.380 | 2.155 → 0.399 |
| Tunnel, maximum right at either hand's onsets from 58 to 59 s | 6.762 → 3.080 | 2.452 → 1.862 |
| 5/8, right at 6.390426 s | 16.622 → 0.327 | 14.311 → 0.475 |

In Tunnel the last closed hat moves to the left stick on the outer bow,
increasing the right hand’s travel time to the crash from 214 to 321 ms.
The left still has 214 ms to reach the snare. At 58.286 s the new striking
left elbow and wrist changes were 0.783 and 0.931 m/s. The same choice at
52.286 s brought the right elbow peak across both hands' onsets in that
second from 6.462 to 3.136. Only those two assignments and targets changed.
An alternate two-stroke handoff produced a stick clash in a native trial.

In Andromeda the incoming and outgoing corrections at the left crash
both reverse elbow plane and forearm twist. Relaxing both phases reduced
the discontinuity while retaining the hands and targets. The native stick
tip velocity change stayed at 0.678 m/s. On the native path at 18.750 s
the elbow change rose from 0.45 to 1.06 and the wrist from 0.83 to 1.57.

In 5/8 the quiet rolls split 62 targets across 16 runs, up to 16 mm
per side. All 1,641 assignments stayed the same. In the quarter second
on either side of 3.655089 s, left elbow peak speed fell from 3.52 to
0.79 m/s. Near 6.390 s right elbow peak speed fell from 19.74 to 0.74.
Near 130.809 s it rose from 2.94 to 4.92, even though the direction
changes at the hits improved. The whole-take 95th percentiles of the
elbow and wrist changes fell from 1.373 to 1.247 and 2.018 to 1.636 m/s.
The new highest elbow change is 4.644 m/s at 110.530 s.

## Whole-song limits

The three independent arrangements retained 2,915 assigned hits. The
nine human takes retained 2,580 assigned hits and 2,919 CC4 events.
There were no missing assignments or failed stick pair, stick to kit or
upper-body core checks across 46,979 and 36,151 samples at 120 Hz.
The denser WASM scans below used 3,840 Hz and a 0.001 mm tolerance.
The 5/8 kit gap reached −0.00026 mm. All three values are geometric
estimates. The broader posture, forearm and costume diagnostics remain
separate, and can still flag these performances.

| Input | Samples | Failed gaps | Posture samples v45 → v46 | Equipment estimates | Body or stick estimates |
| --- | ---: | ---: | ---: | ---: | ---: |
| Andromeda | 572,545 | 0 | 56 → 56 | 5 → 5 | 0 → 0 |
| Tunnel | 506,470 | 0 | 121 → 205 | 65 → 46 | 2 → 2 |
| 5/8 | 643,826 | 0 | 137 → 102 | 0 → 0 | 45 → 36 |
| Transparent Girl 1 | 744,100 | 0 | 661 → 661 | 172 → 172 | 3 → 3 |

Tunnel's 95th percentile elbow change fell from 2.123 to 1.808 m/s,
while the wrist rose from 2.125 to 2.190. Its worst left wrist change
at 66.429 s now reaches 6.136 m/s, above the old whole-song maximum
of 3.297. Inspect the approach to that crash as well as the increase in
posture warnings before extending this handoff to more patterns. The
new elbow peaks are on the left at 59.357 s in Tunnel and 69 s in
Andromeda. The four-score, four-profile native regression matrix
retained 8,192 hits and passed all three gaps across 3,778,972 samples.

The local silent comparison uses the preferred Jungle Pocket in shared
mode, the same camera and both versions of the measured tracks. Decoded
frames from each of the four scenes were checked. Each scene plays one
second at quarter speed and two seconds at normal speed. The 24 s video
has 720 frames at 1,536 × 740. It covers Tunnel, Andromeda and two roll
windows, with v45 on the left and v46 on the right.

## Shared rig and first playback

The browser's 1,720-hit Transparent Girl 1 preparation matched v45 after
excluding the planner version and checksum. This isolates the effect
of the [shared rig changes](../../specs/architecture/rig-contract.md).
All 23,254 source poses matched on reverse seek. The browser reached
203.866 s with the private mix at +1.375 s and the audio ending enabled.

Across nine shared rigs and 11,763 hand impacts, negative sleeve to
torso estimates fell from 1,074 to 600. Maximum depth fell from 34.85
to 27.92 mm, with 478 remaining on the wide race costume. Jungle Pocket
went from one negative estimate to zero. During the long break the
right sleeve on the wide costume improved from 69 negative samples
to zero over 1,105 frames. This measures fitted geometry. Fabric, hair
and skin can move differently from those estimates.

Across 209,286 frames at 120 Hz the number of second differences of
position exceeding 20 mm rose from 419 to 426 for elbows and from 703
to 713 for wrists. Without the high-tip fade the elbow count reached
458 for the same number of estimated sleeve overlaps. Peak elbow and
wrist speeds changed from 7.717 and 7.194 to 7.694 and 7.193 m/s.
All 15,534 contact markers passed with a maximum error below 0.000704 mm.
Reverse bone comparisons had zero discrepancy. All nine rigs retained
153 central and four edge rimshots each.

### Time to Play

Fresh Chromium profiles on the same M4 Pro reported 12 logical processors
and a 16 GB memory hint. Timing begins at demo selection after the preferred
model and mix are loaded. It ends with Play and project save enabled.
Compiled WebAssembly code is shared with the main planner and its children.
The browser requested the WASM binary once. Each worker still owns its
memory. Both grips still run, with four equipment slices each.

Two runs before the high-tip fade took 41.338 and 41.439 s. During the
parallel checks an earlier run took 48.662 s. Reducing redraws while
busy took 41.093 s and using three equipment workers per grip took
41.395 s. A request for five slices exceeded the Rust limit of four,
exercised the local fallback and took 44.785 s. That result does not
measure a five-way split. The candidate retains four slices per grip and the normal redraw rate.

| Final run | Inspection returned | Plan returned | Play enabled | After plan | Re-selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 0.026 s | 37.142 s | 40.870 s | 3.728 s | 0.154 s |
| B | 0.025 s | 37.181 s | 40.906 s | 3.725 s | 0.158 s |

Both final runs matched the earlier prepared bytes. The first three
times in each row are cumulative from selection. The [v45 runs](lead-hand-and-rest.md#first-playback)
took 41.052 and 45.369 s. Startup varies, so these measurements do not
isolate the effect of sharing the module. Both v46 runs exceeded 40 s.
Profile evaluator restoration and the remaining grip search separately.
Keep the transfer validation and both physical candidates.

## Checks

Formatting, Clippy with warnings denied, 429 release tests in Rust, the
WASM rebuild, TypeScript check, web build and 457 tests in 54 web test
files passed. This review concerns the local branch. No public deployment
or asset redistribution was performed.
