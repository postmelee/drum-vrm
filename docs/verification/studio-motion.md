# Studio and motion review

Local changes from `4295d7b` through `9c6c713`, 2026-12-13 KST. The next-version goal
remains [one complete performance](../handoff.md). This review records a
candidate in development. It does not establish release or deployment status.

## Clearance recovery

The [v29 review](full-song-performance.md) found a common reversal of stick
height during the return from a crossed backbeat. In the initial correction
the arm could already be on its way back while the sticks still crossed in
projection. Delaying peak rotation let one arm stay clear through the exchange.
At shorter intervals a two-arm detour could separate the shafts before they
exchanged height. A separate ordinary torso check caught the recovering
right arm after the floor tom. The [engine contract](../../specs/architecture/engine-contract.md)
defines the search budget and acceptance conditions.

A local isolation probe reconstructed the fitted v29 numeric tracks with the
original grip and rebound choices and varied only the clearance search. This
is an engineering comparison. The product requires a matching planner version
and engine hash when reopening a saved project. The following values are
minimum signed whole-stick separations in mm at 960 Hz in MIDI time. Negative
values indicate overlap. The intervals are inspection inputs only.

| Interval | Profile | v29 | v30 |
| --- | --- | ---: | ---: |
| 15.40–15.58 s | Native | −11.56 | 9.20 |
| 19.29–19.49 s | Native | −11.51 | 32.69 |
| 19.29–19.49 s | AvatarSample B | −11.85 | 3.28 |
| 19.29–19.49 s | Seed-san | −11.93 | 12.92 |
| 19.29–19.49 s | Twist | −11.76 | 5.96 |
| 178.10–178.30 s | Native | −11.80 | 2.37 |
| 178.10–178.30 s | AvatarSample B | −11.92 | −11.92 |
| 178.10–178.30 s | Twist | −11.77 | 2.50 |

At 41.54–41.79 s the native right arm/tool minimum against the ordinary torso
changed from −22.64 to 1.11 mm. The left side still reached −0.03 mm in one
sample. The window also retains four equipment intersections for Seed-san
(up to 2.68 mm) and seven for Twist (up to 5.84 mm). AvatarSample B retains
seven stick-pair intersections at the late return. These samples cannot
establish continuous clearance, visible wrist quality or costume clearance.

The search carries a cost. On these four fixed full-song inputs the isolated
native clearance pass took about 0.38–0.84 s, versus 0.24–0.36 s in v29.
These are single observations with other jobs running. Recheck the browser
installation time separately before expanding the search budget again.

## Fresh Rust matrix

The local release-mode Rust harness used the four reviewed profile and kit
inputs from the prior review. It rebuilt MIDI interpretation, assignment,
motion and restoration. It reused the numeric calibrations without repeating
the avatar fitting search. The profile called Native is the common skeleton.
The other three use **Fit to character**. Runs used macOS arm64, Rust 1.94.1,
LTO off and 16 code generation units. Four profiles ran concurrently.

The short scores came from [the demo generators](../../src/demo.ts). The
[full-song file and selection](../../public/demos/transparent-girl-1-provenance.json)
used the reviewed SHA-256 and explicit omission of snare `23:237`. The check
compares source records, event identity, original timing, tick, velocity and
assignment. Each forward packed pose must be finite and equal to the restored
pose evaluated in reverse order. The grid includes a 120 Hz sweep from
pre-roll, hit times, contact times and timed diagnostics. Studio adds 480 Hz
for the lead-in and floor tom return. The full score adds the four 960 Hz
windows above, including 41.54–41.79 s. The additional grids use integer
ticks through the last complete tick of each interval. A physical penetration
beyond 1 µm remains a failure.

The 12 short plans retained all 1,312 hit records. Posture and Interpretation
had no physical tool or ordinary torso failures on this grid. Studio retained
four stick and two equipment failures on Native, and two of each on B.
The engine still reports posture failures on all four Studio profiles and
on Twist Posture. The short-study matrix includes the two extra Studio
intervals. The previous browser review used its own dense intervals and build.

All 16 plans preserved the original source records and matched the 8,192
v29 hit records field for field. The 10,076 derived contacts include 72
paired shaft contacts. The only cross-build difference in contact records
was the Native local normal, up to 1.39 × 10⁻¹⁷ in a component. Across
126,738 forward and reverse comparisons, restoration on the same Rust
target reproduced all packed poses exactly.

### Full-song diagnostics on identical inputs

To isolate the effect of the correction, the Rust harness also restored
each fresh full-song result twice. One copy used the previous
`clearance_arc.rs` from `4295d7b`, the other the current module. The rest
of the engine, including the preparation format and input checks, was the
same. Each column shows the number of failing inspection samples before
and after that switch. Posture counts the union of arm and palm failures.
Do not compare these directly with the historical WASM runs, where the
planning target and upstream curves can differ.

| Profile | Stick pair | Stick vs equipment | Torso | Posture | Broader equipment proxy |
| --- | ---: | ---: | ---: | ---: | ---: |
| Native | 45 → 22 | 0 → 0 | 116 → 34 | 903 → 867 | 104 → 106 |
| AvatarSample B | 19 → 9 | 0 → 0 | 14 → 14 | 1,210 → 1,211 | 461 → 459 |
| Seed-san | 5 → 2 | 22 → 22 | 96 → 92 | 5,742 → 5,742 | 1,422 → 1,422 |
| Twist | 91 → 28 | 14 → 2 | 40 → 37 | 2,977 → 2,952 | 327 → 317 |

Two regressions remain in this comparison. On AvatarSample B the right
palm at 132.091667 s retained its pre-correction deficit of 0.01399.
The earlier arc happened to clear it. The maximum palm deficit stayed at
0.10167. Native gained two broader equipment proxy overlaps, with the
same 25 mm maximum. These are separate from physical shaft penetration.
Native's first remaining regular stick-pair and torso failures occur at
18.550 and 75.021 s. All four fresh profiles cleared the 19.29–19.49 s
stick-pair probe. First planning took 234–510 s and installation 3.56–4.46 s
in the native Rust runs. The browser measurements below use a separate build.

### Dense Native replay

An independent sweep of the same Native tracks covered 186,026 packed poses
at 960 Hz, from tick −480 through 185,545 inclusive. It used the physical
stick pair, minimum physical stick vs equipment and ordinary torso clearance
at the turned profile. A run groups consecutive samples below −1 µm.
These are MIDI times. The regular inspection grid can miss brief failures.

| Channel | Runs before → after | Samples before → after | Worst remaining gap | Time |
| --- | ---: | ---: | ---: | ---: |
| Stick pair | 61 → 38 | 456 → 272 | −11.95 mm | 100.7375 s |
| Stick vs equipment | 32 → 32 | 57 → 57 | −6.00 mm | 52.9344 s |
| Ordinary torso | 22 → 19 | 295 → 115 | −22.03 mm | 107.4396 s |

Review the longest remaining pair overlap at 90.2323–90.2542 s together
with 100.7260–100.7469 s. The equipment minimum recurs at 53.1135 and
92.9865 s. The deepest torso run lasts two samples. The longest spans
142.5646–142.6333 s and reaches −12.89 mm. Preserve both the short and
sustained failures when testing the next change. None of these sweeps
establishes complete between-sample clearance.

## Studio and browser checks

The local v30 release WASM SHA-256 was
`9489241ee4bea94024752e50b0eee57f80e3d528c06108619b150325e7674e7c`.
Chromium 156.0.8078.4 used a new, private profile with software rendering.
The production test opened the reviewed demo with the same private 48 kHz
stereo mix as [v29](full-song-performance.md). Offset was +1.375 s with the
WAV ending enabled. These timings are observations under concurrent load.

- First preparation took 272.13 s. The same demo in the same tab took
  5.58 s. The second pass inspected the MIDI again and reused the prepared
  worker response. Neither a second planning job nor a new fitting job ran.
  The result still paid for validation, audio alignment and the scene update.
  This is a warm-path improvement. Cold planning remains expensive.
- The 19.600–20.400 s loop wrapped against Web Audio. Pausing after multiple
  wraps returned 19.832 s in the interval. After clearing repeat, playback
  from the last 0.6 s reached the full 203.867 s endpoint. The MIDI duration
  stayed at 193.025623 s. Both crashes and kick remained at 191.803554 s.
- A same-tab reopen rechecked the MIDI source. The initial, saved, reopened
  and [Seed-san](../../public/characters/seed-san-provenance.json) projects
  matched for plan, setup profile, kit, audio and selection. The character
  swap dispatched no new planning or fitting job. Browser hit records, kit
  and profile also matched the native Rust result.
- The browser plan reported 22 whole-stick pair failures, 34 torso samples,
  112 broader equipment proxy overlaps and 862 posture samples. Diagnostic
  times include 18.550 s on the return from the left crash, 21.150 s before
  the snare/open-hat pair and 75.021 s after the right crash. Counts for
  posture and proxy intersections depend on the build and sampling grid.
- An experimental transfer of the native Rust harness's internal prepared
  data to WASM was rejected during arm-path validation. The application
  uses the matching WASM worker and evaluator. Keep that internal data out
  of the interchange format. A saved project from another engine hash still
  needs its matching build or fresh MIDI preparation.

### Usability and hardware

The full-song web check preceded two browser-only fixes for field-order
independence and the placement of Cancel. A second production build with
the same WASM verified unchanged **Apply settings** on Posture Study. It
ran synthesis again without a planning request. Cancelling fitting or a
new song preserved the previous performance with an inspector open at 320,
390 and 790 CSS pixels. The loop controls and piano roll were tested in
both languages. Additional layout checks covered widths through 1320 px,
light and dark themes and all five panels. In a loopback development build,
the previous nine local FBX and VRM presets loaded without replanning.
The short-score test reopened both an FBX and VRM project and preserved
the old setup after invalid model data and cancelled fitting.

An isolated Studio kit render compared front, mount, receiver and pedal
views before and after the visual pass. The serialized geometry from WASM
was byte-identical (SHA-256
`3bd3f113d806a88509709e50c15990e077772ef0d1aba480653ce3054a2edcd0`).
The kit went from 125 to 128 draw calls and 47,248 to 56,788 triangles.
This check measures the isolated model only. It does not certify
load-bearing hardware, continuous contact or visible shoe clearance.

The release Rust suite passed 347 tests. All 377 Vitest cases across 47
files and 14 Node review-tool tests passed. TypeScript, Rust formatting,
Clippy, WASM and web builds, and documentation checks ran locally.
A separate rebuild after the last Rust test produced the identical WASM binary.

### Full performance output

The browser exported the full shared-skeleton performance using Seed-san
by VirtualCast, Inc. The WebM and the local viewing copy both decoded to
6,116 video frames at 1280 × 720 and 30 fps. The video duration is
203.866667 s. Decoding the stereo audio to 48 kHz gave 203.8735 s for
VP9/Opus and 203.882667 s for the H.264/AAC viewing copy, both within a
video frame. The browser produced the WebM. FFmpeg made the viewing copy.

Cross-correlation compared 16,384 samples per channel at source times 1, 8,
17.95, 40.31, 60, 96.5, 150, 190 and 200.8 s. The expected placement is
90,000 samples after output zero, including the preparation window.
An initial transcode added 336 samples of delay. Rebuilding the AAC timestamps
from the decoded sample count and limiting the input to 9,785,600 output
samples removed that delay. Both final files peaked at zero additional lag
in all 18 checks per file. Neither MIDI events nor WAV alignment changed.

Decoded stage frames were inspected at 1.8, 19.83, 42.19, 192.30 and 203.8 s.
The stage shows the cross-body reach, final crashes and return to rest.
The wide shot cannot establish hand or clothing clearance. The result remains
a local review candidate with the residuals above. No private media or
project data is part of the repository.
