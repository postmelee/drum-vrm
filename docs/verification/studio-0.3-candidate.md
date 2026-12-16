# Drum VRM v0.3.0 candidate review

Local review on 2026-12-16 KST for [PR #65](https://github.com/postmelee/drum-vrm/pull/65),
[#18](https://github.com/postmelee/drum-vrm/issues/18) and
[#23](https://github.com/postmelee/drum-vrm/issues/23). The application
source tested here is [d000e8b](https://github.com/postmelee/drum-vrm/commit/d000e8b34427880076eef203e7b5eec002d8352c).
The private npm package and lockfile identify the proposed release as
0.3.0. The planner identifies its motion algorithm as v49. The
[release policy](../release-policy.md) governs publication separately.

## What changed since the public build

The [previous Pages record](https://github.com/postmelee/drum-vrm/pull/64#issuecomment-6483189872)
identifies `6dea42f`. The public page served `index-DFaE_-HV.js` during
this review. Compare the same Posture study at 4.2 s in Korean at
1,440 × 900. The candidate puts the file and transport in the header,
moves the inspector choices to an icon rail and reserves more space for
the 3D stage. The piano roll folds into an overview. Repeat has explicit
start and end controls. The character inspector can reuse a shared
performance or fit one character. The WAV controls can retain an ending
past the last MIDI event. The [README illustration](../images/studio-v49.png)
uses only the procedural kit, reference skeleton and generated study.

Checks on an M4 Pro in headless Chromium used the production preview
under `/drum-vrm/`, with no private presets. English and Korean startup,
play/pause, seeking, switching language, dark mode, the character panel,
piano roll and a 2.5–8 s repeat selection were exercised. The document
width matched the viewport at 1,440 × 900 and 390 × 844. The narrow
viewport check does not establish mobile device or encoder support.

## Projects, playback and output

- The short demos saved and reopened at 4.2 s with 53, 82 and 193 hits
  for Posture study, Interpretation check and Studio Groove respectively.
  A copy with a deliberately different engine digest preserved the active
  performance at 2.4 s with playback enabled.
- Project downloads on the previous public build returned a warning on
  all three short demos in this environment. No old project file was
  obtained from those runs. Exact [project restoration](../projects.md)
  needs the original WASM engine. Retain source files and the matching
  build before changing versions.
- Transparent Girl 1 took 36.182 s to enable playback and saving in one
  production run during other checks. The 1,720-hit performance switched
  to AvatarSample_B, played and switched back to the reference skeleton.
  A local save reopened at 79.25 s in shared mode. Playback from the
  final second reached 193.8 s with the synthesized ending.
- The built-in exporter produced a 12.78 s WebM from Posture study at
  1,280 × 720 and 30 fps with VP9 and Opus. Four decoded views showed
  different performance poses. The decoded audio peaked at −2.6 dB.
- A separate private full-song review used the owner's preferred shared
  rig, the same v49 plan, review camera cuts and lighting in the browser
  scene, and an external FFmpeg mux with the original mix. The retained
  ending, +1.375 s offset and pre-roll produced 203.867 s of H.264/AAC
  at 1,920 × 1,080 and 30 fps. All 6,116 frame timestamps matched the
  expected cadence. Comparisons with the aligned WAV in 15 nonsilent
  windows on both 48 kHz channels found no additional sample offset.
  Decoded frames covered the count-in, groove, fills, crashes and ending.
  The model, mix, review video and local captures stay private.

## Reproducibility and scope

Local checks used Node 24.15.0, Rust 1.94.1 and wasm-pack 0.15.0.
Formatting, the locked workspace tests (441), Clippy with warnings denied,
the locked WASM build, 465 Vitest tests across 55 files, 14 Node tests,
TypeScript and the production build passed. The build reported a large
bundle warning. Rebuilding with the package version change preserved the
HTML, JS, CSS and WASM hashes. The local WASM SHA-256 was
`0e67fa2f182be8c652614dc2e2fd0cd8b17acb066780ef5bb3afefd64540150b`.
Use the reviewed main workflow artifact for any approved publication.

Regenerating notices for 19 npm and 21 Rust packages, three kit assets,
three character samples and one MIDI demo produced no tracked changes.
The 14 files referenced by public provenance matched their declared
sizes and hashes. Dependency versions and public assets are unchanged.
The production preview listed the reference skeleton and the three
public character samples only.

The [v49 comparison](hat-release-and-roll-wrists.md) records the dense
motion checks and tradeoffs. Review the elbow and wrist turns around
107–108 s in Andromeda and 36.493 s in Transparent Girl 1. Posture and
broad clearance warnings remain. A shared sleeve estimate can be within
0.029 mm of the torso. Idle time to Play averaged 34.506 s with the
private model and mix already loaded. Keep both motion issues open.
