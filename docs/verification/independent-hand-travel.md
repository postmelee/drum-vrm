# Independent hand travel and drumhead contact

Local comparison on 2026-12-14 against `e8428cb` for
[#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65).
The [preceding check](shared-reach-and-timing.md) used planner v35.
Use the recorded Transparent Girl 1 arrangement, kit and fitted reference.
Private characters, WAV, browser profiles and captures remain outside Git.

## Movement and contact

Allow a hand to start its reach earlier and settle later while the other
continues a groove. Preserve the strike and wrist rebound. At 45.056 s the
left hand has 439 ms to prepare and 399 ms to recover. Between the low tom
and right crash at 74.902–76.196 s the right hand waits on the tom side.
Returning via the hi-hat used to take it across the playing area twice.
The following lengths and speeds use the 120 Hz reference samples.

| Reference interval in seconds | Measurement | v35 | v36 |
| --- | --- | ---: | ---: |
| 41.620–42.877 | Right tip travel | 2.472 m | 0.993 m |
| 44.550–45.056 | Peak left wrist speed | 2.353 m/s | 1.724 m/s |
| 45.056–45.500 | Peak left wrist speed | 3.744 m/s | 1.273 m/s |
| 74.902–76.196 | Right tip travel | 2.270 m | 0.990 m |
| 74.902–76.196 | Peak right elbow speed | 5.690 m/s | 3.719 m/s |
| 74.902–76.196 | Peak right wrist speed | 4.034 m/s | 2.321 m/s |
| 153.104–154.360 | Right tip travel | 2.253 m | 1.234 m |
| 191.804–192.600 | Right tip travel | 1.279 m | 1.279 m |

All 1,720 hits keep the same source data, times, instruments, limbs and
articulations. Quieter groups moved 90 snare targets 5.978 mm, six high
tom targets 5.089 mm and four low tom targets 6.867 mm toward the player
within the measured plane. Another four snare coordinates differ only by
floating-point rounding after projection. The roll target stays fixed across
hands and explicit rimshots keep the centre. No kit movement was needed.

The 3,840 Hz reference sweep from the pre-roll through the motion tail
covered 744,100 poses. No stick pair, physical tool versus equipment or
upper-body core penetration exceeded 1 µm. The smallest tool pair gap
was 0.029 mm including the intentional count-in. The same checks cannot
establish continuous clearance or absence of mesh overlap. Posture warnings
fell from 713 to 653 samples. Arm and equipment proxy warnings rose from
29 to 166 samples, up to 25 mm. Impact body overlaps rose from three to
four, up to 0.6 mm. The 240 Hz combined clearance probe flags the longest
stretches at 153.467–153.650 and 162.333–162.696 s. Retaining the ready point over a repeated piece still
holds the hands high in the long break at 111–121 s. A trial returning
both hands home introduced new tool and core intersections and was dropped.

## Shared model checks

Check the preferred shared VRM first, then two other VRMs and six FBXs.
Sample 23,254 poses per body at 120 Hz and replay backwards. Check raw
bones on selected frames, and use the rendered markers for all 1,726
non-beater events per model. The original forward poses and reverse poses
matched. Reverse raw bone and angle errors were zero. The first torso
correction disturbed six shaft markers on one small body. Fading yaw
as the shaft midpoints approach each other restored all 15,534 contacts
within 1 mm. Maximum marker error was under 0.001 mm.

| Across nine bodies | Before | After |
| --- | ---: | ---: |
| Preferred sleeve overlap estimate at 61.572 s | 14.21 mm | 0 mm |
| Preferred estimate at 178.280 s | 45.81 mm | 32.63 mm |
| Largest estimate at 178.280 s | 105.52 mm | 79.33 mm |
| Arm overlap estimates above 50 mm in 11,763 hand hits | 945 | 601 |
| Upper arm elevation samples above 90° | 14,449 | 10,965 |
| Hand versus other forearm overlaps | 555 | 228 |
| Peak wrist deviation | 68.57° | 68.80° |
| Wrist samples above 60° | 21 | 38 |
| Elbow / wrist speed samples above 8 m/s | 1 / 9 | 2 / 0 |

In 960 Hz windows from 160 ms before to 370 ms after 74.985 and
153.185 s the closest stick axes changed from 11.71 and 10.88 mm to
484.86 and 482.74 mm. Peak arm elevation fell from 125.46° and 124.85°
to 111.00° and 110.80°. At 178.280 s peak elbow speed in the same window
rose from 3.19 to 5.49 m/s. The largest sleeve estimate is now 97.09 mm
at 168.184 s. These are body envelopes and axis distances. Neither is a
triangle-level clothing or tapered stick intersection test.

The private half-speed comparison uses the preferred shared VRM on both
sides and the original timestamps for the tom transition, single crash
and sleeve crossing. Decoded frames were checked in all three shots.

## Fitted profiles and preparation

Replan all four scores on four numeric profiles. Use the current browser
reference for the full native performance and the historical v34 fitted
inputs for the other combinations. On Twist at 92.988 s the opposite
stick starts on the returning hand's waiting area. The initial longer
recovery caused two tool and equipment overlaps, up to 1.698 mm. Holding
recovery to the 184 ms distance minimum here cleared both. The final
native sweep passed all three physical checks over 3,778,972 samples
at 3,840 Hz across 8,192 hits. The extra guard left the reference plan,
packed 3,840 Hz poses, 120 Hz replay and contact poses byte-identical
to the shared model and comparison video inputs.

Static hand queries resolve the profile index once. Penalty-only distance
checks stop at the relevant bound. Measure fresh Chromium 156 clients on
Apple M4 Pro from selecting the demo to Play and Save becoming available.
The page, model and optional WAV were already loaded. Other verification
jobs overlapped some of these local trials.

| Client | Worker return | First selection | Repeat |
| --- | ---: | ---: | ---: |
| Preferred shared VRM and WAV | 43.567 s | 47.617 s | 0.150 s |
| Second fresh profile, same inputs | 42.583 s | 46.542 s | 0.159 s |
| Production preview, skeleton and synthesis | 42.720 s | 46.991 s | 1.290 s |

The preceding shared trials were 51.313 and 52.402 s. All three new
clients returned the same prepared JSON. They met the 60 s target on
this host and missed 45 s. Planner v36 retains transfer format 11.
Use the original build for a saved project tied to an older engine,
or prepare from the original MIDI in the new build.

The local full performance used the final WASM, the preferred shared
model and the supplied stereo WAV. Add the 1.375 s offset to the 0.5 s
pre-roll for 90,000 samples at 48 kHz. Retain the ending. The first mux
had invalid video timestamps and was discarded. Rebuild from the original
H.264 frames at 30 fps and verify both streams. The resulting 1,920 × 1,080
video decodes through 6,116 frames (203.867 s). Check nine views including
the tail. Ten decoded audio windows from 8 to 201 s of source audio had
correlations above 0.997 at the expected delay, with the peak at zero
additional samples in a ±2 sample check.

Release Rust tests passed 383 cases. Vitest passed 407 cases in 48 files.
Rust formatting, Clippy, WASM, type checking and web build passed.
The web build still warns about large chunks. No release or deployment.
