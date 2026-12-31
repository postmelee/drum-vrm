# Layout stability across scores and bodies

## Question

Does the [fourth layout change](hardware-layout.md) carry over to other music, bodies and equipment
placements? This fifth pass compares two fixed engines and adds a repeatable check. Studio now
preserves the active performance if switching to fitted motion would remove every hand assignment.
The planner, adapter and defaults are unchanged.

The result depends on the transfer. Wrist peak speed and maximum frame step both fell by over 5% in
all 90 qualifying cases on Transparent Girl 1. Across the full set, the wrist peak fell by over 5%
in 584 of 726 observations and rose by over 5% in 22. All 22 higher peaks came from two transfers to
the open hi-hat in one score. Including below-threshold controls, 15 of 25 distinct moves met the
reduction threshold on every body and setup. Lower peak speeds alone do not establish natural
movement.

- Before, planner v75 at `c73222796b50e9dd734a4227b2af324c3b4c97b0`.
- After, planner v76 at `5db9eddea4bc13c9f0332c56cf499125bab917f6`.
- The shared adapter and Studio renderer were held at `ab9ee2f`. That revision only adds evidence to
  the latter engine. The mode switch comparison used planner v76 on both sides, Studio before at
  `0487fcc` and Studio after at `5d5ca11`.
- Node 24.15.0, Chromium 156.0.8078.4 and macOS arm64. All model loads, comparison films, recordings
  and input records stayed local.
- The engines used the archived WASM pairs from the previous check. The module digests, before then
  after, were `b45aeab5633088d852e269771d5e6d07def3c7d47cbfdfd0da2f20fc8c21ee56` and
  `209d5525367eef7990bab6e194eb6ce33e47858e56adce193c469b6724fa8863`.

## What was held fixed

Each of nine arrangements used five previously applied Studio setups. Each plan ran through six real
models in shared mode. This gives 45 engine pairs and 270 pairs of displayed performances. The
reference skeleton is a separate measurement, never a seventh observation of the retargeted motion.

We measured ten available models in Studio and selected six to vary limb lengths and shoulder
spacing. In the selected right-side chains, upper arm plus forearm ranged from 333.4 to 504.6 mm,
thigh plus shank from 436.1 to 853.5 mm, and the distance between arm roots from 161.9 to 282.8 mm.
These are rig dimensions. Rendered sleeves and body width can differ even on similar skeletons.

| Setup | Floor tom Y | Mount | Ride X | Ride Z | Stand rotation |
| --- | ---: | --- | ---: | ---: | ---: |
| Start | 80 cm | Legs | 78 cm | 58 cm | 0° |
| Raised | 82 cm | Legs | 78 cm | 58 cm | 0° |
| Mounted | 82 cm | Ride stand | 78.5 cm | 58 cm | 15° |
| Near | 80 cm | Ride stand | 78 cm | 53.5 cm | 15° |
| Far | 80 cm | Ride stand | 78 cm | 65.5 cm | 0° |

These are reference points. The floor tom X/Z stayed at 57/50 cm, ride Y at 115 cm and reference
seat height/forward at 79/14 cm. Start to Raised isolates the height change. Raised to Mounted also
moves and rotates the ride support. The three mounted saves carry a procedural pedal-hat geometry
descriptor at the unchanged pedal position. Near and Far differ in stand rotation along with the 12
cm depth change. All ten engine/setup checks resolved. Swapping just the two rotations left the ride
unresolved in both directions on both engines. Those four rejected controls contributed no
performances.

### Coverage

Five private scores are identified by letters. The remaining studies come from the
[bundled arrangements](../../scripts/lib/review-studies.mjs). The last two columns count screened
movements before body replication. Study A accounts for 19 of the 25 distinct moves. Five studies
have no qualifying move and contribute replay, clearance and contact evidence.

| Arrangement | Hits | Hand instants per setup | Distinct transfers | Transfer/setup pairs |
| --- | ---: | ---: | ---: | ---: |
| Transparent Girl 1 | 1,720 | 1,040 | 3 | 15 |
| A | 3,097 | 1,506 | 19 | 95 |
| B | 1,609 | 949 | 0 | 0 |
| C | 1,513 | 800 | 1 | 5 |
| D | 1,369 | 839 | 0 | 0 |
| E | 1,321 | 789 | 2 | 6 |
| Studio | 193 | 132 | 0 | 0 |
| Posture | 53 | 41 | 0 | 0 |
| Interpretation | 82 | 57 | 0 | 0 |
| Total | 10,957 | 6,153 | 25 | 121 |

The check preserved each selection, explicit omission and override. At a fixed setup, all 54,785
arranged hits retained their source times, pieces, targets and limb assignments across versions. The
five layouts also retained the same assignments for each score. The existing unassigned hit at
47.880618 s in E stayed unassigned on all five setups. Transparent Girl 1 kept its recorded omission
and final chord.

The local contact point moved on 12 of 69,650 records, including six changes from tip to stick
shoulder on the same instrument surface. The largest shift was 45.012 mm on the crash in D. Surface
normals moved with the points. No contact ID or time changed. A planned marker reaching its newly
selected point does not establish that the point stayed fixed.

## How to interpret the motion measurements

Use the distance and interval screen from the
[hand transfer contract](../../specs/architecture/hand-transfers.md). Take consecutive assigned hits
of the same hand on different pieces, 45–140 ms apart, with target distance divided by elapsed time
at least 6 m/s. This selects observations. Protected gestures, reach and the planner's search still
determine whether a motion changes.

- Resolve the exact endpoints and use equal subintervals no longer than 1/3,840 s on the reference
  and 1/960 s on the mapped wrists. Report the greatest 3D step divided by its own interval. The
  value estimates the peak at this sampling resolution.
- Separately take the largest 3D wrist step between 30 fps frames spanning the same interval,
  including frames that straddle a hit.
- A decrease or increase in a table means more than 5%. Values within 0.000001 m/s or 0.000001 mm of
  the original count as equal. The cutoffs describe magnitude and do not grade perceived realism.
- For layout sensitivity, subtract positions at the same song time in two setups within each engine.
  Use 120 Hz for the reference and 30 fps for the bodies, plus a 120 Hz pass from 150 s to the end
  of Transparent Girl 1 on Start, Raised and Mounted.

### Paired wrist peaks

Count each source pair once per applied layout for the reference and once per body and layout for
shared mode. The middle columns partition the peak changes, with equal values excluded from “Within
5%”. The last column counts increases over 5% in the separate 30 fps metric.

| Group | Pairs | Lower | Within 5% | Equal | Higher | Median | Larger frame step |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Reference | 121 | 104 | 0 | 17 | 0 | -22.73% | 3 |
| Shared | 726 | 584 | 18 | 102 | 22 | -22.08% | 18 |
| Transparent Girl 1 | 90 | 90 | 0 | 0 | 0 | -22.92% | 0 |
| A | 570 | 458 | 18 | 72 | 22 | -21.85% | 18 |
| C | 30 | 0 | 0 | 30 | 0 | 0.00% | 0 |
| E | 36 | 36 | 0 | 0 | 0 | -31.03% | 0 |

| Group | Pairs | Lower | Within 5% | Equal | Higher | Median | Larger frame step |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Godette | 121 | 101 | 0 | 17 | 3 | -22.35% | 3 |
| Preferred | 121 | 99 | 5 | 17 | 0 | -22.37% | 3 |
| Twist | 121 | 98 | 3 | 17 | 3 | -21.66% | 3 |
| AvatarSample B | 121 | 95 | 4 | 17 | 5 | -20.13% | 3 |
| Seed-san | 121 | 96 | 3 | 17 | 5 | -22.08% | 3 |
| AvatarSample C | 121 | 95 | 3 | 17 | 6 | -22.88% | 3 |

| Group | Pairs | Lower | Within 5% | Equal | Higher | Median | Larger frame step |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Start | 150 | 129 | 4 | 12 | 5 | -21.69% | 6 |
| Raised | 138 | 103 | 2 | 30 | 3 | -21.58% | 0 |
| Mounted | 138 | 106 | 4 | 24 | 4 | -21.58% | 0 |
| Near | 150 | 129 | 4 | 12 | 5 | -22.91% | 6 |
| Far | 150 | 117 | 4 | 24 | 5 | -22.07% | 6 |

- Both metrics fell by over 5% in 575 observations. They moved in opposite directions by over 5% in
  31. At a 10% threshold 582 wrist peaks fell and 18 rose.
- On 95 of the 121 screened setup pairs all six bodies saw a reduction over 5%. On 6 pairs, one or
  more bodies showed an increase over 5%. None of the reference peaks increased.
- Of 25 distinct transfers, 17 saw a lower peak on every screened combination and 2 had at least one
  increase over 5%. Observations of the same movement on different setups are correlated. Removing A
  leaves 156 observations of six different transfers. 126 fell by over 5%, 0 rose by over 5% and 30
  were equal.

### Three transfers with larger peaks or steps

All 22 peak increases over 5% and all 18 step increases over 5% on the original 30 fps grid came
from three right-hand transfers in A. Each ran from the floor tom to the open hi-hat in 95.541 ms.
The 40 increases occurred on separate body and setup observations.

| Start in A | Higher wrist peak / 30 | Larger frame step / 30 |
| --- | ---: | ---: |
| 144.040574 s | 0 | 18 |
| 234.995844 s | 21 | 0 |
| 235.760174 s | 1 | 0 |

Across the other 636 observations, both metrics fell by more than 5% on 570 and both stayed equal on
66. That includes 606 floor tom to right crash and 30 mid tom to floor tom observations. The
material does not test every source, destination or playing technique.

All 22 higher peaks occurred later within the stroke. At 234.995844 s on AvatarSample B, Start, the
wrist peak moved from 62.3 to 84.1 ms after the first hit. It rose from 11.46 to 14.76 m/s (+28.7%)
while the largest 30 fps step fell from 302.1 to 235.9 mm. At 235.760174 s, only AvatarSample C on
Mounted exceeded the 5% peak threshold, rising from 13.48 to 14.44 m/s. The initial screening result
for the reference skeleton alone would miss these increases.

### Checking the same paths at different frame times

Re-evaluate the displayed wrists at 14,034 instants per engine. For each transfer, bracket both hits
with frame times from an evenly spaced grid on the song clock. Vary its offset from the first frame
without shifting the score or re-planning. At the original settings all 726 pairs reproduced to
within 0.00001 mm.

| Frames/s | Offset (ms) | Smaller | Within 5% | Equal | Larger |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 30 | 0.00 | 606 | 0 | 102 | 18 |
| 30 | 8.33 | 618 | 3 | 102 | 3 |
| 30 | 16.67 | 582 | 41 | 102 | 1 |
| 30 | 25.00 | 554 | 37 | 102 | 33 |
| 60 | 0.00 | 570 | 23 | 102 | 31 |
| 60 | 8.33 | 616 | 8 | 102 | 0 |
| 120 | 0.00 | 572 | 25 | 102 | 27 |

On the four 30 fps grids, 530 observations had a smaller step by over 5% at every offset, 0 had a
larger step at all four and 52 changed direction by more than 5% both ways. Compare versions on the
same grid. Increasing the frame rate also shortens each interval. On Transparent Girl 1, 88 of 90
observations improved by over 5% on all four 30 fps grids. None worsened by over 5% on any of them.

In the 22 observations where the dense peak increased over 5%, the 30 fps step fell over 5% at zero
offset and rose over 5% at 25 ms offset every time. All 52 cases that changed direction came from
the three transfers to the open hi-hat.

On the preferred body at 144.040574 s in A on Start, the maximum step went from 296.2 to 321.6 mm on
the original 30 fps grid. Moving the frame grid by 16.67 ms gave 328.1 to 259.3 mm. The motion was
identical in both measurements. The private comparison includes 120 pairs of dense speed curves,
four transfers on all 30 body and layout combinations. Each can be checked on all seven frame grids.

### Checking the speed sampling interval

Re-evaluate the four selected transfers on all 30 combinations using the geometry-only CLI adapter
and the paired prepared plans. First repeat the primary measurement. All 240 wrist peaks matched the
rendered measurements to within 0.0001 m/s and frame steps to within 0.00001 mm. Subdivide every
interval in four, to a maximum of 1/3,840 s, and compare the resulting peaks. Classify them using
the original thresholds. The final column counts moves that changed classification compared with the
primary measurement.

| Study and start (s) | Pairs | Lower | Within 5% | Equal | Higher | Changed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A · 144.040574 | 30 | 9 | 9 | 12 | 0 | 0 |
| A · 234.995844 | 30 | 2 | 8 | 0 | 20 | 1 |
| A · 235.760174 | 30 | 4 | 2 | 24 | 0 | 2 |
| Transparent Girl 1 · 153.103958 | 30 | 30 | 0 | 0 | 0 | 0 |

The denser grid changed 3 classifications in this subset. AvatarSample C on Mounted at 235.760174 s
in A went from +7.18% to +3.97%. Twist on Mounted at 235.760174 s in A went from -3.04% to -8.44%.
Godette on Near at 234.995844 s in A went from +11.66% to +4.42%. None of these changes reversed the
direction of the measured difference.

The median change in a peak estimate was 0.25%. The largest absolute shift in the before/after
percentage was 7.27 percentage points. Keep the sampling interval with the measurements. This check
covers the selected shared-mode cases.

### Sensitivity to editing the layout

For all nine scores and six bodies, compare Raised, Near and Far with Start. Compare Mounted with
Raised. The table counts changes over 1 mm in the distance between the two setups at matching 30 fps
instants. Each hand has 54 comparisons per row. Report the maximum and the 95th percentile
separately. A small difference when hardware moves can also mean the hand failed to follow it. Use
the contact and reach checks to interpret these numbers.

| Edit | Left max down / up | Right max down / up | Left p95 down / up | Right p95 down / up |
| --- | ---: | ---: | ---: | ---: |
| Raise | 10 / 0 | 0 / 0 | 6 / 0 | 0 / 0 |
| Mount | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Near | 5 / 0 | 0 / 0 | 1 / 0 | 0 / 0 |
| Far | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |

On Transparent Girl 1 at 185.533 s, raising the tom changed the preferred body's left wrist position
by 182.4 mm before and 24.0 mm after. The maximum over the entire late section fell from 182.4 to
97.5 mm at 120 Hz. On all six bodies the late left wrist maximum and 95th percentile fell. Maxima
ranged from 160.3 to 196.5 mm before and from 95.9 to 113.7 mm after. On B with Twist, switching the
mount still moved the right wrist by 6.7 mm at a ride hit and the left by 284.5 mm at a different
time in both versions.

### Check for a changing denominator

In E two 111 ms tom-to-crash transfers qualified on three setups each. Raising the tom dropped the
straight-line rate below 6 m/s on the remaining two setups. The same assigned pairs were still
consecutive. Remeasuring them on six bodies added 24 observations with identical dense wrist
trajectories before and after. Combining these controls with the 726 screened observations gives 750
paired observations of the same 25 movements. Of these, 584 saw a reduction over 5%, 22 an increase
over 5%, 18 changed within 5% and 126 were equal. The number that improved on every tested
combination fell from 17 to 15 when these controls were included.

### Examples with synchronized views

| Study, body and layout | Wrist peak (m/s) | Maximum step (mm) |
| --- | ---: | ---: |
| Transparent Girl 1, preferred, Raised | 12.72 → 9.12 | 336.5 → 276.1 |
| A, Godette, Raised | 26.49 → 8.88 | 296.3 → 231.7 |
| A, AvatarSample C, Start | 12.53 → 15.39 | 305.9 → 243.2 |
| A, AvatarSample C, Raised | 11.63 → 14.13 | 302.3 → 223.0 |
| A, preferred, Start | 13.81 → 11.77 | 296.2 → 321.6 |
| E, Seed-san, Start | 10.48 → 7.22 | 268.3 → 228.0 |
| E, Seed-san, Raised, below screen | 10.41 → 10.41 | 259.2 → 259.2 |
| C, AvatarSample B, Start | 7.31 → 7.31 | 224.1 → 224.1 |

## Replay, contacts and surface checks

The 120 Hz grid combined with exact hit and contact times yielded 973,470 finite poses per engine.
At 268,690 instants per engine, the original and the restored preparation reproduced all 77 values
bit for bit in a seeded shuffle. Maximum reference bone length error was below 0.00011 mm.

The shared adapter produced 1,747,446 samples per version, including 1,410,630 on the 30 fps grid.
At 12,876 reordered probes the 36 recorded pose and tool values matched exactly. Maximum arm segment
length variation was 0.000149 mm. Every planned marker was measured once at its intended time
(417,870 per version). The peak stick tip or shoulder marker error was below 0.00064 mm. Sole errors
remained in both versions. The largest was 162.4 mm on Godette. A successful hand contact does not
imply successful pedal contact.

### Collision evidence

Count a warning if the minimum of the stick, arm, torso and opposing arm/stick proxies falls below
−0.001 mm. At the 30,765 distinct hand-impact instants, warnings fell from 62 to 29. Over the full
sample union they fell from 1,610 to 1,520. Only Transparent Girl 1 contributed to either reduction.
The remaining impact warnings were four in A and 25 in E. The upper-body core still had six samples
below the tolerance. The whole-tool check against equipment had five. Other diagnostics remained.
Proxy counts cannot confirm surface clearance.

At each remaining warning, sample the exact instant and three steps of 1/120 s on either side.
Select visible skinned triangles only when all three vertices assign at least 65% of their weight to
the same region. Compare each upper arm and forearm with the torso. Require an edge crossing the
face interior with at least 1 µm on both sides of the plane and over 1 µm inside each edge. This
excludes ambiguous touches and does not infer penetration depth.

- At 203 instants per body per version, Godette had 124 confirmed intersections including 16 of the
  29 exact impacts. The other five had zero in these windows. Minimum sampled separation was 4.452
  mm on the preferred body. The two engines agreed at every probe.
- This selection does not cover all surfaces, seams, accessories, hair or times between samples.

For both versions and every shared body, compare the two rendered sticks at all 184,590 hand
instants and any extra instants with a negative stick proxy on either version. This gives 190,530
distinct probe times across cells per version. Check all near-zero distances using the same strict
crossing test on the two indexed stick meshes, 288 triangles each.

859 sampled instants had confirmed crossings, including 175 at hand impacts. The sets of times
agreed across versions. Consecutive samples can cover one crossing. The screen can miss crossings
between probes and away from strikes with a positive proxy. At 1.575 s in Interpretation on Start,
the sticks crossed on every body. This supplies a reproducible case using a bundled study.

## Separate control for fitted mode

Recreate automatic fitting from Start on all six models. Both archived fitters agreed with the
Studio proposals. Five produced a complete static fit. The preferred body used 84% shell scale. Four
others used 100%. Godette reached the search limit with `right-leg-unreachable`. The app kept the
existing kit and used its body-specific seat. Count this as an unsuccessful proposal, including when
the retained setup plays.

Replan five individual cases. Compare assigned limbs with the same engine on Start in shared mode.
Warnings count hand instants in the fitted plans. The last column counts matched, screened transfers
with a speed drop over 5% across engines. A missing denominator means there were no such pairs.
Numbers common to both versions appear once.

| Body | Study | Assignment changes vs shared | Unassigned | Warnings / instants | Lower / pairs |
| --- | --- | ---: | ---: | ---: | ---: |
| Preferred | Transparent Girl 1 | 4 | 0 | 784 / 1,040 | None |
| Preferred | A | 37 | 3 | 1,132 / 1,506 | 0 / 3 |
| AvatarSample C | Transparent Girl 1 | 0 | 0 | 597 / 1,040 | 0 / 3 |
| AvatarSample C | A | 29 | 3 | 505 / 1,506 | 9 / 32 |
| Godette | Transparent Girl 1 | 1,716 | 1,716 | No hand strikes | None |

All planned marker IDs were found. The preferred body's three fast moves on Transparent Girl 1 fell
below the screen after fitting. At 87.906069 s, at the worst arm warning in this case, the selected
forearm surfaces crossed on both fitted plans. At the same instant the shared-mode forearm gap was
139.271 mm. The kit, seat and motion differ between modes, so this comparison cannot isolate one
cause.

On AvatarSample C at 217.798419 s in A on Start, the right wrist travelled 2.1 mm in shared mode and
57.2 mm in fitted mode over the first 1.0385 ms after a floor tom hit. The shared peak on the
transfer to the right crash fell from 11.28 to 8.33 m/s. Both fitted versions measured 55.06 m/s
over that initial interval. All 93 fitted wrist positions matched across engines. The fitted planner
coordinates already showed the large step before the avatar was drawn. The value describes a sampled
change in the planned wrist position. Both hand hits were assigned, so a hand loss check leaves the
case to motion review.

## Keeping an active performance on a mode switch

The same drum layout can become unplayable at a new body-specific seat. In Studio, open Transparent
Girl 1 in shared mode with Godette. At 57 s, select fitted motion. Retaining the old kit after an
unsuccessful fit used to install a plan with 1,716 unassigned hits, four assigned left foot hits and
zero hand instants. Six secondary stick events and four sole contacts survived. A check for any
contact would miss the failure. A plan without hand instants has no hand-warning rate.

[Studio](../../src/main.ts) now checks the staged plan for the same character before changing the
scene or committing its evaluator. If the current song has assigned hand hits but the new plan has
none, discard the candidate. Keep the shared skeleton, rig, seat, layout, transport position and
current plan. Offer the drum editor in a single warning. See the
[fit contract](../../specs/architecture/calibration.md). The test does not require a specific hand,
a successful fit proposal or complete assignment. It leaves partial loss to diagnostics. It does not
change initial imports, pedal-only songs or saved-project restore.

Use v76 for both builds. At the paused 57 s position, confirm these states through Studio using the
demo loader and motion selector.

| Case | Assigned / 1,720 | Hand instants | Planned contacts | State after request |
| --- | ---: | ---: | ---: | --- |
| Godette, before | 4 | 0 | 10 | Fitted with retained kit |
| Godette, after | 1,720 | 1,040 | 2,135 | Shared |
| Preferred, after | 1,720 | 1,040 | 2,135 | Fitted |

- On the old build, manually switching back to shared restored the original. On the new build,
  retrying after opening the drum editor and returning to the character panel preserved the current
  plan and playhead. The drum editor hides the character while editing. Confirm one warning, the
  correct action and readable layouts in English, Korean and Japanese at 390 and 1,350 CSS pixels.
- On the preferred model a valid mode change and the return to shared both succeeded at the same
  position. Check the entire installed plan against the independently prepared plan and replay poses
  out of order.
- Record the same cameras twice. All 300 poses on each side reproduced. The 8 s following the switch
  contain 80 hand hits and 22 kicks. The old plan assigned none of these and returned a single pose
  for all 240 frames. The new build kept all 102 and returned 240 distinct poses. The 12 s edit
  includes 2 s before the switch and a 2 s hold. It omits the time spent planning.

### Additional switch controls

For each model and each applied layout, measure the candidate seat and kit using Studio with the
same explicit baseline. Use v76 to replan Studio, Posture and Interpretation on each result. Apply
the actual [hand check](../../src/automatic-fit.ts) to the reference and staged hit lists. Check
score identity and finite poses at all 6,900 hit instants. This exercises the decision in isolation.
The playback checks above cover the full transaction.

There were 25 complete static results out of 30. Across 90 candidates with 9,840 hits, 15 lost every
hand assignment and triggered the guard. The remaining 75 were eligible for a switch. Of these, 1
had at least one unassigned hit. No hand-loss rejection came from a complete static fit. On Far,
Twist retained 47 of 53 Posture hits. A partial loss passes the guard and is still a playback
limitation.

| Body | Complete setups / 5 | Keep shared | Allow fit | Allowed with unassigned hits |
| --- | ---: | ---: | ---: | ---: |
| Preferred | 5 | 0 | 15 | 0 |
| Godette | 0 | 15 | 0 | 0 |
| Twist | 5 | 0 | 15 | 1 |
| AvatarSample B | 5 | 0 | 15 | 0 |
| Seed-san | 5 | 0 | 15 | 0 |
| AvatarSample C | 5 | 0 | 15 | 0 |

## Reproducing the checks

Use the matching source and dependencies for each engine. Keep the generated `drum_engine.js` and
`drum_engine_bg.wasm` together in each ES module directory. See
[local development](../../README.md#local-development). Use the current adapter for both. Keep
measurements under `.local/`.

Save two accepted kits from Studio, the second after one edit. Place the saves and a matrix file in
the same private directory. The comparison takes the measured kit and reference profile from each
save and replans each study. It does not restore private assets or reuse a saved plan.

```json
{
  "studies": ["posture", "interpretation", "studio", "transparent-girl"],
  "setups": [
    { "id": "start", "project": "start.drumvrm.json" },
    { "id": "raised", "project": "raised.drumvrm.json" }
  ],
  "models": ["twist", "seed-san"],
  "wristSensitivity": true,
  "probes": { "interpretation": [1.5, 1.5666666666666667, 1.575, 1.6] }
}
```

```sh
node --test scripts/lib/*.test.mjs
node scripts/layout-transfer-review.mjs .local/before .local/after .local/check/matrix.json > .local/check/result.json
```

- For another local study use an object with an `id`, a relative `midi` path and the complete import
  `selection`. Paths in the matrix resolve from its own directory. Keep the report private.
- Omit `models`, `wristSensitivity` and `probes` for the engine comparison alone. The first setup
  supplies controls for subsequent setups with the same profile. Compare counts of entered, exited
  and retained transfers alongside the paired speeds. A hand reassignment breaks the pair.
- The optional model pass needs a shared Studio save, procedural pieces and locally available
  catalog models with matching provenance. It imports a geometry-only copy in memory, applies the
  current shared adapter and cymbal response, measures wrist speeds and tests actual stick triangles
  at the requested seconds. It assumes no custom motion edits. It does not include the full browser
  sweep, fitted evaluation, skin analysis or video production.
- With `wristSensitivity` set to true, each mapped transfer includes a `sensitivity` object. Compare
  `peakMps` over `intervals` with `finePeakMps` over four times as many intervals (`fineIntervals`).
  Each entry in `frames` reports `fps`, `offsetSeconds` on the song clock and `maxFrameStepMm`. The
  offsets advance in 1/120 s steps through one frame at 30, 60 and 120 fps. This optional check
  needs a model list. Its output is omitted by default.
- A changed arrangement, invalid hardware, mismatched reference profile during shared playback or
  divergent prepared pose fails the run. Remaining planner diagnostics are reported separately.

### Independent checks and video review

- 29 script tests, type checking, 1,056 web tests and document checks passed. The web build used the
  v76 binary and emitted the bundle size warning. Two tests timed out at 5 s during concurrent
  rendering. Both passed in a 53-test subset. One timed out again on the first full retry. After the
  heaviest jobs ended, the full suite passed with the same time limit and one worker. The local CLI
  agreed with the browser on 36 peak speeds for Transparent Girl 1 on Start to within 0.0001 m/s.
  The stick probe at 1.575 s also reproduced on all six bodies, both versions.
- The optional wrist check at 51fc333 reproduced the primary values. We checked all seven grids on
  ten model transfers across both engines, including the two model cases on Mounted at 235.760174 s
  in A. All 70 steps agreed with the frame sweep to within 0.00001 mm. The six overlapping fine
  peaks agreed to within 0.00001 m/s.
- Six private comparison films, 24 chapters, 1920 × 1080 at 30 fps. All 6,975 frames decoded. Checks
  covered timestamps, 96 sampled reference images and 9,374 time matches with independently
  collected coordinates. The 18 s real-time edit used an existing recording. All 20 channel windows
  matched with zero sample lag and correlations above 0.997. Most slow sequences use engine poses at
  120 or 480 Hz. The 12.5 s wrist close-up instead uses the 93 samples above with pauses. All four
  views matched recorded wrist positions and a reordered evaluation.
- Offline playback checks covered 11 viewport widths, all chapters, frame steps, loops, 840 curve
  and grid combinations, filters and CSV links. The six bodies and all six songs appear in at least
  one comparison. These selected views illustrate both directions of change. They do not measure
  viewer preference.

## Next decision

Keep the three floor tom to open hi-hat transfers in A and the fitted wrist step as regressions.
Test continuity around the hit and through the release on the displayed body. Compare peak speeds at
multiple densities and frame steps at multiple offsets. Check the reproducible Interpretation
crossing on both stick meshes. Preserve the score, assigned contacts, bone lengths and seek
invariance. Reject unreachable pedal and crossed-arm fits before accepting a layout. Retain the
previous playable setup on failure and explain which constraint blocked the proposal. Do not tune
thresholds to one song or a model identifier.
