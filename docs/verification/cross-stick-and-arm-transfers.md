# Arm transfers, sleeve clearance and cross-stick in v42

Local verification on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65).
Compare [v41 at 9091ffe](arm-recovery-and-flams.md) and v42 with the
[same selection](../../public/demos/transparent-girl-1-provenance.json),
reference kit and shared player profile. The final WASM SHA-256 is
`1dbeb8bdfa7b30c6bec5c1eb9d699330df7ee02999955fdb1d02923eee00b54b`.
All 1,720 hit records match, including hands, targets and original times.

## Changes at impact

The incoming left arm turned abruptly before a crash. The right wrist
reversed between a snare rebound and a low tom. In isolated replays both
changes remained after removing the rebound and grip layers. The
[arm solver](../../crates/drum-engine/src/physical_hand_recovery.rs)
can now restart a rigid approach with less bend-plane correction. For
a moderately fast wrist with large flex it retains the wrist seed and
reduces the initial plane and twist by a quarter. Both peak endpoint
speeds and the dense motion cost must fall. Neither branch knows the
song, time, character or instrument name.

For 1,307 hand attacks, use the nearest 3,840 Hz tick and 15 ticks per
side to measure the norm of outgoing minus incoming velocity. Values
below are from the prepared browser performances in m/s.

| Song time | Limb | Elbow v41 → v42 | Wrist v41 → v42 |
| --- | --- | ---: | ---: |
| 105.939 s | Left | 4.219 → 2.104 | 3.392 → 1.981 |
| 106.267 s | Left | 7.717 → 3.536 | 2.621 → 0.426 |
| 180.790 s | Right | 4.980 → 2.357 | 4.365 → 2.863 |
| 181.050 s | Right | 2.917 → 1.826 | 1.847 → 1.507 |
| 184.321 s | Left | 6.749 → 4.388 | 4.133 → 0.632 |
| Whole song p95 | Both | 2.886 → 2.868 | 2.418 → 2.351 |

The next elbow peak is 7.245 at 149.131 s and the wrist peak is 4.321
at 69.298 s, both on the right. At 102.824, 146.861 and 191.804 s the
previous recoveries are unchanged. The crash at 184.321 s now allows a
shoulder strike. Each of nine profiles preserved approach and release
for all 250 shoulder and 333 tip cymbal contacts. All 153 central and
four edge rimshots retained both contacts on every profile within 1 µm.

## Shared player

With the [crossing swivel](../../src/rig-elbow.ts), the preferred
player's left elbow went from 19.0 mm inward to 5.4 mm outward of the
shoulder at 153.185 s. The nearest sleeve proxy gap changed from
−31.6 to +69.5 mm. Once the upper arm turns outward, the shoulder
attachment leaves the overlap test and a different point can be nearest.
The gap change is therefore larger than the elbow displacement. The
smallest gap among the nine profiles at this hit was +5.1 mm.

| Overlaps at hand impacts | v41 | v42 |
| --- | ---: | ---: |
| Preferred sleeves | 75 | 32 |
| Preferred wrists | 0 | 0 |
| Sleeves across 11,763 impacts | 2,024 | 1,380 |
| Sleeves deeper than 50 mm | 95 | 3 |
| Wrists across 11,763 impacts | 284 | 44 |
| Wrists across 4,689 snare impacts | 0 | 0 |

The deepest remaining sleeve estimate is 6.7 mm on the preferred player
and 57.4 mm on another player, both at 178.280 s. These are volume
estimates. They cannot certify fabric or skin clearance. Across 23,254
poses per model at 120 Hz, wrist second differences over 20 mm went
from 835 to 800, elbow counts from 480 to 482. Maximum elbow speed
rose from 7.525 to 7.711 m/s on alternate geometry. Reverse evaluation
reproduced the forward poses. The maximum measured contact residual
across 15,534 markers was below 0.00072 mm.

## Cross-stick

The arrangement has no MIDI 37. Use the [synthetic tests](../../tests/demo.test.ts)
for four side sticks and two side sticks between normal snare hits.
All six reached simultaneous bead support and hoop contact behind the
hand. On the reference tool, the grip moved from 310 to 156.645 mm
from the tip. Contact occurred at 196.645 mm, leaving 40 mm behind
the grip. The physical tool remained 415 mm long. The original note
target is retained and the actual support is in the primary contact event.

For each phrase, 9,024 forward samples at 3,840 Hz matched reverse
queries after restoration. Bead drift was below 0.042 µm. The nine
shared profiles at 480 Hz had a maximum support error below 0.066 µm
and hoop error below 0.457 µm at 54 strikes. The [dedicated grip](../../crates/drum-engine/src/cross_stick.rs)
requires approach and release time, an axial tool and a measured hoop.
If a phrase cannot be certified, the ordinary pivot remains available.
The shaft can still visually overlap the cuff near the hand. Individual
finger repositioning and cloth simulation are outside the grip model.

## Preparation and integration

On an Apple M4 Pro with the preferred player and mix loaded, Chromium
took 48.678 s from selection to Play, previously 50.932 s. The worker
returned at 44.827 s and reuse took 0.164 s. These are single runs.
In separate Node 24.15.0 WASM trials on the unchanged v41 motion,
the isolated solver, surface and graph changes reduced the conservative
grip from 51.400 to 49.003 s, open grip from 49.466 to 47.096 s and
restoration from 5.215 to 4.747 s. Both serialized candidates matched
byte for byte. The two candidate times overlap in a browser.

A discarded trial capped distances while ranking final clearance arcs.
Replaying saved native inputs with the original arc evaluation restored
the missing corrections at 97.655 and 123.711 s. The final code keeps
the full arc checks. Across all 744,100 browser samples, zero stick-pair,
physical stick/equipment or upper-body core gaps fell below −1 µm.
Broader warnings remain at 661 posture samples, 172 equipment samples
and three body/stick impacts. The two sets of checks use different volumes.

Four scores and four native regression profiles produced 16 fresh plans
and 8,192 hits. All 3,778,972 samples at 3,840 Hz passed the same three
physical checks.

Rust passed 409 tests, formatting and Clippy. The web build and 436 tests
in 51 files passed. Decoded both private quarter-speed comparisons at
1,536 × 740 and 30 fps, with 360 song frames and 276 synthetic frames.
The private model, rendered media, audio and temporary data remain local.
