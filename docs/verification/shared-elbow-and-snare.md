# Shared elbow posture, wrist recovery and snare contact

Local checks on 2026-12-15 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65). Compare
[v38](moving-cymbal-contact.md) at `578519b` with planner v39 using the same
[recorded arrangement](../../public/demos/transparent-girl-1-provenance.json),
shared calibration, preferred VRM, eight other shared profiles and local mix.
The shot times below use the song clock.

## How high is the kit?

[Yamaha's snare lesson](https://hub.yamaha.com/music-educators/instruments/perc/snare-drum-basics-pedagogy/)
leaves space beside the body at the elbows. The [Percussive Arts Society
lesson](https://pas.org/wp-content/uploads/2024/04/ECV0803-035.pdf#page=1)
begins with hanging arms. These are useful starting positions. Neither
defines a universal angle for seated playing across a full kit.

Both rigs place the pelvis at 790 mm. Shoulder height and total arm length
are 1,295 and 570 mm on the reference, 1,101 and 393 mm on the preferred
model. The snare is at 825 mm and the hat at 955 mm. The high tom at
1,105 mm is already near shoulder level on the shorter rig. The crashes
are at 1,170 and 1,300 mm. Carrying the same targets across bodies while
favouring wrist alignment leaves much less room to lower this model's elbows.

Replay the v38 routes at 120 Hz, translating the seated body vertically
while leaving the pedal sockets and every tip target in place. Measure
upper-arm elevation relative to straight down, both arms over 23,254 poses.
The reference median is 24.2°. On the preferred model it is 73.5° at
−40 mm, 67.2° at the current seat, 63.6° at +20 mm, 60.2° at +40 mm and
52.9° at +80 mm. At +40 mm, preferred arm/torso proxy overlaps at impact
rise from 529 to 743. One other profile misses the pedal by more than
1 mm on all 413 foot strikes, with a 21.91 mm maximum. The check isolates
seat height with fixed routes. A joint refit would be a separate experiment.

Keep the layout and seat. [Shared elbow settling](../../specs/architecture/performance-expression.md#shared-elbow-posture)
acts only within the available bend and clearance. An early version
introduced 801 elbow second differences above 20 mm across the nine
profiles. Wider transitions brought this below the v38 count.

## Shared poses and clothing

At 168.184132 s two sticks alternate close together on the snare. The
ordinary crossing correction lost authority with the tips this close.
Use a score-timed turn around the tip for low alternating hits. At this
strike, signed preferred arm/torso clearance changes from −52.63 to
+14.90 mm. All nine estimates exceed +3.3 mm. At 170.650 s the preferred
left elbow is 41.6 mm lower. The shoulder and wrist stay fixed during
the final elbow swivel.

Compare measured sleeve radii against a torso with an elliptical horizontal
section, excluding the ordinary attachment at the shoulder. The estimates
below refer to the striking arm at each hand onset. A single hit can have
several kinds of overlap.

| Negative clearance | v38 | v39 |
| --- | ---: | ---: |
| Preferred snare, 521 strikes | 185 | 61 |
| Preferred all, 1,307 strikes | 529 | 405 |
| Nine profiles, 4,689 snare strikes | 1,397 | 303 |
| Nine profiles, 11,763 hand strikes | 4,925 | 3,832 |
| Of those, deeper than 50 mm | 670 | 398 |
| Wrist against torso, nine profiles | 2,411 | 1,274 |

At 120 Hz, preferred upper-arm elevation median and p95 move from
67.2° and 87.6° to 64.2° and 84.3°. Samples above horizontal fall from
1,460 to 915 of 46,508. Median wrist bend rises from 21.1° to 23.4°.
Across all nine profiles, upper arms above horizontal fall from 10,702
to 7,525. Position second differences over 20 mm fall from 735 to 705 at
the elbow and 981 to 958 at the wrist. Peak elbow speed falls from 8.19
to 7.93 m/s. Opposing hand/forearm proxy overlaps fall from 307 to 302,
while hand/hand proxy overlaps rise from 5,324 to 5,339. The preferred
model still has −48.51 mm arm clearance at 92.988 s and −44.44 mm wrist
clearance at 56.600 s. These are estimates of clothing and body envelopes.
Inspect the rendered pose separately.

## Wrist and stick timing

At 1,307 hand strikes use the nearest 3,840 Hz reference pose and the
poses 15 ticks before and after it. Compare the two one-sided velocities
as vectors. This measures abrupt velocity change over about 7.8 ms.

| Change in m/s | v38 median | v39 median | v38 p95 | v39 p95 | v38 max | v39 max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Wrist | 0.821 | 0.578 | 2.778 | 2.613 | 7.135 | 5.928 |
| Elbow | 0.725 | 0.722 | 3.544 | 3.514 | 15.035 | 15.014 |

The largest reversal remains the left hand at 191.803554 s. The
[bounded pivot](../../specs/architecture/performance-expression.md#stroke-articulation)
can absorb the component across the lever. An abrupt change along the
lever needs a different trajectory.

## Snare articulation

The procedural acoustic hoop has its own measured support. At 53.114660,
86.762294, 110.378757 and 164.659770 s the browser inspector reports
simultaneous head and taper contact on all four edge rimshots. Reconstruct
the tool from the shared wrist, grip and shaft at those exact times and
minimize its gap to the torus independently. All 36 checks pass 1 µm on
both surfaces. Hoop gaps are 0.413–0.546 µm, with tip error under 0.052 µm.
This check uses the analytic stick and hoop. Polygon edges and clothing
are outside its scope. The 153 [central rimshots](snare-rimshot-feasibility.md)
retain their head target. None registers a second contact.

The song has no cross-stick hits. Use separate format-0 MIDI at 480 PPQ
and 120 BPM, channel 10, velocity 94, 480 ticks before each note and
24 ticks to note-off. Test notes [37], [37, 37, 37, 37] and
[38, 37, 42, 37, 38, 37, 42]. On the same reference profile, compare
tip and wrist positions 6 ms before and after each 37 with their impact
positions. The repeated and mixed phrases keep the tip stationary on
seven of eight total probes while the wrist moves. The isolated note
keeps its original stroke. No butt contact is reported. Sustained support
across several notes and a butt-side rim strike still require a distinct
grip and a second contact target.

## Reproducibility and limits

Fresh Chromium on Apple M4 Pro took 46.429 s from selection to Play with
the model and mix loaded. The worker returned at 42.251 s and a repeated
selection took 0.158 s. The run met the 60 s target. Timing varies by host.
Final WASM SHA-256 was
`3385a039b50cca20bfa8f3d498128eb7f427d86a06c1d397a2a32f42aecbe904`.

All 1,720 hit records match v38. Replaying four scores on four native
profiles gave 8,192 hits and 3,778,972 samples at 3,840 Hz. None of these
scores uses the separate side-stick refinement. The browser reference
covered another 744,100 samples. Neither run reported stick pair, physical
tool/equipment or ordinary upper-core clearance below −1 µm. The broader
warnings remain at 166 equipment path samples, 614 posture samples and
four body/stick hit times. These checks precede shared attachment.

All nine shared profiles reproduce their primary poses in reverse.
With 65% visual response all 15,534 raw-bone contact markers pass 1 mm,
maximum 0.00074 mm. The 249 shoulder and 334 tip cymbal strikes per model
approach and release the moving surface with the expected sign.

Locally reviewed the preferred model in a 12 s quarter-speed comparison
and a 1,920 × 1,080 full render of 6,116 frames at 30 fps. Both decode
through the last frame. With the mix delayed 90,000 samples at 48 kHz,
all ten correlation probes from 8 to 201 s peak at zero extra samples
within a ±2 sample search. The last cross-stick refinement produced the
same prepared song and identical 3,840 Hz pose bytes as the video run.
The model, mix, video and measurement files remain private.
