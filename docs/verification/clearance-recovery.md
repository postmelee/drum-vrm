# Stick recovery and full-song replay

Local changes from `0da505e` through `8ded455`, 2026-12-13 KST. This
follow-up to the [v30 review](studio-motion.md) uses fixed calibrations.
It does not establish deployed behavior or rendered skin clearance.

## What changed

The [clearance pass](../../crates/drum-engine/src/clearance_arc.rs) can
steer both arms before or after the closest approach, move the peak away
from an impact to clear a shallow scrape, and use a short turn to clear the
torso. The [engine contract](../../specs/architecture/engine-contract.md)
keeps the 2 mm stick separation target and 7 rad/s limit on the extra turn.
Tests exercise a one-tick scrape, an early two-arm peak, fixed contacts,
wrist bend and a span too short for any admissible return.

## Scope and repeatability

The private native harness used macOS arm64, Rust 1.94.1, optimization
level 3 and 16 code generation units. It rebuilt each of the four MIDI
scores on Native and the same three fitted profiles as in the v30 matrix.
The [reviewed song](../../public/demos/transparent-girl-1-provenance.json)
matched its SHA-256. The arrangement still omits snare `23:237`.
The three short scores used the prior [demo](../../src/demo.ts) bytes.

The regular comparison repeated the 120 Hz sweep, hits, contacts, timed
diagnostics and the [additional local grids](studio-motion.md#fresh-rust-matrix).
Across 16 plans, all 8,192 hits including timing, tick, velocity and limb,
10,076 contacts, 16,800 source events and stored numeric motion tracks
matched v30. All 126,737 forward poses were finite and matched reverse
evaluation of the corresponding restored v31 buffer exactly.

### Full-song engine diagnostics and wall times

Counts are failing inspection times for v30 → v31. Posture counts the
union of anatomical and palm violations. The equipment proxy includes arms
and advisory envelopes. Times are seconds per song, excluding avatar fitting.

| Profile | Stick pair | Stick vs equipment | Torso | Posture | Equipment proxy | Plan | Restore |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Native | 22 → 2 | 0 → 0 | 34 → 22 | 867 → 868 | 106 → 109 | 234 → 263 | 3.56 → 6.40 |
| AvatarSample B | 9 → 7 | 0 → 0 | 14 → 7 | 1,211 → 1,153 | 459 → 485 | 510 → 438 | 3.85 → 3.87 |
| Seed-san | 2 → 0 | 22 → 17 | 92 → 92 | 5,742 → 5,743 | 1,422 → 1,423 | 429 → 396 | 4.46 → 5.65 |
| Twist | 28 → 18 | 2 → 0 | 37 → 37 | 2,952 → 2,925 | 317 → 315 | 456 → 419 | 4.05 → 5.64 |

Four profiles ran concurrently in each version. Other workloads varied, so
these single observations cannot isolate a planner optimization. The extra
checks run again on installation. All four restores took longer.

On Native, five prior left-arm violations at 64.525–64.558 s that the v30 arc
happened to clear are present again. Four right-arm violations cleared near
52.942 and 142.575–142.592 s. The palm count stayed at 199.
The largest equipment proxy regression was on AvatarSample B, where the
maximum overlap also grew from 39.41 to 43.53 mm.

## Dense physical checks

A second sweep restored each version with its own engine and checked
the packed poses at every 960 Hz tick from pre-roll through the tail.
The full score has 186,026 such samples per profile. The counts below
are time samples with more than 1 µm of physical penetration. A run is a
group of consecutive failing ticks. These checks share the engine's
geometry and do not certify the intervals between samples.

| Score and profile | Stick pair | Stick vs equipment | Ordinary torso |
| --- | ---: | ---: | ---: |
| Full song, Native | 272 → 23 | 57 → 11 | 115 → 39 |
| Full song, AvatarSample B | 90 → 55 | 1 → 1 | 112 → 51 |
| Full song, Seed-san | 38 → 4 | 78 → 53 | 213 → 208 |
| Full song, Twist | 249 → 158 | 68 → 7 | 306 → 278 |
| 12 short scores combined | 28 → 0 | 614 → 214 | 20 → 13 |

The short scores passed all three physical checks on the regular grid.
Across the 200,652 dense short-score samples, 195 of the remaining 214
equipment failures were on Native Studio. The deepest remaining short-score
equipment scrape was 0.457 mm. Small pre-impact grazes can fall entirely
between regular samples.

For the fitted profiles, inspect the Twist crossing at 95.0177 s (−12.00 mm),
Seed-san’s torso at 180.9719 s (−11.99 mm) and AvatarSample B’s 43-sample
torso run at 170.154–170.198 s. B’s deepest torso sample is −12.69 mm at
103.4865 s.

### Native residuals in MIDI seconds

- Stick crossings fell from 38 runs to 9. The earlier long crossings at
  90.24 and 100.74 s cleared. Two snare/open-hat recoveries at 31.044–31.052
  and 36.211–36.218 s account for 16 of the remaining 23 samples. The worst
  gap was −11.51 mm at 36.2146 s. Review the outgoing shaft order before
  the next split recovery.
- Equipment runs fell from 32 to 7. The deepest contact was −6.00 mm at
  53.1135 s, just before the right snare hit at 53.114660 s. Check the
  approach after the left snare hit at 53.100694 s.
- Torso runs fell from 19 to 14. The 67-sample run at 142.56–142.63 s
  cleared. The deepest remaining gap was −9.44 mm at 143.1292 s. Review
  the two longer returns near 75.027 and 153.226 s after the right crash.

## Joint motion

The Native full-song 120 Hz replay combined 46,508 packed hand poses.
The 95th percentile of hand-to-forearm deviation held at 31.83°. The
95th percentile of the absolute rate of change of that angle held at
315.89°/s. The corresponding elbow-angle rate moved from 375.98 to
376.21°/s, hand speed from 2.408 to 2.428 m/s, and torso yaw rate stayed
at 15.68°/s. Rates use consecutive samples of the same limb. These numbers
show no broad wrist smoothing or reduction in peak hand speed, which
remains 15.03 m/s on the right at 87.267 s. Review the left elbow rate
peak at 75.008 s and the left wrist deviation peak of 56.65° at 153.233 s.

## Shared character motion

The display pass used matching v30 and v31 WASM output, the same native
setup, and nine local VRM and FBX characters. It evaluated both arms at
each of 1,726 planned non-beater contacts per character. The comparison
includes the new recovery, grip and torso changes. It measures the actual
render hierarchy, including the wrist and the attached stick. It samples
event times, not every rendered frame. The preferred local VRM ran first.

| Sampled quantity | Preferred VRM, v30 → v31 | All nine, v30 → v31 |
| --- | ---: | ---: |
| Wrist swing over 0.60 rad | 1,089 → 915 | 9,034 → 5,230 |
| Wrist swing over 60° | 50 → 1 | 475 → 12 |
| Wrist swing, 95th percentile | 55.40° → 46.48° | 51.75° → 43.55° |
| Upper arm elevation, 95th percentile | 95.02° → 92.26° | 88.15° → 86.02° |
| Elbow interior angle under 60° | 129 → 117 | 708 → 626 |

The 60° comparisons describe extreme bends. The solver limit for wrist
swing remains 0.60 rad. The remaining preferred-model wrist peak was
71.58° on the left at 147.833693 s. Some individual swings increased by
up to 8.69° and upper arm elevations by up to 10.07°. Of 15,534 scheduled
tip, shaft and sole contacts, all were within 1 mm in each build. The
largest v31 error was 0.000614 mm. Every 41st sample replayed in reverse
order matched. Contact accuracy cannot establish clothing or skin clearance.

An isolated v31 display comparison widened the tilt response from 0.10 to
0.16 rad. It sampled 240 Hz from 0.5 s before to 0.5 s after each opposite
hand crash at 41.704030, 74.985156 and 153.185039 s. On the preferred rig,
peak torso angular speed fell from 154.55 to 117.89°/s. The 95th percentile
fell from 110.79 to 101.07°/s. The 95th percentile of elbow speed rose
slightly from 3.46 to 3.47 m/s. No frame history or new song fit was used.

## Preparation cost

An isolation build held the v30 recovery and the input selection fixed
while changing finite-difference probes and skipping identical wrist
solutions. Fresh optimized native processes timed motion construction
without MIDI parsing or serialization. Full song time fell from 209.64 to
149.91 s, with 5,460,472 identical bytes of prepared data. Studio Groove
fell from 39.45 to 29.68 s. The eight short Posture and Interpretation
outputs across the four profiles were also byte-identical. A concurrent
full-song rerun measured 343.88 and 194.93 s under uneven system load.

In separate Node processes, cold WASM preparation including prepared JSON
serialization measured 307.16 s on v30 and 233.26 s on v31. Each matching
WASM evaluator accepted the result. The v31 module had SHA-256
`2b8f2aed803f9d9dbe685ba833a347e2165479d7726a6b00fcad84a9a46933da`.
Rebuilding it after the tests produced the same digest.

Using this v31 worker response in an isolated client, validation and
commit took 9.78 s. Repeating the same request on the live evaluator took
33, 34 and 79 ms. This excludes scoring, audio generation and rendering.
The worker supplied the stored response just once. Reopening a project
still builds an independent evaluator.

## Browser playback and defaults

Chromium 156 with software rendering ran the same arrangement, local mix,
1.375 s offset and retained ending as the [prior browser review](studio-motion.md).
Timings start at the demo action after loading the VRM and WAV. The v30
review recorded 272.13 s cold and 5.58 s for another request. An intermediate
v31 development run used the preferred local character and measured 230.63 s
and 9.57 s before reuse of the live evaluator. The final production build
used the same character from browser storage and measured **205.81 s** for
the first request and **1.01 s** for the same demo. These are single runs
under different concurrent loads. They do not guarantee a speedup on other
hardware. The warm pass inspected MIDI again, without another plan request.

The browser looped 19.6–20.4 s, then sought to the last 0.6 s and reached
the 203.8667 s end. Reopening with the original inputs reproduced the plan,
profile, kit, selection, motion mode, audio settings and playhead. Switching
to Seed-san and back in shared mode issued no new planning request.
The screen check included the cross-body reach at 42.204 s in output time.
This review did not export a new full-length video.

Development startup selected the private preference from nine entries.
The skeleton override survived a reload. Clearing the override restored
automatic selection. A missing asset left the native controls usable and
manual retry worked. Production checks covered explicit browser storage,
reselection, clearing, bundled IDs and recovery from a damaged record.
The Korean and English panels fit at 390 and 960 CSS pixels. The production
build contained no private model or catalog endpoint.

The Studio tom mount changed from a solid horizontal tube to a pair of
clamping plates with inboard bolts. See the [hardware sources](../research/drum-hardware.md).
Its measured geometry JSON retained SHA-256
`3bd3f113d806a88509709e50c15990e077772ef0d1aba480653ce3054a2edcd0`.
The isolated kit retained 128 draw calls and went from 56,788 to 57,756
triangles. The visual comparison used front, holder, joint and player views.

Local checks passed 350 release Rust tests, 385 Vitest cases across 47 files
and 14 Node tests, plus formatting, Clippy with warnings denied, type checking,
WASM and web builds and the bilingual documentation check. No deployment
or private asset distribution was performed.

## v32 follow-up

Local development candidate based on `618fb24`, 2026-12-13 KST. This rerun
includes the new rack hardware, preparation optimizations and
[clearance search](../../specs/architecture/engine-contract.md).
Hardware close passes and inward elbows can trigger additional 960 Hz
checks. A contact separates the approach and release for both tool and torso
checks. Every detected extra tick stays in the validation grid when nearby
triggers share a window. Fast recoveries can coast between two
smooth changes of speed, keeping the same 7 rad/s limit on the correction.

The private Rust harness above reused the MIDI bytes, selection and fitted
numeric profiles. It ran the same tests on fresh plans and their restored
poses. The v31 and v32 dense sweeps each used their own engine and prepared
data. Counts below are time samples with more than 1 µm penetration, v31 → v32.
They do not measure costume mesh overlap.

| Score and profile, 960 Hz | Stick pair | Stick vs equipment | Ordinary torso |
| --- | ---: | ---: | ---: |
| Full song, Native | 23 → 0 | 11 → 0 | 39 → 8 |
| Full song, AvatarSample B | 55 → 55 | 1 → 0 | 51 → 6 |
| Full song, Seed-san | 4 → 0 | 53 → 34 | 208 → 0 |
| Full song, Twist | 158 → 68 | 7 → 0 | 278 → 271 |
| 12 short scores | 0 → 0 | 214 → 5 | 13 → 4 |

All 26,668 short-score regular and focused samples passed the three physical
checks. Of 200,652 dense short-score samples, the remaining equipment scrape
occurred in Native Interpretation at 0.9948–0.9990 s (−0.457 mm). The four
torso samples were on Seed-san at 3.4969 s in Interpretation and 7.8281,
15.8281 and 23.8281 s in Studio. Native Studio cleared all 195 prior equipment
samples. Posture and advisory proxy issues remain separate.

### Native subframe review

All 25,016 regular and focused comparisons passed the three physical checks.
The 960 Hz replay of 186,026 poses cleared the crossings at 31.044 and
36.211 s, the 53.1135 s snare approach and the 143.129 s torso return.
Two three-sample torso runs remained at 152.786–152.789 and
175.404–175.406 s. Single samples at 10.6094 and 183.8698 s were under
0.015 mm deep.

A separate **3,840 Hz sweep** checked 744,100 Native poses per version.
It found additional short intersections between the 960 Hz samples.
Stick-pair failures fell from 82 to 1, equipment from 71 to 38, and
torso from 176 to 52. The last stick pair sample was −0.275 mm at
184.070052 s. The 143.129 s torso return still had three failing samples,
down from seven, with a minimum gap of −9.43 mm.

The −6 mm equipment minimum at 92.988020833 s illustrates a contact
boundary in the [equipment check](../../crates/drum-engine/src/equipment_motion.rs).
The packed right tip was 0.279 µm below the snare plane, outside the 0.1 µm
approach allowance. The fallback uses the 6 mm shaft radius against a box.
At the exact hit 18 µs later the tip was within 0.025 µm of the plane.
A −6 mm query therefore does not measure 6 mm of tip displacement.
The next equipment case to review is the −0.571 mm scrape at 147.7336 s.
The torso samples at 143.1294, 152.7885 and 175.4065 s involve the right
upper arm.

### Posture and cost

The Native palm count fell from 199 to 176. Twenty-five cleared samples
already had anatomical failures. Two previously corrected left palm
violations at 40.205707 and 40.211414 s returned, taking the combined
posture count from 868 to 870. The broader equipment proxy rose from 109
to 111 samples. At 120 Hz the wrist deviation P95 held at 31.83° and
the left wrist peak stayed near 56.65° at 153.233 s. Peak right hand
speed rose from 15.03 to 15.18 m/s at 87.267 s. The dense gains do not
establish smoother wrist motion.

| Full song | Stick pair | Stick vs equipment | Torso | Posture | Equipment proxy | Plan (s) | Restore (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Native | 2 → 0 | 0 → 0 | 22 → 0 | 868 → 870 | 109 → 111 | 263 → 158 | 6.40 → 5.39 |
| AvatarSample B | 7 → 7 | 0 → 0 | 7 → 0 | 1,153 → 1,153 | 485 → 487 | 438 → 296 | 3.87 → 4.43 |
| Seed-san | 0 → 0 | 17 → 16 | 92 → 0 | 5,743 → 5,709 | 1,423 → 1,420 | 396 → 281 | 5.65 → 4.92 |
| Twist | 18 → 8 | 0 → 0 | 37 → 37 | 2,925 → 2,947 | 315 → 328 | 419 → 293 | 5.64 → 6.33 |

These are engine inspection counts and individual native wall times,
excluding fitting. The first v32 run overlapped Native with the three
fitted profiles. A 160-window budget ran out near 136.54 s on Twist.
The final 256-window budget covered 240 tool windows there. Retaining
all extra validation times cleared two more Twist equipment samples at
960 Hz. Seed-san’s worst equipment gap changed from −1.246216 to
−1.246439 mm in this last refinement.

The final correction pass reproduced the same arcs and dense results for
the 12 short plans and the Native and B full songs. Their times above come
from the first v32 run. The two changed full songs were freshly planned
together after the refinement. Varying concurrent load limits timing
comparisons. All 16 plans retained all 16,800 source events, 8,192 hits,
10,076 contacts and stored numeric motion tracks from v31. The regular and
focused grids covered 126,733 finite and exactly repeatable poses.

## v33 follow-up

These measurements keep the previous kit to isolate the planner change.
The [subsequent crash review](full-performance-v33.md#left-crash-follow-up)
covers the revised default anchor and the final count-in and torso recovery.

Local candidate based on `8253e59`, 2026-12-13 KST. The same native
harness, four MIDI selections, kits and numeric profiles ran with the
new elbow transition, preparation optimizations and
[clearance search](../../specs/architecture/engine-contract.md).
The search checks small regions at 3,840 Hz. When a rotation between
contacts fails, an elbow swivel can clear the torso with a fixed wrist.
A shoulder-to-tip pivot can clear hardware while changing the shaft
direction. Both preserve the stick tip through the strike. The 7 rad/s
limit on added rotation and the collision thresholds are unchanged.

All 16 freshly planned and restored performances retained the 16,800
source events, 8,192 hits and 10,076 contacts from v32, including the
original timing, velocities and limb assignments. Only grip and rebound
choices changed among stored motion tracks. All 126,732 regular and
focused forward poses were finite and matched restored reverse evaluation
exactly. All 26,668 short-score poses on these grids passed the three
physical checks.

### Dense replay

Counts are samples with more than 1 µm of penetration, v32 → v33.
Each full performance contributed 186,026 samples at 960 Hz. The 12
short performances contributed 200,652 samples together.

| Score and profile, 960 Hz | Stick pair | Stick vs equipment | Ordinary torso |
| --- | ---: | ---: | ---: |
| Full song, Native | 0 → 0 | 0 → 0 | 8 → 0 |
| Full song, AvatarSample B | 55 → 55 | 0 → 0 | 6 → 6 |
| Full song, Seed-san | 0 → 0 | 34 → 28 | 0 → 0 |
| Full song, Twist | 68 → 68 | 0 → 0 | 271 → 6 |
| 12 short scores | 0 → 0 | 5 → 5 | 4 → 3 |

The **3,840 Hz Native replay** covered 744,100 poses. Stick-pair failures
fell from 1 to 0, equipment from 38 to 0 and torso from 52 to 3. The
184.070052 s crossing, 92.988021 s snare approach, 147.7336 s scrape and
143.129, 152.789 and 175.407 s torso returns all cleared. Three isolated
left forearm samples at 185.505990, 185.511198 and 185.527604 s still
entered the torso by up to 0.136 mm. A sampled pass cannot certify
continuous motion or clothing clearance.

The deepest fitted-profile stick crossings were on AvatarSample B at
178.228125 s (−11.916 mm) and Twist at 28.993750 s (−11.937 mm).
Seed-san had fewer equipment failures but its worst gap deteriorated
from −1.246 to −3.560 mm at 121.863542 s in v33. Review the approach
to the 121.866155 s strike before broadening the correction search.
Native Interpretation retained the 0.9948–0.9990 s scrape. Seed-san
Studio retained three torso samples at 7.8281, 15.8281 and 23.8281 s.

### Inspection and repeatability

Counts below use the engine inspection times. Wall times in seconds
exclude fitting. All four profiles ran concurrently, with other local
work in progress. Restore includes reconstructing the corrections.

| Full song | Stick pair | Stick vs equipment | Torso | Posture | Equipment proxy | Plan (s) | Restore (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Native | 0 → 0 | 0 → 0 | 0 → 0 | 870 → 863 | 111 → 111 | 159 | 12.50 |
| AvatarSample B | 7 → 7 | 0 → 0 | 0 → 0 | 1,153 → 1,147 | 487 → 489 | 238 | 5.92 |
| Seed-san | 0 → 0 | 16 → 12 | 0 → 0 | 5,709 → 5,748 | 1,420 → 1,408 | 225 | 5.95 |
| Twist | 8 → 8 | 0 → 0 | 37 → 0 | 2,947 → 2,936 | 328 → 333 | 236 | 10.32 |

Native had 736 arm and 183 palm violations, some at the same times.
At 120 Hz the wrist deviation P95 changed from 31.83° to 31.81° and
the peak remained 56.65° at 153.233 s. Wrist deviation rate P95 rose
from 316 to 324°/s. Peak hand speed changed from 15.18 to 15.16 m/s.
Smaller torso overlap does not establish more natural wrist motion.

The first pass stopped adding local subdivisions after 1,568 extra
violations. Native Studio needed 1,829. Raising that budget to 3,136
cleared four 960 Hz torso samples at 29.65–29.91 s. A fresh plan
reproduced the same serialized bytes and passed restored replay with
the enlarged budget. The other short scores used at most 138 entries.
The four full songs used 813, 393, 566 and 918 in table order. These
15 runs never reached the earlier bound. A regression with one sustained
contact and a late scrape fails at the earlier budget and passes at the
final one.
