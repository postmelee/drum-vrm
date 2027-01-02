# Crowd movement in a local band take

Work based on `dd739e25c5e7`, reviewed on 2026-12-29 and 2026-12-30 UTC
with macOS 26.5.2, Node 24.15.0, Three.js 0.186.1, Vite 8.3.5,
Playwright Core 1.63.0, Chrome and FFmpeg 8.1. See the
[implementation contract](../../specs/architecture/band-stage.md) and
[visual references](../research/club-floor.md). The recording, score,
models, generated GLBs, frames, viewer and films stay local.

## Music response and movement

The prepared take used the existing recording clock, MIDI plan and picked
notes. The selected drum avatar matched the preferred private model.
A build without the audience retained 64 cuts and omitted all three crowd
lenses. A reverse seek in that build reproduced the same image. The build
with the audience kept all 64 cut boundaries and 228 people. All seven
pit overview frames inspected a second time after other views had
identical JPEG hashes. The offline Korean and English checks covered
playback, camera selection, a saved edit, a compact layout and seeking.

A clean build of the private studio matched the original HTML byte
for byte, including all 25 embedded inputs. Both Chrome sessions repeated
their seven pit overview hashes on a second visit. Across browser sessions,
27 of 39 distinct 1280 × 720 JPEGs matched. The other 12 had differences
in at most 282 pixels per image after JPEG decoding. The largest mean
absolute channel difference was under 0.00047 on the 0–255 scale.
Use pose values for exact seek tests across machines.

With no score events, six 18 s stationary noise tests at different
amplitudes each produced zero openings. In a 90 s test with a single 4 s
rise, the floor opened once. After adding the low-contrast gain taper,
the 5,152 entries of each of the four response arrays and all seven
intervals in this take matched the values used to render it exactly.

The build identified seven sustained passages, starting and ending at
8.30–21.00, 28.70–38.10, 66.20–81.40, 111.60–149.65, 159.55–173.65,
189.10–226.15 and 231.60–251.15 recording seconds. These intervals are
the result of the response calculation for this input. The opening begins
before each sustained passage and the return continues afterwards.

| Recording time (s) | People in the central ellipse | People in the front strip |
| ---: | ---: | ---: |
| 2.05 | 36 | 29 |
| 8.50 | 21 | 33 |
| 12.45 | 4 | 37 |
| 22.00 | 10 | 35 |
| 26.50 | 35 | 30 |

The fixed ellipse is centred on X = 0, Z = 7.95 with radii 2.65 and 2 m.
The strip includes Z up to 5.5 m. Counts use the path origins. The front
strip stays populated while the middle clears. Sampling the seven
passages at 12 Hz gave a minimum of 3–4 people in the same central
ellipse during each passage, with 32 or more at the front. In the six
seconds after each passage the central count reached 33–39.

People differ in height, preferred side, role, stride and response delay.
The 228 distinct delays ranged from 26.69 to 347.67 ms. Four dancers
used 96 phrases drawn from seven moves. The pose planner tucked arms
over 2,940 time intervals and adjusted 7,111 footfalls, including extra
clearance during 936 swings.

## Physical checks and limits

The command `npm run --silent audience:audit -- take` evaluated the
embedded paths at 60 Hz, covering 3,523,968 individual poses.
The inspection examined 34,751,956 neighbouring pairs whose path origins
were at most 1.85 m apart. The smallest distance between origins was
0.457 m. When either dancer was in a solo, the minimum was 1.352 m.
No sampled ankle target exceeded 0.1 mm of IK error. No sole marker
fell more than 1 mm below the floor. The largest drift in 2,453,191
consecutive flat support pairs was 0.00634 mm.

The pair check used the mean body scale to adjust thresholds of 226 mm
between head markers, 300 mm between upper chests, 170 mm from a wrist
to a neighbour's head and 128 mm between ankles. Each recorded zero
samples below its threshold. An additional scan tested three points along
each shoe with a scaled 112 mm threshold at 60 Hz. The scan found no
overlap in 17,704,432 pairs within 1.28 m. These are discrete marker
checks. Sleeves, hands, individual toes or other surface details can
still intersect, especially between samples.

The foot planner solved nine-second blocks with 1.2 s handles on both
ends. Comparing those footfall offsets with a single whole-song solve
gave three differences, each at most 0.142 mm. Peak resident memory
in this experiment dropped from roughly 2,659 to 772 MiB. System load
and the input affect these results.

The three new solo actions were sampled with each of ten new appearances
at 120 Hz, for 15,840 poses. The local triangle checks found no crossing in
the selected hand, forearm and opposite-leg region pairs. The largest
horizontal reach from the rig origin was 1.105 m. The highest point of
the jump was 2.393 m above the floor on the reference rig. The authored
slam reaches 88 degrees of trunk inclination. The poses are manually
keyed interpretations of motion seen in concert footage.

A separate pass followed the four central dancers at 120 Hz and 18
other listeners at 60 Hz during the recording. It sampled 401,856 poses.
The highest ankle marker reached 1.252 m during a kick and
0.340 m in the surrounding group. Peak hand travel in the central
group was 15.17 m/s between samples. These are animation measurements,
with no inference about the speed or force in the reference footage.

## Reimporting the portable files

`npm run audience:live:check` reloaded each exported GLB, checked
the skin weights, joint targets, key times and quaternion continuity,
and evaluated ankle markers against the planned foot contacts.
The group used a 60 Hz check, the quartet 180 Hz and each solo 480 Hz.

| Clip | Seconds | Tracks | Planted samples | Max ankle error (mm) | Max sole penetration (mm) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Club | 40 | 4,788 | 554,744 | 0.511 | 0.284 |
| Quartet | 40 | 84 | 35,199 | 0.429 | 0.316 |
| Windmill | 4.4 | 21 | 3,086 | 0.068 | 0.014 |
| Slam | 4.4 | 21 | 3,242 | 0.114 | 0.013 |
| Rebound | 4.4 | 21 | 2,743 | 0.239 | 0.118 |

The 123,858,692-byte group file had 5,016 bones and 5,652,185 keys.
After accounting for quaternion sign, the largest component difference
across the loop boundary was below 3 × 10⁻¹⁷. Placement points stayed
at least 0.484 m apart in the group and 1.497 m apart in the quartet.
The Khronos glTF Validator 2.0.0-dev.3.10 reported no errors, warnings
or information messages for any of these five files. The earlier
eleven files and a separate clean rebuild both passed the legacy
37,991-pose check.

A clean export in a separate directory reproduced the bytes of all five
GLBs. The compiled viewer script differed only in its seven source path
comments. The offline viewer check covered all five clips, three camera angles,
joints, reduced motion, single-frame stepping, slow playback, portrait
layout and the two languages. Returning to the first export frame
after sampling the four other clips reproduced its pixel hash.
The silent 22 s close-up edit from the GLBs contained 1,320 frames
at 1920 × 1080 and 60 fps. A second, silent one-shot preview flew
around the group for a complete 40 s cycle, for 2,400 frames.
The exported scene and camera at 0 and 40 s yielded identical JPEGs in
the same session. Both edits decoded successfully. The maximum packet
timestamp difference from the expected grid was under 1 µs.

## Reviewing the edited movies

The full edit used 64 shot intervals. A 46 s alternate edit started
at recording second 108. A continuous 28 s pit overview started at
zero. The two edits used the five-sample shutter. The overview used
single samples. All three outputs were 1920 × 1080 H.264 at 60 fps
with AAC audio from the supplied recording.

| Output | Video frames | Correlation windows | Minimum correlation | Maximum absolute audio lag (ms) |
| --- | ---: | ---: | ---: | ---: |
| Full edit | 15,456 | 64 | 0.997211 | 0 |
| Pit edit | 2,760 | 13 | 0.998946 | 0 |
| Opening | 1,680 | 8 | 0.997571 | 0 |

The source hash matched the local recording. FFmpeg decoded the
recording and each movie to 16 kHz mono PCM. The check compared 1.26 s
windows at the corresponding recording offset within ±300 ms. It skipped
near-silence. The maximum video packet timing error was below 1 µs.
These measurements check export timing. They cannot isolate individual
instruments or determine how closely the score follows each transient.

The visual review included contact sheets, close-ups and opening and
closing moments. Across the five movies, every frame decoded and no
two adjacent 160 × 90 luma samples were identical. The local, bilingual
playback page linked each movie and GLB. Checks included all seven
jump points, a return from 11.60 s of the close edit to 119.60 s of
the full one, stepping, playback through the end, half speed, repeat
and compact layouts. The enlarged in-page player worked when native
fullscreen stayed inactive in headless Chrome.

Type checking passed. Vitest passed 1,132 tests in 129 files. The
documentation checker found no structural or link errors.
