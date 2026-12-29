# Crash focus on the camera track

Local checks on the camera changes based on `f974f4a`, using Chromium
with WebGL on macOS. Keep the imported files, projects and captures private.

## Playback and editing

- In Live at 70%, the 1,720-hit Transparent Girl 1 demo with Jungle Pocket
  focused on the left crash at 132.257 s in the score. The 500 ms pre-roll
  put the marker at 132.757 s. Check the cymbal before the hit, the face
  after the 400 ms pull and the following high angle.
- With a second avatar and a 375-hit excerpt, a right crash at 19.518 s
  left little room before the next cut. The production build placed the
  shot at 19.468–20.953 s on the output clock. The high angle still had
  one second before the rear view.
- Dragged the marker, switched sides, set 650 ms and 79% blur, undid and
  redid the edit, locked the shot, regenerated and restored the saved
  project. The focus values and lock survived. Camera edits retained the
  performance plan. Checked split timing, fixed view and repeat seeks.
- Inspected English and Korean controls, including the Korean phone sheet
  at 375 CSS pixels. The sheet fit without horizontal overflow.

## Output

Inspected 120-frame silent clips around both accents with motion blur,
using the studio renderer and export shutter on the original song clock.
The export panel also produced a silent 46.6 s MP4 of the second excerpt
without motion blur. All 1,398 frames decoded at 1280 × 720, 30 fps.
These checks cover the camera and video path only. The real-time
[depth pass](../../src/crash-focus.ts) approximates lens blur using visible
pixels, so foreground edges can differ from a multi-view offline render.

The [unit tests](../../tests/crash-focus.test.ts), full suite (598 tests),
type check and isolated Vite build passed.

## Varying the surrounding views

Compared the automatic track from `87a95ab` with the revised director on
the same full demo in Live at 70%, Studio lighting and Jungle Pocket in
shared mode. All 59 shot boundaries, eight focus records and 13 view types
were preserved. No shot was manually edited. Counting Overhead and High
angle together, five pulls had elevated views on both sides before the
change and none did afterward.

| Output time (s) | Lead-in | Exit |
| ---: | --- | --- |
| 16.210 | Shoulder | Right angle |
| 34.399 | Left angle | Front |
| 51.422 | Overhead | Left angle |
| 76.696 | Left angle | Three-quarter |
| 95.783 | Shoulder | Wide |
| 132.757 | Front | High angle |
| 154.865 | Overhead | Front |
| 184.821 | Right angle | Left angle |

Rendered 6,116 frames with motion blur and retained the WAV ending.
Copied the prior AAC and chapter markers into the new MP4. The encoded
audio hash and chapter records matched. Decoded the entire file and
inspected four frames around each pull. Mono correlation against the WAV
at 8 kHz peaked at zero lag relative to the expected 1.875 s shift for all
eight accents and three additional windows near the start, middle and end.

## Adapting to the score's crash velocities

Compared the director at `ec949eb` with the revised selection on three
inputs in Live at 70%. Counts include only crashes assigned to a limb.
Simultaneous hits count separately in the velocity columns.

| Input | Assigned | Velocity ≥100 | Focus shots before → after | All shots before → after |
| --- | ---: | ---: | ---: | ---: |
| Transparent Girl 1 | 82 | 82 | 8 → 8 | 59 → 59 |
| OMOIDE, 4:10 edit | 36 | 10 | 1 → 5 | 54 → 58 |
| OMOIDE, full score | 58 | 19 | 2 → 9 | 85 → 93 |

The 4:10 edit had 26 assigned crashes at velocity 95 and ten at 111.
Of the ten, five left too little of the preceding shot, one overlapped
a fill, two fell inside the spacing limit and one was too near the
ending. The new pass used 95 as the minimum and kept additional hits at
least 26.88 score seconds from selected hits. The serialized Transparent
Girl 1 track matched the baseline exactly.

Checked 270 seeded variations across the three inputs, Live, Cinematic and
Drum cam, sampling 30 intensities per combination. All previously selected
hit times survived. Across 1,584 focus shots, each had at least 350 ms
before impact and 200 ms after the pull. No elevated pair surrounded
a pull and no exit matched the preceding view or the next scheduled view.

The 4:10 browser run used the same shared rig, Studio kit, score and
recording time map as the previous render. No camera shots were manual.
The first three new pulls used velocity 95. A shorter lead let the last
one use a velocity-111 crash without cutting the preceding rear view short.

| Video time (s) | Lead-in | Exit |
| ---: | --- | --- |
| 40.283 | Left angle | Right angle |
| 71.042 | Hands | Front |
| 101.100 | Hands | Left angle |
| 165.529 | Shoulder | Three-quarter |
| 199.008 | Rear | Wide |

Rendered 14,991 frames at 1080p60 with motion blur in a private export
harness. The track snapshot stayed unchanged and WebGL reported no error.
Decoded the MP4, inspected the lead, cymbal, face and exit for each pull
and checked 20 frames across the song including the opening and last frame.
The copied AAC started at zero and matched the earlier edit's packet hash.
The type check, all 601 tests and an isolated production build passed.

## Framing the strike

Compared the revised director with `64e8305` on Transparent Girl 1 and
both OMOIDE edits. For each score and each moving preset, ran the default
70% intensity and 30 seeded variations. Across 279 tracks and 1,663
focus shots, all hit times, cymbal choices, shot boundaries and non-focus
shots matched. No approach repeated within the previous three pulls.

At the start, impact, end of the pull and end of each shot, projected
the assigned target and nominal face into a 16:9 camera using the shared
reference layout. Both stayed in frame, within 0.78 of the center in
normalized device coordinates on each axis. This checks the framing
geometry. A moving sleeve or stick can still briefly cross the face.

For the full OMOIDE recording, confirmed the shared Bocchi model, Studio
lighting and Live at 70% in Chromium. The director produced 93 shots.
Eight of the nine selected hits were on the right cymbal, seven at the
same target. Kept the actual cymbal even on repeated hits.

| Output time (s) | Cymbal | Approach |
| ---: | --- | --- |
| 37.214 | Left | Profile |
| 68.094 | Right | Across |
| 98.162 | Right | Raised |
| 162.575 | Right | Close |
| 196.046 | Right | Low |
| 226.787 | Right | Profile |
| 276.072 | Right | Across |
| 306.470 | Right | Close |
| 368.676 | Right | Raised |

Validated and reloaded the serialized camera track and visited the shots
in reverse order. All 36 sampled images matched pixel for pixel at
1280 × 720. The type check, 605 tests and isolated production build passed.

Decoded the 24,506-frame 1080p60 render with motion blur. Reviewed the
lead, strike, face and exit for all nine shots. The copied AAC matched the
previous file's packet hash. Correlation against the recording peaked at
zero lag at all nine hits and ten other windows sampled at 8 kHz. A silent
side-by-side comparison showed the same 927 source frames at half speed.
