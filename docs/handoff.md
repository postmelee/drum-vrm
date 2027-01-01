# Start work on the studio

1. Read the [issue or PR](https://github.com/postmelee/drum-vrm/issues) for the user-visible outcome, affected inputs and acceptance criteria. Use the [development plan](plan.md) to prioritize work across issues.
2. Follow the relevant [technical contract](../specs/README.md). Reproduce the problem on the target revision before changing behavior. Record the input, browser, rig mode, kit, audio source and clock that matter to the result.
3. Use the [local setup and commands](../README.md#local-development). After a production build, run `npm run preview` and open `/drum-vrm/` on the origin printed by Vite. Use a fresh profile when testing first use.

## Choose checks for the change

| Changed area | What to compare |
| --- | --- |
| Import and playback | Try a [bundled score](calibration.md#try-a-demo-score) and direct MIDI import. Confirm the intended mapping on each route. Start, seek and replace with an invalid input. Measure first play separately from full preparation and cache reuse. |
| Hardware layout | Compare the [starting setup, mount change and return](verification/hardware-layout.md). Vary one position or height. Keep rejected proposals separate and exercise retry. Check saved projects, assignments and pedals. Repeat the [transfer and surface checks](verification/layout-transfer-matrix.md) across scores, bodies and applied layouts. Check [wrist steps on both sides of a hit](verification/layout-wrist-continuity.md) and compare the floor tom to open hi-hat at multiple frame offsets. Verify accepted and rejected switches to fitted motion. |
| Movement and fit | Start with the [local rig preference](../AGENTS.md) and keep the reference skeleton. Check independent arrangements, contrasting proportions and the affected motion mode. Assess timing, assignment, contacts, interval clearance and visible surfaces separately. |
| Audio and project state | Compare a known recording before and after correction, then undo. Save while paused, retry a missing source and relink the originals with the [matching engine](projects.md#reopen-a-project). Check position, settings, source events and the last audible decay. |
| Camera and output | Edit and lock a shot, regenerate, seek and reopen. Compare sharp frames at the same song times before checking blur. Decode the exported video and measure the audio against known events. |
| Links and external playback | Follow the [bookmark flow](projects.md#start-with-a-link-or-bookmark) with and without saved timing. Verify the fallback, the sync controls during loading and recovery after interruption. Report simulated players, live player clocks and decoded recording checks separately. |
| Interface | Check common and failed actions in each supported language, at desktop and phone widths, with the keyboard and [shared notifications](../specs/architecture/notifications.md). Identify actual device tests separately from viewport simulations. |
| Documentation | Walk the English and Korean entry points, follow changed links, compare behavior and units, and run `npm run docs:check`. Render changed diagrams. Check media permissions independently. |

When a failure needs a specific score, rig or frame, use the [regression cases](verification/performance-cases.md). Keep reproduction details in the issue or the corresponding evidence record. Check a change to motion on an independent input before drawing a general conclusion.

## Finish the work

- Run the relevant checks in the [project instructions](../AGENTS.md). Rebuild WASM after Rust changes. Update affected [guides](README.md) and paired specifications.
- Record tested revisions, environment, actual results and outstanding limits in the PR or a linked [verification report](verification/). Preserve prior measurements and [research sources](research/references.md).
- Keep private inputs, local catalogs and captures out of Git, public assets and release archives. Check [model terms](models.md#check-permissions-for-the-intended-use) and source permissions before proposing a public example.
- Check the [release record](approval.md) and [published builds](https://github.com/postmelee/drum-vrm/releases) separately from the checkout. Follow the [release policy](release-policy.md) for approval of a specific batch and commit.
