# Arm recovery, snare clearance and flams in v41

Local checks on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65). Compare
[v40 at 0e2ab94](shoulders-and-rimshots.md) with planner v41 on the same
[arrangement](../../public/demos/transparent-girl-1-provenance.json).
The final WASM SHA-256 was
`08ec605410798b0aa4623b4d8e0a16b92f70b59034e2df09ceeed77bc2bd039c`.
All 1,720 hit records match, including hand, time, velocity and head target.
Times in the tables use the song clock.

## Changes in velocity at impact

The right hand moves from the snare to the low tom at 102.824 s. It
repeats the open hat at 146.861 s. Removing rebound and grip stages in
an isolated replay left large changes in both places. The fitted arm
plane was already turning quickly near an immutable contact. The
[transfer retry](../../crates/drum-engine/src/physical_hand_recovery.rs)
reduces the starting corrections and solves the segment again. A candidate
must improve both peak endpoint speeds and the dense motion cost while
passing the existing physical checks.

Measure the norm of the outgoing minus incoming velocity vector over
15 ticks per side at the nearest 3,840 Hz sample. Use the browser's actual
prepared result for each version. All values are m/s.

| Joint | 102.824109 s | 146.860721 s | Median | p95 | Maximum |
| --- | ---: | ---: | ---: | ---: | ---: |
| Wrist | 5.674 → 2.501 | 2.451 → 0.093 | 0.594 → 0.547 | 2.609 → 2.418 | 5.674 → 4.365 |
| Elbow | 6.243 → 3.398 | 9.207 → 0.093 | 0.903 → 0.854 | 3.479 → 2.886 | 9.207 → 7.717 |

Both platforms support deterministic seeking. Their numerical searches
can select different valid curves. At 102.824 s, the native reference
accepted a reduced flex seed and reached 1.779 m/s at the wrist. WASM
needed the combined restart. The new WASM peaks are the right wrist at
180.789500 s and left elbow at 106.266733 s. The left wrist and elbow
at 191.803554 s retained 0.547 and 0.770 m/s.

## Shared rig

The [low head correction](../../src/rig-shared.ts) opens the grip for
near-side snare and tom strikes when a wrist would fold into the torso.
This uses measured proportions and the same shared plan. The reference
kit and seat were unchanged. Reuse the v40 torso-frame and arm-volume
estimate on nine bodies. These proxy gaps cannot establish skin or
cloth clearance.

| Gap in mm | Preferred v40 | Preferred v41 | Minimum v41 across nine |
| --- | ---: | ---: | ---: |
| Wrist at 56.599792 s | −35.1 | +29.1 | +29.1 |
| Sleeve at 151.563419 s | −36.8 | +13.1 | +2.4 |
| Right arm at 92.988039 s | +41.2 | +41.2 | +3.4 |
| Right arm at 168.184132 s | +19.7 | +19.7 | +3.6 |

At 1,307 hand impacts on the preferred body, sleeve overlaps fell from
142 to 75 and wrist overlaps from 47 to zero. The remaining minimum
sleeve gap was −31.6 mm at 153.185 s. Across all 11,763 hand impacts
sleeve overlaps fell from 2,297 to 2,024 and wrist overlaps from 426
to 284. The 95 overlaps deeper than 50 mm remain. In the 4,689 snare
impacts alone wrist overlaps fell from 144 to zero and sleeve overlaps
from 459 to 182.

Across 23,254 poses per profile at 120 Hz, second differences above
20 mm fell from 581 to 480 for elbows and from 930 to 835 for wrists.
Preferred median wrist bend increased from 22.17° to 23.01°. There
were still 40 samples above 60° across all profiles.

## Rimshots and cross-stick

The six earlier fallbacks now achieve dual contact. Three needed extra
height on approach, one a small outward heading change and two a
coordinated exit by the hand that played the leading centre hit.
The [paired release](../../crates/drum-engine/src/snare_bead.rs) reserves
the next approach on that hand before accepting the motion. Sampled
stick separation during the two releases at 4,000 Hz reached minima
of 4.853 mm at the 131.941 s flam and 3.236 mm at the 191.496 s flam.

The WASM inspector confirmed 153 of 153 central and four of four edge
rimshots. Reconstruct each stick from its displayed wrist and rotation,
then compare the supported head marker and the near hoop against the
analytic taper. All 1,413 paired contacts across nine profiles passed
within 1 µm. Maximum head residual was 0.070 µm and hoop gaps ranged
from 0.329 to 0.516 µm.

The song has no MIDI 37. Repeat the [v40 four-note fixture](shoulders-and-rimshots.md#snare-contact)
through the final WASM. Maximum tip drift was 0.000021 mm over 6,049
samples. The new independent butt query reported `buttClear` at all
four hits with 251.82–254.82 mm gaps. The previous 0.86–2.88 mm gaps
were near the tip. With the 14 mm bead supporting the stick and the
70 mm shoulder still over the head, the modeled rim can only touch
the shaft within 235.97 mm of the tip. The fixed grip starts at 310 mm.
Supporting this technique still requires a different grip and inward
heading, a hand socket that moves with the grip and independent clearance
checks. This bound applies only to that proposed support geometry.

## Integration and playback

* Replanned four scores on four native regression profiles and checked
  all 8,192 hits. The 16 runs covered 3,778,972 samples at 3,840 Hz with
  no tool-pair, physical tool/equipment or upper-core gap below −1 µm.
* Across 744,100 WASM reference samples from pre-roll through the motion
  tail, the tool pair, physical tool/equipment and upper-core tests had
  zero samples below −1 µm. The separate broader equipment and posture
  warnings remained at 172 and 661 samples. Body/stick warnings fell
  from four to three.
* All 15,534 displayed contact markers passed across nine shared profiles.
  Maximum residual was 0.000731 mm and segment length error stayed below
  0.00011 mm. Reverse and forward pose checks agreed. At 176.135 s the
  open hat now uses the tip. All 249 shoulder and 334 tip cymbal strikes
  per profile preserved approach and release relative to the moving surface.
* Chromium on Apple M4 Pro with the preferred model and mix loaded took
  50.932 s from Plan to Play versus 49.845 s in v40. The worker returned
  at 46.273 s and warm reuse took 0.148 s. These are individual trials.
  A fitted segment can skip the extra static solve during playback.
  Cached elbow directions are local to a single motion-cost evaluation.
* Rust passed 407 tests, formatting and Clippy. The web build and 433
  tests across 51 files passed. Inspected decoded frames of the private
  20 s quarter-speed comparison and full 1080p render. All 6,116 video
  timestamps match the 30 fps grid within 1 µs. The 48 kHz mix starts
  after 90,000 samples. Ten checks between 8 and 201 s found no additional
  lag in a ±3 sample correlation search. The final duration is 203.867 s.
  Private assets, captures and profiles remain on local storage.
