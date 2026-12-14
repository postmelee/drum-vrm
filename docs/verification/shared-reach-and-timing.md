# Shared reach, shoulder return and preparation time

Local comparison on 2026-12-14 against `cc930e5`, following the
[previous return measurements](shared-return-and-preparation.md) for
[#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65).
Use the recorded Transparent Girl 1 arrangement, unchanged kit and v35 plan.
Keep the owner’s models, WAV and comparison footage private.

## Reaching past the other arm

At 61.572 s the opposite wrist carries a fairly level shaft up and forward.
Tracking just the two tips left the crossing wrist too close to the chest.
Weight this opening by the other wrist's rise, forward motion and tip lead.
That lets the lower arm move forward about the original contact point.
The [shared rig contract](../../specs/architecture/rig-contract.md#shared-skeleton)
also gives long approaches more time and reduces elbow reserve near full extension.
Both hands use the same preceding gap on a simultaneous hit. Pedals are independent.

| Estimated sleeve overlap at impact | Before | After |
| --- | ---: | ---: |
| Preferred shared VRM, 61.572 s | 69.52 mm | 14.21 mm |
| Largest estimate across nine bodies at 61.572 s | 119.80 mm | 73.10 mm |
| Preferred shared VRM, 173.020 s | 19.14 mm | 19.14 mm |
| Preferred shared VRM, 178.280 s | 45.81 mm | 45.81 mm |
| Largest estimate at 178.280 s | 105.52 mm | 105.52 mm |
| Preferred open-hat hits above 50 mm out of 443 | 3 | 0 |
| All hand hits above 50 mm out of 11,763 | 966 | 945 |

The [body estimates](full-performance-v34.md#layout-and-shared-movement) include
loose clothing. The preferred open-hat average fell from 15.98 to 15.66 mm.
All 443 still have some estimated overlap. Matched local views show the forearm
farther from the chest at 61.572 s. They cannot establish skin clearance.
The worst remaining estimate is on a larger model at 178.280 s.

## Shoulder return and wrist motion

Limit the added backward rotation by the resting shoulder radius and spread
the acceleration over the approach to peak rotation. The 35 mm arc limit
applies only to that contribution. Whole-body turns still move the shoulder.
Sample each window from 160 ms before the listed hit to 370 ms after at
960 Hz. Take the peak shoulder speed across both arms and all nine bodies.

| Hit | Before | After |
| --- | ---: | ---: |
| 41.704 s | 1.062 m/s | 0.771 m/s |
| 74.985 s | 0.917 m/s | 0.698 m/s |
| 153.185 s | 0.988 m/s | 0.762 m/s |

At 120 Hz in the preferred model, from 75.025 to 75.250 s, peak right / left
wrist deviation changed from 57.80° / 55.74° to 57.82° / 55.74°. Peak elbow
second differences changed from 9.33 / 15.93 to 9.47 / 15.93 mm. These small
increases retain most of the earlier improvement. Right elbow speed at 64 s
stayed at 1.46 m/s. Peak left wrist speed within 100 ms of 107.415 s stayed
at 2.06 m/s. The local 12 s comparison uses matched cameras at 41.78, 61.572
and 75.073 s with the preferred VRM. Inspect the decoded frames at quarter
speed, sampled at 120 Hz and displayed at 30 fps.

## Shared regression checks

Evaluate 23,254 poses per body at 120 Hz from −0.5 s in both directions
on three VRMs and six FBXs, plus 1,726 contact times per model. The reverse
poses matched. In the browser, 7,437 selected raw poses included 2,405 reverse
checks with no bone or angle difference. All 15,534 non-beater contact checks
passed the 1 mm limit with maximum error 0.122 mm rounded up.

| Whole song across nine shared models at 120 Hz | Before | After |
| --- | ---: | ---: |
| Maximum reconstructed tip error between hits | 5.303 mm | < 0.001 mm |
| Maximum shoulder speed | 1.053 m/s | 0.775 m/s |
| Maximum wrist deviation | 68.57° | 68.57° |
| Wrist samples above 60° | 21 | 21 |
| Upper arm elevation samples above 90° | 14,402 | 14,449 |
| Elbow interior angle samples above 165° | 32 | 5 |
| Elbow / wrist speed samples above 8 m/s | 1 / 18 | 1 / 9 |
| Elbow / wrist second differences above 20 mm | 1,202 / 1,149 | 1,153 / 1,125 |
| Hand / hand and hand / opposite forearm overlaps | 7,294 / 555 | 7,294 / 555 |

The short rig now reaches the passing tip near 74.817 s. Its high wrist
deviations remain. Elevation crossed 90° in 69 additional arm samples and
fell below it in 22 others. The increase clusters around the crashes at
75 and 153 s. Peak elevation rose from 125.16° to 125.44°.

The 960 Hz windows at 40.200, 56.235, 61.572, 66.882, 72.120, 167.750,
173.020 and 178.280 s retained at least 13.16 mm between stick axes.
At 40.200 s the minimum shrank from 25.15 to 21.07 mm. Separate windows
at 74.985 and 153.185 s still reach 11.71 and 10.88 mm. Review these close
passes alongside high elbows. Axis distance alone ignores the physical taper.

## First preparation

Use radius-expanded support bounds, signed torso bounds and rejection of
impossible fixed-arm twists before sorting. Compare the first demo selection
in new Chromium 156 profiles on Apple M4 Pro. Start with the page and character
ready and, where applicable, the WAV attached. Stop when both Play and Save
are enabled. The previous equivalent trials took 59.26 s with the local WAV
and 59.23 s in production preview.

| Local trial | Planning worker returned | First selection | Repeat in same client |
| --- | ---: | ---: | ---: |
| Development, preferred shared VRM and WAV | 46.758 s | 51.313 s | 0.152 s |
| Development, second fresh profile | 47.725 s | 52.402 s | 0.147 s |
| Production preview, skeleton and synthesis | 47.161 s | 51.663 s | 1.267 s |

All three first selections finished under 60 s on this host. Timing excludes
page, model and WAV loading. The WAV runs reached 203.867 s from a seek near
the ending with the +1.375 s offset and tail enabled. Cache reuse is separate.
These trials do not establish a time bound for other machines.

## Reference and build checks

All three prepared JSON results matched the previous 1,720-hit plan byte
for byte. With the rebuilt WASM, all 744,100 packed reference poses matched
at 3,840 Hz from pre-roll through the motion tail. No stick pair, physical
tool/equipment or upper-body core penetration exceeded 1 µm. The earlier
713 posture diagnostics, 29 equipment warnings and three impact overlaps
remain. Transfer format 11 and planner v35 are unchanged.

The isolated native restoration comparison holds the historical v34 tag
fixed as in the [previous matrix](shared-return-and-preparation.md#preparation).
Across four scores and four numeric profiles, all 592 arcs and diagnostics
matched, with the three physical checks passing on 3,778,972 samples.
This comparison exercises restoration separately from fresh planning.

Release Rust tests passed 377 cases. Vitest passed 407 cases in 48 files.
Rust formatting, Clippy, WASM, type checking and web build passed.
The web build retains its large bundle warning. No deployment was made.
