# Elbow crossings, wrist reach and first playback in v59

Local checks on 2026-12-17 against [v58](arm-flight.md) at `3b8bb67`
for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#20](https://github.com/postmelee/drum-vrm/issues/20) and
[#23](https://github.com/postmelee/drum-vrm/issues/23).
The release WASM used for these checks has SHA-256
`32bc9e10dd9811110cead3229e81514c3713570295a4c75a506a8a673a651f1b`.
Planner `phrase-beam-8-beat-horizon-24-posture-v59` keeps transfer
format 11. Rebuild older plans from MIDI or open an existing project
in its matching build. The Pages build and download are unchanged.

## Right elbow crossing the kit

The right palm turned through vertical component −0.5 while the elbow
was close to the shoulder plane. This switched on an entire elbow swivel
during a smooth hi-hat approach or return. The [hand solver](../../crates/drum-engine/src/hand_solver.rs)
now fades the correction with palm rotation when either the elbow moves
out or the tip reaches far across the body. This applies after grip
planning. The solver has no song, time or model exceptions.

Repeat the [subdivision screen](tom-transfer.md#repeated-toms) on the
common arms. For each old event in Andromeda also record the longest
3D step at 3,840 Hz from 50 ms before to 25 ms after the event.

| Time (s) | Old jump after subdivision (mm) | Peak step v58 (mm) | Peak step v59 (mm) |
| ---: | ---: | ---: | ---: |
| −0.183891 | 3.807 | 4.026 | 0.376 |
| 4.015953 | 3.872 | 3.623 | 0.380 |
| 55.315995 | 3.626 | 3.591 | 0.392 |
| 148.385151 | 3.017 | 3.197 | 0.727 |

The two ends of each old subdivided interval now agree at Float32
precision. None of the four scores has a qualifying jump. The screen
only subdivides steps over 3 mm. Small steps remain, up to 0.316 mm
at 122,880 Hz in these four windows.

The 120 Hz common pose buffers changed at 36 samples on Andromeda,
two on Tunnel and one each on the demo and human take. The prepared
records matched apart from the planner version and checksum, including
5,016 hits, 6,317 contacts, 308 grip choices and all diagnostics.
All 5,022 common event poses matched. Reverse evaluation matched at
77,095 poses. Across 2,466,941 samples at 3,840 Hz the tool pair,
tool against equipment and upper-body core checks found no gaps below
−1 µm. The [broader proxy warnings](arm-flight.md#common-arm-motion)
still apply.

## Nine shared profiles

The 17 wrist samples above 60° in v58 all came from the left arm on
Tamamo Cross in the festival outfit. In Tunnel the correction ran out
as the shafts converged. In Andromeda the arm was nearly straight.
The [wrist guide](../../src/rig-wrist.ts) shares the turn with the arm
in flight and fades out at impact. Check both arms at 120 Hz, starting
with Jungle Pocket in shared mode. Count the changes between successive
displacement vectors over 20 mm as in [v58](arm-flight.md#nine-shared-profiles).

| Score | Elbow second differences | Wrist second differences | Wrist bend over 60° |
| --- | ---: | ---: | ---: |
| Transparent Girl 1 | 228 → 228 | 443 → 443 | 0 → 0 |
| Drummer 5, 5/8 | 189 → 189 | 255 → 255 | 0 → 0 |
| Andromeda | 100 → 100 | 540 → 540 | 1 → 0 |
| Tunnel | 495 → 486 | 677 → 676 | 16 → 0 |

Peak wrist bend fell from 68.37° to 58.96° in Tunnel and from 60.57°
to 59.57° in Andromeda. At 101.067 s in Tunnel the left elbow second
difference fell from 27.128 to 6.258 mm and the wrist from 33.623 to
17.143 mm. Resample ±250 ms at 3,840 Hz on the affected arm. Peaks
were 51.92°, 57.92° and 59.07° near 48.32, 54.29 and 101.066 s
in Tunnel and 59.58° near 102.65 s in Andromeda.

All 45,198 active limb and tool poses at events matched the baseline.
Actual strike markers still have a reach problem. At 1 mm tolerance,
Tunnel passed 8,289 of 8,802 checks. All nine profiles missed the
same 57 ride strikes. At 62.571366 s the tip fell short by 85.197 mm
on Jungle Pocket and 120.059 mm on the festival outfit. Andromeda
passed 6,089 of 6,093, with four ride misses on the festival outfit
and up to 13.553 mm error at 108.300 s. Review the common ride target
and kit geometry against fixed arm and stick lengths next.

## Studio seat

The roots of two flared panels diverged while their shared seam cut
through the cushion. [Seat calibration](../../src/studio-drape.ts)
now aims each panel through the vertex requiring the largest correction.
The rotation cap and cached fit remain in place.

Repeat the [v58 cushion test](arm-flight.md#studio-seat) with the same
demo poses, including the repeated seek. On the casual Almond Eye FBX
intersecting garment triangles fell from 29 to zero at each of the 12
checks. The other eight rigs stayed clear. Human joint transforms
matched. The four private review angles still show some overlap at
the sides of the thighs. This test covers the cushion, not every
surface of the outfit or all frames.

## First preparation

Repeat the [browser procedure](arm-flight.md#first-preparation) on the
M4 Pro with a fresh headless Chromium profile per run, Metal, 1320 × 870,
12 logical cores reported and a 16 GB browser memory hint. Use the same
Vite development harness in order v59, v58, v58, v59, v59, v58. Select
Transparent Girl 1 after loading Jungle Pocket in shared mode and the
WAV with +1.375 s offset and ending enabled. Wait for four consecutive
1.25 s readings above 65% CPU idle before each selection. Stop when
both Play and Save are enabled. Page startup, model loading and audio
decoding are outside the measurement.

| Planner | First selections (s) | Median (s) | Median worker reply (s) | Median reply to ready (s) |
| --- | --- | ---: | ---: | ---: |
| v58 | 22.594, 22.723, 22.531 | 22.594 | 19.608 | 2.986 |
| v59 | 19.788, 19.607, 19.474 | 19.607 | 18.386 | 1.221 |

All three v59 selections finished within 20 s. These trials used
parallel planning. Timing can vary with hardware and load. All six
browser plans matched the corresponding standalone WASM prepared bytes.
Playback after a seek reached 203.866 s. Repeated v59 selections took
0.154–0.162 s without another planning job.

The [grip search](../../crates/drum-engine/src/grip_transfer.rs)
can reject losing palm gains before testing geometry. Every winner
passes all samples. The [worker reply](../../crates/drum-engine/src/worker_memo.rs)
also carries one-use scan results bound to the prepared bytes. Across
the four scores this added 443,679–677,571 bytes per reply. Compare
ordinary restoration with the new path on the same v59 module.
Prepared bytes, forward and reverse poses at 120 Hz and all 6,317
contact samples agreed. Damaged data falls back to normal restoration.
Project files and cached results never supply these extra fields.
