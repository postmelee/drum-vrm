# Cross-body recovery and first preparation

Local follow-up to [v35](full-performance-v35.md) at `978160b` on 2026-12-14.
Scope follows [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65). The character,
mix and matched camera captures stay private.

## Shared motion

Keep the reference kit and hit assignments fixed. In the preferred shared VRM
the lower hand used to retreat into the torso even after the other shaft
pitched up and moved forward. Use the difference in tip and wrist rise to
identify this opening, keeping the lower shaft under the opposite butt.
At 178.279919 s the estimated overlap fell from 84.36 to 45.81 mm at the
sleeve and from 61.74 to 24.27 mm at the wrist. Wrist deviation fell from
41.11° to 33.79°. The earlier 173.0202 s overlap stayed at 19.14 mm.
Matched views show more room at the chest. These are [proxy distances](full-performance-v34.md#layout-and-shared-movement).
Loose cloth may still intersect. Among 443 open-hat hits, seven exceeded
50 mm before the change and three did afterwards.

The crash at 74.985156 s leaves room before either hand strikes again.
Allow the shoulders to move back during this return and ease the elbow
reserve over a wider range. Use the measured reach and the time between
hand hits, ignoring pedals. There is no song or avatar lookup.

| Preferred VRM, 75.025–75.250 s at 120 Hz | Before | After |
| --- | ---: | ---: |
| Peak right / left wrist deviation | 63.13° / 59.78° | 57.80° / 55.74° |
| Peak right / left elbow second difference, mm | 17.34 / 19.66 | 9.33 / 15.93 |
| Peak right / left wrist second difference, mm | 17.73 / 20.41 | 13.64 / 15.36 |
| Peak right / left elbow speed, m/s | 3.32 / 3.97 | 3.16 / 4.10 |
| Peak right / left wrist speed, m/s | 4.24 / 6.31 | 3.93 / 6.19 |

Second difference measures the change of successive displacement vectors
at this fixed sampling rate. A smoother turn need not reduce peak speed.
Over the nine shared models, peak shoulder speed increased from 0.78 to
1.05 m/s at 41.783 s. Review this tradeoff on other high, wide returns.
The preferred right elbow speed at 64 s stayed at 1.46 m/s. Peak left
wrist speed within 100 ms of 107.415 s stayed at 2.06 m/s.

## Regression checks

Replayed 23,254 poses per shared model forwards and backwards from −0.5 s
at 120 Hz, plus the event times. The three VRM and six FBX adapters matched
on reverse replay. Browser checks covered 7,408 selected raw poses and 2,395
reverse samples with zero reverse bone or angle difference. All 15,534
non-beater contact checks passed at 1 mm, maximum error under 0.122 mm.
At 960 Hz across five crossing windows the smallest sampled stick axis gap
was 13.16 mm, including a minimum of 13.89 mm in the 178 s window.

| Nine shared models | Before | After |
| --- | ---: | ---: |
| Wrist samples above 60° | 56 | 21 |
| Maximum wrist deviation | 68.57° | 68.57° |
| Elbow / wrist speed samples above 8 m/s | 5 / 24 | 1 / 18 |
| Elbow / wrist second differences above 20 mm | 1,228 / 1,163 | 1,202 / 1,149 |
| Hand / hand and hand / opposite forearm overlaps | 7,294 / 602 | 7,294 / 555 |
| Arm hits with estimated overlap above 50 mm out of 11,763 | 985 | 966 |
| Worst estimated sleeve overlap, mm | 139.36 | 119.80 |

The largest remaining sleeve estimate is on a different model at 61.572 s.
The largest non-contact tip error remains 5.30 mm on the short rig near
74.817 s. Keep these separate from required contact and core clearance.

## Preparation

Use the same two grip candidates. Within a sample, reuse exactly matching yaw
costs and fixed wrist geometry. Reject a facing candidate only when its lower
bound and the original tie order rule it out. Reject invalid rebound poses
before querying equipment. Distance checks preserve the signed distances up
to the thresholds they use. Positive-gap sorting, inspection and optimizer
residuals retain the full query. The dense clearance pass solves the relevant
hands at the same precision as the packed pose. Release WASM uses Binaryen
`-O4 --converge`. Planner v35 and transfer format 11 are unchanged.

The selected prepared JSON for all 1,720 hits matched the previous WASM
result byte for byte. At 3,840 Hz from pre-roll through the motion tail,
all 744,100 packed reference poses also matched byte for byte. No stick pair,
physical tool/equipment or ordinary upper-body core sample penetrated by
more than 1 µm. Retain all 2,135 contact records, the left-hand crash at
20.926 s and right-hand crashes at 23.520, 26.115 and 28.709 s.
The diagnostic counts remain 713 posture samples, 29
equipment proxy warnings and three impact proxy overlaps.

For a separate restoration comparison, hold the historical v34 tag fixed
in an isolated native harness and reuse the four scores and four numeric
profiles from the [v35 check](full-performance-v35.md#physical-clearance-and-timing).
All 592 clearance arcs and recomputed diagnostics matched the prior build
across 16 tracks. The same three physical checks passed on 3,778,972
samples at 3,840 Hz. This isolates reconstruction from fresh planning.

## Browser measurements

On Apple M4 Pro in Chromium 156, start each trial with a new browser
profile. Select Transparent Girl 1 with the preferred shared VRM and
the local WAV already loaded. Time from demo selection until both Play
and Save are enabled. This includes evaluator installation and validation.
Initial page, avatar and WAV loading are outside the interval.

| Development build | First selection, seconds |
| --- | ---: |
| Previous v35 measurements | 68.15, 68.43 |
| Shared hand calculations and selective scans | 65.45 |
| With facing bounds and exact tie order | 63.72 |
| With additional WASM optimization | 62.20 |
| With capped equipment queries | 60.13 |
| With early rebound rejection | 59.43, 59.27 |
| After the synthesis startup change, WAV attached | 59.26 |

In the second final trial the worker returned after 53.69 s. The remaining
5.57 s included synchronous validation and activation. Repeating the selection
in the active client took about 0.15 s and is excluded from the first-use
measurements. Playback from near the ending reached 203.867 s including
the +1.375 s offset and retained WAV tail. The last WAV run started no
synthesis worker and preserved the same prepared data. All three results
have less than a second of headroom. These measurements vary with machine and load.

Local production preview with the default skeleton and synthesized audio
took 60.50 s before overlapping synthesis with validation. Merely posting
the audio job early still took 60.54 s. Chromium started the worker only
after synchronous validation. With the startup acknowledgment, planning
returned at 53.77 s, synthesis started at 53.80 s and playback was enabled
at 59.23 s. The prepared JSON matched the WAV run. Repeating selection
with synthesis took 1.29 s. Draft audio can only be used with the identical
validated plan. The [audio contract](../../specs/architecture/audio-export-contract.md#sound-and-playback)
defines the cancellation and replacement rules.

The release Rust suite passed 374 tests. Vitest passed 406 tests across 48
files, including startup, cancellation, plan matching and failure handling.
Rust formatting, Clippy with warnings denied, WASM build, type checking,
web build and documentation checks passed. The web build still reports
its large bundle warning. No assets, releases or deployments were published.
