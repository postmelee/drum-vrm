# Start work on the studio

1. Read the [issue or PR](https://github.com/postmelee/drum-vrm/issues) for the user-visible outcome, affected inputs and acceptance criteria. Use the [development plan](plan.md) to prioritize work across issues.
2. Follow the relevant [technical contract](../specs/README.md). Reproduce the problem on the target revision before changing behavior. Record the input, browser, rig mode, kit, audio source and clock that matter to the result.
3. Use the [local setup and commands](development.md). After a production build, run `npm run preview` and open `/drum-vrm/` on the origin printed by Vite. Use a fresh profile when testing first use.

## Choose a stopping point

Use the [shared criteria](../AGENTS.md#shared-direction-and-stopping-criteria) before tuning a passage. For new ensemble work, see the [current data flow](../specs/architecture/overview.md#one-stage-for-independent-parts) and [next outcome](plan.md#proposed-ensemble-work). Start by reproducing a part change in a fresh session. Record what the tab retains, what the offline build contains and what the renderer receives.

## Integrate parallel band work

Follow the [Band Studio worktree and integration procedure](../AGENTS.md#band-studio-work-across-sessions).
Resolve `codex/band-integration` from Git for each new task. From a checkout
without the band sources, read `git show codex/band-integration:AGENTS.md`
before creating a task worktree. Hand off exact commits and test results
to the designated integrator. Keep active checkouts and private takes in place.
See the [v78 integration checks](verification/band-integration.md#shared-planner-and-concert-playback-on-2027-01-01) for the comparison inputs and playback limits.
For the [v0.7.0 web review](verification/web-studios-070.md), check the shared example on a fresh browser profile. Keep the [fitted restore regression](verification/fitted-restore.md) when expanding save and reopen support.

Use the [shared catalog](../src/band/gear/catalog.ts) for IDs and defaults.
Run `npm run --silent band:studio -- --list-instruments` before scripting a take.
Keep model geometry in `src/band/gear` and `src/band/kits`. When integrating
new motion code, retain its arm solver, strap and cable anchors and feed it
the selected model and bridge-side 4001 picking point. Preserve renderer
options for both models and motion. Rebuild WASM and prepare again after Rust
changes. Test model switching and edited cuts with both audience settings.
Keep the [studio entry points](decisions/0007-band-studio-boundary.md) independent.
Use `--stage-order` for positions and preserve TAB indices for casts, gear and shots.

## Check a local band take

Use [Band Studio](../specs/architecture/band-stage.md) for local GP, SMF
and recording work. Build WASM, then run `band:prepare`, `band:studio`,
`band:audit` and `band:render` as in the [quick start](band.md).
For a [drum part](../specs/architecture/drum-part.md), prepare once with the same
MIDI, then use **Drum part** in the tab or add `--drum-part file.drumpart.json`
to `band:studio` for a persistent build. A `.drumvrm.json` project also works.
See the [round-trip checks](verification/band-drum-part.md).
Open the same take with `npm run string:studio -- take --player 1` to edit a
[guitar or bass part](../specs/architecture/band-strings.md). Use **String parts**
in Band Studio or repeat `--string-part file.stringpart.json` at build time.
Use `band:studio -- take --with-strings` to build both with one drum fit.
Test the **Pick grip**
lens, seeks and model changes with both audience settings. See the
[string checks](verification/band-string-parts.md).
Use `npm run band:instruments` for the standalone [instrument viewer](../specs/architecture/band-stage.md#instruments).
See [model and clearance checks](verification/band-instruments.md) when changing the hardware.
Re-prepare older takes for the [corrected hi-hat assembly](verification/band-drums.md#hi-hat-seating-follow-up-2026-12-31-utc)
before rebuilding their studio or film.
Keep the HTML, take and rendered films private. Review the
[measurement limits](verification/band-stage.md) and the
[hand, strap and stick checks](verification/band-motion.md) before comparing
a new rig.
Prepare a new take with `--drummer file.vrm` and repeat `--player-vrm N=file.vrm`
in TAB order. Inspect the shared vocal role, hardware and stick fit after a cast change.
See the [combined playback checks](verification/band-playing-fit.md) and
[cast and grip verification](verification/band-cast-fit.md).
Check same-time seeks, both hands during transitions, string contacts,
paths between hits and the decoded movie. The production drum workflow below remains independent.

<details>
<summary>Audience, contacts and exported loops</summary>

For the full floor, run `npm run band:studio -- take --audience`.
Inspect the same opening from the pit, stage and crowd cameras on both
sides of a seek. Run `npm run audience:audit -- take` for the marker checks.
Use [the catch viewer](../specs/architecture/rim-support.md) to examine
an approach, both loaded palms, the release and the delayed rear steps.
Run `npm run audience:rim:check -- take` after changing the armature,
clothing, contact solver or foot placement. Inspect the free elbow too.
Run `npm run --silent audience:sleeves:check -- take --fps 240 --group`
through the first free arm stroke following the last rear release.
Check a second catch that starts while the previous arm is coming down.
Compare the return to the beat with
**Nearby** on and off, including the unused sleeve. Keep the studio
and review files from the same build. See [loaded palms](verification/rim-support.md)
and [arm recovery and motion coverage](verification/arm-recovery.md).
Use `npm run audience:focus -- take` to inspect an individual's turns,
step and arm fit against the same recording time. Check occlusion in
**Solid** and the selected skeleton in **Faded**.
For [local captured motion](../specs/architecture/band-stage.md#motion-from-a-local-video),
use the same `--motion` file for the studio, loop export and loop checks.
Compare the fit with the observations, then inspect a mid-pit collision
in the isolated replay and both tracking cameras. Compare a complete
visit in the **Visits** view and `band:render -- take --visits auto`.
Check the entry and exit against the same person's path. See the
[contact checks](verification/crowd-contact.md) and
[earlier floor measurements](verification/club-floor.md).
For the portable loops run `npm run audience:live` and
`npm run audience:live:check`. For combinations give both commands the same
`--motion` and `--mix` arguments. Pause and change one part in `Pairs.html`
to check the timing of the other. For the original six-person set run
`npm run audience:build` and `npm run audience:check`. Changes to the
shared rig affect both sets. See the [earlier loop measurements](verification/audience-loops.md).

</details>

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
