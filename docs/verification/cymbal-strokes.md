# Wrist-led cymbal returns and shared stick crossings

Local comparison on 2026-12-27 for [#71](https://github.com/postmelee/drum-vrm/issues/71).
Compare v71 at `182b8e5b0125280eaa077f93114185637d550332` with v72 at
`834ccd9912be9e3e1a1363c2b72c5e0decd92878`. This is the fourth motion change
after the [snare and tom work](stroke-dynamics.md). The [stroke contract](../../specs/architecture/cymbal-strokes.md)
describes both the Rust curve and the shared adapter. The [drummer study](../research/whole-body-strokes.md)
explains why the comparison separates the arm from the stick.

## What changes on screen

At normal speed the clearest difference is the alternating open hi-hat.
The right sleeve used to sweep across the chest with each note. It now stays
closer to the body while the tip rises above the following accent and returns
low for the next quiet hit. The wrist contributes more rotation near the strong
attack. On the closed hi-hat, the quieter tip heights look similar. The change
there is easier to see in the short descent and the steadier elbow.

The wide shots retain the large changes of target. In the side view of the
tom return the sticks can still overlap on screen. At the later crossing
the upper stick tilts while the lower hand passes under it. Those two
adjustments are easier to see at quarter speed. A full-body shot alone can
hide both changes. No human rating scale or reference motion capture was
used to grade naturalness.

| 60 fps highlight | Normal / quarter speed starts (s) | Pause in file (s) | Song time to examine (s) |
| --- | ---: | ---: | ---: |
| Open hi-hat | 0.00 / 3.40 | 4.90 and 5.42 | 27.087706 and 27.249868 impacts |
| Closed hi-hat | 8.80 / 12.10 | 13.60 | 122.536547 impact |
| Tom to hi-hat | 17.70 / 20.90 | 22.40 | 98.096 pass |
| Returning from crash | 26.50 / 31.20 | 32.70 | 132.496 pass |

At the selected open accent the displayed fit's tip rise changed from
114.77 to 165.81 mm, shaft elevation range from 13.80° to 27.76° and elbow
travel from 124.41 to 27.02 mm. At the following quiet hit rise changed
from 87.96 to 62.66 mm. These are individual examples.

## Conditions and measurements

* Rebuild each revision with `npm run build:wasm`. WASM SHA-256, in order,
  `eacca504c733c70674e076c79ca9d9492b940d688fa503d0312e293512fa83e2` and
  `690237be5eec17bbf47803dff23a3acf6a953942c09bcb6ac6e5b1e3d8bba65e`.
  Prepare separately. The internal transfer format remains 11. The planner
  version changes, so avoid reusing the previous plan with the new engine.
* Use [Transparent Girl 1](../../public/demos/transparent-girl-1-provenance.json)
  with the existing Logic DKD GM selection, count-in, short open/close,
  0.20 openness and the owner's final chord selection. No new hand overrides.
  Use the Studio kit, natural grip and seat 79 cm high and 14 cm forward.
  Resolve the single preferred private [Jungle Pocket](../../public/characters/jungle-pocket-provenance.json)
  model, verify its digest and check the displayed name and shared adapter.
* Examine each pair of consecutive same-hand hi-hats with the same part and
  articulation, target distance under 20 mm and gap 75–350 ms. Of 501 right
  hi-hat hits, 443 were open and 58 closed. There were 405 open and 57
  closed returns. In 408 returns the contact changes between bead and
  shoulder. Both endpoints are needed to describe the motion.
* Sample the entire gap at 1 ms steps, both exact endpoints and offsets of
  1, 5, 10, 40 and 80 ms from each end. Read the native pose and the
  shared adapter callback before presentation. Rise is maximum world tip
  height above the incoming hit's tip. Peak time is measured from release.
  Pitch range is max minus min shaft elevation. Path lengths sum 3D sample
  distances. Report the median of each measure across the indicated group.
* Project tip displacement onto the destination contact normal for the first
  and last 5 ms. Use positive magnitudes for outward and inward speeds.
  Peak shaft speed is the maximum angle per second between consecutive
  shaft directions in the last 40 ms. For wrist rotation, align successive
  forearm directions and sum the remaining change of the calibrated hand
  axis in the last 10 ms. Skip angular increments spaced ≤0.25 ms.
  This is a direction measurement. It does not resolve every wrist axis.

### Whole-song returns on the preferred shared model

The four most frequent velocity pairs cover 403 of 462 returns. All
summaries include the retained routes in the respective group.

| Velocity | n | Rise (mm) | Peak (ms) | Pitch range (°) | First 5 ms (m/s) | Last 5 ms (m/s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 110 → 75 | 184 | 87.92 → 62.73 | 50 → 65 | 10.10 → 12.14 | 1.72 → 2.20 | 1.75 → 1.63 |
| 75 → 110 | 162 | 114.19 → 165.62 | 117 → 97 | 14.29 → 28.03 | 1.24 → 1.31 | 3.48 → 4.36 |
| 101 → 84 | 29 | 85.80 → 85.30 | 84 → 73 | 24.69 → 24.10 | 1.57 → 2.06 | 0.16 → 2.18 |
| 84 → 101 | 28 | 90.27 → 140.36 | 84 → 91 | 26.05 → 32.13 | 0.18 → 1.48 | 2.88 → 3.74 |

| Velocity | Peak shaft speed (rad/s) | Wrist rotation (°) | Wrist path (mm) | Elbow path (mm) | Shaft turn / grip travel in last 40 ms (°/mm) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 110 → 75 | 5.30 → 4.77 | 2.11 → 2.37 | 161.36 → 62.76 | 98.52 → 15.08 | 0.15 → 0.64 |
| 75 → 110 | 9.72 → 12.27 | 3.75 → 5.88 | 186.11 → 78.21 | 122.10 → 25.73 | 0.10 → 0.47 |
| 101 → 84 | 7.27 → 6.78 | 2.83 → 2.73 | 160.33 → 112.83 | 103.54 → 36.83 | 0.29 → 1.25 |
| 84 → 101 | 8.72 → 10.72 | 2.83 → 4.34 | 167.72 → 116.87 | 111.18 → 37.34 | 0.30 → 0.34 |

The ratio uses each return's accumulated angle and grip path. For the
75 → 110 group, the corresponding medians are 8.93° → 19.57° and
89.38 → 41.63 mm. The native elbow median went from 108.72 to 4.75 mm
in this group. The displayed elbow still moves as the model accommodates
the reach. For 84 → 101, the last 40 ms grip path grew from 29.73 to
40.87 mm even as full wrist and elbow paths shortened.

Across all 462 returns, median elbow path changed from 106.71 to 22.15 mm
and wrist path from 163.49 to 76.98 mm. No pair increased either path
by over 0.01 mm or peak wrist bend by over 0.01°. Count velocity sign
changes outside a ±0.015 m/s dead band. No return added a tip-normal or
wrist-height reversal. Two added an elbow-height reversal, at 28.547164
and 143.293157 s. Their vertical ranges dropped from 42.63 to 5.50 mm
and from 15.43 to 9.50 mm. Six complete grip paths grew by over 0.01 mm.

### Selection and fallbacks

A private diagnostic WASM build recorded the first failing check per scale.
Its pose hash over 49,989 times matched the clean build. The first scale
passed on 445 returns. None needed a smaller successful arc. The other
17 open returns kept both halves of the previous route. The arm, cross
or nominal stick pair check vetoed 49 of the 51 attempts. At 66.714900
and 178.111379 s the smallest scale instead failed the 3 mm full-tool
margin. Do not lower that margin merely to increase coverage.

### Independent controls

Use the independently authored [two-hand tests](../../crates/drum-engine/src/cymbal_return_tests.rs).
For the larger local suite use each of 42, 46, 51 and 59 on each hand,
with one surface at (±0.46, 1.05, 0.64) m and 125 or 250 ms gaps.
Request 110/35/35/110/110. Each of the 16 settings gave a higher full
return than the downstroke and higher preparation for the accent than
for the tap. The following are shared medians over eight settings per gap.

| Gap (ms) | 110 → 35 rise (mm) | 35 → 35 | 35 → 110 | 110 → 110 |
| ---: | ---: | ---: | ---: | ---: |
| 125 | 50.1 → 25.5 | 48.5 → 17.1 | 83.8 → 107.6 | 83.7 → 119.4 |
| 250 | 58.2 → 37.2 | 58.2 → 24.7 | 100.4 → 155.5 | 100.4 → 172.7 |

Also test even 90s, 110/60 doubles, differences of 19/20/21 from 90,
600 ms rests, intervening snare hits and piece changes. Check fresh and
restored poses at +4, −37, 0 and −5 ms around hits. The suite covers
356 same-hand intervals, including 16 unchanged rest intervals.
Warning codes matched. Mixed transfers retained contact, posture and
clearance warnings. The simple single-surface cases had none. On the
shared model, ten measured intervals increased elbow travel, including
six in the intervening-hand test. One inner ride accent with a snare
between hits went from 100.3 to 142.9 mm despite a shorter native path.
This limits generalization beyond the song.

There is no ride strike in the requested score. The private 14.4 s
silent ride comparison uses the same shared model and full Studio kit,
27 independently authored strikes, 25 returns, velocities 35 and 110,
and gaps of 250 and 125 ms. Both versions planned it without warnings.

| Ride and incoming velocity | n | Rise (mm) | Elbow path (mm) | Wrist path (mm) |
| --- | ---: | ---: | ---: | ---: |
| Outer 35 | 5 | 60.0 → 38.8 | 80.1 → 21.5 | 49.8 → 22.2 |
| Outer 110 | 4 | 102.2 → 169.6 | 95.5 → 80.0 | 67.8 → 95.4 |
| Inner 35 | 8 | 50.8 → 22.3 | 97.1 → 23.6 | 52.6 → 19.1 |
| Inner 110 | 8 | 85.2 → 117.8 | 125.4 → 90.3 | 88.2 → 92.2 |

The distant ride can still demand a longer wrist path on an accent.
Keep these cases for shared attachment work.

## Contacts, fit and repeatability

1. Compare every plan field on the two builds. Only the planner version
   changed. The 1,720 hits, source times, velocities, hand assignments,
   2,135 contact events, kit, pedal motion and three diagnostics match.
   For each planned non-beater contact, concatenate the striking limb's
   12 pose and four rotation floats as little-endian float32. Both sets
   of 1,726 checks give the same SHA-256
   `731fc1444fa31406d14f6a84629fc4f6bd3d47a7efeb93c0319595083812c870`.
2. Sample the whole performance at 240 Hz from −0.5 s through the tail.
   Union the 48,928 clock samples with all event times to get 49,989
   unique times. Native output changed at 18,124, confined to the right
   elbow, wrist, tip and rotation. Maximum bone length error was below
   0.11 µm in both. The snare hoop indicator remained at 157 samples.
   At 1 µm tolerance none of the eight inspection gaps acquired or
   deepened a negative sample. The existing cross, wrist-to-tip stick
   and combined equipment indicators remained at 50, 89 and 15 negatives.
   Full tool pair, physical tool-to-kit and upper body core had none.
3. Apply shared fit and gestures to Jungle Pocket. Reconstruct both
   complete shafts from the actual midpoint, direction and tip.
   Bound each by its 6 mm radius. Where this leaves ≤2 mm, subdivide
   the [taper](../../shared/stick-profile.json) to at most 0.04 mm of radius
   variation per segment, taking the larger radius of each segment.
   At the 49,989 times, negative bounds fell from three to zero. After
   10 s the minimum bound on v72 was 2.38 mm at 92.854167 s.
   Check the two earlier [v71 crossings](stroke-dynamics.md) independently
   every 0.1 ms over ±30 ms. Near 98.096 s the minimum bound changed
   from −5.26 to +10.44 mm, with 34 → 0 negative samples. Near 132.496 s
   it changed from −11.80 to +8.47 mm, with 57 → 0 negatives.
   These conservative shaft bounds do not certify skin or clothing clearance.
4. Check the same three VRMs and six FBXs as in the preceding review.
   Across 15,534 shared non-beater checks the same 24 exceeded 1 mm.
   At 120 Hz through song duration plus 0.25 s, 42 wrist samples exceeded
   60° in each build. Jungle Pocket retained two, with maximum 60.44°.
   Count elbow and wrist position second differences above 20 mm. Totals
   changed from 1,883 to 1,775, including 192 → 183 on Jungle Pocket.
   Every profile reproduced all 295 sampled poses on reverse evaluation.
   In a separate inspection of 11 paired approaches on all nine profiles
   over the 300 ms before each chord, peak v72 bend was 59.49° and
   minimum estimated shaft gap was 6.73 mm.
5. The Studio browser reports 1,722 of 1,726 markers within 1 mm on
   both builds. Three right crash reach errors remain at 41.704030,
   74.985156 and 153.185039 s (43.48, 45.36 and 38.60 mm). Cymbal
   response adds a fourth static-target residual at 92.988039 s
   (3.55 mm, socket within 1 mm). Forward and reverse sampling agreed.

### Preparation and seek checks

On macOS with Node 24.15.0, call `Performance.from_json_with_profile`
on the same parsed source and measured kit, then time
`Performance.from_prepared_json` separately. These are single-process
observations under varying load. They exclude MIDI parsing and browser
worker scheduling. Each newly prepared WASM buffer matched its
corresponding Studio snapshot byte for byte.

| Seconds, one run per version | v71 | v72 |
| --- | ---: | ---: |
| WASM preparation | 58.87 | 57.31 |
| WASM restore | 6.20 | 6.64 |
| Native Rust preparation | 44.86 | 53.19 |
| Native Rust restore | 4.90 | 5.83 |

For each WASM build, compare sequential evaluation to deterministic
shuffled seeks on the fresh and restored evaluator, then reverse on
the restored evaluator. All 49,989 poses agreed within each version
byte for byte. Native Rust also reproduced every native pose on reverse
restore. A separate attempt to import the browser's prepared buffer
directly into the native executable failed physical arm path validation
on **both** versions. Keep the [worker transfer](../../specs/architecture/engine-contract.md#preparation-and-worker-boundary)
within its producing runtime. The test did not bypass validation.

## Private media and scope

* Use real Studio poses on the matching revision. Verify each version
  label, displayed model, kit and adapter before recording. A first local
  staging cut inadvertently used the new adapter with old WASM. Discard
  that comparison. Check the baseline adapter sources against v71,
  verify the paired correction is absent on the left and present on the
  right, and capture both sides again. All 2,220 decoded v72 frames
  agreed with the original v72 take.
* The left side shows v71. The right side shows v72. Full comparisons use
  38 matched shots. The standalone videos share an identical 48-shot
  camera timeline. Each has 12,232 frames at 60 fps, or 203.867 s.
  The 37 s cut interleaves normal speed and quarter speed sampled at
  240 Hz. Also render unblurred Clean at both speeds with the shared
  model and native skeleton. Inspect the turn around 59.1 s, reach
  near 64.51 s, crash return near 153.5 s and final fill near 189.46 s.
* The separate 15.7 s Clean overlay projects the actual right lower-arm
  bone origin and stick tip at 240 Hz, retaining 43 steps of history.
  Over the 360 samples starting at 26.695 s, summed world elbow travel
  fell from 1,031 to 185 mm and tip travel from 2,244 to 2,147 mm.
  Over 360 samples from 122.100 s the corresponding distances were
  1,007 → 281 mm and 1,832 → 2,056 mm. Screen traces depend on
  perspective. The distances use the underlying 3D positions.
* Use the same private stereo WAV with the existing +1.375 s song offset
  (+1.875 s video time). Slow the source with the image. Decode all
  outputs through their tails, inspect actual frames and verify the
  chapter markers, 60 fps and 48 kHz stereo for the scored videos.
  Correlate 16 windows per scored file against the source downsampled
  to 8 kHz. Every sampled offset was zero. Minimum correlation exceeded
  0.990. Check the local review page on desktop and narrow viewports,
  including all six links, matched switching, frame steps, loops,
  strong/quiet cues and pausing when opening the trajectory view.
* Run `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`,
  debug and release workspace tests (527 each), the WASM and web builds,
  type checking, `npm test -- --maxWorkers=4` (707 tests in 84 files),
  `npm run docs:check` and `git diff --check`.

This comparison covers the requested song and the authored controls.
The 5/8 take, Tunnel and Andromeda were unavailable for this pass.
The earlier 45,198-marker matrix and the wider issue remain open.
Keep footage, rendered audio, local profiles and diagnostic traces private.
