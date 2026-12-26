# Stick dynamics and torso turns in v70

Local numerical study on 2026-12-26. See [human evidence and proposed work](../research/whole-body-strokes.md). These are diagnostic examples, not measurements of a human, the deployed site or a new engine.

## Conditions

* macOS, Node 24.15.0, existing local WASM SHA-256 `b8babb8210ecaa25600923796d64e801a3b6abe2d0f5e72578fe85e1a27ee1c2`, planner `phrase-beam-8-beat-horizon-24-posture-v70`. The working tree included uncommitted work based on `64719f2`. The relevant Rust stroke and torso sources and shared rig code were compared with `151421f`. The local binary was not rebuilt or matched to CI.
* [Native reference](../../crates/drum-engine/src/fixtures/native-reference.json) profile and measured kit, 79 cm seat, 14 cm forward, natural palm. Run the planned poses through the preferred Jungle Pocket model in shared mode too. The catalog had one preferred entry and its file matched its digest. Use the normal VRM loader with texture decoding stubbed and no renderer. Sample the adapter output before presentation effects. No skin, costume, image, sound or perceptual verdict follows from these traces.
* Independently generated format 0 controls. PPQ 500, default 500,000 µs per quarter, wire channel 9, first hit 500 ms, duration 10 ticks per note, end 500 ticks after the final note-off. Parse with `plan_midi`, assign overrides by source event ID where specified, replace kit and hit targets with the fixture layout and call `Performance.from_json_with_profile`. Evaluate using `evaluate_rig_at` and the callback to `SharedHumanoidRigAdapter.applyAt`.
* Sample at 1 ms including both exact contacts unless specified. Tip rise is maximum world Y above the earlier contact. Shaft range is max minus min elevation of rotated local +Z from horizontal. Elbow travel is accumulated 3D path length. The [existing measurement script](../../scripts/stroke-review.mjs) describes a separate forearm-relative hand measure. None of these angles is an anatomical wrist limit.

## Same-hand repeats

Use nine identical notes, one forced hand. Each row below covers the fourth to fifth hit only. At 125 ms the fourth left return is near the high end of its run. Read the full-run ranges below before interpreting the comparison.

| Instrument and hand | Gap (ms) | Velocity | Tip rise (mm) | Shaft range, native / shared (°) | Elbow path, native / shared (mm) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Snare L | 125 | 35 | 48.50 | 9.46 / 9.46 | 35.23 / 41.77 |
| Snare L | 125 | 75 | 113.32 | 19.82 / 19.82 | 48.67 / 49.46 |
| Snare L | 125 | 110 | 218.86 | 36.08 / 36.08 | 68.39 / 86.22 |
| Snare L | 250 | 35 | 58.20 | 9.74 / 9.59 | 44.34 / 74.60 |
| Snare L | 250 | 75 | 80.72 | 22.55 / 22.35 | 93.81 / 113.95 |
| Snare L | 250 | 110 | 100.43 | 15.08 / 14.97 | 56.54 / 108.45 |
| Snare R | 125 | 110 | 219.21 | 35.79 / 35.79 | 78.09 / 82.19 |
| Snare R | 250 | 110 | 100.43 | 10.12 / 10.12 | 76.39 / 127.74 |
| Closed hat R | 125 | 75 | 67.26 | 16.57 / 16.42 | 118.08 / 120.78 |
| Closed hat R | 125 | 110 | 83.68 | 17.02 / 16.83 | 146.51 / 135.37 |
| Ride R | 250 | 35 | 59.87 | 21.76 / 12.03 | 135.74 / 54.85 |
| Ride R | 250 | 110 | 102.07 | 25.42 / 15.46 | 141.75 / 89.57 |

In the 30 nine-hit tests (left and right snare, right hat, ride and MIDI 48 tom, two gaps and three velocities), the left snare at 250 ms and velocity 75 reported `EQUIPMENT_PATH_CLEARANCE`. Keep it separate from clean controls. In the extra velocity-110 interval sweep, the left 150 ms case also had that warning. A plan-level warning does not locate the offending frame.

The shared left snare at velocity 110 reached shaft inclinations of about −7.3° and −7.0° at the fifth contact for 125 and 250 ms. The clear difference was in flight. On the 125 ms closed hat, changing velocity 75 to 110 increased shared shaft range by only 0.41° but added 14.59 mm of elbow travel. On the 250 ms ride, the native peak shaft speed in the last 40 ms changed only from 6.66 to 6.76 rad/s across velocities 35 to 110. The shared values were 3.75 to 4.46 rad/s. The shared rig can change the visible result substantially.

### Check the entire phrase

At velocity 110 over all eight returns, native left snare rise at 125 ms ranged from 83.68 to 218.86 mm. Right ranged from 186.00 to 220.57 mm. At 250 ms both hands stayed at 100.43 mm to the displayed precision. These are deterministic paths within runs. Repeating a sound need not produce identical poses.

For each of the seven interior hits, project tip displacement toward the snare plane on the event's local normal over the last 1, 5, 10 and 20 ms. The fixed snare normal was approximately (0, 0.99756, −0.06976). At 250 ms, both single-hand runs showed respectively 0.02, 0.08, 0.16 and 0.31 m/s, rounded to two decimals. Peak downward vertical speed occurred about 62 ms before impact. At 125 ms the 5 ms normal speeds spanned 0.26–6.29 m/s left and 2.74–6.31 m/s right. A high peak speed earlier in the stroke can conceal an eased arrival. The last millisecond is sensitive to the chosen interval.

## Alternating snare

Force 17 alternating center hits starting left, all velocity 110. At a note spacing of 80 ms each hand has 160 ms to return. From hit 7 to 9, left rose 257.23 mm. From 8 to 10, right rose 100.43 mm. The contrast survived shared attachment. A 2 ms check of returns starting at hits 3 through 13 found all five right returns close to 100 mm, with left returns ranging from 140 to 258 mm. Starting right instead left ten of eleven returns near 100 mm. At 75 ms spacing both starting orders retained roughly 258 mm rises on both hands.

At 112 ms spacing the selected right elbow travelled 72.78 mm native and 288.61 mm shared over the same 224 ms. At 113 ms those values were 85.50 and 197.37 mm. Flag these for review of the intermediate shared poses. A long path alone cannot distinguish a smooth arc from a pop. The alternating tests had no plan diagnostics. The 2 ms sweep used 75, 80, 90, 100, 112, 113 and 125 ms between notes, both starting hands.

## Torso turn

Use GM notes 42 × 4, 38, 48, 47, 45, 51 × 4 at velocity 95, 250 ms spacing, automatic assignment. There were no plan diagnostics. Project the torso's forward vector into XZ, measure yaw using atan2 and estimate angular speed by a centered difference at ±1 ms. Sample at 12 Hz knots and halfway between.

* Native knot yaw spans −9.17° to +6.30°. Shared knot yaw spans −4.52° to +1.11°. Other rotations and clavicle movements contribute to the shared reach.
* During the continuous turn from 1.500 to 1.833 s the native speed at each knot was about 0.37°/s by finite difference. At the four midpoints it reached 15.47°/s. Shared values around 1.750 s were 0.30°/s at that knot and 14.74°/s at the following midpoint.
* [Body interpolation](../../crates/drum-engine/src/body_motion.rs) uses independent smoothstep segments. Its analytic yaw derivative vanishes at every knot. The magnitude of a visible artifact needs video review. [Shared attachment](../../src/rig-shared.ts) also applies reach and posture changes. Compare both paths before changing any joint limits.

## Diagnosis boundaries

[Base stroke generation](../../crates/drum-engine/src/motion.rs) uses up to 110 mm for the hand transfer's velocity lift term, scaled down for short gaps. Same-point separation can add lateral motion proportional to this lift. [The envelope](../../crates/drum-engine/src/sticking.rs) has zero endpoint speed. [Individual stroke corrections](../../crates/drum-engine/src/stroke_technique.rs) can restore an attack, but can be reduced, skipped or rejected. [Snare returns](../../crates/drum-engine/src/snare_swing.rs) add rotation for a limited interval and may reduce it in discrete steps. Without an intervening opposite-hand hit they require at most 150 ms. With one qualifying crossing they fade out by 225 ms. These mechanisms are leads for tracing. This study did not log rejection reasons or isolate each one's causal effect.

The local study retained scripts and numerical results privately. A repeated check reproduced the native cadence ranges, approach speeds and shared alternating samples. No full song, browser rendering, edited stroke overlay, quick-start transition, export, full collision matrix or subjective review was run here.
