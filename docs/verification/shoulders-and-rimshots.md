# Coordinated shoulders, seat fit and snare support in v40

Local verification on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65). Compare
[v39](shared-elbow-and-snare.md) at `165c4a7` to v40 with the same
[arrangement](../../public/demos/transparent-girl-1-provenance.json),
kit, local mix and nine shared profiles, starting with the preferred VRM.
Times below follow the song clock. The final WASM SHA-256 was
`1a15d0d064d8a423b39d6c976479d10c2c4b8fdd8553fd67c50e9bec1f2ba9ab`.

## Crossing and seating

Keep the reference seat, kit and all 1,720 hit records unchanged. Adjust
the displayed pelvis once from the measured arm and torso deficits and
both legs' remaining reach. The preferred pelvis rose 9.7 mm from 790 mm
and moved back 22 mm from 250.26 mm forward. The shortest profile had no
available adjustment. The [clavicle and torso](../../specs/architecture/performance-expression.md#shared-shoulder-motion)
can now lead the hand. The elevated elbow had multiple causes. A shorter
torso, forward seating compensation and the demand for a crossed reach
all contributed. Lowering the whole kit was unnecessary in this trial.

Estimate the sleeve gap against an elliptical torso using the displayed
torso rotation as its frame, independent of the two moving shoulders.
Exclude the ordinary outward attachment at the shoulder. Count inward
overlap at hand impacts. Negative gaps indicate potential intersections.
These estimates do not measure skin or simulated fabric. Changes below
include both the new placement and the changed motion.

| Measurement | v39 | v40 |
| --- | ---: | ---: |
| Preferred right arm at 92.988039 s, mm | −48.5 | +41.2 |
| Preferred arm at 168.184132 s, mm | +14.9 | +19.7 |
| Preferred overlaps / 1,307 hand hits | 405 | 142 |
| Preferred wrist overlaps | 70 | 47 |
| All sleeve overlaps / 11,763 hand hits | 3,832 | 2,297 |
| All overlaps deeper than 50 mm | 398 | 95 |
| All wrist overlaps | 1,274 | 426 |

Every profile had positive estimated clearance at both crossings. The
smallest gap at 92.988 s was about 3.4 mm. On the preferred profile,
check the remaining sleeve minimum at 151.563 s and wrist at 56.600 s.

At 120 Hz over 23,254 poses per body, preferred median upper arm elevation
from down fell from 64.2° to 62.6° and wrist bend from 23.43° to 22.17°.
Elbows above shoulder height fell from 915 to 772 of 46,508 arm samples
and from 7,525 to 6,791 across profiles. Wrist bends over 60° rose from
37 to 40 across profiles. Second differences above 20 mm fell from 705
to 581 for elbows and from 958 to 930 for wrists. Opposite hand/arm
overlaps fell from 302 to 220 and hand/hand overlaps from 5,339 to 4,832.

## Wrist recovery

Compare the norm of the change between incoming and outgoing velocity
vectors over 15 ticks per side at 3,840 Hz around the nearest reference
impact sample. Units are m/s. A fast rigid repair can now retry with
wrist flex under the same physical constraints. The last crash uses
the shoulder of the stick. The improvement is local to the combined
plan and does not imply a uniform reduction in acceleration.

| Joint | 191.803554 s | Median | p95 | Maximum | New peak time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Wrist | 5.928 → 0.547 | 0.578 → 0.594 | 2.613 → 2.609 | 5.928 → 5.674 | 102.824 s |
| Elbow | 15.014 → 0.770 | 0.722 → 0.903 | 3.514 → 3.479 | 15.014 → 9.207 | 146.861 s |

## Snare contact

The [earlier feasibility check](snare-rimshot-feasibility.md) identified
the taper as the obstruction when the mathematical endpoint had to touch
the head. Use the lowest point on the rounded bead section for accepted
central rimshots. Preserve the head target, stick length and impact time.
Check the shaft against the hoop independently. See the
[contact contract](../../specs/architecture/equipment-contact.md) and
[technique sources](../research/stick-articulation-and-motion.md).

The exact-time native inspector reported dual contact for 147 of 153
central rimshots and all four edge rimshots. Six retain head contact only
at 70.041980, 92.988039, 131.940890, 143.130995, 181.549113 and 191.496291 s.
At 92.988039 s the snare is in the left hand while the right crosses.
Reconstruct the stick from each displayed wrist and rotation and measure
against the head and torus at impact. All 1,323 central and 36 edge
dual contacts passed across nine profiles. Maximum head error was
0.0694 µm and hoop gaps ranged from 0.329 to 0.516 µm. These are analytic
contacts. The rendered mesh has a finite number of facets.

The arrangement has no MIDI 37. Use a separate 120 BPM, 480 PPQ fixture
with four velocity-94 hits at 0.500, 1.025, 1.550 and 2.075 s. Across
6,049 reference samples the maximum distance of the tip from the anchor
fell from 142.880 mm to 0.0000201 mm. The reconstructed shared tips stayed
within 0.000051 mm over 190 samples per profile at 120 Hz. The same-hand
sequence with notes 38, 37, 42, 37, 38, 37, 42 did not bridge a different
stroke. That mixed fixture retains an earlier 0.061 mm upper-core overlap
at 3.878125 s. A single isolated 37 kept the original stroke.

This implements sustained support only. The four pivots still leave about
0.86–2.88 mm to the closest part of the hoop. With the current point tip
planted, bringing the shaft down to the 4 mm hoop lip at or beyond the
310 mm grip puts its axis at most about 10 mm above the head there.
At 20 mm from the tip this allows just 0.65 mm of height for a 3.71 mm
radius section, still over the head. A separate grip and bead support
need independent checks for the hand and butt. No dual contact was
credited for these strokes.

## Integration checks and remaining limits

* Chromium on an Apple M4 Pro, preferred model and mix already loaded.
  First Plan to Play took 49.845 s (worker 45.217 s), versus 46.429 s in
  the baseline run. Reuse took 0.160 s. These are individual local runs.
* Sample the final reference at 3,840 Hz from −0.5 s, 744,100 samples.
  No tool-pair, physical tool/equipment or upper-core gap below −1 µm.
  The prepared plan and dense trace matched the earlier v40 run before
  adding inter-hit support and optimizing primary-event lookup. That run
  also checked four scores on four reference profiles, 8,192 hits and
  3,778,972 samples across the three gates. None contained MIDI 37.
* The broader equipment proxy warnings rose from 166 to 172 samples
  (25 mm maximum). Posture warnings rose from 614 to 661 samples
  (537 arm and 217 palm violations, with overlap). Body/stick warnings
  stayed at four. These advisory checks cover more than the three gates.
* Across 15,534 shared impact checks the largest marker residual was
  under 0.001 mm. Measured segment length error stayed below 0.00011 mm.
  Checked forward and reverse poses and raw bone placement. All 250
  shoulder and 333 tip cymbal hits per rig approached and released on
  the expected sides of the moving surface.
* Rebuilt WASM and web output. Rust passed 401 tests, formatting and
  Clippy. The web suite passed 431 tests in 51 files, including independently
  authored MIDI 37 and 40 phrases through the measured kit and WASM restore.
* Inspected decoded frames of a private quarter-speed comparison at
  92.988, 191.804 and 10.819 s and a full 1,920 × 1,080, 30 fps render
  (6,116 frames, 203.867 s including the ending). The local 48 kHz mix
  starts after 90,000 samples. Ten correlation probes from 8 to 201 s
  found no additional lag within a ±2 sample search. Private media and
  profiles remain outside version control.
