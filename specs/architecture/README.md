# Architecture

**English** · [한국어](README.ko.md)

The [overview](overview.md) follows a performance from score to video.
[Studio runtime](studio-runtime.md) covers the implementation, from playback timing to camera shots and lighting.

| Contract | Owns |
| --- | --- |
| [MIDI interpretation](midi-interpretation.md) | Source event evidence, mapping profiles, performer intent and control boundaries |
| [Engine](engine-contract.md) | Input limits, timing, assignment and the profile/pose API |
| [Rig](rig-contract.md) | Semantic bones, coordinate conversion, calibration, rendered contacts and drum appearance |
| [Equipment and contact](equipment-contact.md) | Measured bodies, generated hardware, playable regions, complete-tool paths and count-in gestures |
| [Audio and export](audio-export-contract.md) | Song/output time, PCM, playback clock and encoding |
| [Local project format](project-format.md) | Versioned settings, source evidence, exact file relinking and restore validation |
| [Band Studio](band-stage.md) | Local ensemble, TAB, recording alignment and alternate views |
| [String Studio](band-strings.md) | Fingering, stroke direction, undo and per-track edits |
| [Drum part](drum-part.md) | Bring corrected Drum Studio motion into a band |
| [Concert audience](audience.md) | Crowd motion, local pose capture, tracking cameras and looped GLBs |
| [Pit catches](rim-support.md) | Two-hand contacts, pressure through the crowd and GLB clips |
| [Notifications](notifications.md) | Concise inspector copy, unified toast placement, lifecycle, motion and accessibility |

The detailed chapters explain [body/tool/kit calibration](calibration.md),
[humanoid compatibility](rig-compatibility.md), [technique and expression](performance-expression.md),
[hi-hat and ride repeats](cymbal-strokes.md), [shoulder and torso motion](shoulder-phrasing.md),
[sleeve clearance and stick crossings](sleeve-clearance.md), [elbow folds and hair](elbow-and-hair.md) and [dependency choices](dependencies.md).

These contracts describe the source, not a deployment or a new test result. The
[original decisions](../../docs/decisions/) preserve design rationale and historical scope.

[Technical design](../README.md)
