# Studio runtime

**English** · [한국어](studio-runtime.ko.md)

[Overview](overview.md) · [Architecture](README.md)

- [Band preparation and parts](#one-stage-for-independent-parts) · [Engine and browser](#boundaries) · [Song time](#song-time-and-track-evaluation)
- [Camera](#automatic-shots-in-drum-studio) · [Mobile controls](#mobile-controls-and-zoom) · [Gaze](#head-movement-and-gaze)
- [Lighting](#stage-lighting) · [Materials](#character-materials) · [Shadows](#shadows-and-seat-placement) · [Clothing](#clothing-around-the-seat)
- [Preview](#first-preview-and-plan-reuse) · [State changes](#state-changes) · [Home page](#home-page-and-studio) · [Language](#interface-language)
- [Interface](#interface-information-hierarchy) · [Compatibility](#compatibility-paths) · [Runtime environment](#runtime-environment)

## One stage for independent parts

[Drum Studio](../../src/main.ts) can finish a solo performance on its own. [Band Studio](band-stage.md) starts from Guitar Pro and a matching recording, with an optional matching MIDI. [String Studio](band-strings.md) edits one guitar or bass track from that prepared take. Each has its own entry point. The band can use the prepared performances or accept replacements from either editor.

```mermaid
flowchart TB
  G["Guitar Pro + optional MIDI"] --> P["Prepare a take"]
  W["MP3 or WAV"] --> P
  P --> T["Recording ↔ score map"]
  P --> M["Prepared parts and cast"]
  D["Drum Studio"] -->|Drum part or solo project| I["Validate replacements"]
  S["String Studio"] -->|String parts| I
  M --> I
  I --> R["Active performers"]
  T --> R
  R --> B["StudioStage at song time"]
  B --> V["Three.js scene and camera"]
  V --> X["Preview or export"]
  W -->|Original mix| X
  classDef core fill:#dbeafe,stroke:#2563eb,color:#10244b
  class B,T core
```

### From the recording to a frame

1. [Preparation](../../scripts/band-prepare.mjs) expands the score, checks the MIDI and maps score events to the recording. [Rust](../../crates/drum-engine/src/lib.rs) interprets MIDI and plans the drummer. The [fret planner](../../crates/fret-engine/src/lib.rs) assigns fingers to written strings and frets. Both run through the same WebAssembly build.
2. [Band Studio](../../src/band/stage.ts) converts the requested recording time to score time once. [StudioStage](../../src/studio-stage.ts) passes that instant to the performers and director. The crowd follows the recording. A seek can evaluate the destination directly. The renderer samples the same timeline for every output frame.
3. The [drummer](../../src/band/drummer.ts) applies the calibrated kit and pose. [String players](../../src/band/players.ts) fit the instrument, hands and strap to each body. A vocal line can drive a singer or a guitarist at the mic. The [director](../../src/band/director.ts) frames the resulting scene. A shot change leaves the music intact.

### What survives an edit

A bass player can move across the stage and keep the same TAB track, fingering and close-up target. [String edits](../../src/strings/session.ts) belong to score tracks. A [drum replacement](drum-part.md) keeps the band’s time map and cut identities. Changed drum accents can still affect how other players and the lights respond.

| Stored item | Scope |
| --- | --- |
| [Solo project](project-format.md) | Drum setup, edits, solo camera, playback position and references to local files. Exact reopening requires the matching engine and inputs. |
| [Drum part](drum-part.md) and [string parts](band-strings.md) | Validated performance data or track edits for a compatible take. Keep the source files for future builds. |
| [Offline build](../../scripts/band-studio.mjs) | The selected parts, models, stage settings, recording and engine at build time. This HTML contains private assets. |
| [Cut list](band-stage.md) | Camera choices at the take’s cut boundaries. Pass the file to the [renderer](../../scripts/band-render.mjs) to reproduce an edit. |

The next [project goal](../requirements.md#local-ensemble-and-direction) is to reopen these choices together. Today, a part opened in the tab affects its preview and browser export. Rebuild with the selected part files for a later command-line render. The [studio decision](../../docs/decisions/0007-band-studio-boundary.md) explains why the editors share a repository and runtime.

## Boundaries

The Rust engine is independent of Three.js objects and source model mesh names.
Its versioned performance plan separates source evidence, mapping, intent and controls
under the [MIDI interpretation contract](midi-interpretation.md).
The browser adapter measures a body's semantic joints, supplies a numeric profile,
and applies the evaluated pose to its own scene graph.

```mermaid
flowchart TB
  M[MIDI bytes and selection] --> W[Analysis worker]
  W --> P[PerformancePlan]
  A[Measured humanoid adapter] --> R[RigProfile]
  P --> E[Rust evaluator in WASM]
  R --> E
  E --> B[Absolute-time pose]
  B --> A
  A --> S[Three.js scene]
  P --> Y[Synthesis worker]
  Y --> C[Selected PCM and audio clock]
  WAV[Local WAV and offset] --> C
  C --> S
  S --> X[Fixed-frame export]
  C --> X
```

| Area | Implementation entry | Responsibility |
| --- | --- | --- |
| Parsing/planning | [Rust engine](../../crates/drum-engine/src/lib.rs) | SMF inspection, normalized events, assignment, deterministic evaluation |
| Browser engine | [engine.ts](../../src/engine.ts), [worker](../../src/engine.worker.ts) | Prepare off the UI thread and retain the validated evaluator in its worker for [long MIDI playback](audio-export-contract.md#first-playback-of-a-long-midi) |
| Humanoid | [rig-humanoid.ts](../../src/rig-humanoid.ts), [rig-vrm.ts](../../src/rig-vrm.ts) | Shared semantic bones, normalized/raw conversion and attached tool measurements |
| Layout/appearance | [kit-calibration.ts](../../src/kit-calibration.ts), [hardware](../../src/kit-hardware.ts), [library](../../src/model-library.ts) | Keep contact layout separate from replaceable drum bodies |
| Rendering/UI | [scene.ts](../../src/scene.ts), [main.ts](../../src/main.ts), [timeline.ts](../../src/timeline.ts) | Scene, controls and tempo/meter-based preview |
| Interface language | [i18n.ts](../../src/i18n.ts) | English, Korean and Japanese labels and explicit language selection; separate from performance data |
| Sound/transport | [synthesis.ts](../../src/synthesis.ts), [wav.ts](../../src/wav.ts), [audio.ts](../../src/audio.ts) | Synthesized or aligned WAV PCM and shared playback/export clock |
| Encoding | [export.ts](../../src/export.ts) | Actual codec probe, fixed frame times, mux, cancellation and cleanup |

## Studio and instruments

### Song time and track evaluation

Following the [studio direction](../requirements.md#studio-direction-and-development-principles),
the [transport](../../src/studio-transport.ts) supplies audio output time and the
[clock module](../../src/studio-time.ts) converts output seconds and video frame
indices to song seconds. The [stage](../../src/studio-stage.ts) passes the same
song time to each track's evaluator and display adapter, then draws once.
Playback, seeking and export use the same track path. Orbiting a paused scene
can draw without evaluating a new pose.

The drum and [camera](../../src/camera-track.ts) tracks share song seconds.
The drum adapter supplies the score, calibrated body and equipment to the director.
StudioStage knows no kit or pose layout. Editing a shot leaves MIDI interpretation,
motion preparation and audio intact. At each stage sample the drummer applies
the pose and moving contact corrections before the camera sets the view.
Studio uses that same posed performer for the seat, garment and shadow passes.
The camera never changes the common rig profile or strike targets.
[Band Studio](band-stage.md) also uses StudioStage to draw a local ensemble
of picked guitars, bass, drums and a vocalist. It has a separate director,
recording clock and offline entry point.

### Automatic shots in Drum Studio

The director uses tempo and meter changes, bar and four-bar starts, velocity,
gaps and upcoming runs. It reserves lead time for fills, alternates angles and
limits cutting by elapsed time. It starts and finishes wide. A short score under
four seconds stays wide. Live balances rhythm and details, Cinematic holds longer,
Drum cam favors details and Fixed uses a static wide shot. New sessions with
reduced motion start on Fixed. Intensity changes pace and camera travel.

### Crash focus and shot spacing

The director first reserves Crash focus for assigned crashes with velocity
at least 100 and enough room around the hit. It spaces these accents by at
least five pacing intervals or 12 seconds, whichever is longer. The lead
is 550 ms (800 ms in Cinematic). Focus moves for 400 ms (550 ms in Cinematic).

Additional pulls must be at least eight pacing intervals or 24 seconds,
whichever is longer, from song start, the closing wide shot and every
selected accent. Their minimum velocity is the upper median of assigned
crash velocities clamped to 88–100. The director tries the full lead first.
Where space is tight it can shorten the lead to 350 ms or hold the face
until the next rhythm cut. It preserves the opening and closing wide views,
detail cues and at least 200 ms on the face after the pull.

The director treats High angle and Overhead as one group. It varies repeated
elevated lead-ins and reserves a high-angle exit for a frontal lead-in with
no elevated neighbors. Other exits favor the struck side and less recently
used views, excluding the lead-in and the following scheduled shot.
These choices change framing only.

### Focus angles and depth

Within the shot, the director picks one of five approaches relative to
the struck cymbal. It excludes the previous three approaches and avoids a
raised view after an elevated shot. A hand detail favors a more frontal
angle, a rear view favors a low angle and velocity 110 or higher favors
a close-up. On alternate uses of an approach the initial track reverses
the move and shifts its center. The framing solver checks sight lines to
the head and contact point and fits both over the camera path.

For these shots, the camera and [focus pass](../../src/crash-focus.ts)
use the assigned hit target on the selected cymbal within 0.5 ms of the
marker. This tolerance accommodates editor rounding. An unmatched marker
or a shot without an angle uses the cymbal center. The pass pulls from
that point toward the posed head bone. It interpolates reciprocal
depth with a smoothstep curve on the song clock. One color and depth
render supplies the blur for each exposure sample. This screen-space
approximation cannot recover surfaces occluded by foreground objects.
Free inspection, fixed output and kit editing bypass the effect.

### Editing and locking shots

Only explicit regeneration samples new angles from eligible cues, varies
travel direction and shifts framing along each unlocked lens path. Fixed
keeps zero travel. Sampling ends before playback. Seeks, redo, project
restore and export use the stored shot values. Dragging or choosing a view
pauses playback and exposes shot controls beside the view presets. Pinning
saves identical start and end views and locks the shot in one history step.
Locking an edited move preserves both keys.

At widths up to 880 CSS pixels the editor shares controls between the
toolbar and bottom dialogs. Opening the roll or shot editor centers the
playhead and targets at least 44 pixels per three seconds up to 16× zoom.
Boundary buttons step by 50 ms, clamped to 100 ms minimum duration on
both sides. The outer edges and either edge of a locked shot stay fixed.
While inspecting a view, the editor's lock action pins the actual view.
Export and preview share the track's enabled flag. Selecting a fixed
video view pauses playback and keeps the current framing for the song.

### Framing and export guides

[Framing](../../src/camera-framing.ts) uses display coordinates and the visible
model's seated head and chest even in shared mode. Thirteen views combine pan,
dolly and elevation. The solver scores sight lines against body and kit spheres
at three travel positions and backs up to fit the subject in 16:9. It reuses
the correction throughout each shot. This estimates visibility and cannot
guarantee clearance for moving limbs, clothing, hair or stands. Explicit keys
use world positions, eased target and lens changes and a short spherical arc
around the target. Free orbit and inspection views suspend the director.

At widths up to 880 CSS pixels the preview fills the stage. With the camera
editor open, preview zoom is the smaller of 1 and the stage aspect divided by 16:9.
The centered 16:9 region keeps the export projection. The camera lane
and export panel show a guide over the canvas. Encoding uses unit zoom
and the original lens. The guide and preview zoom stay out of saved shots.

### Mobile controls and zoom

On mobile, View collapses the piano roll to a seekable overview. Edit opens
the roll and keeps a separate toolbar above the stage and playback controls
above the timeline. Collapsing only the camera lane keeps Edit active. Above
880 CSS pixels, the desktop transport and volume slider stay in place. The
view selector floats on a transparent toolbar over the 3D stage, including
while idle before a song is loaded. The toolbar reserves no canvas space.

Before loading a song, the mobile stage shows a view picker and the MIDI
and demo actions. The title, full screen, transport and roll appear once
a performance is ready. Preparation can still be cancelled. The initial
portrait stage uses 1.29× with a horizontal correction up to 10% of width.

Mobile View and mobile full screen use a [scale per lens](../../src/camera-framing.ts)
from 1× to 1.88×. Desktop full screen uses 1.05× to 1.68×.
Fixed views and explicit keyframes use unit scale.
The scale stays constant within a shot across seeks. Projection zoom is
capped at one and the image lifts by up to 7% of stage height. Temporary
orbits and presets suspend camera following without pausing playback.
They stay out of history, project files and export. Returning to the track
restores the directed shot or saved fixed view.

### Player view and full screen

The Player preset looks over the shoulder. For a head at (0, 1.46, 0.14) m,
the camera is at (0.48, 1.745, −0.125) m and targets (0.105, 0.94, 0.66) m.
Its vertical field of view is 66° and near plane is 0.04 m. Height adjustment
is limited to −0.06 through +0.13 m. The temporary viewing scale is 1.26×.
New keys use the stage layer. Legacy `player` keys retain head masking.

Full screen hides the roll. Playback and full screen controls fade after
3.2 s of inactivity. A stage tap toggles them, a second pointer or motion
over 6 CSS pixels cancels the tap. Keyboard focus or moving a mouse to the
top or bottom reveals controls. Transitions take 280 ms out and 160 ms in,
or no time with reduced motion. Scrubbing captures the pointer through
release, so crossing the roll cannot seek twice. It resumes a playing song
after the drag unless the playhead has reached the end.

### Head movement and gaze

[Head and eye movement](../../src/performer-gesture.ts) reads assigned hand
targets and dynamics in song time. Simultaneous hands share a weighted
destination. The head leads by 70 ms and eyes by 145 ms, blending within
600 and 360 ms respectively. Strong hits and phrase entries take priority,
with at least 360 ms between nods. A subtle breathing motion continues
through rests. Each blink favors quieter moments 2.8 to 4.72 seconds ahead.
These values are artistic defaults.

An available neck takes 34% of the added rotation. The head takes the rest.
Supported VRMs receive fresh gaze and blink values on every evaluation.
Shoulders, tools, feet, camera and physical motion stay fixed for a given
pose. The Character panel can disable this default for new sessions.
Reduced motion and kit editing suppress the gestures. Seeking needs no
accumulated state.

### Stage lighting

The [space preset](../../src/studio-environment.ts) belongs to the renderer.
**Clean** keeps the original neutral lights and solid background. **Studio**
adds a warm key, a cool rim, a floor tinted by the chosen background and
a procedural rug. The **Lighting** control scales scene lights from 0 to 150%
(default 100%). Unlit surfaces and the background retain their own colors.

**Concert** (amber key, blue rim) and **Cinematic** (warm side key, teal fill)
share Studio's floor, shadows, seat and character shading described below.
Their hemisphere stays at 1.25 at 100%, with key/fill intensities of 2.15/2.8
and 1.75/0.85 respectively. All four choices persist in the project view.
An absent space still opens in Clean.

### Kit surfaces and reflections

[Kit finishes](../../src/kit-finishes.ts) add lathe grooves to procedural bronze,
fine grain on coated heads, and separate reflection strengths for lacquer,
resonant heads and chrome. The three staged looks share a lazy, scene-owned
softbox reflection map and deterministic textures. Reflection intensity follows
the lighting slider down to zero. Clean restores the original materials.
Imported meshes and electronic pads keep their finishes. The shared metal
stands use the chrome treatment. Only the display hierarchy receives maps,
so measurements, contact surfaces and performance plans stay unchanged.

### Character materials

At 100% Studio uses a hemisphere at 1.25, a front-side key at 1.85 and a
rear fill at 1.15. Clean uses 2.2, 3 and 1.5. The white sky tracks the
lighting level for both material corrections below. Neither changes pose
evaluation, the source file or the kit's tone mapping.

- [Legacy MToon](../../src/vrm-materials.ts) qualifies only when the importer
  filled a missing shade map and the lit and shade colors and texture sources
  match. Both spaces bypass tone mapping on those surfaces, use a linear shade
  scale of 0.08, a shift of 0.03 and toony factor 0.2. The diffuse contribution
  is scaled by 0.65 in Clean or 1 in Studio and capped per channel at the
  painted color times the light level. Across linear luminance 0.30–0.85 a
  smooth transition restores 48–76% of that paint in Clean or 10–55% in
  Studio. Rim, MatCap and emission follow the diffuse mix. Only Studio adds
  a subtle light-dependent rim when the material has no rim color, rim map
  or MatCap texture. Outlines, expression bindings, explicit shade maps
  and VRM 1 materials bypass this correction.
- [Textured FBX Matte](../../src/fbx-materials.ts) uses 78% paint and 22%
  diffuse lighting in Studio with up to 4% extra paint at grazing angles.
  The same cap applies before occlusion and emission, without tone mapping.
  **Character → Material** also offers File settings and Texture only.
  Texture only ignores lighting. Live changes affect both camera layers,
  update `fbx.materialMode` and invalidate exported video. Presets and
  remembered import settings stay unchanged.

### Shadows and seat placement

Studio shares one filtered depth map between the player and the kit.
It covers a fixed 2.36 m square around the seated player. Preview uses
768 × 768 with a 1.725 texel filter radius. Export uses 1024 × 1024 with a
2.3 texel radius, retaining the same footprint. The renderer refreshes
depth on resolution, pose and caster changes and reuses it for stationary
orbits. Only [adjacent shutter samples](audio-export-contract.md#encoding)
may reuse depth across poses. Clean, zero light and scenes without eligible
skins skip the pass.

Opaque lit skins on the active camera layer cast and receive shadows.
Alpha-tested cutouts qualify. A transparent, unlit or outline group excludes
the whole skin mesh. Sticks cast onto [opaque playing surfaces](../../src/studio-equipment.ts).
The procedural snare head and upper hi-hat also cast toward the player.
The Studio cushion receives the same shadow. Its center sits 45 mm behind
the calibrated upper-leg midpoint. Its top is one average thigh radius
minus 6 mm below that midpoint, clamped to a 45–95 mm drop with a
70 mm fallback and a minimum height of 140 mm. The two-mesh throne is
display-only and appears with a visible imported player. It leaves the
human pose, camera bounds, equipment calibration and picking unchanged.

### Clothing around the seat

On the first Studio draw after calibration, the [seat drape](../../src/studio-drape.ts)
checks branches attached at the pelvis, including through FBX helpers.
Mapped human joints and their ancestors stay fixed. Candidate accessory
roots start at least 20 mm from the pelvis axis and 70–320 mm above the
cushion. A skin vertex with at least 50% influence from one branch bone
within the 66 mm cushion depth and 180 mm radius (including 11 mm
clearance) can swing the branch outward by up to 30°. For each branch,
use the vertex requiring the largest turn and aim away from the cushion
center through that vertex. This lets two branches supporting the same
seam lift it together even if their roots face opposite sides.

For profiles with body geometry, use the calibrated rest knees to lift
hanging panels over the thighs. A panel must have a qualifying skin
sample at most 60 mm above the cushion and its root at or above the
pelvis, inside the cushion's lateral span and less than 20 mm behind the
pelvis or farther forward. Subtract 80% of the panel's existing flare
(mean drop direction) from the thigh angle measured from vertical down.
Cap lift at 61°. Leave a central gap toward the snare halfway between
straight ahead and the knee bisector. Fade in from 10° to 18° off this
line and out from 24° to 56° outside the knee. If this lift exceeds the
cushion correction, steer three quarters of the way from the knee to
the panel bearing, at least 32° to the side.

Below the edge, the first joint at least 18 mm below the top counter-rotates to keep the
remaining chain hanging down. The renderer reuses the fit for shadow
and color draws and restores the original transforms after each draw.
This approximation needs separate accessory bones. It does not simulate
cloth or guarantee clearance of all triangles, legs or nearby equipment.

### Floor and equipment shadows

The first Studio selection creates two planes and one 768 × 640 texture.
Equipment shadows on the rug are baked when the accepted kit geometry
changes. They remain fixed during play. The floor stays outside camera
framing, picking and calibration. Preview and export share the setting.
Changing space or light preserves the camera, pose and prepared plan.

### First preview and plan reuse

While the app is busy before the first plan, draw the stationary preview
at most once per 100 ms. Orbit changes and resize reset this wait. Camera
transitions, playback, export and the plan sampling rate remain independent.

The latest validated worker result can also serve a repeated demo or
**Apply settings** request. Compare a private copy of the MIDI bytes and
the entire selection, profile and layout. Field order is irrelevant, while
array order matters. An exact match can reuse the live validated evaluator,
including after reimporting identical bytes. Serialized candidates require
independent validation. Replacing the file with different bytes, cancelling
or closing the tab clears reuse. See
[project restoration](project-format.md) for its separate identity checks.

## State changes

Changing the planning profile or calibrated contacts requires rebuilding the body-dependent
plan/evaluator while retaining original source events. Seat and target changes must
not leave a partially applied body/plan pair. Invalidate stale rendered downloads
when their underlying scene or plan is changed.

Appearance replacement does not change original hit timing, target positions or
synthesized sound. Intentional layout calibration changes kit contacts and the
corresponding event targets together. The [rig contract](rig-contract.md) defines
that boundary.

## Home page and studio

The [home page](../../src/landing.ts) shares the studio canvas and transport.
Studio Groove starts muted and stays paused with reduced motion. Orbit and zoom
on the home page leave the camera track and export framing unchanged. Entering
the studio clears preview framing and rewinds the demo. Open `?studio=1`
to skip the home page and demo preparation.

### Song links and bookmark guide

The headline describes the studio. **Play your song** groups the YouTube/Songsterr link form, bookmark installer, numbered help and MIDI import. Selecting or dropping a MIDI uses the same file checks.

Opening help starts the silent [bookmark walkthrough](../../public/guides/bookmark.mp4), which repeats after a short pause. The active step follows playback across its five chapters. Select a step or scrub to seek. Closing the dialog stops playback. Reduced motion disables automatic playback and repetition.

Clicking the saved bookmark on a Songsterr drum tab hands off the selected drum part metadata in a temporary fragment, converts the revision to MIDI inside the [bookmark worker](../../src/bookmark.worker.ts), and starts Studio with paired YouTube co-playback or synthesized drums, offering optional MP3/WAV drop waveform analysis.

The static HTML references a 1200 × 630 [social preview](../../public/drum-vrm-social.png) at the Pages URL. It shows the landing character and kit with an English headline matching the demo video style. The [model notice](../../public/characters/jungle-pocket-NOTICE.txt) applies.

### Demo preparation

Both production builds prepare the original Studio Groove at build time with the
current WASM, reference rig and studio kit. The home page fetches this one asset
in parallel with character setup. [EngineClient](../../src/engine.ts) checks the
MIDI, selection, rig, kit and prepared transfer before reuse. A missing or
incompatible asset falls back to planning. Starting an import cancels demo setup.

The landing fallback is Jungle Pocket. Saved defaults and preferred local presets take precedence.
The [30-second export example](../../public/demos/transparent-girl-1-excerpt-provenance.json) loops muted when at least 30% visible. Reduced motion disables autoplay. Leaving the area or entering the studio pauses playback.

### Import and first playback

Picking or dropping a file accepts one nonempty MIDI up to 10 MiB.
The landing page cancels pending demo preparation and transfers the canvas
only after the new performance is ready. A replacement is staged separately
so validation failures leave the previous performance available. Users can
press Play if autoplay is blocked. During [early playback](audio-export-contract.md#first-playback-of-a-long-midi)
of a long score, editing, saving and export wait for validation and a stop.
YouTube and Songsterr links open matching suggestions in Studio.
Static builds use the user's MIDI and the embedded player.
[Tab audio and shared timing](audio-export-contract.md#studio-youtube-preview)
use the same output clock as the camera track. The private demo requires a local launcher.

## Interface language

Both pages offer English, Korean and Japanese. The choice is stored as
`drum-language` in the browser. Without a saved choice, both pages use Korean
or Japanese for those browser languages and English otherwise.
`?lang=en`, `?lang=ko` and `?lang=ja` take precedence over
that preference. Switching languages updates the interface and the URL without reloading
the app, reimporting files, replanning motion or changing the playback position.
Language affects interface text and accessibility labels; it does not translate
user-supplied file names, track names or model metadata. MIDI source events,
performance timing, numeric settings and asset provenance stay unchanged.

## Compatibility paths

`Performance.from_json_with_profile()` and `evaluate_rig_at()` are the current
orientation-capable path. The older `from_json()`/`evaluate_at()` primitive path is
retained for compatibility and comparisons. Their buffer lengths differ; see the
[engine contract](engine-contract.md).

## Interface information hierarchy

Panels and import dialogs separate editable controls, concise live state, and
on-demand explanation. `ui-help.ts` supplies the same keyboard-accessible native
`details/summary` help component to static templates and dynamic dialogs. Help
must not contain required controls or blocking errors. One short description may
sit beside a control; technical limits and common operating guidance belong in
help. Model metadata/terms remain accessible in their own disclosure.

Completion messages use the existing dismissible notification; pending/error
states remain beside their action. Diagnostics show a localized code-based
summary, with the full original diagnostic, source context and seek action in
expandable details. Unknown codes keep their full explanation. This hierarchy
applies to every model and source, without model-specific visibility rules.

## Runtime environment

The web build uses single-threaded WASM and workers without requiring cross-origin
isolation. Vite's base is `/drum-vrm/`; generated WASM lives in `src/wasm/`, and the
production output is `dist/`. These are source/build responsibilities, not evidence
that a particular commit has been published.

[Audio/export](audio-export-contract.md) defines the shared time axis. Historical
MVP architecture and measurements remain in the [original architecture record](https://github.com/postmelee/drum-vrm/blob/66951cd69015e43cfe132a6ba61545b175a25412/docs/architecture.md).
