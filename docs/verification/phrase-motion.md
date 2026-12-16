# Human motion across phrases and independent scores in v44

Local review on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and [draft #65](https://github.com/postmelee/drum-vrm/pull/65).
Compare [v43 at 3095eb6](paired-recovery-and-cross-stick.md) with the v44 WASM
SHA-256 `f085cc651431d19ae9bae2a835c1cabf89f3135907053a053b8e5d90dbcc94fb`.
Use the same calibrated Studio setup, the [reviewed song](../../public/demos/transparent-girl-1-provenance.json)
and [independent recorded and programmed inputs](../research/drummer-midi.md).
All source files, private models, captures and detailed traces remain local.

## Phrase boundaries

The hand solver now checks the approach from rest and the outgoing phase of
an elbow-led stroke. It can retry a fit with less correction. An early trial
lowered the outgoing speed in isolation but increased the right elbow change at
149.131 s from 1.495 to 4.784 m/s. Reserve reversals for the existing paired
pass. No correction key uses a timestamp, song identity or model name.

All 1,720 arranged hit records match v43, including hands, targets and times.
For each of the 1,307 hand attacks measure the norm of the change in velocity
over 15 ticks on each side of the nearest 3,840 Hz tick. Units are m/s.

| Browser-prepared stroke | Elbow v43 → v44 | Wrist v43 → v44 |
| --- | ---: | ---: |
| Right at 10.166 s | 4.136 → 2.247 | 4.033 → 2.048 |
| Left at 62.898 s | 5.932 → 3.481 | 0.644 → 0.938 |
| Right at 69.298 s | 3.489 → 3.489 | 3.360 → 3.360 |
| Right at 149.131 s | 1.495 → 1.495 | 0.131 → 0.131 |
| Both sides, song p95 | 2.763 → 2.733 | 2.219 → 2.214 |

The largest remaining elbow change was 5.234 m/s at 133.246 s. The largest
wrist change was 3.921 m/s at 48.743 s. The left wrist increased at the tom
transition even though the elbow eased. The tip changes at 10.166 and
62.898 s stayed at 0.547 and 0.910 m/s respectively.

Between paired crashes at 111.021 and 121.531 s, the old repeat pose held
both sticks above the cymbals. At 115 s the two wrists now wait 116 and
213 mm lower and the tips wait 187 and 262 mm lower. This gives the arms
time to release and prepare again. The left elbow itself is about 50 mm
higher. The middle of the break remains a sustained hold.

Testing only reachability at the lowered point introduced equipment or core
intersections on two calibrated rigs. Removing the lowering eliminated them.
Keep the shorter-arm fallback when either leg exceeds two thirds of the
arm length. A second trial applying tangent easing to all approaches also
caused two right upper-arm core intersections. Preserve constrained grips
throughout both approach selection and replay.

## Crossing and clothing

The opposite shoulder and wrist can now prepare together for a pass under
the crossing stick. In early experiments this disturbed closely spaced
contacts and paired destinations in other scores. Check the space before
the crossing and the next hand destination. An isolated adapter test used
the full intro and short reconstructed drum phrases from seven other
Freedoom files. These excerpts are separate from the unchanged full songs.

With the preferred Jungle Pocket model, 9 of 36 right-arm samples in the
±150 ms window around 178.280 s overlapped the torso estimate at 120 Hz,
down from 19. Peak depth fell from 53.54 to 41.99 mm. Across the nine
profiles, right-arm overlaps deeper than 50 mm fell from 1,396 to 1,128
samples. The checks approximate costume volume. They do not measure the
actual sleeve surface. Marker accuracy cannot certify clothing clearance.

## Human timing and written arrangements

Use the [runner](../../scripts/drummer-midi.mjs) and the inputs and commands
in the [source record](../research/drummer-midi.md). Evaluate at each exact
MIDI onset with the same half-window as above, then check clearances at 120 Hz.
The drummer takes convey timing and dynamics. All velocities below are from
the engine's joints, not measured human joint speeds.

An actual funk take exposed a left elbow jump just after the snare at
29.114308 s. At the far tangent the inverse cosine left its saturated range
about 1.8 ms after contact. Easing only the free elbow solution lowered Δv
from 13.169 to 5.434 m/s. Wrist Δv stayed at 0.602 m/s. The hip-hop peak
fell from 6.125 to 4.542 m/s, while the rock peak rose from 1.704 to
1.955 m/s. Check the soft snare release before broadening the easing.

The nine original drummer takes retained all 2,580 note-ons and 2,919 CC4
events, with unchanged limb assignments. No required tool-pair, tool/equipment
or torso-core gap fell below −1 µm in 36,151 samples. Four hits remain
unassigned, one low tom in punk and three snares in 5/8. The 5/8 holdout
still has 114 posture samples and 44 body/stick estimates up to 9.2 mm.
The rhumba and hip-hop fills also report posture limits.

All three independent arrangements retained all 2,915 drum notes and their
assignments. Over 46,979 samples, the same two songs showed torso-core
intersections in both versions. These are open failures. The 120 Hz scan
does not exclude narrower collisions. An additional v43 spot check at
240 Hz found a between-sample tool-pair intersection in Andromeda.

| Arrangement | Elbow Δv p95 v43 → v44 | Torso-core samples below −1 µm | Deepest v44 intersection |
| --- | ---: | ---: | --- |
| Shoot 'em All | 1.004 → 1.004 | 0 | None sampled |
| Andromeda | 1.574 → 1.558 | 1 | 9.75 mm at 9.258 s |
| Tunnel | 1.975 → 1.975 | 39 | 132.68 mm at 59.508 s |

## Preparation and regression checks

The graph reuses the predecessor bands and two working arrays at each
control time. In two paired measurements with only the performance edits
the v43 conservative solver saved 0.661 and 0.810 s, the open solver
0.323 and 0.600 s. Both produced byte-identical prepared data to their
respective controls. Whole-version timings include motion changes too.

After the other jobs finished, two fresh Chromium profiles on the M4 Pro
with the preferred player and mix loaded took 46.026 and 46.038 s from
selection to Play. The worker returned after 42.260 and 42.239 s. Reuse
took 0.155 and 0.157 s. Both prepared outputs matched the concurrent
run byte for byte. The two v43 runs took 47.587 and 45.760 s. The ranges
overlap and neither version has reached 40 s.

During concurrent verification the application took 59.653 s to enable
playback and 0.164 s on re-selection. The preferred model was visible.
With the private WAV offset set to 1.375 s the browser reached 203.866 s
after a seek near the end. This check did not play every intervening second.
The 23,254 forward and reverse pose evaluations at 120 Hz matched exactly.

Across 744,100 browser-prepared poses and 3,778,972 native poses at 3,840 Hz,
no required tool-pair, physical equipment or upper-body core clearance fell
below −1 µm. The native matrix covered 8,192 hits in four scores and four
profiles. The browser-prepared arrangement retains separate advisory reports
for 661 posture samples, 172 equipment samples and three body/stick impacts.
All 15,534 markers on nine shared profiles passed with a maximum residual
below 0.00070 mm. Each retained 153 central and four edge rimshots.

Formatting, Clippy, 415 Rust release tests, the web build and 445 web tests
in 52 files passed. Reviewed decoded frames of the local silent comparison
on Jungle Pocket, 1,536 × 740, 30 fps, 720 frames. The first three windows
use quarter speed and the fourth plays the two crashes and break at normal
speed. A new full-song visual sign-off and project reopen remain separate.
