# Matched grip and full performance, v35

Local comparison against `3e461d1` on 2026-12-14 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and [draft #65](https://github.com/postmelee/drum-vrm/pull/65).
The [v34 measurements](full-performance-v34.md) define the prior checks.
The private model, WAV, measurements and rendered comparisons stay local.

## Fingers

Both index fingers of the preferred Jungle Pocket VRM had intermediate
and distal assignments. Each first joint existed in the skin but lacked
a humanoid assignment. The adapter skipped the entire finger. Restoring
the unique link before normalized rest capture also restores the measured
width and direction of the grip. The loader uses topology and skin
membership without reading the names of the model or its scene nodes.
Both VRM versions have anonymous-node tests. Ambiguous assignments,
branches and missing skin evidence stay unresolved.

[Yamaha's description of the fulcrum](https://hub.yamaha.com/music-educators/instruments/perc/a-guide-to-proper-stick-grips/)
and [Drumeo's hand position guidance](https://www.drumeo.com/beat/how-to-play-drums/)
inform the relaxed index curl. The numerical limits in the
[rig contract](../../specs/architecture/rig-contract.md#hands-feet-and-repeatability)
are authored choices. Inheriting rotation from the previous segment avoids
rolling the nail outward. A small allowance on the first segment reduces
the sharp bend at the fingertip. Grip preparation runs once on the model.

In shared mode at 64 s, both raw index middle joints bent 64°.
The little fingers bent about 28° there, up from 8.5° in the intermediate
version with only the missing links restored. Review used six views per
hand and a matched pair of close-ups. The source file was unchanged.

## Shared models

Using the same native score, evaluate 23,254 poses per model at 120 Hz
from −0.5 s, plus event times. Repeat the time grid in reverse. For the
nine local adapters, the browser checked 7,377 selected raw poses and
repeated 2,239 in reverse with zero bone or angle difference. All 15,534
planned non-beater tool contacts passed the 1 mm check (maximum 0.122 mm
rounded up). The sleeve measurement uses the [same torso and arm
proxies](full-performance-v34.md#layout-and-shared-movement) as v34.

| Measurement | v34 | v35 |
| --- | ---: | ---: |
| Preferred model, estimated sleeve overlap at 173.0202 s, mm | 94.1 | 19.1 |
| Mean overlap on 443 open-hat hits, mm | 19.04 | 16.30 |
| Alternate model, peak right elbow speed at 10.117 ± 0.025 s, m/s | 5.60 | 1.59 |
| Preferred model, right elbow speed at 64.000 s, m/s | 1.41 | 1.46 |
| Preferred model, peak left wrist speed at 107.415 ± 0.100 s, m/s | 2.08 | 2.06 |
| Peak wrist angle over nine models | 74.79° | 68.57° |
| Wrist samples over 60° | 108 | 56 |
| Elbow speed over 4.8 m/s with wrist below 1.8 m/s | 1 | 0 |
| Elbow / wrist second differences over 20 mm | 1,224 / 1,190 | 1,228 / 1,163 |
| Arm hits with estimated overlap over 50 mm, out of 11,763 | 997 | 985 |
| Hand / hand and hand / opposite forearm proxy overlaps | 14,499 / 678 | 7,294 / 602 |
| Largest non-contact tip error, mm | 14.83 | 5.30 |

The raised opposite stick at 173.0202 s now leaves room for the lower
wrist to move forward. Front and overhead views with the kit hidden
confirmed the forearm was visible in front of the torso. At 178.280 s
the preferred model still has an estimated 84.4 mm overlap. The 108
shared samples with stick distance below 12 mm at or after time zero
include the intentional count-in and were unchanged in count.
Inspect close rebounds near 75.1 s and the increase in
elbow second differences. Keep the reference kit and pedals fixed.

## Physical clearance and timing

A private Rust harness restored the 16 earlier numeric tracks with the
v34 transfer tag held fixed to compare reconstruction alone. It recomputed
diagnostics and evaluated both sticks, equipment and the ordinary torso
at 3,840 Hz. The four scores contributed 744,100, 118,081, 33,601 and
48,961 samples per profile. Across 3,778,972 samples there were zero
penetrations beyond 1 µm in all three categories. Minimum signed gaps
were +0.952, −0.979 and −0.982 µm respectively. The 11 fitted violations
on B, Seed-san and Twist cleared. All 16 diagnostic comparisons matched.
The total remained 592 correction arcs, including 26 small elbow swivels.
Discrete clearance does not certify continuous motion or garment clearance.

Separately, fresh v35 browser plans from development with the private
mix and from local production preview with the default skeleton matched
byte for byte. Compared with v34 only the planner version and checksum
changed in the native prepared data. The 744,100 native poses at 3,840 Hz
also matched byte for byte, with no physical penetration beyond 1 µm.
Reverse replay matched every float of the 23,254 poses and 1,726 events
used for the model comparison. All 1,720 hits and 2,135 contact records
remained intact, including the left-hand exit at 20.926 s and right-hand
crashes at 23.520, 26.115 and 28.709 s. The native diagnostics still
include 713 posture samples, 29 equipment proxy warnings and three
impact proxy overlaps. Planner v35 retains transfer format 11 and
requires fresh preparation for v34 data.

## First preparation

Two native builds with the v34 tag and identical clearance logic isolated
the CPU changes. Running both grips of both builds together at optimization
level 3 with 16 code generation units reduced the slower candidate from
52.72 to 50.53 s. Both serialized results matched their own baseline
byte for byte. The changes reuse target-dependent calculations and stop
evaluating a rejected trial when its accumulated cost already exceeds
the acceptance limit.

In Chromium on Apple M4 Pro, successive fresh development profiles with
the same model and WAV took 70.36 s on v34 and 68.15 s on v35 from
demo selection until playback and project save were enabled. A separate
v35 run took 68.43 s. Repeat selection took 0.14–0.15 s without another
planning request. Playback from near the end reached 203.867 s including
the 1.375 s offset and retained WAV tail. Local production preview took
69.33 s with the default skeleton and synthesized audio. These are individual
runs under varying load. The 60 s goal remains open.

The release Rust suite passed 370 tests and Vitest passed 402. Formatting,
Clippy with warnings denied, WASM, type checking and the web build passed.
No release or deployment was performed.
