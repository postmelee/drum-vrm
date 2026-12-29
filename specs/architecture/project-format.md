# Local project format

**English** · [한국어](project-format.ko.md)

[project.ts](../../src/project.ts) owns schema 1 of `drum-vrm-project`.
The app validates and downloads the same compact UTF-8 JSON, with a 32 MiB
limit on both save and open. Saving and relinking keep files local.
See the [user workflow](../../docs/projects.md).

| Field | Responsibility |
| --- | --- |
| `format`, `schemaVersion`, `engineModuleSha256` | Container identity and exact WASM binary used for replay |
| `plan` | Full schema-2 performance plan, including selected source messages, interpretation, controls, original timing and assignment |
| `selection` | Tracks/channel, mapping profile, count-in choice, hi-hat policy/aperture, omitted source IDs and manual hand overrides |
| `profile`, `motionMode`, `rig` | Planning profile, choice of shared or fitted motion, and native/VRM/FBX character source |
| `calibration`, `kit` | Seat and palm settings and physical layout for the planning profile |
| `assets` | Kind, display name, SHA-256, byte size and optional drum-piece ID; never a fetch URL or embedded binary |
| `appearance` | Bundled preset and per-piece procedural/library/imported choice, finish, explicit `finishOverride`, scale and rotation. A displayed default color must not tint original library/imported materials unless it was chosen as an override. |
| `camera`, `hitResponse`, `view` | Actual camera position/target, view mode, feedback, theme/background, visibility and piano-roll zoom |
| `youtube` (optional) | `videoId` (11 ASCII letters, digits, underscores or hyphens), finite `offsetSeconds` from −360 to 86400 and finite `tempoPercent` from 50 to 200. Optional `points` stores 2–64 ordered `{midi, video}` pairs in seconds. Validate every adjacent segment and recompute the first-to-last fit on load. Reject inconsistent settings. Restore offline until explicit connection. No media bytes or share parameters. |
| `audio`, `outputTime` | Synthesized/WAV choice, explicit song-time WAV offset, optional `keepEnding` boolean (default false, WAV only), volume and output-time playhead |

Optional `cameraTrack` stores enabled state, style (live, cinematic, drums or
fixed), intensity from 0 to 1 and 1–3,100 ordered shots in song seconds.
Starts begin at −0.5 and leave at least 0.1 seconds per shot through the
frame-rounded MIDI output end. A shot stores its lens, signed motion from
−1.5 to 1.5, manual and lock flags, and optionally both validated camera
keys for a manual edit. Missing tracks retain the saved inspection view
with direction off. Reopening restores both flags and all saved keys.
Regeneration preserves only locked intervals, including their exact boundaries,
lens, motion, framing offset and keys. Optional shot `offset` defaults to 0.
The sum of its absolute value and half the absolute motion must be at most
0.75. This keeps both endpoints on the fitted lens path. The manual flag
records an edit without protecting it.
This rule applies to Regenerate, style and intensity changes, and camera
regeneration after replanning the same score within its new duration.

Only the `crashFocus` lens requires a `focus` object. It stores `piece`
(`crash` or `crashRight`), `at` in absolute song seconds, `duration` from
0.1 to 2 seconds and `blur` from 0 to 1. The editor displays `at` plus
pre-roll. A split copies the absolute anchor into both shots, so the pull
can start outside a fragment without restarting. Custom view keys can
coexist with focus. The optional `focus.angle` stores the generated approach
(`across`, `profile`, `raised`, `close` or `low`). Framing and depth are
derived from the current layout and score. Omitting the angle preserves
the original bell-centered shot. Earlier projects need no migration.

[Camera edit history](../../src/camera-history.ts) is local to the open
performance. Only the current state is serialized. Undo and redo cover up to
50 changes, including regeneration, style, intensity, boundary moves, splits,
deletions, locks, lens and key edits. One committed change is one step.
An unchanged result consumes no step. A new change clears redo. Restoring
a step evaluates the track at the current playhead or restores the inspection
view if direction was off. Seeking and orbiting alone add no steps. Loading,
clearing or replanning the score resets both stacks.

Optional `view` fields are `space` (`clean` or `studio`), `lighting` (0 to
1.5) and the booleans `gestures` and `motionBlur`. Missing fields restore
Clean, 100%, no head or eye gestures and sharp export for older projects.
New sessions start with gestures enabled. Changing these fields leaves
the prepared plan intact.

The project preserves selected MIDI messages and derived motion data. It is **not**
the privacy-minimized review report and should not be published as if it contained
only settings. It excludes raw input files, audio PCM, model geometry and asset
permissions. Hashes establish same-content relinking, not authorship or reuse rights.

Both the project and the separate [review report](../../src/performance-review.ts)
use the track and channel selection that prepared the performance. Pending UI
edits enter neither file until applied. Review schema 1 stores the zero-based
channel as a string or `all` and omits individual source IDs from the selection.
The review's `setup.motionMode` and `setup.displayedRig` identify how the
displayed character relates to the planning profile.

## Snare stroke review

The optional `strokeEdits` array stores one visual override per unique eligible
source event. Each entry has `id` (source event ID), `choice` (`flam` or `double`),
integer `gap` (20–75 ms) and integer `strength` (10–100% rebound). Original means
no override. Revalidate against the active plan when changing rigs or replanning.
An assigned center snare needs at least 125 ms since the previous hand strike
and 180 ms before the next. Pedal notes do not occupy hands.

[Local analysis](../../src/stroke-analysis.ts) uses the tab recording limits
(12–420 seconds, 100 MiB), a 16 kHz mono copy and recording alignment when available.
Without a match, the search assumes matching clocks. Two peaks with a valley in
the snare body band are review candidates. Decay or overlapping sounds can
produce similar peaks. The waveform and reference loop use the local audio anchor.
Neither sound nor timing evidence identifies the hands.

[Playback and export](../../src/stroke-motion.ts) keep the original contact and add
a gesture on the opposite or same hand after the chosen gap. The attached pose
is sampled by absolute time. MIDI, planner diagnostics, synthesis and export
audio stay unchanged. Exclude reference audio, waveforms, automatic candidates
and review speed from project data. Restored edits loop silently until reanalysis.

The [review player](../../src/stroke-playback.ts) pauses the song. It previews up
to 320 ms before and 360 ms after a strike, clipped to the recording boundaries.
Selecting a gesture starts two passes at the current rate (initially 0.5×).
Repeat is independent of play and pause. Disabling it finishes the current pass.
The preview camera uses the hands lens in a separate render camera. Neither
the saved camera nor the playhead moves while reviewing. Closing ends playback,
resets repeat and restores the song view. Choice, spacing and rebound changes
apply immediately and survive closing.

## Motion and character

New projects record `motionMode`. The browser checks that the resolved mode,
the character source and the saved profile ID agree.

| Mode | Profile used to prepare and validate motion |
| --- | --- |
| `shared` | Native skeleton (`humanoid-native-v1`) for every character. A VRM or FBX follows the prepared motion. |
| `fitted` | Selected character, identified by `vrm1:<sha256>` or `fbx:<sha256>` using the model file hash. With no model, the native skeleton still drives motion. |

Older schema-1 files omit this field. They reopen in `fitted` mode for VRM
and FBX and in `shared` mode for the native skeleton. When no model is
present, an explicit choice still determines how a later model is attached.
In both modes, `rig` determines the required model, textures and FBX settings.
The browser rechecks the original files, rebuilds the character and compares
the entire calibrated **planning** profile on restore. In shared mode, the
profile's body envelopes describe the native skeleton. They cannot certify
clearance for the character's hands, footwear or clothing.

## Restore transaction

The browser checks schema/version, finite bounded settings, required piece identities,
unique asset references and consistency between selected policies/layout and plan.
The renderer and project validator use the same layout comparison. Object key
order, an omitted default instrument and numeric round-off up to `1e-10` are
equivalent. A changed contact position or playing surface outside that tolerance
prevents saving or reopening the inconsistent project.
Missing references leave the active session intact. Relinking matches SHA-256 and
byte size; a renamed identical file is accepted, a same-name modified file is not.
MIDI is required even though the plan retains selected messages, so later track and
mapping edits still have the original input. WAV/VRM/FBX/selected images/custom GLB are required only
when used by the project. Bundled drum geometry comes from the app's own preset assets.

The same tab can reuse its last validated worker response when the complete
plan, normalized layout and measured profile match the cached inputs exactly.
The candidate owns a separate evaluator and still goes through source and asset
checks. It never borrows the active instance. A fresh tab prepares the project
again. The worker payload is never written to the project.

Before committing, the app re-parses the matched MIDI and compares retained source
events, timing maps, interpretation and controls with the saved plan. It constructs
the actual rig, reapplies calibration, checks the planning profile, asks Rust to
validate/rebuild the performance, decodes WAV and prepares all external drum geometry.
The candidate evaluator checks the saved pose on the incoming rig. The browser
keeps the current evaluator, audio, character and original drum sources until it
has rebuilt the hardware and configured that rig. On failure during appearance,
equipment or rig preparation, it discards the candidate and restores the previous
kit and score. This reuses the existing renderer. It does not provide crash recovery
or rollback of an unexpected UI failure after the ownership transfer.

Rust remains authoritative for plan/rig validity. The browser does not accept stored
limb assignments, velocities or controls merely because the JSON parser succeeded.
The source/mapping/intent boundary remains in [MIDI interpretation](midi-interpretation.md);
WAV alignment remains in [audio/export](audio-export-contract.md).


Saved profiles include optional numeric body envelopes, not mesh vertices. The browser validates their bounds and compares the restored measured profile; reopening does not rerun automatic layout fitting. Optional equipment body rotations round-trip with their local half-extents and planning-relative centres; omitted rotation keeps the legacy identity interpretation rather than being inferred from appearance. Old files without geometry retain their original schema interpretation, but exact engine-hash compatibility is still required.

## FBX project settings

Schema 1 also accepts `rig: "fbx"` with a required `fbx` object containing
`bones` (semantic names to stable child-index paths), `metersPerUnit` and
`textures` (material traversal indices to normalized companion basenames). Optional
`materialMode` accepts only `original`, `matte` or `unlit`; omission in older
projects restores automatic file settings (`original`). The choice is applied with materials/textures
without changing bones, body measurements or the performance plan. Original mode
also receives the [FBX contract](rig-contract.md#fbx-import) specular-factor correction.
Native/VRM projects omit this object. The original FBX has one `fbx` asset reference;
selected PNG/JPEG files use distinct `fbxTexture` references. At most 77 total asset
references and 64 FBX images are accepted; selected image bytes total at most 50 MiB.
The [FBX contract](rig-contract.md#fbx-import) owns bone/unit/image bounds.

Reject inconsistent rig/source kinds, duplicate case-folded image names, or material
assignments without matching image references. Restore reconstructs original names
from the saved manifest after hash/size matching, so renamed identical files still
resolve texture bindings. It reruns the loader, mappings and measured-profile check;
settings are committed only after the existing restore transaction succeeds.
Existing native/VRM schema-1 projects remain accepted without FBX settings.

## Compatibility and evidence

Schema 1 requires the exact stored WASM SHA-256 and matching planner version. A mismatch
blocks exact restore with an instruction to use the original app build or prepare
the original MIDI again. There is no silent engine migration, asset substitution,
automatic download or upload. Source assets can be relinked through the local file
picker. The engine hash alone does not certify identical pixels across renderer,
browser, hardware or model-loader revisions; retain the matching app build for review.

Verification must compare original times and interpretation, arbitrary-time poses,
camera/settings and WAV alignment before/after reopening. A project reopening with
all events accounted for does not establish naturalness or skin clearance. Export
quality extensions and cross-version migration are separate work.
