# Architecture overview

**English** · [한국어](overview.ko.md)

[Playback](#one-stage-for-independent-parts) · [Editing](#what-survives-an-edit) · [Saving](#saving-a-performance) · [How it works](#how-it-works)

## One stage for independent parts

Each part of the score lines up with the recording. You can edit the parts separately. On the [band stage](../../docs/band.md), the players and camera share one playback position.

```mermaid
flowchart LR
  A["Score and recording"] --> T["Shared song position"]
  B["Part edits"] --> T
  T --> S["Stage and camera"]
  S --> P["Preview"]
  S --> V["Video export"]
  classDef shared fill:#dbeafe,stroke:#2563eb,color:#10244b
  class T,S shared
```

Jump to the chorus to see the players and shot at that instant. Preview and video export use the same timeline and the original mix.

## What survives an edit

- Move the bassist across the stage. The fingering and close-up camera follow the player.
- Change a camera angle. The musicians keep playing the same notes at the same times.
- Replace the [drum part](drum-part.md). Sync and camera cuts stay in place.
  New accents can change how the other players move and how the lights respond.

## Saving a performance

| Workflow | What you save |
| --- | --- |
| [Drum solo](../../docs/projects.md) | A project with performance edits, kit settings, camera shots and playback position. |
| [Band](../../docs/band.md) | Separate files for edited drum, guitar and bass parts and the camera cuts. |

[Reopening the whole show](../requirements.md#local-ensemble-and-direction) is the next goal.

## How it works

Rust plans drum movements and string fingering. WebAssembly (WASM) runs that
code in the browser. Three.js draws the stage from the selected camera.
See [Studio runtime](studio-runtime.md) for implementation details.
