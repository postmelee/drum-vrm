# Stick articulation and measured cymbal motion

Reviewed 2026-12-15. This research note separates playing instruction, design proposals and observations. See the [technical specifications](../../specs/README.md) for implemented behavior.

## What touches what

The numbered lessons below come from Mark Wessels' *Zildjian Drum Set Method*. Page numbers refer to printed lesson pages. Pad manuals describe particular electronic instruments, so their trigger requirements have narrower scope than the playing examples.

| Stroke | Instruction | Proposed contact check |
| --- | --- | --- |
| Snare and tom heads | [Dave Gerhart, Yamaha](https://hub.yamaha.com/music-educators/instruments/perc/snare-drum-basics-pedagogy/) teaches tip strokes near the snare center with rebound. [Lesson 14, p. 35](https://ae.zildjian.com/wp-content/uploads/Zildjian_Drum_Method_Lesson_14.pdf#page=8) emphasizes relaxed reach around the kit. | For a regular stroke, aim the bead at the local head plane and clear the near hoop. Applying that default to tilted toms is a design choice. |
| Rimshot | [Roland TD-20 manual, p. 26](https://cdn.roland.com/assets/media/pdf/TD-20_OM.pdf#page=26) describes concurrent head and rim contact and a shallower variation. | Solve bead on head and shaft on hoop together. Check both at the original onset. |
| Cross-stick | [Lesson 10, p. 27](https://ae.zildjian.com/wp-content/uploads/Zildjian_Drum_Method_Lesson_10.pdf#page=8) places the tip on the head with 3–4 inches of butt overhang and describes a lighter verse. [Roland TD-07, p. 3](https://static.roland.com/assets/media/pdf/TD-07_Manual_eng03_W.pdf#page=3) illustrates a hand resting across the head. | Pivot around the supported bead, choose the rim location before moving the grip and keep the fingers clear of the head. The reference taper limits the achievable chord. The lesson's overhang is a reference, not a universal measurement. |
| Hi-hat | [Lesson 7, p. 20](https://ae.zildjian.com/wp-content/uploads/Zildjian_Drum_Method_Lesson_7.pdf#page=7) pairs tip with top and shoulder with edge. [Lesson 16, p. 38](https://ae.zildjian.com/wp-content/uploads/Zildjian_Drum_Method_Lesson_16.pdf#page=7) allows either on open hats. [Roland TD-17 manual, p. 7](https://static.roland.com/assets/media/pdf/TD-17_eng01_W.pdf#page=7) shows a descending stroke on the upper plate's edge. | Treat pedal opening and strike zone independently. Let the taper behind the tip meet the near upper lip with the tip extending over the plate. Avoid a horizontal stab into the gap. |
| Ride | [Yamaha DTX instruction, p. 9](https://data.yamaha.com/files/download/other_assets/5/1540895/DTX_DrumScore_Instruction_EN_2021_B.pdf#page=9) illustrates tip playing. [Lesson 13, p. 32](https://ae.zildjian.com/wp-content/uploads/Zildjian_Drum_Method_Lesson_13.pdf#page=7) gives both tip and shoulder options for the bell. | Start with tip on bow. For an explicit shoulder stroke on the bell, approach its sloping side and check clearance over the bow. |
| Crash | [Lesson 11, p. 29](https://ae.zildjian.com/wp-content/uploads/Zildjian_Drum_Method_Lesson_11.pdf#page=8) demonstrates a glancing shoulder stroke at the edge. | Carry a tangential component through the strike and release promptly. Allow a sweep in either direction according to the next reach. |

## How to evaluate angle and timing

* Separate stick inclination from approach direction. Given unit grip-to-tip axis `d` and outward unit surface normal `n`, signed inclination from the local tangent plane is `asin(dot(d, n))`. Gerhart's V angle is between the two sticks. These sources establish no universal impact pitch in degrees.
* At the intended contact, check inward relative normal velocity just before a strike and separation on rebound. Include the motion of the plate at that point. For repeat hits, evaluate the previous response before applying the next impulse, also when seeking directly to that time.
* Test the taper's physical radius against the moving edge. Bound the permitted contact region, then check the rest of the stick against the plate, bell, rim and other stick. Distances along the [stick profile](../../shared/stick-profile.json) and fallback choices for underspecified MIDI are engineering parameters. Preserve explicit zones through changes of velocity and pedal state.

## One recorded cymbal performance

Alexander Refsum Jensenius, Rolf Inge Godøy, Arve Voldsund and Bjørn Arne Løken, University of Oslo fourMs Lab, [*Cymbal percussion: multimodal motion capture, audio and video*, v2.1](https://zenodo.org/records/21710617), recorded 2011-04-12, published 2026-07-30, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The authors describe a single percussionist and infer stroke names from filenames. We calculated the summaries below from the unmodified optical export. Only `QTM_tsv.zip` was downloaded privately. No source data, audio, video, weights or derived clips are bundled.

* The archive matched the published MD5 `65f8a95a0ae4bf797ade6a0eb8313631`. All ZIP member CRC checks passed. Local SHA-256 was `21c9d4a378b175c265bc26753e0e037e2f26768dcd9fcda952c6966f96ab1ec4`.
* In `tsv_labelled/staccato_f0002.tsv`, all 2,340 samples of the three markers below have nonzero coordinate triples. Use the Z component of each named XYZ triple, without smoothing. Time in seconds is the zero-based sample index divided by the header frequency of 200 Hz. The windows were selected by inspecting this take.

| Right-side marker | Local Z minimum in samples 185–214 | Later Z maximum in samples 250–549 |
| --- | --- | --- |
| Elbow (`relb`) | 193 · 0.965 s | 339 · 1.695 s |
| Wrist (`rwri`) | 199 · 0.995 s | 404 · 2.020 s |
| Hand (`rhand`) | 199 · 0.995 s | 437 · 2.185 s |

In this gesture the elbow starts rising 30 ms before the hand reaches its low point. The following peaks are spread over 490 ms. This suggests checking whether the arm can keep moving through a wrist reversal and settle at different times across joints. The file has no named mallet or cymbal markers. A marker extremum cannot establish impact time or a fixed joint delay.

The other labelled take, `suspeso_reference0001.tsv`, has 31 named trajectories including both mallets and a cymbal. Its cymbal marker spans only 0.120 in exported Z units across 2,092 frames. A single marker cannot resolve plate orientation. The 71 unidentified exports need validated marker identities and synchronized onset evidence before estimating damping or contact angles. Neither take establishes a hi-hat response curve.
