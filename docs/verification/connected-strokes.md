# Wrist snap and connected strokes

Local comparison for [#71](https://github.com/postmelee/drum-vrm/issues/71) on
2026-12-17. Compare the [v60 baseline](ride-reach.md) at `09b23e8` with
the [v61 stroke rules](../../specs/architecture/performance-expression.md#stroke-articulation).
Prepared format 11 is unchanged. Replan from MIDI when switching versions.

## What to look for

In the [DrumChart reel](https://www.instagram.com/reel/Dg5o0lOoWE6/)
near 7.15–7.22 s the projected stick turns quickly while the grip moves
little. A rotating camera and schematic hands preclude angle calibration.
The [Abbey Road performance](https://www.youtube.com/watch?v=NwVtIPeYIeQ)
identifies the musical reference. The [kinematic study](https://doi.org/10.3389/fpsyg.2020.538958)
examined repetitive pad strokes and supports looking at distal motion.
The gains here are procedural choices. No reference motion was extracted.

## Fixed comparison

Use the same measured kit, demo MIDI and default native planning profile
in all passes. Select the 17 right-hand repeated accents (velocity ≥96)
from 122 to 127.75 s in Transparent Girl 1. Sample at 1 ms relative to
each exact impact. Compare the last 40 ms of approach and inspect both
sides through 80 ms. Use the normalized local +Z axis of the stick and
the Euclidean distance between successive joint positions. Average the
per-hit peaks or path lengths. Keep elbow travel fixed and require a
single vertical tip reversal in each window (ignore speeds below 0.015 m/s).

| Native measurement | v60 | Timing only | v61 |
| --- | ---: | ---: | ---: |
| Peak shaft speed (rad/s) | 4.73 | 4.73 | 8.68 |
| Peak downward tip speed (m/s) | 1.69 | 1.69 | 3.17 |
| First ms upward tip speed (m/s) | 1.03 | 1.03 | 1.64 |
| Grip travel (mm) | 53.02 | 53.02 | 54.81 |
| Wrist travel (mm) | 49.43 | 49.43 | 49.43 |
| Elbow travel (mm) | 35.64 | 35.64 | 35.64 |

The adjacent velocities here differ by 17. Only the added rotation
changes this sample. Angular speed rises more than grip travel. The tip
moves by up to 20 mm relative to the baseline in this passage.
The native wrist stays in place relative to its original path. Fitting
a shared rig can still move it by up to 4.2 mm in this passage.

Use `node scripts/stroke-review.mjs PREPARED_JSON 122 127.75` with
matching WASM to repeat the measurement. Filter to limb 1 and velocity
at least 96. Speeds use the vertical axis. The reported bend travel
tracks the angle between forearm and shaft. It is distinct from the
anatomical wrist limit checked on the shared models.

## Local video review

Two synchronized Clean views use the preferred shared VRM, identical
cameras, the same WAV starting at song time +1.375 s and no motion blur.
The 20 s edit shows 121.75–127.75 s at 60 fps, then 122.25–124.25 s
sampled at 120 Hz and played at 30 fps with slowed audio, then
59.25–65.25 s at 60 fps. At edit time 7 s the raised stick stays
above the earlier shaft before the accent. The change is subtle in the
wide view. The full 30 fps comparison starts at song time zero and
keeps the WAV ending. The last evaluated pose is held past the motion tail.
Decoded frame samples and audio alignment were checked. Correlation with
the 8 kHz mono source exceeded 0.998 in the opening full-song window and
both normal-speed excerpts. The private captures are excluded from Git.

## Regression checks

The final WASM SHA-256 is
`d382fa3753df9d74a68409e98058c4e25f83272c75a04ed4ca436aff4e0beffc`.
Use the four measured kits and the same nine shared profiles as v60.
Changing the transfer peak on every quiet snare exchange initially
moved several elbow turns on the 5/8 take. Five samples on one profile
newly exceeded 20 mm, reaching 22.27 mm near 88.658 s. An isolated run
retaining quiet snare timing removed all five. Fade in the new snare
timing from velocity 80 to 96 while retaining the wrist pulse separately.

Compare the change in displacement between successive 120 Hz frames
over both arms. The 20 mm threshold is a screen for inspection and
includes intentional fast turns.

| Score | Elbows above 20 mm | Wrists above 20 mm | Markers within 1 mm |
| --- | ---: | ---: | ---: |
| Transparent Girl 1 | 305 → 307 | 444 → 445 | 15,534 / 15,534 |
| Drummer 5, 5/8 | 165 → 165 | 254 → 254 | 14,769 / 14,769 |
| Andromeda | 119 → 120 | 405 → 406 | 6,093 / 6,093 |
| Tunnel | 208 → 208 | 468 → 468 | 8,802 / 8,802 |

Six samples newly cross the screen. In the demo, inspect the left
elbow at 160.392 and 189.783 s, right elbow at 103.475 s and right
wrist at 21.250 s. In Andromeda inspect the left elbow at 103.167 s
and right wrist at 102.617 s. These rose from 19.39–19.98 mm to
20.06–20.72 mm. One other demo elbow sample moved below the threshold.
The shared wrist maximum is 59.514°. Inspecting every frame of clothing
and establishing skin clearance throughout the song remain outside this check.

At 120 Hz native elbow, wrist and tip positions matched v60 at
58.9–59.3 s in the demo, 100.9–101.2 s in Tunnel and 116.9–117.5 s
in Andromeda. During 102–106 s of the 5/8 take, native elbow and wrist
positions matched while tip positions differed by up to 11.35 mm.
The four plans retain their prior diagnostic lists, including the
existing posture and equipment advisories. Across 2,466,941 samples
at 3,840 Hz, tool pair, equipment and core gaps never fell below −1 µm.

All 5,016 planned hits and all contact events matched v60. Forward
and reverse evaluation agreed on 77,095 native and 693,855 shared
poses. Restoring the live worker result and seeking alternately from
the start and end also matched all native frames byte for byte. The
worker recorded 674 full-gain choices and zero half-gain choices.
Other attempts include 644 original, 30 no-pivot and 1,593 rejected
candidates. Counts include alternate articulation attempts.

| Score | Serial plan (s) | Prepared restore (s) | Worker memo restore (s) |
| --- | ---: | ---: | ---: |
| Transparent Girl 1 | 80.69 | 3.14 | 1.12 |
| Drummer 5, 5/8 | 59.50 | 2.38 | 0.90 |
| Andromeda | 25.47 | 2.92 | 0.49 |
| Tunnel | 33.35 | 2.16 | 0.52 |

These are individual Node WASM runs with concurrent verification work.
They do not measure browser selection latency or certify the 18 s target.
