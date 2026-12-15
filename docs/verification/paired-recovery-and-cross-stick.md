# Paired arm recovery and mixed cross-stick phrases in v43

Local verification on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and [draft #65](https://github.com/postmelee/drum-vrm/pull/65).
Compare [v42 at 18324d7](cross-stick-and-arm-transfers.md) and v43 on the
[same arrangement](../../public/demos/transparent-girl-1-provenance.json),
reference kit and shared player. The final WASM SHA-256 was
`5def4a4250ec4a15797045ec444f4f5aa0b7ce94d376c84eed7308ef390dda1c`.
All 1,720 hit records matched exactly, including hands, targets and times.

## Wrist and elbow

On the right snare stroke before the tom fill the incoming wrist correction
was large relative to the elbow motion. The [recovery solver](../../crates/drum-engine/src/physical_hand_recovery.rs)
can now revisit that fit even when the arm plane barely changes. On the
open hat, two individually acceptable curves reversed the elbow about
their shared impact. Refit both sides together and require both to improve.
Earlier single-phase experiments increased the next tom's wrist change or
introduced a large elbow change at 138.356 s. The paired version preserves
both of those neighbouring measurements. The decisions use no song times.

For each of the 1,307 hand attacks, take the norm of the difference between
the incoming and outgoing velocity vectors over 15 ticks on each side of
the nearest 3,840 Hz tick. Values in m/s come from browser-prepared motion.

| Song time | Right elbow v42 → v43 | Right wrist v42 → v43 |
| --- | ---: | ---: |
| 69.132 s | 0.717 → 0.329 | 1.121 → 0.901 |
| 69.298 s | 4.404 → 3.489 | 4.321 → 3.360 |
| 69.548 s | 2.630 → 2.630 | 1.627 → 1.627 |
| 149.131 s | 7.245 → 1.495 | 1.332 → 0.131 |
| 149.293 s | 0.704 → 1.189 | 0.307 → 0.316 |
| Both sides, song p95 | 2.868 → 2.763 | 2.351 → 2.219 |

The highest remaining changes are the left elbow at 62.898 s and the
right wrist at 10.166 s. The next open-hat stroke increased slightly.

## Shared arm and sleeve

The [shared adapter](../../src/rig-shared.ts) now keeps room for a low
crossing wrist as the tip rises. The [elbow swivel](../../src/rig-elbow.ts)
can still open the arm when the other hand is beyond the wrist and the
closest point remains the wrist. At 178.280 s, the preferred player's
sleeve estimate changed from 6.684 mm overlap to 4.058 mm clearance.
The deepest estimate across the other profiles at that hit dropped from
57.411 to 32.515 mm. In the 36 samples within 150 ms on either side at
120 Hz, the preferred sleeve still overlapped in 19 samples, down from 26.
Peak depth dropped from 75.62 to 53.54 mm just before the strike. These
volumes approximate clothing and cannot measure actual fabric contact.

| Impact estimates | v42 | v43 |
| --- | ---: | ---: |
| Preferred sleeves, 1,307 attacks | 32 | 1 |
| Preferred wrists | 0 | 0 |
| Sleeves, 11,763 attacks on nine bodies | 1,380 | 1,083 |
| Sleeves deeper than 50 mm | 3 | 0 |
| Wrists on nine bodies | 44 | 11 |

The preferred player's remaining impact estimate was 0.122 mm at 77.407 s.
The deepest on any profile was 34.845 mm at 185.951 s. Across 23,254
poses per model at 120 Hz, elbow and wrist second differences over 20 mm
fell from 482 to 457 and 800 to 723. Wrist angle steps over 15° dropped
from five to three. Maximum elbow speed rose from 7.711 to 7.717 m/s.
Reverse queries matched. Seven narrow crossing windows across nine bodies
gave 40,131 samples at 3,840 Hz and a minimum centreline gap of 13.053 mm.

## Supported grip and ordinary snare transitions

The arrangement contains no MIDI 37. [Independent phrases](../../tests/demo.test.ts)
exercise this articulation separately. The [technique reference](../research/stick-articulation-and-motion.md)
illustrates about 76–102 mm of overhang. The measured reference stick's
taper limits simultaneous bead and hoop contact to 235.974 mm from the
tip. With the new support sector the hoop contacts at 234.997 mm instead
of 196.645 mm. Overhang is still about 180 mm on the 415 mm stick.
Grip travel fell from 153.355 to 125.003 mm. The thumb remains opposed
while the index and remaining fingers open during the slide. In a close
view of the preferred left hand at 1.025 s, the lowest measured finger
joint moved from about 9 mm below the head plane to 11 mm above it.
The hand is an authored pose. The cuff can still overlap the rear shaft.

At 480 Hz between the first and last attacks, excluding 80 ms at either end,
the 525 ms 38–37–37–38 phrase's peak wrist speed fell from 2.416 to 1.518 m/s
and peak hand angular speed from 8.787 to 5.307 rad/s. At 450 ms the two
supported hits improved from zero to two. At 250 ms the ordinary pivot
retains the normal grip. No rear contact is claimed there.

The four-tap run and both supported mixed pairs passed 26,208 samples at
3,840 Hz with matching reverse queries after restore. All 72 shared strikes
across nine profiles retained support and rim contact within 1 µm. An extra
450 ms 38–37–38 phrase gained the supported stroke. The idle right arm had
three core overlaps up to 0.075 mm near 1.015 s in both versions. Its pose
matched across all 6,432 samples.

## Preparation and checks

With the preferred player and mix loaded on the same M4 Pro, two fresh
Chromium profiles took 47.587 and 45.760 s from selection to Play. The
worker returned at 43.630 and 41.921 s. Reuse took 0.159 and 0.151 s.
The prepared bytes matched. The earlier v42 measurement was 48.678 s.
These timings describe individual runs. In simultaneous Node 24.15.0
WASM comparisons on fixed v42 motion the solver changes reduced conservative
preparation from 57.052 to 54.384 s and open from 54.989 to 52.379 s.
Both prepared outputs remained byte-identical to their respective controls.

Across 744,100 browser samples, no tool-pair, physical tool/equipment or
upper-body core gap fell below −1 µm. Separate advisory checks still report
661 posture samples, 172 equipment samples and three body/stick impacts.
The 16 native combinations of four scores and four profiles passed the same
physical checks at 3,778,972 samples across 8,192 hits. All nine shared
profiles kept 153 central and four edge rimshots, 250 cymbal shoulder
contacts and 333 tip contacts. All 15,534 rendered contact markers passed,
with a maximum residual below 0.00070 mm. Playback reached the linked mix ending.

Rust passed 412 tests, formatting and Clippy. The web build and 440 tests
in 51 files passed. Inspected decoded 1,536 × 740 comparisons at quarter
speed, 30 fps, with 360 song frames and 276 mixed-phrase frames. All private
profiles, audio, videos and intermediate data remain local.
