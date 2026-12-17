# Fast snare returns and shared arm turns

Local follow-up for [#71](https://github.com/postmelee/drum-vrm/issues/71)
on 2026-12-17. Compare [v61](connected-strokes.md) at `5a99d34` with the
[v62 wrist arcs](../../specs/architecture/performance-expression.md#stroke-articulation)
on the same measured kit and four scores. The v62 WASM SHA-256 is
`58638c2ad713f4b2eb419f511fcb51e9ed43ae18267be1b7f0de194dc535c3c0`.
Regenerate prepared data from MIDI. The transfer shape remains format 11.

## What changed in the roll

In Transparent Girl 1, the hands alternate every 82.873 ms. An opposite
hit within 110 ms and 180 mm excluded the individual wrist pulse on
both hands. Inspect the entire 165.746 ms between strikes of one hand.
Let the stick turn about the solved wrist through the other hand's beat.
Keep the individual exclusion for flams and close crossings.

A first trial reached 64.64° on a shared wrist. A steep forearm at
the top of a return left too little room for another upward rotation.
Scale the entire arc by that posture and fade longer gaps out by 225 ms.
In the first excerpt, 24 of 26 returns gained height. The left return
at 56.931 s kept its original path because the wrist drop reached
53.4% of forearm length. At 58.589 s the left return retained its route
after the safety checks. In the second excerpt 26 of 27 returns changed.

Run `node scripts/stroke-review.mjs PREPARED_JSON 56.50 58.81 --returns`
with each matching WASM. Average all 26 complete native returns, including
unchanged ones. Use the exact endpoints and equal steps of at most 1 ms.
The reference hand direction comes from the calibrated forearm in the
grip frame. Undo the shortest rotation from the initial forearm direction
to the current one and take the largest angular separation of that hand
direction from its starting value. This measures relative swing in 3D.
It does not isolate anatomical flexion.

| Mean per return | v61 | v62 |
| --- | ---: | ---: |
| Peak tip rise (mm) | 93.0 | 180.3 |
| Time to peak (ms) | 85.0 | 84.7 |
| Shaft elevation range (°) | 15.3 | 29.6 |
| Hand swing relative to forearm (°) | 21.1 | 33.3 |
| Peak shaft speed (rad/s) | 6.98 | 11.73 |
| Peak tip speed (m/s) | 3.05 | 4.68 |
| First upward / last downward step (m/s, vertical) | 0.04 / 0.05 | 1.61 / 1.79 |
| Tip travel (mm) | 217.0 | 390.0 |
| Wrist / elbow travel (mm) | 128.2 / 103.3 | 128.2 / 103.3 |

Repeat on the preferred shared VRM at 120 Hz with each endpoint rounded
to the nearest frame. Measure rise above the target. At 56.50–58.81 s
mean peak rise went from 92.8 to 180.1 mm, shaft elevation range from
15.1° to 28.8° and relative hand swing from 20.2° to 31.6°. Wrist travel
went from 113.0 to 112.4 mm. Fitting the raised stick increased shared
elbow travel from 70.4 to 84.7 mm. At 67–69.5 s mean rise went from
90.0 to 176.1 mm and relative swing from 18.3° to 28.9°.

## Local visual review

The preferred shared VRM was confirmed before capture. The 24 s comparison
uses matching Clean cameras, 30 fps and the same WAV offset of +1.375 s.
Start at 1× with no blur. At 6 s compare the side view at 0.25×, then
repeat with blur from 12 s. At edit time 14.73 s the returning stick
rises well above the striking one. The two alternations are easier to
distinguish in the front view too. Check the second roll at 18 s.
The 9 s v62 comparison isolates the existing optional 90° export shutter.
With the center and four shutter samples, the maximum distance between
sampled native tip positions per frame averaged 8.66 → 14.77 mm over
134 hand-frames in the first roll. This is a world-space motion measure.
Visible blur also depends on the camera. Preview and shutter settings
are unchanged.

The separate full comparison keeps blur off through 6,101 frames and
includes the audio ending. Checked decoded frames, the held tail and
audio sync. Correlation with the source at five full-song windows
exceeded 0.9986 at 8 kHz mono. The short edits exceeded 0.9995 at 1×
and 0.9857 at 0.25× with proportionally slowed audio. Captures stay local.

## Shared joints and regression matrix

Spread the [shared grip turn](../../specs/architecture/rig-contract.md)
over a wider range of tip separations. Ease into axial roll at moderate
reach, with a higher onset for folded and extended arms. Applying the
same low onset everywhere increased an existing Andromeda elbow change
at 139.275 s from 22.13 to 29.90 mm. The reach-dependent onset retained
22.13 mm. No model names or frame history enter either adjustment.

Count changes in successive displacement vectors above 20 mm at 120 Hz,
across both arms and all nine shared profiles. This screen includes
intentional reversals. It measures a different property from travel.

| Score | Elbow samples | Wrist samples | Markers within 1 mm | Serial plan / prepared / worker restore (s) |
| --- | ---: | ---: | ---: | ---: |
| Transparent Girl 1 | 307 → 267 | 445 → 429 | 15,534 / 15,534 | 66.92 / 3.27 / 1.23 |
| Drummer 5, 5/8 | 165 → 154 | 254 → 252 | 14,769 / 14,769 | 49.88 / 2.41 / 0.94 |
| Andromeda | 120 → 115 | 406 → 403 | 6,093 / 6,093 | 23.15 / 3.04 / 0.49 |
| Tunnel | 208 → 206 | 468 → 459 | 8,802 / 8,802 | 29.70 / 2.31 / 0.52 |

All six newly flagged v61 samples fell below 20 mm. Of 2,373 flagged
samples, 100 went below the threshold and 12 others rose above it.
The eight new elbow and four new wrist samples reached 20.07–21.65 mm.
Inspect the demo left arm near 153.5 s and the right elbow at 107.525 s
in the 5/8 take. Combined counts fell on all profiles. One profile had
one additional wrist sample over the four scores. Peak wrist bend was
59.513°. Peak elbow displacement change stayed at 47.57 mm and peak
wrist change fell from 50.22 to 49.89 mm.

All 5,016 hit records, contact events and diagnostic lists matched v61.
Existing posture and equipment advisories remain. Across 2,466,941 samples
at 3,840 Hz, tool pair, tool-to-equipment and upper body core gaps stayed
above −1 µm. These checks do not certify skin or clothing clearance.
Native elbow and wrist positions matched v61 at every 120 Hz frame.
Native tip positions also matched around 58.9–59.3 s in the demo,
102–106 s on the quiet 5/8 take, 100.9–101.2 s in Tunnel and
116.9–117.5 s in Andromeda. The 17 demo hat accents retained 8.68 rad/s
mean peak shaft speed and one tip reversal each.

Forward and reverse evaluation matched on 77,095 native and 693,855
shared poses. Alternating seeks from both ends after worker restore
matched all native frames byte for byte. Times above are individual Node
WASM runs with concurrent checks. Browser selection latency remains
unmeasured. Rust release tests (498), Clippy, formatting, WASM and web
builds and the web suite (563 tests) passed.
