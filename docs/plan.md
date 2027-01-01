# Development scope

The goal is a browser studio where a musician can take a drum part from MIDI to a believable performance, reopen it and finish a video. The local band tools already bring independently prepared parts onto one stage. The next goal is to reopen and render that concert with the same edits, performers and camera choices.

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

The [local studios](../specs/architecture/overview.md#one-stage-for-independent-parts) already exchange drum and string performances. The next proposed outcome is one editable concert that can be reopened and rendered from the same choices.

1. Start from the prepared take and existing versioned parts. Record the engine and part revisions, time map, cast, instruments, stage order, lighting, audience, cuts, playhead and output settings. Relink local assets by content. An incompatible part or engine must leave the current session usable.
2. Replace the bass fingering, then reopen. Compare the unchanged drum events, recording map, other edits and shot boundaries in preview and command-line output. Repeat on a second arrangement with a different lineup. Track first playback and repeat loads separately.
3. Compare the opening, a busy transition and the decoded ending at normal speed. Use [stopping criteria](../AGENTS.md#shared-direction-and-stopping-criteria) for follow-up decisions. Keep new instruments and host integration separate from this milestone.

The [original plan](https://github.com/postmelee/drum-vrm/blob/66951cd69015e43cfe132a6ba61545b175a25412/docs/plan.md) preserves the MVP sequence. [Earlier planning weights and priorities](https://github.com/postmelee/drum-vrm/blob/497deb73713a1018fa0b4a5f6aee677288149ef2/docs/plan.md) describe a particular stage of work. Publication follows the [release policy](release-policy.md).
