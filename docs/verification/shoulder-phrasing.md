# Shoulder preparation and torso motion on v73

Local fifth-pass comparison on 2026-12-27 for [#71](https://github.com/postmelee/drum-vrm/issues/71).
The [drummer study](../research/whole-body-strokes.md) motivated the
[shoulder and torso changes](../../specs/architecture/shoulder-phrasing.md).
The [v72 review](cymbal-strokes.md) covers the preceding cymbal work.

* Baseline checkout `db161f885947986fbe0d37bb5be1b682bdc83cba`, v72 code
  `834ccd9912be9e3e1a1363c2b72c5e0decd92878`.
* Candidate `a7a665350d2f1688429ccc92d778dc234beee3e4`, planner
  `phrase-beam-8-beat-horizon-24-posture-v73`. Rebuild WASM and replan.
  The transfer format is still 11.
* Apple silicon, macOS 26.5.2, Rust 1.94.1 and Node 24.15.0. WASM SHA-256
  `690237be5eec17bbf47803dff23a3acf6a953942c09bcb6ac6e5b1e3d8bba65e`
  and `c406a4225a83b513770956c323fa2ebaad272419dea0d5541d7987883132be01`.
* Use the same Transparent Girl 1 source, native plan profile, Studio kit,
  natural grips and seat settings (0.79 m high, 0.14 m forward). Verify the
  single preferred Jungle Pocket entry, Studio selection, shared adapter,
  gestures, planner and actual baseline or candidate adapter before capture.
  The visible performer and the native planning profile use different
  measurements. All captures, assets and raw traces stay private.

## What to look for

The right crash had a visible last-moment reach and a sudden release.
In the new side view the chest moves first, the right clavicle continues
the reach and the arm stays up through the rebound. A steady hi-hat run
shows much less change. Watch the chest at the snare accent or compare
the shoulder traces. In the tom transfer the torso follows the travel
across the kit. The crossing view shows the elbow clearing the jacket
before the hands come together.

Use the following cue points in the paired highlights. All other
measurements below use score seconds. The full videos include 0.5 s
before score zero.

| Scene | Normal / quarter speed starts (s) | Slow shot pause (s) | Score time (s) |
| --- | ---: | ---: | ---: |
| Right crash | 0.00 / 4.00 | 6.65 | 41.704030 |
| Hat and snare | 11.00 / 14.60 | 16.15 | 27.087706 |
| Tom to hat | 20.70 / 24.30 | 26.70 | 164.659770 |
| Two crashes | 30.10 / 34.40 | 37.45 | 191.803554 |

Measure both raw upper-arm origins after applying the actual Studio
pose, and the raw chest, hips and feet, on 12,232 frames at 60 fps.
The midpoint is the mean of the two shoulder positions. Travel range
is maximum minus minimum on the stated world axis. A frame step is
the Euclidean distance between adjacent positions.

| Displayed motion, mm | v72 | v73 |
| --- | ---: | ---: |
| Largest right shoulder step over the song | 28.376 | 7.334 |
| Right shoulder step ending at 41.750 s | 28.376 | 0.882 |
| Largest left shoulder step | 5.833 | 5.968 |
| Right shoulder RMS second difference | 0.627 | 0.327 |
| Left shoulder RMS second difference | 0.236 | 0.270 |
| Midpoint depth range, 26.70–28.20 s | 2.504 | 10.768 |
| Chest depth range, 26.70–28.20 s | 0.000 | 5.044 |
| Midpoint depth range, 41.30–42.20 s | 24.813 | 65.142 |
| Midpoint lateral range, 164.10–165.00 s | 11.653 | 30.733 |
| Midpoint depth range, 191.15–192.50 s | 27.996 | 37.631 |

The worst right step moved from 41.750 to 41.4667 s. Six steps over
10 mm became zero. Median right shoulder travel grew from 0.122 to
0.624 mm per frame. The performer moves more during ordinary playing.
Peak left steps and left second differences increased slightly. Hips and
both feet matched at every frame. These observations describe timing,
travel and visible continuity. We did not run a blind rating study
or compare against matched human motion capture.

## Does the chest actually lead?

Use the three distant right crashes. For each hit at t, take the first
60 fps sample at or after t − 0.460 s and the last at or before t.
For a position p, let d be its net displacement in that interval. Find
the first frame where the dot product of (p − start) with d reaches
half the squared length of d. Repeat with the right upper-arm origin
minus chest position, in world axes, to separate movement of the
shoulder relative to the chest. Subtract the chest frame from that
relative shoulder frame. A positive result means the chest crossed
its own halfway point earlier.

| Score time (s) | Chest displacement (mm), v72 → v73 | Relative displacement (mm), v72 → v73 | Chest lead (frames), v72 → v73 |
| ---: | ---: | ---: | ---: |
| 41.704030 | 4.92 → 29.56 | 5.43 → 64.03 | 0 → 3 |
| 74.985156 | 3.53 → 28.91 | 3.79 → 63.92 | 1 → 2 |
| 153.185039 | 7.05 → 29.35 | 7.16 → 61.25 | 0 → 4 |

The three v73 leads span 33–67 ms. This compares the timing of two
motions in the rendered skeleton. The relative vector also includes
chest rotation. It does not isolate an anatomical joint or date the
first movement of the stick.

## Timing, restoration and contacts

Compare the two Studio plans field by field. Only the planner version
changed. All 1,720 hits, including source times, velocities and assignments,
all 2,135 contact events, the kit, pedal motion and three diagnostics matched.
The planned duration is 193.025623 s before review preroll and tail.

1. Evaluate 48,928 uniform samples starting at −0.5 s at 240 Hz. Include
   every exact contact time for a sorted union of 49,989 instants. Within
   each WASM version compare ordered poses with shuffled fresh, shuffled
   restored and reverse restored poses. Zero byte differences. A fresh
   preparation matched the matching Studio snapshot byte for byte.
   The new engine rejected the older prepared buffer.
2. Across versions 13,417 native poses changed. Only root and elbow
   positions and torso rotation changed. Wrists, tool rotations, tips
   and lower body stayed bit-identical. On the uniform grid the RMS of
   the second yaw difference times 240² fell from 241.52 to 164.70 °/s².
   Maximum yaw difference was 0.349°. Largest absolute length error
   stayed below 0.11 µm.
3. Check all eight native distance indicators at the union of times.
   No new or deeper negative at 1 µm tolerance. Cross, combined equipment
   and wrist-to-tip stick indicators retained 50, 15 and 89 negatives.
   Arm, torso, upper-body core, tool-to-equipment and complete tool pair
   had zero. The separate hoop indicator stayed at 157. Plan warnings
   remain for 7 equipment-path samples (up to 25 mm), 26 posture samples
   and 6 body-path hit samples (up to 2.7 mm).
4. At each planned time apply the actual Studio scene and read its mounted
   impact measurements, including moving instruments. Repeat in reverse.
   There were no missing or order-dependent results among 895 stick tips,
   413 soles, 409 beaters, 261 stick shoulders, 151 beads and 6 shafts.
   At 41.704030, 74.985156 and 153.185039 s the right crash errors were
   43.48, 45.36 and 38.60 mm on v72. All 2,135 v73 errors were below
   0.001 mm (maximum 0.000543 mm). A separate static reference for
   `hit:820:edge` at 92.988039 s gave about 3.55 mm in both versions.
   Its mounted measurement was within 0.001 mm. Distinguish this from
   the [earlier static comparison](cymbal-strokes.md).
5. Repeat attachment with three VRMs and six FBXs. Compare the 1,726
   non-beater markers per profile against the planned kit and hi-hat
   motion. Of 15,534 checks, errors above 1 mm fell from 24 to zero.
   Maximum error changed from 64.34 to 0.00068 mm. Per profile, recheck
   all 1,726 markers with wrist angles in reverse and 1,724 reverse poses.
   Each reproduced its own forward result. Texture loading was stubbed in
   these Node geometry checks. The browser renders used the actual materials.

At 240 Hz the nine-profile wrist count above 60° fell from 82 to zero.
The maximum fell from 67.21° to 59.81°, and from 60.77° to 55.80° on
Jungle Pocket. At 120 Hz through the score plus 0.25 s, the same count
went from 42 to zero, including 2 to zero on the preferred rig. The
number of elbow and wrist position second differences above 20 mm
went from 1,775 to 1,609 (183 to 172 on the preferred rig).

Single Node runs took 58.85 / 58.79 s for WASM preparation and
6.72 / 7.01 s for restore, excluding parsing and worker scheduling.
The separately built native v73 probe reproduced all 49,989 poses on
reverse evaluation from its own restored buffer. Direct browser-buffer
import into the native executable failed physical arm validation on
both revisions. Keep the producing runtime for replay. The validation
was left in place. Preparation timings vary with load.

## Isolating the turn and the stroke

Repeat the [v70 turn](whole-body-v70.md#torso-turn) and its reverse. Use
format 0, 500 PPQ and default tempo, channel 10, first hit at 500 ms
and note lengths of 10 ms. Use automatic hands and velocity 95 every
250 ms. The forward order is four closed hats, snare, three descending
toms and four rides. Both versions reached all 12 tips per run with
no plan diagnostics. Project the torso forward onto XZ and differentiate
yaw with a centered ±1 ms difference. Take mean absolute rates on the
five 12 Hz knots from 1.500 to 1.8333 s and the four intervening midpoints.

| Direction and profile | v72 knots (°/s) | v72 midpoints | v73 knots | v73 midpoints |
| --- | ---: | ---: | ---: | ---: |
| Forward native | 0.368 | 15.467 | 10.318 | 10.313 |
| Forward shared | 0.221 | 9.739 | 23.852 | 24.295 |
| Reverse native | 0.221 | 7.733 | 4.303 | 5.407 |
| Reverse shared | 0.061 | 1.942 | 10.246 | 9.028 |

The forward native turn used to almost stop at each knot. It now carries
speed through them. Shared motion adds a larger turn. Changes of direction
and rejected spans can still reach zero speed.

Use the same timing base for 40 nine-hit controls. Fix the left or
right hand on the snare, or the right hand on closed hat, ride or high
tom. For each, use intervals of 125 and 250 ms. Use steady velocities
35, 75 and 110, then velocity 35 with notes four and eight at 115.
All 360 shared tip positions matched their native targets at the hits.
The left snare at 250 ms and velocity 75 retained the same equipment
warning. Repeat evaluation at the hits and offsets −46 and +33 ms in
reverse order after restoring. Both versions reproduced the poses.
Sample the midpoint between shared arm roots every 5 ms through each
gap. At 250 ms the median depth range per interval grew from 0.290
to 0.443 mm on steady notes and from 0.691 to 5.067 mm in the accented
patterns. The accent contrast is larger than the steady-note change.

Repeat the [v72 interval measurements](cymbal-strokes.md) on the same
462 hat returns at 1 ms resolution, including exact endpoints. Native
tip rise, final 5 ms inward speed, pitch range and tip and wrist path
lengths matched for every interval. On the shared rig the largest
changes in rise and inward speed were 0.24 mm and 0.003 m/s. The
following are independent medians across intervals.

| Shared hat return | v72 | v73 |
| --- | ---: | ---: |
| Tip rise (mm) | 85.352 | 85.352 |
| Final 5 ms inward speed (m/s) | 2.179 | 2.179 |
| Shaft pitch range (°) | 24.05 | 23.95 |
| Wrist path (mm) | 76.98 | 78.32 |
| Elbow path (mm) | 22.15 | 27.20 |

The larger elbow path is a cost of including the trunk in the gesture.
Check the [v71 head strokes](stroke-dynamics.md) and the conservative
routes from v72 before extending the new motion to more strokes.

## Sleeves, hands and tools

Use the shared adapter and gesture with the animated raw skeleton.
For each drawn skinned triangle, assign each influence to the nearest
registered humanoid ancestor. Require total valid weight in [0.9, 1.1]
and at least 65% normalized weight in the same group at **each** of
the three vertices. Combine hips, spine, chest and upper chest for
the trunk. Take each lower arm as a separate group. On the preferred
rig this selected 12,396 torso and 1,008 / 1,006 forearm triangles.
Check the deformed positions against Three.js `getVertexPosition`
within 10 nm at the first pose and every 37th vertex every 301st pose.
Use bounding volume trees and triangle distances including edge to face
intersections. Count an instant once when either side reaches zero.
This test omits mixed-weight seams, hair and other unselected surfaces.
Zero does not measure penetration depth.

| Forearm against torso | Instants per rig | v72 | v73 |
| --- | ---: | ---: | ---: |
| Song at 60 Hz plus exact hand hits, preferred | 13,272 | 146 | 118 |
| Fourteen focal windows, preferred | 434 | 34 | 0 |
| Same windows, sum over nine rigs | 434 | 241 | 2 |
| Eleven paired approaches, preferred | 1,012 | 45 | 0 |
| Same approaches, sum over nine rigs | 1,012 | 365 | 5 |

The song sweep cleared 41 instants and introduced 13, including 66.7667,
90.5667 and 167.8833 s. Left and right counts went from 88 and 60 to
68 and 50. The focal tests favor passages this change targets. Their
results cannot be extrapolated to the entire song.

* For the focal windows, sample ±15 ticks at 120 Hz around 27.087706,
  41.704030, 59.100, 64.508, 70.041980, 74.985156, 86.918364, 98.096,
  110.730, 132.496, 153.185039, 164.659770, 181.450 and 191.803554 s.
* For the paired approaches, take 21.249874, 59.417474, 64.721346,
  70.041980, 98.233943, 103.479847, 132.586901, 143.130995,
  170.889051, 176.134955 and 181.549113 s. Round to the nearest
  240 Hz tick and add −132 + 2j ticks for j from 0 to 91. The new
  minimum gaps are 2.02 mm on the left and 9.28 mm on the right
  on Jungle Pocket.

In the private crossing video, pause at 11.7 s for the second approach.
The accompanying graph uses right forearm to trunk distance on the
60 Hz grid only. Use half-open score windows. The minima were zero
in v72. In order, they reached 20.09 mm over [97.85, 98.45),
14.39 mm over [132.05, 132.80), 21.39 mm over [175.65, 176.30)
and 11.44 mm over [181.10, 181.70). Check the opposing hand and the
stick separately.

1. Use the same eleven paired hit times and all 240 Hz ticks from
   −530 to +200 ms around each, 1,930 instants per rig. Include hand
   and finger bones. Test the left forearm and hand together against
   the right hand and separately against the right forearm. Use the
   three VRMs where the hand triangles can be selected consistently.
   The preferred left group to right hand minimum went from 1.39 to
   15.86 mm. Across these rigs, two instances of hand contact on
   v72 cleared on v73, with no new ones.
2. Check each full stick against the opposite hand and forearm groups
   with a 6 mm radius. On Jungle Pocket the right stick still has 16
   negative samples, including 13 with an actual axis intersection in
   each version. In v73 these overlaps occur around 98.092–98.121
   and 132.463–132.492 s. The other two rigs had 15 and 19 negative
   samples before, 13 and 19 after. More shoulder displacement alone
   risks disturbing the wrist path. Review the pass of the entire
   moving stick across the opposite sleeve and hand.
3. For **stick against stick**, repeat the [v72 taper check](cymbal-strokes.md)
   at all 49,989 times on Jungle Pocket. No negative bounds. The v73
   minimum after 10 s is 2.384 mm at 92.854167 s. At 0.1 ms steps over
   ±30 ms around 98.096, 132.496 and 191.571 s, minimum bounds changed
   from 10.44, 8.47 and 2.00 mm to 9.93, 8.39 and 2.00 mm. The samples
   do not establish continuous clearance.

## Private playback and checks

Use Studio lighting, the same framing for each pair and the existing
private stereo WAV at +1.375 s in score time (+1.875 s in the full
videos). Each quarter-speed shot advances the performance at 240 Hz
and presents at 60 fps. Slow the sound by the same factor, including
the pitch. Use the two original-speed solo files for music playback.

| Review | Resolution | Frames | Duration (s) |
| --- | --- | ---: | ---: |
| Four highlights at normal and quarter speed | 2560 × 1440 | 2,454 | 40.900 |
| Shoulder traces at quarter speed | 2560 × 1440 | 1,524 | 25.400 |
| Paired approaches at normal and quarter speed | 2560 × 1440 | 1,608 | 26.800 |
| Full comparison, 38 matched shots | 2560 × 1440 | 12,232 | 203.867 |
| Each solo, same 48 automatic shots | 1920 × 1080 | 12,232 | 203.867 |

* The trace overlay projects the actual shoulder origins with half a
  second of history. Cyan marks the left, coral the right. At 2.80 s
  the right step compares positions 1/60 s apart in score time. The
  remaining panels show the midpoint's position. Screen perspective
  affects marker travel. The graphs use world distances.
* Check Studio's model and planner before recording. Check capture
  frame counts, zero failed frames, zero WebGL errors, matched cameras,
  complete decodes, sampled images, chapter counts, 60 fps H.264 and
  48 kHz stereo AAC. Reuse the verified v72 solo. Correlate decoded
  audio against the local source at 8 kHz at 16 windows in each new
  video except eight in the traces. All 72 estimated lags were zero
  with minimum correlation 0.98789. This measures the edit relative
  to the source offset. It does not validate the original transcription.
* In Chromium, open the local comparison page at the final destination.
  Exercise all six files, 24 cues, frame steps, matched switching,
  the two remaining sleeve passes, scrubbing, repeat, speed, sound and
  fullscreen. Check narrow and desktop layouts from 320 to 1,536 px.
  No playback or page errors in this run.
* Passed `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`,
  locked workspace tests in debug and release (529 each),
  `npm run build:wasm`, `npm run typecheck`, `npm test -- --maxWorkers=4`
  (717 tests in 85 files), `npm run build:web`, `npm run docs:check`
  and `git diff --check`. The web build reported chunk size and plugin
  timing warnings.

This is a local review. The 5/8 take, Tunnel and Andromeda remain
unavailable for the wider matrix in [#71](https://github.com/postmelee/drum-vrm/issues/71).
Keep source assets, captured video, audio and private geometry outside Git.
