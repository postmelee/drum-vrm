# Development scope

[GitHub issues](https://github.com/postmelee/drum-vrm/issues) own active scope and acceptance. [Milestones](https://github.com/postmelee/drum-vrm/milestones) group longer-term outcomes; neither a milestone nor an old roadmap authorizes all of its work or a release.

The [work entrypoint](handoff.md) links the current documentation revision and remaining motion work. [Product requirements](../specs/requirements.md) own purpose and invariants; [architecture](../specs/README.md) owns current technical contracts.

The [original plan](https://github.com/postmelee/drum-vrm/blob/66951cd69015e43cfe132a6ba61545b175a25412/docs/plan.md) preserves milestone definitions, the initial issue/dependency map, MVP implementation sequence and subsequent owner priorities. It is historical evidence, not a second live issue board.

## Current order of work

Plan each M3 iteration around one full performance. The following shares guide
attention across parallel work. They are adjustable priorities, not measured progress.

| Share | Outcome | How to judge the next change |
| --- | --- | --- |
| 55% | Human playing | Watch preparation, direction changes, impact, release and quiet phrases at normal speed. Check independent arrangements and a recorded drummer. |
| 20% | A readable stage | Keep a neutral view for inspection. Compare basic staging and light with the same camera. Judge optional export blur against sharp frames. |
| 15% | Contact and body fit | Protect source times, count-in, tip and shaft contacts and pedal support. Check actual sleeve surfaces as well as joint and capsule estimates on multiple builds. |
| 10% | First preparation | Compare fresh runs on the same device and source, verify the resulting plan, and report repeat loads separately. |

The local v0.4.0 candidate combines automatic performance and direction from MIDI with
timeline editing. Review cuts, keyframes and the WAV tail alongside the sharp
motion checks before adding a second independent bass track.
Verify per-track changes and seek order before adding guitar, ensemble lighting
or DAW transport. The [studio requirements](../specs/requirements.md#studio-direction-and-development-principles)
define ownership of the song clock and instrument adapters.

## Outcome sequence

| Milestone | Outcome | Routing |
| --- | --- | --- |
| M3 | Natural browser performance synchronized to user WAV | Reproduce input/setup (#23), coherent kit/body fit (#18), mapping and basic sticking (#14 with the basic subset of #20), inspection/data-adoption decision (#21/#23), reusable local setup (#15), WAV preview (#13). |
| M4 | Advanced expression and platform extensions | Broader #20 styles/expression and #22 platform/live-input assessment after the measured browser baseline. |
| M5 | Production and interchange outputs | #16 resolution/FPS/compositing and #19 GLB/VRMA baking. These are deliberately deferred, not browser-quality completion gates. |

M3 quality work runs in parallel where code ownership permits: physical body/hardware,
Rust planning/pose contracts, and browser review/import controls. Contact/support,
clearance, source preservation and sequential/shuffled evaluation are checked throughout.
Optional shutter sampling reuses the same 720p30 encoders and audio schedule.
A research decision can defer model adoption when runnable artifacts or rights are
unverified; that does not establish a successful learned-model experiment.
