# Architecture overview

**English** · [한국어](overview.ko.md) · [Documentation](../../README.md#documentation)

[Playback](#one-stage-for-independent-parts) · [Editing](#what-survives-an-edit) · [Saving](#saving-a-performance) · [How it works](#how-it-works)

## One stage for independent parts

Once [the score and recording line up](band-stage.md#score-and-timing), you can edit individual parts while the players and camera share one playback position.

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

- [Move the bassist](../../docs/band.md#choose-instruments-and-stage-positions) across the stage. The fingering and close-up camera follow the player.
- [Change a camera angle](../../docs/band.md#direct-and-export-the-video). The musicians keep playing the same notes at the same times.
- Replace the [drum part](../../docs/band.md#bring-in-corrected-drums). Sync and camera cuts stay in place.
  New accents can change how the other players move and how the lights respond.

## Saving a performance

| Workflow | What you save |
| --- | --- |
| [Drum solo](../../docs/projects.md#save-a-performance) | A project with performance edits, kit settings, camera shots and playback position. |
| [Band](../../docs/band.md#edit-individual-parts) | Separate files for edited drum, guitar and bass parts and the camera cuts. |

[Reopening the whole show](../requirements.md#local-ensemble-and-direction) is the next goal.

## How it works

Rust plans [drum movements](performance-expression.md) and [guitar and bass fingering](band-strings.md#fingering-and-picking). WebAssembly (WASM) runs that
code in the browser. Three.js draws the stage from the selected camera.

[From recording to frame](studio-runtime.md#from-the-recording-to-a-frame) · [Component roles](studio-runtime.md#boundaries) · [All specifications](../README.md)
