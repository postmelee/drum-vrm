# Stick shoulder, rebound and cymbal response

Local measurements on 2026-12-15 against `e8fa4b7` for
[#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65).
Use planner v37 with the [recorded arrangement](../../public/demos/transparent-girl-1-provenance.json).
See [v36](independent-hand-travel.md) for the preceding baseline and
[playing references](../research/stick-articulation-and-motion.md) for the
teaching and motion-capture evidence. Local captures, numeric trajectories,
the source WAV and the private model catalog remain outside Git.

## Browser reference

On the Apple M4 Pro, a fresh Chromium profile with the preferred shared VRM
and linked WAV took 49.607 s from demo selection to Play enabled. The planning
worker returned at 45.233 s. Repeating the selection took 0.151 s.
This measures one local run with the character and audio already loaded.
The WASM SHA-256 was
`ff627e074e8fac0545e5a7005e7c0f854f79f303ca074119779b943afd87d4e3`.

All 1,720 hit records matched v36, including source times, piece, limb and
routing anchor. The new primary contact events selected 208 open hat,
28 closed hat, 10 left crash and two right crash shoulder strikes. The
remaining 1,059 hand hits used tips. There is no ride in this arrangement.
The right hand still takes the left crash at 23.520, 26.115 and 28.709 s.
An explicit bow or bell keeps its tip. The engine infers the accents because the MIDI lacks a recorded stick-part choice.

Compare the actual section of the stick four milliseconds before and after
each impact, taking the nearest 3,840 Hz sample and dividing displacement
by the actual elapsed time. Project onto the event's impact normal.
Positive approach means motion toward the point, positive release means
motion away. These are kinematic marker speeds in the fixed impact frame.
They do not measure force, plate velocity or relative collision speed.

| Median speed in m/s | v36 approach | v37 approach | v36 release | v37 release |
| --- | ---: | ---: | ---: | ---: |
| Open hat, 443 hits | 0.103 | 1.332 | 0.131 | 0.813 |
| Closed hat, 58 hits | 0.141 | 0.939 | 0.139 | 0.557 |
| Snare, 521 hits | 0.330 | 0.346 | 0.247 | 0.259 |
| Left crash, 50 hits | 1.148 | 1.298 | 1.198 | 1.215 |

All 248 shoulder contacts approached and released in the expected direction.
The reference shaft rose 6.78–11.16° above the instrument plane at these
contacts. The measured range is specific to this kit. Among 23,254 poses
at 120 Hz, the largest consecutive head pitch change fell from 5.49° to
0.60°. Changes above 3° fell from 994 to zero. Evaluating every pose in
reverse produced identical floats.

## Clearance and shared attachment

Replan the four existing scores for the native, Sample B, Seed-san and
twist profiles. At 3,840 Hz, 3,778,972 samples across 8,192 hits had zero
stick pair, physical tool/equipment or ordinary upper-body core failures
below −1 µm. The browser reference separately passed 744,100 samples.
Early trials allowed lip support during ordinary planning or changed the
fast roll at 97.448 s. Restrict the support proof to intended shoulder
strokes and keep the routed close roll. Additional near-impact samples
rejected an unsafe crash release at 191.804 s. Float32 rounding at an
exactly tangent crash on the twist posture score motivated the tiny
outward rounding reserve.

On nine shared bodies, swinging about the bead before compensating for
a shorter lever lost eight impact markers at 1 mm tolerance. At the far
crash around 106.922 s, one body missed the planned marker by 7.39 mm.
The final adapter swings about the supported section and anticipates the
same-side reach from its lip. It uses the original calibrated lengths.
All 15,534 non-beater markers passed, including count-in pairs and sole
markers. Maximum error was 0.00069 mm. The shared attachment replayed
identically in reverse, including 7,417 selected raw pose samples checked
in forward playback and a reverse subset. The lowest axial bead clearance
above a shoulder-struck radial profile was 3.01 mm across the shared
profiles, 4.73 mm on the preferred model. This tests the bead against the
authored profile at impact, without certifying every triangle of the taper.

Remaining limits matter when comparing captures.

* The browser still flags 166 arm/equipment samples, 604 posture samples
  (down from 653) and four body-proxy impact warnings. These include
  margins and anatomy checks outside the three dense clearance tests.
* Among nine bodies, wrist samples above 60° fell from 38 to 37. Maximum
  wrist deviation stayed 68.80°. There were two elbow samples above
  8 m/s in each run. Peak elbow speed rose from 8.15 to 8.21 m/s.
* The conservative sleeve/torso estimate worsened. At hand impacts,
  negative gaps rose from 598 to 677 on the preferred body and from
  5,134 to 5,601 across all 11,763 hand impacts. Gaps below −50 mm
  stayed at 47 on the preferred body but rose from 601 to 705 across
  the set. Worst depth remained 97.09 mm at 168.184 s. Review the
  cross-body hat lane with actual clothing before increasing the bias.
* Cymbal motion retains damped energy between hits. It meets the planned
  surface at impact. A solver following a displaced plate, a simultaneous
  rim and head constraint and a planted cross-stick remain open.

## Output and checks

The preferred catalog entry and displayed shared rig were checked before
capture. Both comparison halves use the same camera, score clock and VRM.
Inspect the open hat at 37.466 s, closed hat at 126.559 s and crash at
20.926 s in the decoded 360-frame half-speed comparison.

The full private capture contains 6,116 H.264 frames at 1,920 × 1,080,
30 fps and stereo 48 kHz AAC through 203.866 s. The mix starts after
90,000 samples (0.5 s pre-roll plus 1.375 s offset). Exclude source chapter
metadata. Decode the full file, inspect nine views through the ending and
compare ten downmixed 370 ms windows between 8 and 201 s of the WAV.
Peak correlation exceeded 0.995 at zero additional samples in every
±2-sample comparison.

Release Rust tests passed 391 cases. Vitest passed 413 cases in 48 files.
Rust formatting, Clippy, WASM, TypeScript, the web build and syntax checks
for both offline review scripts passed. The web build still warns about
large chunks. This is local evidence and does not establish a deployment.
