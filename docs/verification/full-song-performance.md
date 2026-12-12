# One complete performance

Local v29 candidate, 2026-12-13 KST. The next version requires the full browser
performance in the [requirements](../../specs/requirements.md). The public
[MIDI provenance](../../public/demos/transparent-girl-1-provenance.json) covers
only the recorded demo. The matching DAW mix, projects, raw measurements,
screenshots and rendered videos stay private.

## Decision and build identity

One full run now survives playback, save, reopening, relinking and export.
Motion acceptance remains open. The raw hit list and actual markers can pass
while sticks cross or an arm enters the torso between hits. Review the three
intervals below before an owner sign-off or a broader import handoff.

- Local branch `codex/kit-grip-refinement`, v28 source checkpoint
  `facd7f7`, engine source `6f5cb17`, browser and study harness `e56b8c1`,
  dense study probes `f7f4914`.
- Apple M4 Pro, macOS arm64, Node 24.15, wasm-pack 0.15.0, Chromium
  156.0.8078.4. Browser playback used software rendering and the long
  export used ANGLE Metal. Other jobs were running during timing observations.
- The exact measured v29 WASM SHA-256 is
  `3b2e54f5829fe412cb21b6aa4ee5e81dcaef3ccf44268d583c9378b7331cb7e8`.
  A clean output directory after formatting the Rust source produced
  `73cf66c85709eb5e6d263431916549e91b45f447954469413ef1982a93b5228a`.
  The builds have identical code sections. Twelve bytes differ in the data
  section at source locations. Keep the measured site alongside the projects.
  A project requires its exact module hash, even across these builds.
- Comparison v28 WASM SHA-256
  `5bc8be57358d1989cadfcfbf25b98a9dd2c16438710e9151a35fa749f766a43b`.
  Local checks do not establish remote CI, approval, a tag or a deployment.

## Full mix in the browser

The selected MIDI duration was 193.025623 s. The private mix was 48 kHz,
24-bit stereo and 201.973333 s. Its 18 BPM labels matched in order. Excluding
the initial label at zero, MIDI minus WAV time at all 17 tempo changes ranged
from 1.374467 to 1.374751 s. The UI suggested **+1.375 s**. Applying that
offset places WAV sample zero at output sample 90,000 with the 0.5 s pre-roll.
The MIDI-only endpoint of 193.8 s would have removed 10.048 s of the file,
including audible music. Enabling the ending preserved the entire source,
then padded to 6,116 frames or 203.866667 s. The output buffer has 9,785,600
stereo sample frames. No source hit moved.

Native browser observations for the final UI build follow.

- A fresh plan took 285.98 s. The same tab reopened the exact project at
  output 198.5 s in 5.17 s including 0.45 s of test settling, with zero
  additional planning requests. An unapplied track change did not leak into
  the saved selection. The original layout comparison had rejected the
  same measured hardware solely because of object key order. A regression
  also verifies rejection of a real 1 mm surface edit.
- A new browser profile required the two original assets and one actual
  preparation. It reopened at 96.5 s in 293.67 s. Comparing all 16 top-level
  fields after resaving showed identical values apart from object key order.
  Pose and alignment also matched. The unchanged engine hash, file SHA-256
  and byte lengths remain mandatory. A short independent fixture verified
  a renamed match, wrong bytes under the same name and rollback of an existing
  playable session with custom kit appearance.
- After reopening, uninterrupted playback from zero ended automatically at
  203.866667 s in 204.56 wall seconds. All 404 observed transport positions
  increased. The Web Audio source buffer matched independently read PCM RMS
  for both channels at 8, 96, 190, 195 and 200 s and the last 16,384 frames,
  within 1.8 × 10⁻¹⁴. There were no browser errors. This measures the audio
  buffer rather than speaker latency. English and Korean controls fit a
  390 px viewport without horizontal page overflow.
- The native export replayed a captured worker response only for an identical
  request, worker hash and WASM hash. The saved zero-time project was byte
  identical to the one produced by the independent fresh browser run. The
  app encoded VP9/Opus WebM at 1280 × 720, 30 fps. Independent decoding found
  6,116 frames, a maximum video PTS error of 0.334 ms and 203.8735 s of audio.
  Nine half-second windows per channel from 2 through 199 s had peak waveform
  correlation at zero additional samples, with coefficients above 0.993.
  The separately transcoded H.264/AAC viewing copy was also decoded and
  checked in presentation order. The browser produced the WebM.
- A separate three-hit, 1.5 s MIDI and a newly authored 3.5 s WAV produced
  120 frames. Decoded audio retained the final 1 kHz pulse at 3.801–3.899 s,
  past the original 2.267 s endpoint. The final Opus packet ended at 4.020 s.

### Textured character run

The [Seed-san model by VirtualCast, Inc.](../../public/characters/seed-san-provenance.json)
used the normal preset importer and the same mix. Independent preparation
took 461.87 s on the export run. All 1,720 hits were assigned. Six diagnostic
categories remain, including both tool channels, the torso core and posture.
The 1280 × 720 WebM had 6,116 decoded frames and 203.8735 s of decoded audio.
Both the WebM and the separately transcoded viewing copy had zero extra
sample lag at the same nine positions on both channels. The stage view was
checked at selected hits, during transitions and at the ending. This does
not certify every camera, finger contact or clothing clearance.

For the same-tab reopening test only, the initial worker response was
replayed after matching the complete request and both binary hashes. The
saved project then went through the normal restore transaction. It reopened
in 5.67 s, resaved with identical values and played through the ending.
The independent fresh-profile relinking test above used Native. Both user
projects start at output time zero. The model source, license and notices
remain alongside the private review build.

## Four profiles and four scores

Fresh measurements used the authored native seat and bounded common fitting
for the public models. Every seat, numeric profile and kit value matched the
saved comparison inputs. The native kit had a different JSON key order.
The imported fits completed at scale 0.96 for AvatarSample B and 1.00 for
Seed-san and Twist. None had unresolved hardware or required layout failures.
Advisory layout findings numbered 6, 1 and 3 respectively.

For each profile the 53 Posture, 193 Studio, 82 Interpretation and 1,720
arranged full-song hits retained their source records, tick, time and velocity.
All 8,192 hits were assigned. The sole full-song omission remained the
explicit snare `23:237`. The final chord at 191.803554 s had both crashes
and kick. Paired count-ins contributed 72 additional contacts across the
catalog. Restoring the fresh worker result and evaluating backward gave zero
packed-pose difference over 122,608 comparisons, including a 120 Hz scan,
hits, contacts and timed diagnostics. A separate pass through the actual rig
adapters checked all 8,264 non-beater contact markers. None were missing.
Maximum error was below 0.00058 mm against a 0.01 mm tolerance.

The following counts are engine diagnostic samples for the full song. The
two posture subgroups overlap. Equipment refers to the physical shaft and
torso means the ordinary upper-body core. Estimated clothing and outer body
volumes are reported separately by the app.

| Profile | Equipment | Stick pair | Torso | Posture union | Arm | Palm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Native | 0 | 45 | 116 | 898 | 765 | 205 |
| AvatarSample B | 0 | 19 | 5 | 1,233 | 840 | 504 |
| Seed-san | 22 | 5 | 96 | 5,676 | 5,486 | 1,463 |
| Twist | 12 | 107 | 53 | 3,122 | 2,535 | 1,314 |

The v28 and v29 full-song hit and contact records match field for field.
Equipment diagnostic counts fell from 19 to 0 for Native, 13 to 0 for B
and 23 to 12 for Twist. Seed-san stayed at 22. Stick-pair samples fell
from 52 to 45, 37 to 19, 18 to 5 and 144 to 107 in table order. The
torso counts did not change. Posture counts cannot be compared directly
across versions because the requested grip and reporting policy changed.

Seven of the 16 plans passed the engine blocker and count-in check. The
four Studio studies and Twist Posture still have posture warnings. None
of the 12 short scores penetrated the three required channels beyond 1 µm on
the 120 Hz sweep. A denser 480 Hz native Studio lead-in check still found
four stick-pair samples up to 11.235 mm and two equipment samples up to
0.300 mm. The same dense check cleared the original Twist Studio lead-in
and Twist Posture return. Sampling alone cannot certify every intervening
pose or the appearance of rendered skin.

A separate 480 Hz pass through both Studio windows found six stick-pair
and two equipment intersections on Native, and two of each on B. B's
return reaches −9.04 mm between shafts at 8.146 s. Neither Twist nor
Seed-san had physical tool failures in those windows. Native Posture
retained 17.83° of right wrist excursion and 3.67 cm of right elbow height
change over 2–4 s. In Studio at 7.875–8.250 s, Seed-san still reached
47.46° wrist deviation, a 48.67° minimum elbow angle and an 8.37 cm maximum
tip step per 1/120 s. The clearance correction did not resolve those limits.

## Planning and restoration

The following single-run seconds include contention with concurrent jobs.
Each replay installed the opaque result once. Do not infer a stable speedup
factor or a browser latency guarantee from these Node timings.

| Fixed full score | v28 plan | v29 plan | v28 install | v29 install |
| --- | ---: | ---: | ---: | ---: |
| Native | 1,149.55 | 453.21 | 199.27 | 11.94 |
| AvatarSample B | 2,113.94 | 1,095.03 | 54.29 | 5.59 |
| Seed-san | 1,855.74 | 969.51 | 84.06 | 8.40 |
| Twist | 1,969.45 | 1,023.54 | 59.20 | 6.11 |

Prepared format 11 transfers bounded choice indices for grip and rebound
and validates the selected path on receipt. Setup commits the already
validated candidate after the audio stage. Collision searches discard
obstacles only when the running signed minimum cannot improve. Browser
installation still performs synchronous validation and path work. Profile
that time independently of the worker before adding more search.

## Repair order

1. Inspect the crossed-hand return after simultaneous snare and open hat
   at 19.297 s. All four rigs reverse the vertical order of their shafts.
   The 960 Hz scan puts peak overlap at 19.350 s for Seed-san, 19.361 s
   for Native and 19.383 s for B and Twist. All negative samples lie on
   constant-radius shaft sections. The independently reconstructed segment
   distances agreed within 0.01 mm. Prioritize the two-hand route across
   the whole transition. Compare the [two proposed routes](../research/ergonomics-and-sticking.md#crossed-groove-recovery-2026-12-13).
   Also check 15.458 s and the return at 178.225 s.
2. Inspect the native floor tom at 41.620 s into the left-hand right crash
   at 41.704 s. The engine found up to 22.6 mm torso penetration. Compare
   both hands across the surrounding phrase before changing an assignment.
   Preserve the source and any explicit owner edits.
3. Check Seed-san's high tom around 63.975 s and Twist's pedal-hat transition
   near 165.067 s. Include the dense native Studio lead-in, requested palm
   through rebound, elbow range and actual rendered wrists in the next review.
   Keep automatic fitting, manual project edits and playback on one planner.

## Reproduction

Use the [local build instructions](../../README.md) with the locked dependencies.
Run `node --test scripts/lib/*.test.mjs` after building WASM. The extended
reference review accepts `--studies catalog` or a comma-separated subset of
`posture,studio,interpretation,transparent-girl`. For example, use
`node scripts/reference-layout-review.mjs --mode review --models native --studies transparent-girl --output .local/reference-layout/<new-run>`.
It repeats fitting and planning, so budget time for it. It returns a failing
status for outstanding required motion checks. The measurements above used
separate fresh-fit, fixed-input, dense replay, adapter and browser runs.
The catalog command is an additional reproducible regression path. It does
not substitute for listening or rendered review.

The added score probes include 480 Hz short-clip windows and 960 Hz
full-song windows. The latter cover 15.40–15.58, 19.29–19.49, 41.54–41.79
and 178.10–178.30 s in MIDI time. Replaying them on the 16 prepared plans
also found brief equipment penetration near 41.66 s on Twist and 41.69 s
on Seed-san. Both require explicit regression checks.

The end-to-end native Studio review ran with `--studies studio`. Of 1,709
observations, eight failed physical tool clearance. The command exited 1
as required. Layout, assignment, upper-body core, adapter contacts and
prepared restoration passed. Physical tools and posture failed.

Rust formatting and Clippy with warnings denied passed.
The debug suite ran 344 cases before the final
crossing test was added. The final selected motion suite ran 9 tests and
the optimized workspace ran all 345. All 355 Vitest cases passed under
default parallelism after separating the expensive three-preset raycast
test into one case per preset. Real WASM integration tests use individually
measured budgets. The normal unit-test timeout is unchanged. The 14 Node
review-tool tests, TypeScript, production web build and documentation
structure checks passed locally.

## Shared skeleton follow-up

Local changes after `1cb71d6`, 2026-12-13 KST, same measured v29 WASM.
The [shared mode](../../specs/architecture/rig-contract.md#shared-skeleton)
keeps the rendered character separate from the planning body. The full-song
matrix above uses fitted bodies and remains a separate regression baseline.

### Switching and relinking

- In Chromium with software rendering, reopen the original native project
  in a fresh tab and relink the exact MIDI and private WAV. Initial preparation
  took 264.86 s. Pause at output 19.797 s, then select AvatarSample_B,
  Seed-san, Twist and the native skeleton. Observed times from selection until
  controls re-enabled were 2.561, 0.678, 0.707 and 0.015 s. Other work ran
  concurrently. These are observations on this machine, not latency targets.
- Log browser worker requests and save after each change. Initial open issued
  inspect, source and prepare. All four swaps together issued zero further
  requests. Saved plan, profile, selection, kit, calibration, audio options
  and playhead were identical, including all 1,720 hits. This test preceded
  the final display-only cross-body adjustment below.
- Also use Posture Study at output 3.5 s. The loopback selector offered six
  local FBX and three VRM 0.0 entries. All opened with the actual importers.
  A shared FBX with images and a shared VRM reopened in the same tab.
  An invalid VRM and cancellation during fitting retained the previous
  performance. In the final development build the nine idle swaps took
  0.244–1.830 s including file loading. No fit or preparation request was
  sent. Selected FBX imports warned about vertices with more than four
  skin weights. The loader retains four, so visible deformation may differ
  from the authoring application. Production preview
  offered only the original public choices. Changing Seed-san to fitted
  sent fit and prepare. Returning to shared sent prepare. Both languages
  fit the 390 px settings view. Desktop selection and pause also passed.
- The private catalog passed digest comparison on all 43 distinct model and
  image files. Static access, cross-origin requests and access from a
  non-loopback bind were checked separately. The model bytes, names, hashes,
  private mappings and mix remain outside the repository and distribution.

### Render-adapter probes

Replay the native prepared data once per score. For each selected model set
the shared calibration, verify the planning profile against the original,
then call `applyAt` with the evaluated native pose, plan and exact event time.
Compare the attached marker, including paired shaft contacts, with the
planned surface in the same frame. Exclude kick beater events, which are
owned by the pedal mechanism. Repeat in reverse order at sampled times.

- The original native toe centre was 10 mm below the sole plane. Its new
  position is 15 mm above, leaving 3 mm under the 12 mm joint marker.
  The original native profile serialized identically. Preserve measured
  footwear where present. The private set spanned about 116–141 mm of
  ankle-to-sole depth.
- On short arms, the native torso turn alone left up to 54.69 mm of
  cross-body error at the left-hand strikes on the right crash at
  41.704, 74.985 and 153.185 s. The correction follows assigned opposite-side
  targets in absolute time. It uses no character, score or instrument names.
- The nine private models produced 15,534 full-song observations, 1,726 each
  including six shaft markers. Worst errors were 0.000324 mm for stick tips,
  0.000251 mm for soles and 0.000614 mm for shaft contacts. Every 41st
  observation in reverse matched the forward error exactly.
- The three bundled VRMs across all four scores produced 6,198 observations
  using geometry and constraints without textures. Maximum error was
  0.000536 mm. Every 23rd reverse sample matched all contact fields.
  Peak played-hand wrist swing reached 69.71° on AvatarSample_B. A shared
  pose can exceed the fitted wrist criterion. These observations do not
  establish visible skin clearance, natural wrist motion, continuous
  shaft clearance, or resolution of the native arm and stick failures.

## Earlier grip measurements

These observations are preserved from the previous work entrypoint. The
[v28 comparison](coupled-hand-path-and-preparation.md#v28-rebound-and-return)
has its own input and build identity.

The local v24 review compares the native skeleton with v23 at the same 13 cm
hi-hat–snare height difference. In Posture Study (2–4 s), the right palm tilts
56.5–60° upward, with the thumb side elevated 19.5–32.1°. Wrist flex excursion
changes from 13.1° to 17.5° and elbow height excursion from 0.7 to 3.3 cm.
All 53 hits retain their assignments and times, with no sampled path warnings.
Studio Groove retains the previous grip for the song: its 193 assignments and
existing collision diagnostics match v23. The right elbow rises 2.61 cm from the
floor tom at 7.875 s to the hi-hat at 8.250 s in both versions.
For the local finger review, the native Posture Study groove reproduces the approved wrist and stick-tip samples. The right distal thumb now tracks the barrel within 1.4° and the previous 8.5 mm worst estimated finger-pad overlap is eliminated on those samples. Actual avatar skin can differ.
In the v25 native Posture Study review (13 cm, 2–4 s), all eight right-hand hat strikes show a 6.4° downward palm. Across the groove it stays 5.7–6.5° below horizontal, with wrist excursion of 17.1° and elbow height excursion of 7.3 cm (v24: 17.5° and 3.3 cm). All 53 hit records match v24. The 120 Hz sweep found no whole-tool, paired-stick, equipment or ordinary torso-core penetrations beyond the inspection tolerances. Prepared restore reproduced the tested poses. The v26 local comparison reduces the right elbow excursion to 3.67 cm with 17.83° of relative wrist flexion. Across 1,561 samples of the same native demo, only the right elbow position changes in the pose buffer. All 53 hits retain their assignments and targets, and the clearance sweep finds no new penetrations. The [public VRM review](coupled-hand-path-and-preparation.md#public-vrm-rebound-and-floor-tom-return--2026-11-22) found that all three public rigs selected the conservative grip on Posture Study. They retained all hits in both demos but showed higher elbow lift on the Studio Groove return. A 3 cm forward hat helped Seed-san and increased the lift on the other two. Keep the current reference layout for owner review of this comparison.
