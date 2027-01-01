# Development scope

The goal is a browser studio where a musician can take a drum part from MIDI to a believable performance, reopen it and finish a video. The longer-term direction is a shared stage for independently prepared parts.

[Issues](https://github.com/postmelee/drum-vrm/issues) own active scope and acceptance. [Milestones](https://github.com/postmelee/drum-vrm/milestones) group outcomes. Use the [requirements](../specs/requirements.md) for invariants and [work entrypoint](handoff.md) for checks.

## Choosing the next change

Start from an obstacle a musician can hear, see or reproduce while preparing a complete performance. State how the change will be judged on a second arrangement or setup. Preserve the source and a usable way to recover earlier work.

| Outcome | Evidence that helps prioritize it |
| --- | --- |
| A natural performance | Compare preparation, accents, rebounds, turns, rests and re-entry at normal speed. Use independent arrangements and [recorded drummer studies](research/drummer-midi.md). Use isolated frames to diagnose a visible problem. |
| A playable kit across bodies | Check seat, pedal support, striking surfaces and complete tool paths on different proportions. Compare a hardware change with the saved starting setup and inspect the actual clothing and body. |
| A responsive first session | Measure first playback and readiness to edit on the same cold setup. Report cached reuse separately. Check that the final plan and seek behavior agree. |
| A repeatable edit and export | Align a recording, adjust a passage, edit a shot, reopen the project and inspect the decoded output through the final decay. Keep a neutral view available to review motion. |

When the remaining difference only appears in one frozen view, record it in the [case history](verification/performance-cases.md) with the affected setup. Revisit it when it affects a user workflow, threatens a contract or recurs on independent material. Treat loss of edits, changes to source events and broken playback as regressions even on a single input.

## Outcome sequence

| Milestone | Outcome | Related issues |
| --- | --- | --- |
| M3 | Complete a natural browser performance with the user’s recording, repeatable edits and controlled output. | [WAV](https://github.com/postmelee/drum-vrm/issues/13), [mapping](https://github.com/postmelee/drum-vrm/issues/14), [projects](https://github.com/postmelee/drum-vrm/issues/15), [rigs](https://github.com/postmelee/drum-vrm/issues/17), [fit](https://github.com/postmelee/drum-vrm/issues/18), [research](https://github.com/postmelee/drum-vrm/issues/21), [inspection](https://github.com/postmelee/drum-vrm/issues/23), [phrasing](https://github.com/postmelee/drum-vrm/issues/71) |
| M4 | Extend technique and expression. Evaluate additional platforms and live-input constraints against the browser baseline. | [Playing styles](https://github.com/postmelee/drum-vrm/issues/20), [platforms](https://github.com/postmelee/drum-vrm/issues/22) |
| M5 | Expand production formats and interchange after the browser workflow is reliable. | [Video output](https://github.com/postmelee/drum-vrm/issues/16), [motion baking](https://github.com/postmelee/drum-vrm/issues/19) |

## Proposed ensemble work

The [studio design](../specs/requirements.md#studio-direction-and-development-principles) keeps project time, stage, camera and output in the studio. Each instrument interprets and evaluates its own part. Before expanding the instrument set, test a second independent bass part. Replacing, seeking or editing that part must leave the drum performance intact at the same song time. Guitar, ensemble direction and DAW transport depend on that separation.

The [original plan](https://github.com/postmelee/drum-vrm/blob/66951cd69015e43cfe132a6ba61545b175a25412/docs/plan.md) preserves the MVP sequence. [Earlier planning weights and priorities](https://github.com/postmelee/drum-vrm/blob/497deb73713a1018fa0b4a5f6aee677288149ef2/docs/plan.md) describe a particular stage of work. Publication follows the [release policy](release-policy.md).
