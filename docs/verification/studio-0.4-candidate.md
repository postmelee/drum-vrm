# Drum VRM v0.4.0 integration review

Local review on 2026-12-17 KST. The tested application merge is
`77b2ab068d025c2b07363395d5276cbae59bb39b`. Its parents are
`e1e9f536093b65d0d95f4f40c9101fd35e535bd8` (playing) and
`6c636ec5bf775776d027960cb1f86291d11b9898` (direction), with common
base `1a3a17188b5b235ba6c63fddc7ed741a0dd73391`. The follow-up commit
adding this record changes documentation only. Use the full reviewed
branch tip for any approval under the [release policy](../release-policy.md).

See the [draft notes](../studio-0.4.md). Scope covers parts of
[#13](https://github.com/postmelee/drum-vrm/issues/13),
[#15](https://github.com/postmelee/drum-vrm/issues/15),
[#18](https://github.com/postmelee/drum-vrm/issues/18),
[#20](https://github.com/postmelee/drum-vrm/issues/20) and
[#23](https://github.com/postmelee/drum-vrm/issues/23), plus local camera
direction. [PR #65](https://github.com/postmelee/drum-vrm/pull/65)
is earlier work. No integration PR, tag or publication. The recorded
Pages baseline is `faf021d` and the download remains v0.3.0 at `6b8a70d`.

## Build and scope

Apple M4 Pro, macOS 26.5.2, Node 24.15.0. Rust formatting, locked workspace
tests (486), Clippy with warnings denied, release WASM rebuild, Vitest
(556 in 61 files), TypeScript, Vite production build, notice generation
and documentation checks passed. The initial web run lacked generated
bindings. The full rerun used the rebuilt module. Vite warned about large
chunks and plugin timing. WASM SHA-256 in the build and the
[standalone v59 run](crossing-and-reach.md) matched
`32bc9e10dd9811110cead3229e81514c3713570295a4c75a506a8a673a651f1b`.
The application version changes to 0.4.0. The Rust library keeps its
independent version. No dependency, notice or public asset change.

The Git merge required no textual conflict resolution. In the scene,
the camera reads the displayed body while the engine keeps the common
profile. Camera movement does not select another grip, update MIDI or
replace the seat and garment passes. The stage applies the pose first.
Every exposure uses one song time per sample for both tracks.

## Four fresh inputs

Use the [v59 comparison setup](crossing-and-reach.md) and the
[director matrix](camera-director.md) with Live at 70%. Prepare the demo
through the browser worker and the other three from MIDI using serial
release WASM and the same kit, selection and profile. All four serialized
results matched v59 byte for byte, including onset times, hand choices,
targets and diagnostics. Common poses matched in both seek orders at
77,095 samples at 120 Hz and across both restore paths at 6,317 contacts.
The 120 Hz pose hashes matched the independent v59 records.

| Score | Hits | Live / Cinematic / Drum cam / Fixed shots | Peak shared wrist angle | Markers within 1 mm |
| --- | ---: | --- | ---: | ---: |
| Transparent Girl 1 | 1,720 | 48 / 35 / 57 / 1 | 59.09° | 15,534 / 15,534 |
| Andromeda | 677 | 36 / 30 / 45 / 1 | 59.57° | 6,089 / 6,093 |
| Tunnel | 978 | 31 / 20 / 36 / 1 | 58.96° | 8,289 / 8,802 |
| Drummer 5, 5/8 | 1,641 | 29 / 21 / 39 / 1 | 59.53° | 14,769 / 14,769 |

In Chromium all four styles gave identical forward and reverse views
at 5,016 hits without mutating the score. Live also reproduced the
combined camera, pose and rig markers at those times on Jungle Pocket.
Only the demo used full audio playback and video encoding.

The nine shared profiles reproduced their poses on reverse sampling.
The marker test includes planned non-beater contacts, including secondary
contacts. In Tunnel the same 57 ride events missed on every profile,
up to 85.197 mm for Jungle Pocket and 120.059 mm for Tamamo Cross in
festival clothing at 62.571366 s. Four Andromeda ride misses on that
outfit peaked at 13.553 mm at 108.300 s. Both reproduce prior reach
limits. Preserve the timing and investigate kit geometry next. Existing
body, posture and equipment proxy warnings remain.

Repeating the [eight sleeve windows](arm-flight.md#nine-shared-profiles)
found no sampled sleeve/torso intersections in 2,214 profile poses.
The Studio cushion check covered 12 samples including a repeated seek
on each of nine models, with the Gold Ship VRM in place of the second
Jungle Pocket outfit. All were clear with matching human transforms.
Almond Eye's skirt still overlaps the thigh in side views. These samples
cannot establish general cloth or skin clearance. In 12 matched views
on Jungle Pocket, Gold Ship and Almond Eye, cymbals, hair and arms
can hide hand detail. At 62.571 s in Tunnel Live shows the pedal.

## Browser and timing

Headless Chromium, Metal, 1320 × 870, 12 logical cores and 16 GB memory
hint. Use fresh profiles, the preferred Jungle Pocket in shared mode,
the local WAV and the [v59 idle threshold](crossing-and-reach.md#first-preparation).
Time selection to Play and Save enabled, excluding browser, model and
WAV load. Substitute the first parent's six changed existing TypeScript
modules through Vite for A. Use the merged modules for B. Order A B B A A B.

| Build | First selections (s) | Median (s) | Median worker reply (s) |
| --- | --- | ---: | ---: |
| A, performance only | 20.032, 19.373, 19.352 | 19.373 | 18.154 |
| B, integrated | 20.193, 19.537, 19.374 | 19.537 | 18.306 |

B was 0.164 s slower at the median than A and 0.070 s faster than the
historical 19.607 s median. One run of each exceeded 20 s. Other
verification work overlapped the first pair. Three trials do not isolate
a camera cost. B repeat selections took 0.147–0.162 s with one plan job
total per profile.

With Studio and Live, the full 203.867 s preview reached the WAV end
and all 48 shots. The 12,239 animation callbacks averaged 60.0 Hz.
Intervals were 17.5 ms at p95 and 22.7 ms maximum. Callback cadence
does not measure physical panel presentation. One Web Audio position
reading moved back 3.44 ms near 14 s, then advanced normally. The
[transport](../../src/studio-transport.ts) estimates audible time and
is unchanged by this merge. Export runs from frame indices.

For a separate comparison without audio pacing, draw all 6,116 centers with one
pixel readback per 30 frames. At the natural preview sizes a held view
took 14.502 s (1227 × 714) and Live took 14.280 s (1227 × 690).
Then set export mode and resize to 1280 × 720 before each sweep.
The held camera took 14.603 s and Live 14.349 s, including the return
to preview. These single runs exclude encoding and blur. The held view
keeps the last camera position when direction is turned off. At the
same 5,016 strikes the Stage preset and Live had identical poses and
contact samples. Two further 18 s playbacks, one per mode, showed no
backward clock reading.

Checked English and Korean at 1320 × 870 and 390 × 844. Short camera
labels collapse on mobile. Zoom or inspect the shot selector for detail.
Exercised drag, keyboard nudge, split/delete, lens selection, custom
endpoints, lock, style change and regeneration. No extra plan request
during edits. Reopened the 36-shot Cinematic edit and checked cut starts,
lenses, locks and saved start positions. A same-engine file without
cameraTrack reopened on Front with direction disabled. Engine mismatch
rules still apply. Playback wrapped from 10.7 s into the 9.85–10.85 s
loop at 10.169 s. Re-seeking reproduced the pose and view. Chrome 159
also played the production Posture study on the native skeleton.
No physical phone or screen-reader test.

## Private video

Rendered a new Studio performance with lighting 0.94, shadows, gestures,
Live and export blur. Original mix offset +1.375 s, pre-roll 0.5 s, ending
retained. All 6,116 exposure centers matched the frame clock. Across
30,580 draws no exposure crossed a cut. Eighteen peripheral samples matched
the center including pre-roll clamps. Camera position, target, FOV and pose
values agreed at 97 preview and output centers including both sides of
all 47 cuts. Preview is sharp. The exported exposure blends five draws.

Chromium produced VP9/Opus WebM. The first H.264 viewing conversion
delayed audio by 7 ms. Rebuilding audio timestamps from decoded sample
indices and trimming to the aligned buffer corrected it. The final MP4
decoded to 6,116 frames at 1280 × 720, 30 fps, 203.866667 s with 48 kHz
AAC. Compared with the WebM by frame index, mean SSIM was 0.99507 and
minimum 0.98840. Inspected a 16-frame sheet including the last frame.
For one-second windows at source 8, 53, 97, 153, 189 and 197 s, normalized
correlation at 8 kHz peaked at 1.875 s in all six cases (0.99677–0.99930).
Chrome played the MP4 after a seek into the ending. Private review
material stays local. Owner review is pending.

## Viewing and editing integration on top of f69e7c6

On 2026-12-17, Chromium ran Transparent Girl 1 with the preferred shared
Jungle Pocket rig and the original WAV at +1.375 s with its ending kept.
At 390 CSS pixels the Korean edit toolbar occupied a separate opaque row
above the canvas. The camera picker retained its themed glass panel.
At 1300 pixels the desktop view toolbar was transparent over the stage.
Reviewed light and dark captures and the English layout at 320 pixels.

The shoulder view at 100 s held across five seeks. Mouse and touch scrubs
crossing into the MIDI overview produced zero overview input events, both
paused and playing. Checked mute, idle fade, tap, mouse reveal and exit.
The 48 shots survived viewing and full screen unchanged. Pinned the shoulder
view, regenerated, exercised undo and redo, saved and reopened it. A legacy
project without a track reopened on its original first-person layer.

All 571 web tests, type checking and the production build passed. The build
retains a chunk size warning. The production preview also passed a View,
Player, Edit and desktop full screen round trip with the bundled demo and
default model. These checks used Chromium, without a physical iPhone or
Safari. The original export evidence above predates this UI revision.

## Desktop idle toolbar correction after 8cc3e6f

The previous check covered a prepared camera track. In Chromium at a
1512 × 845 review viewport, the idle toolbar still reserved 52 CSS pixels
above the canvas even though its background was transparent. After the
fix the toolbar and stage both start at y = 57 inside the app. At the
same zoom, the cymbal and performer extend behind the toolbar. Empty
toolbar space passes pointer input to the canvas and the view buttons
remain clickable. Checked both themes and English and Korean labels.
The 390-pixel idle layout still reserves a 54-pixel row on mobile.

## Mobile opening screen and viewing scale after 3108128

Chromium checked the view picker, MIDI chooser and demo launch on the empty
stage and the transition to playback. Reviewed Korean at 390 CSS pixels
and English at 320 pixels. No new notification channel was added.

Transparent Girl 1 with the shared Jungle Pocket rig and original WAV
used the expected scale at all 48 shot entries after the 0.5 s pre-roll.
At 390 × 844, sampled 48 times per shot (2,304 poses). Projected both
stick tips and 24 points around each of four nominal horizontal cymbal
circles. Wide shots at 1.88× (up from 1.68×) kept every sampled point in
frame. Only the pedal shot lost stick tips. Face, snare and pedal close-ups
still crop parts of cymbals. The samples approximate framing and cannot
establish mesh visibility, complete stroke coverage or occlusion.
The edit guide retained unit scale. Physical phone testing remains open.

## Home page and planner v62 on 2026-12-18 KST

Application snapshot `79c9f9014664d37c01e5c73904dbb789723638df` includes
the mobile and desktop work through `d92612e` and merge `ab5d799`.
The latter brings in all six motion commits through
`a026979151213b02095bc7a7e937ac38264487e2`, including
[ride reach](ride-reach.md) and [#71 wrist and elbow corrections](snare-swings.md).
The [release notes](../studio-0.4.md) describe this local candidate.
The Pages and download baselines above are unchanged. Review the final
branch tip including this record before deciding on publication.

### Build and entry paths

- On macOS with Node 24.15.0, Rust formatting, 503 locked Rust tests,
  Clippy with warnings denied, the release WASM build, 589 Vitest tests
  in 64 files, type checking, notice generation, production build and
  documentation checks passed. The production WASM matches the isolated
  motion handoff at SHA-256
  `239779e64b2b13defd73899cc876442b9273b536214c1b4c8d30a82cd18d9b33`.
  The local output includes build paths in source maps and compiler
  diagnostics. Keep it private and use the verified CI build for Pages.
  Vite still reports large bundles and plugin timing.
- The root serves the bilingual landing page with a live Studio Groove
  demo. It uses the release engine and ships no private concert, cached
  poses, link importer, browser extension, video player or local launcher.
  The bundled font license and service mark sources are linked in the footer.
- Chromium production checks used AvatarSample_B. At 320 CSS pixels an
  English MIDI selection interrupted a pending demo. At 390 pixels the
  Korean chooser rejected a text file, then opened Transparent Girl 1 and
  played it in View. At 1440 pixels the English demo entered the editor.
  The guide drew all five views. The placeholder controls were disabled
  inside an inert subtree. No external requests or page errors occurred.
  Direct entry and a forced landing chunk failure both opened the studio.
  Existing session feedback handles preparation and import errors.
  Physical phone and Safari testing remain open.

### Motion and camera

The integrated WASM restored all four frozen inputs. Normal and worker
restoration agreed at 6,317 contacts. Forward and reversed sampling at
120 Hz reproduced all 77,095 reference poses byte for byte. In the browser
the preferred shared Jungle Pocket rig reproduced view, pose and contact
samples in reverse at 1,720 demo, 677 Andromeda, 978 Tunnel and 1,641
5/8 strikes. The four director styles left each plan unchanged.

Using the matching reference event poses and integrated shared rig code,
all 45,198 planned non-beater markers across nine rigs were within 1 mm.
This includes all 57 Tunnel ride bells per rig, superseding the v59 reach
limitation for this kit. The marker screen cannot establish skin,
garment or full path clearance. Existing posture and path warnings remain.
Inspected wide, three-quarter, high and front views on Jungle Pocket,
Gold Ship and Almond Eye. Cymbals can obscure an arm or a stick.

Five regenerations preserved the locked interval and varied unlocked
shots. Checked undo, redo, the all-locked state, saved shot restoration,
and a project without a camera track on the matching engine.

### Preparation time

Under the [v59 sampling conditions](crossing-and-reach.md#first-preparation)
the first Transparent Girl 1 selection took 19.291, 20.783 and 20.083 s
after loading the preferred character and WAV. The median of 20.083 s
exceeds the historical v59 median by 0.476 s and misses the 18 s target.
These were separate sessions with different system load. A stricter
80% idle probe and one 65% attempt timed out before selection. Retried
at the original 65% threshold, requiring four consecutive samples.
The three second selections took 0.155, 0.157 and 0.161 s with no
second plan job. The isolated worker restore for that song took 1.306 s.
These measurements exclude home page startup. In the production checks
under concurrent load, the home page demo controls became ready after
about 14 s. MIDI import can interrupt demo preparation.

### Full-song verification

The new private render used the shared Jungle Pocket character, Studio
lighting 0.94, shadows, Live and motion blur. The browser worker result
matched the frozen Transparent Girl 1 plan. Reversed seeks and a loop
preserved pose and view. None of the 30,580 draws crossed a cut within
an exposure. The 97 checked preview and export centers matched exactly,
including both sides of the 47 cuts.

The new WebM was converted to a local H.264/AAC viewing copy with audio
timestamps from sample indices. Decoding confirmed 6,116 frames at
1280 × 720 and 30 fps, duration 203.866667 s and 48 kHz audio.
The WAV ending was retained. Six one-second windows at source seconds
8, 53, 97, 153, 189 and 197 all peaked at +1.875 s (1.375 s offset
plus 0.5 s pre-roll), with correlations of 0.9967 to 0.9994 at 8 kHz.
Reviewed 16 decoded frames including the ending. Private assets and
verification media stay outside the source tree.
