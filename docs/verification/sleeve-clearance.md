# Sleeve clearance and stick crossings on v73

Local sixth-pass review on 2026-12-27 for [#71](https://github.com/postmelee/drum-vrm/issues/71).
The [fifth pass](shoulder-phrasing.md) left the right stick inside the
opposite sleeve during a few transfers. See the [shared rig contract](../../specs/architecture/sleeve-clearance.md)
for the new stroke guides and the two steps that clear the jacket.

* Baseline checkout `9a3b311fbb7561b5115779fb7e00f4d6998bdde4`,
  fifth-pass code `a7a665350d2f1688429ccc92d778dc234beee3e4`.
* Sixth-pass implementation `89ff67b8687216038a9381bb871c88a0f9e73053`,
  final wrist adjustment `95a662a71be1bc8eafe561b2c472fd1fb78225a2`.
* Both use planner `phrase-beam-8-beat-horizon-24-posture-v73`,
  transfer format 11 and the same WASM binary, SHA-256
  `c406a4225a83b513770956c323fa2ebaad272419dea0d5541d7987883132be01`.
  The code changes affect shared posing in TypeScript. They leave the
  Rust engine and saved profile format unchanged.
* Apple silicon, macOS 26.5.2, Node 24.15.0, FFmpeg 8.1. Use the same
  local Transparent Girl 1 MIDI and stereo WAV. Check the single
  preferred Jungle Pocket entry, model hash, displayed selection,
  shared adapter, loaded revision and v73 plan before capture. Use the
  Studio kit and lighting, gestures, natural grips and the same seat
  (0.79 m high, 0.14 m forward). Keep private files outside Git.

## What changed on screen

Watch the yellow left sleeve at the first slow shot. In the fifth
pass the right stick emerges through it above the hat. In the sixth,
the snare hand waits lower as the other stick goes by, then rises to
the tom. The second change is subtler. Look down at the inside of the
forearm and the edge of the jacket. The elbow opens while the torso
continues the same movement. During the crash return, follow the
descending arm as the other stick approaches in front of it.

| Highlight | Normal / quarter speed start (s) | Pause (s) | Score time at pause (s) |
| --- | ---: | ---: | ---: |
| Hat to tom | 0 / 3 | 5.50 | 56.2667 |
| Left forearm and jacket | 8 / 11 | 13.50 | 27.5208 |
| Right forearm across the body | 16 / 19 | 21.50 | 90.8583 |
| Fill into the chord | 24 / 27 | 29.50 | 97.7333 |
| Crossed arms | 32 / 35 | 37.50 | 167.6667 |

Times in the rest of this report are score seconds unless specified.
Add 0.5 s for the full videos. In the dedicated stick review, pause
at 6.00, 18.00 and 22.00 s for the crossings at 56.2667, 98.1042
and 132.4792 s. The number in each video changes with the frame. The
player's side panel gives the minimum for that chapter's plot window.

## Surface measurements

Use 48,928 samples at 240 Hz from −0.5 s through the review tail,
plus all exact planned contacts. This gives 49,989 distinct instants.
On both revisions apply the shared pose and gesture to the actual
humanoid. Select triangles drawn by the external review camera
(layers 0 and 10), excluding first-person copies. Map each influence
to its closest registered humanoid ancestor. At each of the three
vertices require total valid weight in [0.9, 1.1] and normalized group
weight of at least 65%. Use these groups on Jungle Pocket.

| Group | Selected triangles |
| --- | ---: |
| Hips, spine, chest and upper chest | 6,198 |
| Lower arms, left / right | 504 / 503 |
| Upper arms, left / right | 202 / 202 |
| Complete arms including hands and fingers, each | 1,288 |

The prior report counted both camera copies. Here the same filter
applies on both sides of the comparison. Verify deformed vertices
against Three.js `getVertexPosition` within 10 nm at the first pose
and every 37th vertex every 301st pose. Use bounding volume trees
for triangle distances, including edge-to-face intersections. For a
shaft, use the full segment from butt to tip and subtract a conservative
6 mm radius. A centreline intersection counts within that radius.
A zero surface gap does not give penetration depth. Count each time
once per row. Closely spaced samples can describe one brief movement.

| Preferred rig, full grid | Fifth | Sixth |
| --- | ---: | ---: |
| Left forearm touches torso | 248 | 0 |
| Right forearm touches torso | 209 | 0 |
| Either forearm touches torso | 457 | 0 |
| Right shaft centreline intersects left arm | 99 | 0 |
| Right shaft within 6 mm of left arm, including the 99 | 113 | 0 |
| Left shaft within 6 mm of right arm | 0 | 0 |
| Minimum distance between complete arm surfaces (mm) | 15.86 | 52.80 |
| Minimum right shaft margin after radius (mm) | −6.00 | 21.97 |
| Minimum left shaft margin after radius (mm) | 3.29 | 18.30 |

Separate forearm windows at gaps over 55 ms. The 457 contacts span
32 windows. The new minimum is 5.37 mm on the left at 106.1375 s and
10.51 mm on the right at 167.6542 s. On the previous 60 Hz sweep plus
exact hand hits (13,272 times), the same test reproduces 68 left and
50 right contacts on the fifth pass and finds zero on either side on
the sixth.

The 113 shaft contacts form eight windows near 40.18, 56.27, 72.15,
97.31, 98.10, 132.48, 167.67 and 178.20 s. Check another 12,901
high-density samples in selected risk windows. The right shaft
centreline hit 910 times before and zero after. Check a further
11,881 forearm samples near close approaches on the candidate.
The minima stayed at 5.37 and 10.51 mm. These supplementary sets
can repeat full-grid times. Do not add their counts to the main grid.

### Where the upper sleeve still meets the jacket

For each upper-arm triangle intersection, project its contact onto
the shoulder-to-elbow line. Use 0 at the shoulder and 1 at the elbow.
Take the furthest station per instant across both sides. This locates
the intersection along the limb. It does not estimate how far the
cloth would have to move.

| Location of the furthest intersection | Fifth | Sixth |
| --- | ---: | ---: |
| Anywhere, including the connected shoulder seam | 47,290 | 47,444 |
| Beyond halfway | 28,379 | 21,669 |
| Beyond 55% | 22,873 | 864 |
| Beyond 60% | 9,852 | 0 |
| Furthest station reached | 77.11% | 59.10% |

The total with any intersection rose slightly. Most of the remaining
overlap sits nearer the shoulder. This test cannot separate intentional
construction at the armpit from a clothing defect. It excludes hair,
mixed-weight edges and other unselected geometry. It cannot certify
continuous clearance or supply a human naturalness rating.

## Timing, reach and continuity

* The prepared plans match field for field, including 1,720 hits
  (1,307 assigned to hands), 2,135 contacts and the 193.025623 s
  duration before review preroll and tail. All 77 native pose floats
  matched at every grid time. Keep the v73 diagnostics for seven
  equipment-path samples up to 25 mm, 26 posture samples and six
  body-path hit samples up to 2.7 mm.
* On the preferred profile, check every mounted Studio contact in
  both directions. There were no missing or order-dependent results.
  Both maxima were 0.000543 mm. The largest difference between the two
  measured positions was 0.000103 mm. At 60 fps, both raw shoulder
  origins, head, chest, hips and feet matched at all 12,232 frames.
* Re-evaluate three VRMs and six FBXs at every grid time, then in
  reverse. Compare all 449,901 shared poses to their own forward
  results. All reproduced exactly. All nine measured planning profiles
  matched their baseline JSON. At every assigned hand hit, the striking
  wrist, grip rotation and tip matched the fifth pass exactly. At all
  times the shoulder origins, torso, pelvis and legs matched. Maximum
  arm segment length error was below 0.18 µm.
* Repeat 1,726 non-beater contact measurements with wrist angles
  per rig in both orders. All reproduced. The largest error in the
  15,534 checks against planned kit and hi-hat motion was below
  0.00067 mm. Texture loading was stubbed for these Node checks.
  Studio used the actual materials.
* Maximum wrist bend on the preferred rig fell from 55.80° to 55.18°.
  The nine-profile maximum stayed at 59.81°. On the 120 Hz subset of
  the uniform grid, count each wrist and elbow separately when the
  norm of its position second difference exceeds 20 mm. The preferred
  count fell from 172 to 150 and the nine-profile sum from 1,609 to
  1,466. The largest preferred second difference stayed at 55.85 mm.
* Repeat the [two turns and 40 nine-hit controls](shoulder-phrasing.md#isolating-the-turn-and-the-stroke).
  Both turn records matched the prior run. All 360 tips reached their
  targets. The steady left snare at 250 ms and velocity 75 retained its
  equipment warning.
* Across 462 steady same-hat strokes sampled at 1 ms, the tip path,
  rise and final 5 ms inward velocity matched per interval. Median
  rise was 85.35 mm and median velocity 2.179 m/s. The median pitch
  range stayed at 23.95°, with individual changes up to 0.96°.
  Making room costs some arm travel. Median wrist path grew from
  78.32 to 78.59 mm and elbow path from 27.20 to 29.32 mm.

## Controls and remaining risks

For the eight additional rigs take every fifth entry of the sorted
union, all exact contacts and all entries from 665 ms before to 260 ms
after each of 20 crossing cues. Use the eleven chord times from the
[fifth pass](shoulder-phrasing.md#sleeves-hands-and-tools) and the
nine hat times at 40.222828, 56.268300, 61.572172, 66.881567,
72.164200, 97.250336, 167.774296, 173.020200 and 178.279919 s.
This gives 14,397 samples per rig. These figures are sensitive to the
window selection. The preferred rig above has a denser song sweep.

| Surface check, sum across eight other rigs | Fifth | Sixth |
| --- | ---: | ---: |
| Either forearm and torso | 1,109 | 22 |
| Two arms including hands | 4,486 | 1,740 |
| Right shaft within 6 mm of left arm | 759 | 103 |
| Left shaft within 6 mm of right arm | 2,709 | 1,632 |

* No new forearm-to-torso samples on these rigs. Three profiles retained
  7, 2 and 13. All remaining opposite-stick or arm-pair contacts in
  this sweep were on one FBX with approximately 242 mm of forearm skin
  past each wrist. Jungle Pocket has about 16 mm on each side. Simply
  opening that FBX's elbows increased arm-pair contacts to 5,549 and
  left-shaft contacts to 3,256. Lowering the crossing elbow and holding
  back the opposite stick reduced both. Even after the reduction, 18
  left-shaft contacts occur at previously clear instants. Revisit 19.39,
  66.75–66.77, 102.55 and 172.89–172.97 s on this garment.
* In a separate stress check, override only the adapter's extension
  inputs. Keep the original planning measurements and kit. Take all 1,340
  samples from 340 ms before to 260 ms after the nine hats on each of
  nine bodies. Use 0, .45 through 1 in .05 steps, .725 and 1.4 times
  forearm length. With the first implementation, applying a very long
  cuff to other proportions exposed a left-arm clearance deficit of
  up to 3.02 mm. Shortening the guided wrist
  advance by up to .02 wrist-to-tip lengths removed new or deeper
  equipment negatives at all 180,900 poses. The maximum wrist angle
  was 56.78°. This varies numeric inputs without constructing new skin.
* Run the repository's Rust `assess_hand` on the shared per-hand
  solutions without target exemptions. Check the physical tool and
  body against the kit independently on all 449,901 measured poses.
  Neither had a new or deeper negative compared to the baseline at
  1 µm tolerance. Check both full shafts, including butts. No new or
  deeper negative in that comparison either.
* The conservative arm-pair indicator had 18 deeper negatives.
  The cross indicator using the wrist-to-tip line had 174 new or
  deeper negatives, including five newly negative. Worst change
  was under 0.174 mm. Recheck all 192 instances with deformed arm
  surfaces and full shafts. The smallest measured arm-pair clearance
  was 40.85 mm and the smallest margin beyond the opposite 6 mm
  shaft was 5.81 mm. Retain both sets of findings. These indicators
  and the visible surfaces answer different questions.

## Playback and verification

Use the matched views in the private player. The short comparisons use
the same camera and score time on both sides. The full comparison and
the individual recordings keep their respective matched camera edits.
Use the supplied audio at +1.375 s in score time, or +1.875 s in the
full videos. Slow shots slow the sound and pitch together.

| File | Resolution | Frames at 60 fps | Duration (s) |
| --- | --- | ---: | ---: |
| Five highlights at full and quarter speed | 2560 × 1440 | 2,400 | 40 |
| Six arm views at quarter speed | 2560 × 1440 | 1,800 | 30 |
| Eight stick crossings at one eighth speed | 2560 × 1440 | 1,920 | 32 |
| Full comparison | 2560 × 1440 | 12,232 | 203.867 |
| Each of the two solo files | 1920 × 1080 | 12,232 | 203.867 |

* Reuse the prior solo and baseline angles. Record new detail shots
  on both revisions. Validate the baseline and candidate rig in the
  actual Studio scene. The later long-cuff work leaves the preferred
  recording unchanged. All 49,989 final shared poses matched those
  used for its surface checks. Recheck all 3,720 measurements per side
  in the two detailed videos against the camera-filtered geometry.
  The same results drive the player plots within rounding.
* Decode all six H.264 videos with 48 kHz stereo AAC. For each side
  of every paired frame, compare the picture region against the
  corresponding source after reducing luma to 64 × 64 and removing
  the outer pixel. Worst frame mean absolute difference was under
  0.356 on a 0–255 scale. No adjacent source frame was closer on the
  tested transitions. Both solo video streams matched their sources.
* Compare decoded sound to the supplied audio at 8 kHz using 96
  windows across the six files. All best lags were zero. Minimum
  correlation was 0.95011. This verifies the edit against the chosen
  offset, without independently establishing transcription accuracy.
* Exercise the offline player at the delivery location in Chromium.
  Check all six files, 61 chapter selections, frame steps, synchronized
  switching, loop, scrub, speed, sound, fullscreen and widths from
  320 to 1,536 px. No playback or page errors observed.
* Passed `npm run typecheck`, `npm test -- --maxWorkers=3` (731 tests
  in 86 files), `npm run build:web`, `npm run docs:check` and
  `git diff --check`. The web build reported chunk size and plugin
  timing warnings. The model loaders also reported unsupported VRM 0
  look-at curves and some FBX vertices with more than four weights.

This is a local comparison. The 5/8 take, Tunnel and Andromeda remain
unavailable for the broader score matrix. Keep the private traces,
models, recordings and source media out of version control.
