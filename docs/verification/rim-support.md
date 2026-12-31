# Two-hand contact and rear pressure

Local run on 2026-12-31 on macOS, Node 24.15.0, Three.js and the
repository lockfile, using the audience worktree based on `6908a79`.
See the [current contract](../../specs/architecture/rim-support.md) and
[earlier floor results](crowd-contact.md). All input media, capture data,
studio pages, character files and rendered evidence stay private. The
synthetic tests use independently authored numbers.

## Floor and hands

The 257.5935 s private take used the same recording, score, five models
and 11 extracted movement clips. Studio playback confirmed the preferred
shared drummer. The floor produced seven openings with 228 listeners,
267 planned visits by 68 people and 251 observed visits by 65. The audit
found 97 completed crossings, 57 returning visitors, 45 matched phrases,
1,507 logged contact pairs, 471 central contacts and 570 single-arm reaches.

At 60 Hz, `audience:audit` checked 15,456 frames and 3,523,968 poses. All
nine checks passed. Minimum head, chest, wrist-to-other-head and ankle
distances were 0.284, 0.355, 0.202 and 0.135 m. Minimum ordinary spacing
was 0.491 m. Solo clearance was at least 1.310 m. Peak stance slip was
under 0.02 mm. These are joint and floor measurements.

Fifty two-hand catches involved 34 different receivers and 32 visitors.
Using the pit centre at onset, compare radius at compression with the
smallest radius from release to 0.65 s later. All fifty decreased, by
0.126–1.068 m with a median of 0.699 m. Both elbows flexed further inside
the contact than at the more flexed endpoint. The median extra bend across
100 arms was 33.3°. Forty-two catches transferred pressure through at least
two further contacts and 32 reached three.

| Depth | Traced links | Loaded hands | Recoil cue after touch |
| --- | ---: | ---: | ---: |
| 1 | 71 | 58 | 52–333 ms |
| 2 | 71 | 50 | 103–371 ms |
| 3 | 55 | 29 | 167–437 ms |

A depth counts successive contacts, including forks. The 197 transfers
include 137 reachable supporting hands. The others use recoil and stepping.
Eighteen catches had at least one three-link path with a planted palm on
each link. A branched path can qualify. Thirty-five catches had a fork.
For the selected straight chain the cues followed initial touch by 69,
145 and 202 ms. The front hold lasted 333 ms.

To isolate the recoil, set the relay impulses for just one encounter to
zero, retaining the same paths, reach targets, timings and other events.
Repeat for each encounter. Sample the upper chest at 120 Hz from seven
steps before each cue to 0.8 s afterwards. At or before the cue the largest
difference was 0.034 mm. All 197 recipients then moved at least 3.05 mm
along the impact direction within 208.4 ms. Peak displacement relative to
the control was 8.59–141.98 mm at the upper chest, with a median of 81.39 mm.
For each person, the more affected ankle moved at least 5.48 mm relative
to the control. In the selected chain, the first samples with 1 mm of
upper-chest displacement occurred at 77, 153 and 219 ms after initial touch.

The independent triangle test used a 120 Hz grid plus the exact load
boundaries and compression instants. The maximum target error was below
0.001 mm. Maximum intrusion during approach or release was 0.154 mm.
Material points chosen when the hand first loaded stayed within 0.096 mm
on the primary pair and 0.021 mm on the secondary contacts.

| Loaded surface | Hand samples | Max gap | Max depth | Max wrist bend |
| --- | ---: | ---: | ---: | ---: |
| Front | 3,544 | 0 mm | 0.178 mm | 82.62° |
| Rear | 3,572 | 0 mm | 0.158 mm | 75.81° |

The initial free-arm clearance pass reduced possible overlaps deeper than
9 mm from 2,536 to 34 at 24 Hz. After tuning the nearby sleeves and the
paths of the contacting arms, 48 of 237 hands used at least one custom
approach, elbow angle or withdrawal. With those paths fixed, the 339 folds
reduced the same proxy measure from 2,481 samples to one at 9.21 mm.

Two targeted follow-ups tested deformed triangle crossings. Around the
first pass's residuals, 48 of 251 arm and neighbour samples intersected.
Replaying those samples with the final plan left four. In a separate set
of 125 at-risk reaching arms and neighbours, 62 intersected before
adjusting reach paths. Three remained, all after release. These counts
can include adjacent instants of one sweep. The probes do not cover every
limb, shoe or garment. Bystanders can still obscure a pair.

## Portability and repeatability

- Isolated approach tests covered momentum in both axes, the no-pull
  release, blocked and oblique approaches, parent budgets at forks,
  three-stage timing and the depth cap. Moving synthetic garments included
  different body scales, gear, seeking and a deliberately impossible reach.
- Separate synthetic motion tests used two swells each at nominal 79, 108,
  135, 160 and 207 BPM, without a capture bank. A preliminary 108 BPM case
  reached 86.39°. Refitting the stance reduced that run's maximum to 82.32°.
  All 69 catches across the five profiles returned inward without an
  unreachable wrist or a bend above 85°. A weak 100 BPM profile produced
  no openings or catches. These probes exercised primary arm kinematics
  before the complete shoe and garment passes.
- A repeat build of the 12 dressed characters, movement cues and packed
  floor paths matched all 14 studio payloads byte for byte. A four-person
  regression covers an obstructed approach, loaded hold and withdrawal.
  Replanning after moving the obstacle away clears the detour.
- Saved all 50 short GLBs through the browser. Reimported the exact files.
  Across 7,150 loaded palm samples at 120 Hz plus load boundaries and
  compression, the largest gap was 0.072 mm and the largest intrusion
  was 0.243 mm. A denser 480 Hz check covered 26,376 samples across 100
  primary and 137 rear hand holds. Peak intrusion reached 0.300 mm, with
  the same maximum gap. For each hold, keep the barycentric coordinates
  of a material point on each skin fixed from the initial load onwards.
  The greatest separation of these paired points was 0.238 mm. The same
  limit held for the change in their offset in upper-chest coordinates.
  A synthetic case moved a palm tangentially by 13.8 mm with no gap.
- The private clip index has two preview angles for each action. Checked
  all 50 scene links, the selected GLB download, filtering and sorting,
  and 16 widths in both languages. The scenes are individual actions.
- Reimported the 40 s club, entrant loop and eleven individual actions.
  The 228-person clip carried 6,156 tracks, 10 catches and 46 rear links.
  The club seam was below 0.000001 per component. Maximum shoe intrusion
  was 0.316 mm and peak planted ankle error was 0.594 mm. Across 6,206
  loaded palm samples the maximum gap was 0.062 mm, intrusion 0.204 mm and
  separation of the same two material points 0.194 mm.
  Reset the clamped one-shot animation after reaching the seam before
  probing earlier times. The legacy six-person suite checked 37,991 poses.
- The standalone study loaded offline with no external requests. Repeated
  seeks reproduced identical rendered pixels at the selected event. Checked
  14 viewport widths in both languages, including 320 and 1,400 px,
  against horizontal overflow and intersecting groups of controls. The
  standalone buttons, timeline, keyboard help and GLB operation use the
  existing controls with no additional status overlay.
- Inspected a 29.5 s silent study with seven shots at 1080p60. It covers
  real-time catches and slower views of the palms, postural recovery
  and three successive supports. All 1,770 frames decoded in sequence.
  A 21.6 s three-view cut placed four examples in the dressed crowd beside
  their simultaneous isolated hands and rear reactions at one-fifth speed.
  All 1,296 frames decoded. Both movies had zero consecutive duplicate
  frames in the reduced-resolution comparison.
- Opened all 13 Pit Room actions offline and exercised the cameras, rig
  overlay, repeat seeks and both languages.
- In the interactive studio, chose **Follow catches** in both languages.
  Verified quarter-speed playback, the bass TAB panel and the cut editor.
  Saving the cut sheet, resetting a shot and loading the sheet restored
  the selected lens. A seek away and back reproduced the paused canvas
  exactly. At 320, 380 and 390 px, a separate touch viewport test found
  no horizontal overflow and confirmed the lower language button's target.

## Recording and checks

The concert edit used two eligible cuts for catches. The playback clock
places peak compression at 167.746 s and 225.994 s in these shots. The
camera check sampled the approach, hold and release for 15 distinct
sightlines. Inspected the assembled concert at 20 points and ten denser
samples around the two cuts. For the concert, the shutter took five samples
on 15,125 frames, 15 on 180 and 45 on 151.

Type checking passed. One run during media writes exceeded the 5 s limit
of the existing Rust message scan, as did its isolated retry. The complete
single-worker run then passed all 1,200 tests in 139 files with the original
limits. No change was made to the message test or its timeout.

The full concert and the dedicated crowd view each decoded to 15,456
frames at 1920 × 1080 and 60 fps. Neither had a consecutive duplicate
in a 160 × 90 luma comparison. Every presentation timestamp was within
0.34 µs of its place on the frame grid. Both encodes used the same
private recording. In each movie, all 64 audio windows peaked at zero
offset against the supplied MP3 after decoding to 16 kHz mono, with a
minimum normalized correlation of 0.997211. This tests delivery timing.
It does not measure note-by-note agreement between the score and recording.

Compared each movie with independently sought studio views at the nearest
video frame, using normalized luma correlation at 192 × 108. At the 15
selected compression times, the concert minimum was 0.970272 with a
median of 0.996468. For the crowd view, included the approach 0.31 s
earlier and the return 0.26 s later as well. Across those 45 samples the
minimum was 0.895085 and the median was 0.977639.

The offline screening page played both full edits and both short studies.
Checked 33 chapter choices and 160 combinations of film, width and language
from 320 to 1,400 px. All 16 paused switches between the two full edits
kept the same reported time. A running switch resumed playback and kept
the mute setting. The page switches sources, so loading can briefly
interrupt playback. Checked the separate 7.35 s preview through all 441
frames, including the cut from the real-time chain to three slower views.
