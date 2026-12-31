# Band hand, strap and stick verification

Measured locally on 2026-12-30 UTC, starting at `5c86c55a3335` on
`codex/band-stage`. The [first study](band-stage.md) records the
earlier results, including two stick-pair warnings. This study covers the
revised [local stage](../../specs/architecture/band-stage.md) and its
shared drum path. The host used arm64 macOS 26.5.2, Node 24.15.0, Chrome
159, FFmpeg 8.1 and Rust 1.94.1. No private inputs, renders or models
were added to Git or sent to a service.

## Comparisons and timing

The preferred catalog entry matched the displayed shared-mode drummer,
Jungle Pocket. The string players were AvatarSample_B, AvatarSample_A
and VRM1_Constraint_Twist_Sample in score order. AvatarSample_C sang.
All versions used the same assets and recording. The comparison film
uses the earlier performance with the original grip and strap at left.
The right side uses the updated poses with matched recording time, subject
and camera setup. A camera attached to a fret or pick follows its movement.
The adjacent-finger test below uses a second, more recent baseline to
measure the combined effects of finger spacing and rolling a stop.

- Reimported the owner's GP twice, first with the supplied SMF and then
  with GP playback events. The 136-bar order, voice entries, string
  assignments and performed directions in the final project matched
  both imports. The score and SMF aligned on 6,744 note-ons by track,
  tick and pitch. There were 5,005 original string entries. This GP
  gives strings and frets. The planner inferred fingering and stroke
  choices. The [reference clips](../research/band-fingering.md#reading-movement-from-performance-clips)
  informed timing and pose choices. No captured motion was applied.
- Decoded the supplied MP3 at 16 kHz for analysis. Recomputing the
  [alignment](../research/band-alignment.md) reproduced every one of
  the 1,007 stored points. The primary detector found peaks near 931 of
  974 drum groups. The previous independent stereo check on this map
  measured 3.8 ms median absolute distance from performed instants to
  mixed attacks, with a 95th percentile of 29.5 ms. Multiple instruments
  may explain a peak. Audio mux timing is measured separately below.
- All four movies use the owner's recording for playback.
  No synthesis, replacement backing track or third-party music was used.

## Stroke timing and hands

| Part | Grip onsets | Down | Up | No new pick | Muted down |
| --- | ---: | ---: | ---: | ---: | ---: |
| Guitar 1 | 784 | 570 | 191 | 23 | 168 |
| Guitar 2 | 492 | 300 | 160 | 32 | 0 |
| Bass | 655 | 420 | 230 | 5 | 0 |

All 168 palm-muted attacks travel down. A dead note alone does not
require a palm mute. The first guitar's six attacks in performed bar 65
follow down, down, up, up, down, up. Those directions arise from the
[rhythmic grid](../research/band-strumming.md), including time to miss
the strings on silent passes. Consecutive even strokes and picked bass
runs have their own cases in the synthetic tests.

The contact replay evaluated the full picking hand at 60 Hz. An extra
pass at 2 ms intervals around each of the 1,871 strokes included the
return path. Across 2,391, 1,811 and 650 requested string crossings,
there were no missed courses, reversals, doubles, order violations,
unintended outside courses or repeat hits on recovery. Sixty-two inside
crossings on guitar 2 went over a deliberately damped course. The
median absolute difference between sweep centre and target was 0.53,
0.72 and 0.03 ms in part order. This measures the geometry of a
sweep, independently of synchronization to the recording.

All 336 intended palm contacts landed 4.14–5.76 mm from the bridge.
The measured skin overlapped the wire surface by 0.071–0.142 mm. For
48 nearby open strokes the heel missed all 128 requested strings.
The thumb and index kept their grip while the three free digits opened
toward the mute. For guitar 1, the median peak elbow speed in the moving
instrument frame was 0.094 m/s on single notes and 0.536 m/s on wide
chords. The [wrist and strumming observations](../research/band-fingering.md#reading-movement-from-performance-clips)
suggest the direction of this change. They do not specify its magnitude.

### Fretting contact

Using 207 calibrated grip contexts for 1,931 onsets, guitar 1 used
the lowest-cost fallback for one shape. The other two players did
not require one. Every assigned stop projected onto its contact at
the onset. There were 1,793, 1,474 and 485 such stops, respectively.
The largest distance from a projected pad to the 6 mm bearing segment
was 0.382 mm. The only added light touches were the 62 inferred mutes
on guitar 2. The score retained all written positions.

At the 15,456 output times we measured 61,111 loaded pad samples
and 87,890 speaking courses. No required projection was missing and
no unrelated finger crossed a speaking course. The largest absolute
gap on a loaded stop was 0.382 mm. A pad arriving on an open wire
could overlap it by 0.754 mm. Arm reach and pick pinch error both
stayed below 0.001 mm. The extra time allowed for releasing and
seating fingers changes the number of loaded samples. The release
count includes intentional unloading on the way to the next grip.

| Part | Loaded samples | Released samples | Speaking courses | Largest gap in mm |
| --- | ---: | ---: | ---: | ---: |
| Guitar 1 | 30,220 | 2,435 | 44,159 | 0.229 |
| Guitar 2 | 24,201 | 2,187 | 33,195 | 0.382 |
| Bass | 6,690 | 842 | 10,536 | 0.067 |

An independent reader clipped overlapping triangle edges and segment
ends at the string's lateral coordinate. An earlier nine-point estimate
missed four narrow onset contacts and reported two lost repeats on the
same intermediate motion. Continuous segment clipping resolved those
six measurement errors. With the final reader, all 1,324 tests of new
finger placements after an earlier grip were seated at the onset, and
1,823 repeated stops kept contact throughout the sampled intervals.

In a separate check we followed each unchanged first bearing point on
the same course, digit and fret through contiguous ordinary grips.
The 1,883 checks include the 1,823 repeats above. During 22 chord
changes, 28 stops had unloaded briefly in the intermediate motion.
Staggering neighbouring fingers within a fret had moved a shared
pad by more than the solver's 1 mm positional tolerance.

We tested keeping that pad on the string as the hand rolls. The first
trial added 277 loaded samples but introduced one large intersection
of the ring and little fingers on guitar 2. We compared 13 variants of
lateral travel and joint direction near 118.71 s and seven other
transitions. Allowing the little finger up to 3 mm of extra travel
protected the existing stops while it came down alongside the ring
finger. In the final motion none of the 1,883 first bearing points
lost contact on the 60 Hz grid. A further 90 samples at 480 Hz around
each of the 22 transitions gave no contact findings. Peak adjacent
counts were four, eight and five on this denser grid.

### Finger shape

The baseline for this comparison predates the change to the little
finger's bending direction. Each hand contributed 15,456
poses, including rests. Each pose has three adjacent pairs. The
[mesh check](../../src/band/finger-audit.ts) excludes triangles near
the shared knuckle. It counts intersecting triangle pairs for a single
interface at a time. More than eight triggered closer visual review
here. This count depends on tessellation and has no general anatomical
meaning.

| Part | Peak before → after | Interfaces over eight before → after | Nonzero after |
| --- | ---: | ---: | ---: |
| Guitar 1 | 27 → 4 | 12 → 0 | 984 |
| Guitar 2 | 69 → 8 | 35 → 0 | 1,249 |
| Bass | 5 → 5 | 0 → 0 | 1,231 |

Some small surface intersections remain, particularly while curling
adjacent fingers. Across the 60 Hz grid, the largest measured palm
and thumb overlaps with the neck were 0.736 and 0.921 mm. Separate
vertex probes into a tapered neck and a rounded fret crown found
finger overlaps up to 0.789 and 0.642 mm. Skin compression and
continuous garment contact are outside this test.

## Standing posture and the two strap buttons

We used [performance and ergonomics references](../research/band-fingering.md#balancing-strap-length-and-neck-pitch)
to decide which movements to measure. The literature does not give a
single ideal length for these performers. We compared seven combinations
of body height and neck angle and checked four closely spaced settings
for sleeve clearance. The same 933 instants per player covered low and
high positions, strums, palm mutes and rests. A test adding 50 mm of
nominal drop to the first trial with a rotated grip brought guitar 1
to 99.8% of reach and its median right wrist angle to 19.4°. Guitar 1
and 2 needed nine and fourteen fallback shapes. Increasing only the
pitch by 0.08 radians produced two small negative sleeve margins on
guitar 1. We reduced the nominal drop by 18 mm from the first trial and
raised the neck by 0.045 radians.

The table compares the initial performance with all revisions in
place. Height is the bridge origin above the floor in centimetres.
Angles are in degrees. Upper arm inclination is measured from the
downward vertical. Elbow flexion is zero when straight. Wrist bend
is the unsigned 3D angle between the forearm and the segment from
the wrist to the middle knuckle. It combines several axes. All are
pose proxies for comparing the same rig. These are medians.

| Part | Height | Right upper arm | Right elbow | Left wrist | Right wrist |
| --- | ---: | ---: | ---: | ---: | ---: |
| Guitar 1 | 75.57 → 71.00 | 66.5 → 53.1 | 78.5 → 74.3 | 42.14 → 33.05 | 25.9 → 12.7 |
| Guitar 2 | 76.02 → 71.98 | 59.7 → 54.2 | 77.6 → 74.1 | 47.39 → 36.46 | 22.4 → 12.1 |
| Bass | 80.18 → 75.38 | 60.2 → 47.8 | 85.7 → 76.5 | 42.64 → 27.71 | 20.6 → 16.9 |

With an intermediate drop and the previous pick orientation, median
right wrist angles were 24.6°, 26.7° and 28.1°. Turning the grip
about the pick point during open strokes and returning the heel to
the bridge for mutes helped keep the wrist straighter. The final
right arm reached at most 90.8%, 84.8% and 83.6% of its length.
Both guitars improved at the 95th percentile on both wrists. The
bass right wrist's 95th percentile rose from 27.41° to 27.52° and
its peak from 35.23° to 37.03°.

The [strap fit](../../src/band/strap.ts) follows a measured shoulder
surface and both instrument buttons. At 1,800 evenly spaced instants
per player, we probed 51 rows along the shoulder at five points across
the strap. The minimum distance from the webbing reference surface to
a sampled shoulder or sleeve was 0.82, 3.04 and 1.63 mm. The soft
lining occupies this space and can sink into clothing. At 60 Hz the
largest single-frame change in strap length was 2.02, 1.11 and
4.00 mm. The length can change slightly with the pose. No cloth
solver is involved.

## Drum paths and determinism

The [engine](../../specs/architecture/engine-contract.md) changed the
prepared path planner from v73 to v74. The preparation search handles
free swing intervals and preserves contact. The
[shared rig](../../specs/architecture/sleeve-clearance.md) then fits
clearance to its own arms. The original kit, source IDs, limb choices,
targets and microsecond hit times survived all 1,609 events. The two
earlier planner samples with negative stick-pair clearance no longer
trigger a warning. An alternative kit screen that added posture and
hardware diagnostics was rejected.

| Earlier problem | Check on revised motion |
| --- | --- |
| Pair overlap at 51.800 s on the 60 Hz recording clock | No negative sample at 60 or 120 Hz. Minimum margin 3.312 and 0.248 mm, respectively. |
| Hardware proximity at 147.850 and 217.983 s | Zero negative samples on both grids. The smaller sampled hardware margin was only 0.004 mm. |
| Right stick near the opposite forearm | The shaft, taper and 105 mm butt against the finite arm axis cleared by at least 7.021 mm on both grids. |
| Changed arms after retargeting | The shared fit used 23 turns and left zero unresolved paths. A shoulder turn near 20.24 s keeps the tip pinned. |

A 3,840 Hz scan on the MIDI clock found no negative pair or equipment
margin. Additional focused 15,360 Hz probes found eight tiny negative
equipment margins, no deeper than 0.0034 mm, all on intended strike
surfaces within 102 microseconds of those hits. There were no negative
stick-pair or opposite-arm margins in that scan. A torso capsule reported
seven negative samples at 60 Hz and 15 at 120 Hz. The conservative
pose tests also recorded two elbow-depth excursions of 0.0051 mm and
one wrist limit excursion of 0.0087° at 120 Hz. These samples also
occurred in the earlier motion.
A separate test used actual skinned triangles in the shared pose.
At 120 Hz the opposite-arm gaps were at least 28.32 and 26.83 mm.
The smallest recorded torso and head gaps in that review were 8.90 and
5.05 mm. Neither test certifies continuous separation of every garment,
hair strand or object between frames.

The final WASM and the private high-frequency probe used separate
builds. The serialized prepared motion matched exactly. Evaluating
30,912 samples in reverse order at 120 Hz reproduced every one of the
77 float components of each reference pose. We also compared the displayed
shared-mode poses and calibration byte for byte with the previous shared
fit. The stage
revisited eight unsorted recording instants in reverse order. The largest
difference in the camera, hand joints, picks, shoulder straps and
electrical cable vertices was zero. All 64 shot starts were preserved.

## Review films and the offline player

The local delivery uses the owner's complete 257.5935 second recording,
including the ending silence. The two full movies each have 15,456
frames (257.600 s at 60 fps). The edit has 64 shots. The second movie
keeps both guitars and bass beside their synchronized TAB. The paired
comparison has 15 sections and 3,328 frames. The nine-section highlight
reel has 1,951 frames. All four use 1920 × 1080 H.264 video and 44.1 kHz
stereo AAC.

We checked packet times against the output frame number and decoded the
video and audio tracks from start to finish with FFmpeg error checking.
The largest difference from the frame clock was below one microsecond.
A cross-correlation check searched ±300 ms around corresponding
points in the supplied recording. The analysis rate was 16 kHz for
the long movies and 44.1 kHz for the short edits. All 64 windows in
each full movie, the 15 comparison windows and the nine highlight
windows returned a zero-sample peak offset. The smallest normalized
match in these windows exceeded 0.996.

A second check decoded each stereo channel at 44.1 kHz. In each
channel, 256 one-second windows passed an RMS floor of 0.001 relative
to full scale. All peaked at zero lag within a ±50 ms search range.
The last two windows fell below that floor. The complete decoded
soundtracks from the two long movies matched byte for byte, including
384 samples per channel of trailing AAC padding.
This tests the exported soundtrack. It does not measure the hand's
alignment with each attack in the original performance.

We inspected output frames from all four movies, including the ending
and the high-fret change. On the private offline viewing page, moving
between the two long movies retained recording time and playback speed.
We tested section loops, single frames, direct chapter links, the
return from a short edit, credits and the link to the corresponding
studio pose. Switching from the comparison to the long TAB view at
118.7167 s preserved the original position to within a microsecond in
the player time readout. The separate posture comparison used 45 matched images
across three parts and five conditions. We checked 72 comparisons,
both languages and the keyboard-controlled divider. No network request
was needed.
These pages and private recordings were only built on this machine.

## Engineering checks

- Rust formatting, release Clippy with warnings denied and all 557
  workspace tests passed. Rebuilt WASM, then checked the same binary
  against the prepared motion and every final capture. The final module
  SHA-256 was `40d2f54d4b533760273d66957cb1e971d92166f6eda7b04f7dcc2beb3ff9a050`.
- Vitest passed 1,164 tests in 129 files with two workers and the
  default timeout. It also passed with three workers and a 30 s timeout.
  Two earlier, more heavily loaded runs of the intermediate version
  timed out at 5 s while a single test read the Rust message templates.
  That test passed in isolation. No test timeout in the project changed.
- The production web build passed type checking. We checked all 114
  output files for private content and machine paths. The 59 unchanged public
  files matched their tracked Git blobs. All five shared model matches
  had existing public provenance. No private take entered that build.
- `node --check scripts/band-render.mjs`, `npm run docs:check` and
  Git whitespace checks passed. These checks do not establish release
  approval, asset rights for a new distribution or deployment.

## How to repeat the checks

Use a fresh private take and the same rig order. Follow the
[local commands](../../README.md#band-studio-on-your-computer). Keep
prepared motion and the WASM revision together.

1. Prepare from GP and the supplied recording with and without the
   matching SMF. Compare the entire project parts, bars and vocal frames.
   Keep original contacts when checking timing.
2. Run `band:studio` and `band:audit -- take --frames`. Check projection
   coverage, crossings, missed and muted courses, palm and thumb overlap,
   adjacent finger histograms, arm reach and pinch. Review the actual
   surfaces at the recorded worst times. Use the same model for a
   before-and-after comparison.
3. Use `band:render` with separate names for the edit and the
   `--view boards` study. Decode the files, compare packet times with
   the output clock, inspect frames around the first and last contact
   and sample audio against the original mix. A successful encoder exit
   alone does not check offset or missed frames.
