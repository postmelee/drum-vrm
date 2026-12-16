# Arm transitions and first preparation in v56

Local comparison on 2026-12-17 with [v55](performer-and-stage.md) at
`b830dd8` for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#20](https://github.com/postmelee/drum-vrm/issues/20) and
[#23](https://github.com/postmelee/drum-vrm/issues/23).
The [fit evidence](roll-fit.md) identifies the WASM and all four prepared
plans by SHA-256. This checkout uses planner v56 with transfer format 11.
Rebuild prepared plans from source MIDI when changing engines. Pages
and the release archive are unchanged.

## Following the hand through impact

The [right-hand guide](../../crates/drum-engine/src/hat_approach.rs)
handles a cross-body tom return into repeated hats while the other hand
hits the snare. It shares a small horizontal correction between approach
and rebound. The elbow starts following the impact pose before the hit.
The original hit retains its time, position, grip and elbow. The engine
selects by playing pattern and motion, without a song or time lookup.

An early native test missed a difference in the browser. Two earlier
returns consumed both detailed checks and the largest elbow displacement
in the browser occurred just *before* impact. Ranking by horizontal wrist
reversal addressed the budget issue. Extending the approach guide from
1/120 to 1/30 s also reduced the turn on the common rig. Testing only the
attached model or the early native candidate would have missed this.

At 98.233943 s in Transparent Girl 1, the table shows peak changes between
consecutive displacement vectors at 120 Hz, in mm. Use ±30 samples around
the nearest frame, with the grid anchored at time zero.

| Rig | Right elbow, v55 → v56 | Right wrist, v55 → v56 |
| --- | ---: | ---: |
| Common | 19.242 → 18.184 | 21.597 → 19.674 |
| Jungle Pocket | 21.279 → 18.272 | 24.981 → 21.897 |
| Largest across nine profiles | 24.235 → 20.776 | 26.245 → 22.856 |

Within ±25 ms at 3,840 Hz the common right elbow's largest one-step
displacement fell from 5.647 to 0.711 mm and the wrist's from 0.848 to
0.804 mm. These are sampled distances. Inspect the preceding fill
separately. The elbow discontinuities at 97.578, 97.758 and 97.781 s remain.

## Left crash recovery

At 60.536320441 s in Tunnel the forearm starts to roll during the transfer
from a crash to the snare. With the shoulder already behind its limit,
opposite ends of a small swivel arc traded places as the cheapest
infeasible choice. At two nanoseconds on either side, only the elbow
jumped. [The tie adjustment](../../crates/drum-engine/src/hand_solver.rs)
lets the arm go through neutral while both sides still exceed the limit.
The distance across that boundary fell from 8.969 mm to under 0.001 mm.
The shoulder limit itself remains unresolved.

That change alone had no effect on the 120 Hz turn. A second
[follow-through](../../crates/drum-engine/src/crash_follow.rs) adjusts
the elbow on its two-bone circle as the wrist descends. It checks the
surrounding movement at multiple rates and phases. Reducing roll alone
increased the posture deficit and was discarded.

| Metric near 60.536 s | v55 | v56 |
| --- | ---: | ---: |
| Common left elbow step, 3,840 Hz, ±25 ms | 9.201 mm | 1.855 mm |
| Common left elbow turn, 120 Hz, ±250 ms | 29.977 mm | 23.772 mm |
| Jungle Pocket left elbow turn, 120 Hz, ±250 ms | 19.290 mm | 19.245 mm |
| Jungle Pocket left wrist turn, same window | 15.783 mm | 15.783 mm |

The attached model already attenuated much of this turn. The largest
change was on the common rig. A separate fast turn at 53.034 s remains.

## Whole-song checks

Transparent Girl 1, Andromeda, Tunnel and drummer 5's recorded 5/8 MIDI
retained all 5,016 assigned hits, 6,317 contact events and plan diagnostics.
The complete 77-value poses at 5,022 planned non-beater contacts matched
v55. Evaluating 77,095 common poses on the 120 Hz grid, including the end
samples, in reverse order produced the same values as forward evaluation.
The same check passed for Jungle Pocket on all four scores and the eight
additional attachments on the demo.

Across 2,466,941 samples at 3,840 Hz, stick pairs, physical sticks against
equipment and upper-body core gaps stayed above −1 µm. This does not cover
all arm or clothing surfaces. The demo still reports 166 equipment proxy
samples, 649 posture samples and three body proxy impacts. See the
[fit results](roll-fit.md) for the low wrist return, remaining sleeve
intersections and the higher peak wrist speed on the recorded take.

## Browser selection to Play

The pair search checks the most recent rejection first, retaining the
original scoring order. Forearm smoothing remembers a hand check only
at the same control and weight. A change on either side triggers another
pair check. No clearance checks or sampling rates were relaxed.

On the native release build, isolating just those optimizations on the
v55 demo reduced median prepared-plan restoration from 2.925 to 2.414 s
over three trials per version. Prepared bytes, restored bytes and 46,621
poses at 240 Hz matched. These timings cover only restoration.

On the M4 Pro, use fresh headless Chromium profiles on Vite. Both builds
use the same browser code, the preferred model in shared mode and the WAV
already loaded with its ending retained. As in the [v55 run](performer-and-stage.md#browser-selection-to-play),
require four consecutive 1.25 s CPU samples over 65% idle. Measure demo
selection through Play and Save becoming enabled. Run v56, v55, v55,
v56, v56 and v55 with no concurrent render. The six worker plans matched
their respective serial bytes. Each repeated selection avoided replanning.

| Version | First selections (s) | Mean (s) | Worker reply (s) | Remaining (s) | Repeat (s) |
| --- | --- | ---: | ---: | ---: | ---: |
| v55 | 24.678, 24.495, 24.591 | 24.588 | 21.131 | 3.457 | 0.156 |
| v56 | 24.430, 23.628, 23.943 | 24.000 | 21.023 | 2.977 | 0.161 |

Mean first preparation fell by 0.588 s (2.4%). Three runs on one device
do not establish a general speedup. Asset loading and the cost of starting
a new browser are outside the timed interval.

## Private Studio render

Used the preferred VRM from the local catalog and checked the displayed
Jungle Pocket name, shared mode, visible model, Studio preset, gestures,
motion blur and 1,720-hit plan before export. The worker's prepared
data matched the serial result. The camera was fixed above the front
of the kit, looking diagonally across the hands and cymbals. We used
a blue-gray background and 94% lighting.

The app rendered a 1280 × 720 VP9/Opus WebM with a 90° shutter.
Each frame kept 40% of the exact pose and 15% of each of four subframes.
The output includes the 0.5 s pre-roll and full WAV ending. Twelve decoded
views spanned the count-in, attacks, 98 s return, final phrases and tail.
All 6,116 frames decoded at 30 fps for a duration of 203.867 s.

The first H.264 conversion from WebM had a constant 7 ms audio delay.
For the local viewing copy, keep the same encoded video stream and encode
AAC directly from the stereo 48 kHz WAV with 90,000 leading silent samples.
That places the source at its +1.375 s song offset after the pre-roll.
The video packet hash matched before and after the remux. Mono waveform
correlations at source times 8, 53, 97, 153, 189 and 197 s were at least
0.9998 at the intended 1.875 s file offset, sampled at 8 kHz. This checks
that export retained the chosen alignment. The owner can judge musical
phrasing at normal speed. The model, WAV and video remain private.

The separate 12 s crop replays output seconds 96–102 at half speed.
It retains all 180 source frames at 15 fps. The 98.234 s hit is at
98.734 s in the full file and about 5.47 s into the crop.
