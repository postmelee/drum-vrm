# Ride strikes, arm reversals and seated clothing in v60

Local checks on 2026-12-17 against [v59](crossing-and-reach.md) at
`e1e9f53` for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#20](https://github.com/postmelee/drum-vrm/issues/20) and
[#23](https://github.com/postmelee/drum-vrm/issues/23). The release WASM
has SHA-256 `d18c1d17a06051b3aa9aab7780311fbe8bfebfa9e07529701238f225b2a0598b`.
Planner `phrase-beam-8-beat-horizon-24-posture-v60` keeps transfer format 11.
Rebuild older plans from MIDI or reopen projects with their matching build.
The public app and download are unchanged.

## Reach and travel

The nine profiles missed all 57 ride bells in Tunnel. The shortest profile
also missed four bow strokes in Andromeda. Move the default ride 20 mm
inward and 60 mm toward the player, keeping its height and tilt. On the
measured 20-inch plate, the nominal bell strike moves from 30.48 to
45.72 mm from the spindle and the outer bow moves from 62% to 64% of
the radius. [Contact](../../crates/drum-engine/src/contact.rs) still
respects the declared bell boundary and the mounting hardware.

The floor tom and crash share a transfer corridor with the ride, even on a
score that never plays it. A rectangular corner could block an otherwise
clear transfer. [Waypoint selection](../../crates/drum-engine/src/motion_transfer.rs)
now discards that obstruction only when the leg misses the entire radial
envelope. The separate hardware and shaft checks still run. Bringing
the ride 90 mm inward and 80 mm closer also reached the notes, but left
55 wrist samples over 60° on the demo in an early trial.

Regenerate each plan from the same MIDI and selection with the measured
kit. All 5,016 hits retain their times, velocities, pieces and hands or
feet. Only the 57 bells and 79 bow targets moved. Evaluate the common
poses at 120 Hz in both orders, including lead-in and tail. All 77,095
poses matched across directions. Repeat the [subdivision screen](tom-transfer.md#repeated-toms)
on both arms. No step above 3 mm at 3,840 Hz retained a jump above
0.05 mm after subdivision. Across 2,466,941 samples, no pair of tools,
tool against equipment or tool against the upper-body core showed a gap
below −1 µm.

During development the new route exposed a 91.78 mm step at 50.67 s
on the demo. The elbow switched sides when both proposed rotations hit
the shoulder limit. In free flight, ease the optional forearm roll through
an opposed elbow reversal. The largest left elbow step anywhere on the
final demo was 3.765 mm at 107.907 s. This comparison uses the intermediate
layout trial, not the released baseline. Fast continuous motion remains,
including a 9.51 mm left elbow step at 59.034 s in Tunnel.

The broader arm, palm, garment and equipment proxies still produce
advisories. Counts below are time samples for equipment and posture,
and impact times for the body check. These screens cover different
volumes and thresholds from the dense checks above.

| Score | Equipment | Posture | Body |
| --- | ---: | ---: | ---: |
| Transparent Girl 1 | 166 → 145 | 649 → 496 | 3 → 3 |
| Drummer 5, 5/8 | 0 → 0 | 104 → 104 | 36 → 36 |
| Andromeda | 5 → 5 | 56 → 119 | 0 → 0 |
| Tunnel | 49 → 15 | 145 → 137 | 2 → 2 |

## Shared arms

Start with Jungle Pocket VRM, then test the other eight shared profiles
from [v59](crossing-and-reach.md#nine-shared-profiles). A distant bell run
can now use shoulder turn and, if required, up to 30 mm of horizontal
seat travel with both leg lengths checked. Soften the free rebound
before it locks a short arm. Keep the same stick and bone lengths.
Only the festival outfit used the seat shift, reaching 28.61 mm.

Measure the change between successive joint displacement vectors at
120 Hz, summed over both arms and nine profiles. Counts depend on
sampling rate. The 20 mm screen can include intentional accents.

| Score | Elbows over 20 mm | Wrists over 20 mm | Strike markers within 1 mm |
| --- | ---: | ---: | ---: |
| Transparent Girl 1 | 228 → 305 | 443 → 444 | 15,534 / 15,534 |
| Drummer 5, 5/8 | 189 → 165 | 255 → 254 | 14,769 / 14,769 |
| Andromeda | 100 → 119 | 540 → 405 | 6,093 / 6,093 |
| Tunnel | 486 → 208 | 676 → 468 | 8,802 / 8,802 |
| All four | 1,003 → 797 | 1,914 → 1,571 | 45,198 / 45,198 |

Every impact marker passed, including the 513 Tunnel and four Andromeda
misses from v59. The maximum event error was below 0.001 mm. The 693,855
shared poses matched on reverse playback. No sampled shared wrist exceeded
60° and neither joint exceeded 8 m/s. The eight prior sleeve windows on
nine outfits retained zero mesh intersections over 2,214 poses after the
final turn pass. The narrowest sampled gap was 1.439 mm near 86.918 s.
The shared tests used the common buffers from the pass before the final
cache optimization, verified identical below.
These checks do not establish skin clearance throughout the song.

In Tunnel the largest elbow and wrist changes fell from 90.42 and
108.31 mm to 47.57 and 50.22 mm. In Andromeda the peak elbow speed
fell from 8.24 to 7.36 m/s, though more elbows exceeded 20 mm. The demo
still needs work. Both counts rose and the peak wrist change rose from
41.59 to 48.27 mm. Retain the sleeve clearances at 86.918 and 181.45 s
while reviewing the floor tom to open hi-hat turn around 59.1 s.
On this score, sharing the lower hand's vertical travel with the shaft
cut wrist changes above 40 mm from 18 on the interim layout to nine
on the final pass, compared with one in v59. The nine events near
69.95 s dropped below 40 mm as the peak there fell from 46.86 to
31.41 mm. Eight remain at 59.108 s and one at
59.25 s. Compared with the interim pass, smaller changes newly exceeded
20 mm near 21.1, 98.1 and 103.4 s.

## Studio clothing

Use the [same seat panel](crossing-and-reach.md#studio-seat) and hold
the v59 demo poses fixed to isolate the clothing change. Sample 11 times
and one repeated seek per outfit. Test actual skinned garment triangles
against each thigh and sum the two sides. A garment vertex needs more
than 5% garment weight and a thigh vertex more than 15% thigh weight.
Counts depend on tessellation and repeated poses, so they measure
changes within the same mesh. They do not measure penetration depth.

Guiding separate sections along the thigh reduced the combined count
from 24,138 to 8,310. Of 108 poses, 84 improved and 24 stayed unchanged.
Almond Eye casual FBX fell from 98 to 17 per pose, with 17 on the right.
Jungle Pocket VRM fell from 291–292 to 97–99. The nine outfits retained
zero cushion intersections. A supplementary Jungle Pocket casual VRM
still had 43–174 cushion intersections. Replacing Gold Ship VRM with this
casual outfit gives 24,237 → 10,033 thigh intersections in the arm panel.
The local four-view comparison uses the two principal outfits.

## First playback

The grip owner builds its initial grid while workers sample theirs.
Workers return optional winning approach angles for unchanged hand
queries. The owner checks the inputs, solves the selected wrist again
and still tests the pair. The serial planner and older worker fallback
retain the full search. The graph also skips provably losing transitions,
and grip, rebound and forearm calculations reuse or bound repeated work.
All four serial prepared records and the full 120 Hz buffers agreed
byte for byte before and after the final optimization pass.

Repeat the [v59 first selection](crossing-and-reach.md#first-preparation)
on the same M4 Pro, 12 logical processors and 16 GB browser memory hint.
Use the Vite development harness, a new headless Chromium profile with
Metal at 1320 × 870 per trial and four consecutive 1.25 s idle readings
above 65%. Start after Jungle Pocket and the WAV have loaded in shared
mode with a +1.375 s offset and ending enabled. Time the first selection
of Transparent Girl 1 until both Play and Save are enabled. This excludes
startup, model loading and audio decoding.

| Planner | Trials (s) | Median (s) | Median worker reply (s) | Median reply to ready (s) |
| --- | --- | ---: | ---: | ---: |
| v59, previous series | 19.788, 19.607, 19.474 | 19.607 | 18.386 | 1.221 |
| v60 before the last shared arm adjustment | 17.911, 17.849, 17.879 | 17.879 | 16.628 | 1.247 |
| v60 final | 18.538, 18.377, 19.931 | 18.538 | 17.294 | 1.241 |

The first series cleared 18 s with little margin. All three final trials
exceeded it. The final median improved by 1.069 s against v59. Both v60
series used identical WASM and worker sources. Most variation preceded
the worker reply. The trials do not isolate a cause. Profile this phase
again before claiming a consistent 18 s result.

Seeking near the ending and playing reached 203.866 s. Repeated
selections took 0.149–0.230 s without a second planning job.
All six browser results matched standalone prepared bytes. A separate
Node worker harness also matched the serial results for the other three
scores using the production worker sources and release WASM.
