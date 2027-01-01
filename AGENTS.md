# Drum VRM project instructions

## Start and scope

- Read the relevant GitHub issue/PR, [work entrypoint](docs/handoff.md), and the affected [technical specification](specs/README.md). Read linked decisions/evidence when needed; do not load the entire archive by default.
- Continue within the owner's approved scope without repeated routine approvals. Preserve other workers' changes. Use `codex/` branches.
- Keep scope and acceptance on the issue; explain the final change, executed checks and limitations in the PR. Complex work may need one linked plan or evidence report; scale the process to the change.
- Do not merge a PR without the owner's instruction. Release tags, GitHub Releases and Pages deployment require separate explicit approval of the reviewed batch and exact candidate commit. CI success and previous approvals are insufficient. Follow the [release policy](docs/release-policy.md).

## Shared direction and stopping criteria

Help a musician turn a score and recording into a complete performance, change one part, reopen the work and export the same show. Keep solo drum use independent. Share the song clock, part validation and playback behavior wherever the studios need them. Favor reliable edits, natural playing at normal speed, quick preparation and clear framing across different arrangements.

- Before coding, state the user action, the observable problem, the acceptance check and what is outside this pass. For parallel work, identify the owner of each shared file or contract and the one integration writer. Check for an existing solution, test or viewer before creating another.
- For movement or timing, compare the same passage at 1× in context and repeat on an independent arrangement, body or layout appropriate to the claim. Use slow motion, dense sampling and individual timestamps to diagnose a problem. Keep per-song and per-cast choices in the local take. Put reusable behavior behind measured inputs and cover it with an independently authored case.
- Protect source identity and timing, user edits, playback, seek, reopen and export. Treat loss or corruption, a broken workflow, or a violated contract as actionable even on one input. Reject an incompatible replacement safely and keep the previous performance usable.
- Finish when the agreed outcome is demonstrated and relevant regressions are checked. Record residual artifacts with reproduction steps and their visible impact. Revisit an isolated frame when it affects the intended shot or workflow, breaks a contract, recurs on independent material, or the owner explicitly asks for that detail. A better proxy score alone does not justify another tuning round.
- Hand off the reviewed commit, evidence, limitations and next user-visible blocker. Keep experiments separate from the candidate. If a check fails, preserve evidence and resolve or identify the blocker before claiming completion. Scope the next iteration separately.

## Band Studio work across sessions

Use `codex/band-integration` as the default base for **full-band** work, including instruments, playing motion, singers, venue, audience, cameras and concert export. This repository also contains the standalone drum app. Keep drum-only, release and unrelated tasks on their own requested bases. An explicit owner choice takes precedence.

### Find the baseline before editing

- This is one Git repository with linked worktrees. Inspect `git worktree list --porcelain` and `git status --short --branch`. The opening checkout can be on another task and may lack `src/band`. Resolve the current local tip on every new task. Never substitute the opening HEAD, `main` or the similarly named `codex/studio-integration`.
- Read the integration revision of these instructions, the handoff and the band contract even from an older checkout. If the local ref is absent, check the exact same branch on the verified project remote. Fetch only that ref if available and create the missing local branch at the fetched commit without switching checkouts. If neither exists, report the missing baseline before starting dependent edits.
- For new work, use a unique `codex/band-<task>` branch and a separate worktree at the resolved commit. Follow the host storage policy first. On the owner's Mac, confirm T7, use its drum-vrm `reviews.noindex` area, then run the prescribed routing tool, check pending/busy results and verify `.local` before using the new tree. Keep private takes and generated outputs per worktree.
- For a resumed task, preserve its branch and unfinished edits. Compare its history with the baseline and coordinate updates through committed work. Never switch, stash, rebase, reset or clean another session's checkout. A clean worktree can still have an active user.

```sh
git worktree list --porcelain
git status --short --branch
base=$(git rev-parse --verify 'refs/heads/codex/band-integration^{commit}') || exit 1
git show "${base}:AGENTS.md"
git show "${base}:docs/handoff.md"
git show "${base}:specs/architecture/band-stage.md"
# Set task to a unique short name and dir to the approved new worktree path.
git worktree add -b "codex/band-${task:?}" "${dir:?}" "$base"
```

### Shared modules

- `crates/drum-engine` owns MIDI timing, drum planning and the WASM boundary. `crates/fret-engine` assigns fingers to authored TAB. Keep the score, recording clock and model geometry separate.
- `src/band/gear/catalog.ts` owns instrument IDs, compatibility and defaults. Reuse it across the viewer, stage, audit and render commands. Inspect choices with `npm run --silent band:studio -- --list-instruments`. Keep geometry in `src/band/gear/` and `src/band/kits/`, with the viewer in `src/band/gallery/`. Avoid song-specific presets in engine code.
- Under `src/band/`, `players.ts` fits instruments and motion, `stage.ts` assembles the ensemble, `venue/` and `crowd/` supply the setting, and `director.ts` owns camera cuts. `scripts/band-*.mjs` prepare, preview, check and render takes. Coordinate overlapping edits to shared code and contracts.

### Integrate completed work

1. Task sessions commit only their scoped changes. Hand off the base and candidate SHAs, dependencies, touched modules, checks and remaining issues. Leave the integration branch to one designated writer.
2. The integrator locates the integration worktree by branch, confirms exclusive use and a clean index and worktree, then rechecks its tip. Inspect `git log --left-right --cherry-mark --oneline "$base...$candidate"` and `git diff --stat "$base...$candidate"` using the refreshed base and exact reviewed candidate. Check `git merge-base --is-ancestor "$candidate" "$base"` to skip included work. Check for nested merges and equivalent patches before replaying anything.
3. Integrate only reviewed commits in dependency order. Fast-forward with `git merge --ff-only "$candidate"` when the entire reviewed branch descends from the current tip. For divergent work, reconcile in a separate integration candidate worktree based on that tip, verify the result, then fast-forward the integration branch. If its tip moves, reassess and retest. Never take unfinished files from another worktree.
4. Validate the combined result. For band code run `npm run typecheck` and `npm test -- tests/band-*.test.ts` plus relevant Rust or browser checks. After Rust changes rebuild WASM and prepare a fresh take. For gear, camera or stage changes verify actual model selection, contact, seek and cut restoration with and without the audience. Record the integrated SHA, checks and limitations. Local integration grants no approval to merge a PR, publish or deploy.

## Documents and language

- Speak with the owner in Korean. Write new issues, PRs and internal records in English.
- Maintain English/Korean pairs for README, public guides and public technical specifications: `name.md` and `name.ko.md`, with reciprocal links and equivalent facts in the same PR.
- Internal research, ADRs and verification records may be English only. Preserve existing Korean historical text, original legal text and generated inventories without forced translation.
- Keep the README and architecture overview short and useful to a first-time reader. Explain what people can make, where features run and what is planned. Use ordinary language, a short contents list and links to task guides. Keep setup, commands, diagnostics and operational procedures in the appropriate guides under `docs/`. Keep implementation details and exact limits in `specs/`. Preserve credits and link to the applicable asset terms.
- Preserve ADR IDs and supersession relationships in `docs/decisions/`, research sources in `docs/research/`, and commit/environment-specific results in `docs/verification/`. New evidence does not rewrite an old measured result.
- An executable limit is owned by code; update its matching specification with the implementation. Issues own live status. Guides summarize and link rather than maintain independent status histories.
- Prefer one coherent topic over many short pages. Keep authored documents under 500 lines; original legal text and generated inventories are exceptions. Add directory indexes only when they improve navigation.
- Use Mermaid for relationships that benefit from a diagram; check rendering when diagrams change. Preserve meaningful detail and source credits, not only short summaries.
- Keep current behavior, proposed design and public deployment distinct. A specification or merged PR does not establish what the public app runs.

## Engineering and provenance

- Keep ordinary inspectors focused on controls and current values. Do not add paragraphs of mapping rationale, implementation disclaimers, candidate counts or repeated success/status messages beneath controls. Use the shared notification system for operation feedback, Analysis for evidence, and collapsed contextual help for reference material; follow the [notification design](specs/architecture/notifications.md). Use `NotificationFeedback` / `NotificationStore`; do not introduce another local toast/status mechanism.
- Retain visible field labels, units, concise actionable validation, unresolved-state badges and required attribution. Do not remove screen-reader descriptions to reduce visible copy. Every UI change must review notification duplication and both language layouts.

- Rust owns MIDI interpretation and planning; WASM is the browser boundary; Three.js renders through `RigAdapter`. Keep `PerformancePlan` independent of scene object names.
- Do not shift original MIDI hit times to conceal motion problems. Diagnose impossible hits. `evaluate_at(t)` must return the same primary pose regardless of playback/seek order.
- Fit through semantic humanoid measurements and common numeric constraints, without avatar-name branches or stretching bones. Actual stick/sole-marker contact is not proof of natural posture or skin collision clearance.
- For local character tests and review videos, start with the owner's preferred Jungle Pocket VRM in shared mode. Resolve the single `preferred: true` entry in the private development catalog. Confirm the displayed model before recording. An explicit request, a restored project's rig or a test requiring another rig takes precedence. Keep the native baseline and the other regression profiles. If the preferred asset is unavailable, report that and use an identified substitute for independent checks. Keep private captures local. This preference grants no distribution rights.
- Run meaningful checks appropriate to the changed boundary before claiming success. Rebuild WASM for Rust changes. Media changes need actual output evidence, not just encoder completion.
- Pin dependency/source versions and preserve applicable licenses. Distinguish papers, code, data, weights and assets; a license for one does not cover the others. Model provenance JSON owns attribution metadata; generate notices with `npm run licenses`.
- Never commit uploaded MIDI/WAV/VRM, private downloads, secrets or raw conversations without explicit permission for the exact public asset and recorded distribution rights. The reviewed MIDI in `public/demos/*-provenance.json` and official samples in `public/characters/*-provenance.json` are recorded exceptions; they do not authorize other uploads or change asset licenses to MIT. `.local/` stays private. Author other public demo/test fixtures independently.

## Finish

- Update affected contracts, both public languages, relevant issue/PR evidence and the short work entrypoint if the next action changed.
- Run `npm run docs:check` for document changes. It checks structure, not semantic translation, source authenticity or source reuse rights.
- Keep one-time migration audits in their report/PR rather than making a past directory layout a permanent CI requirement.
- At an approved deployment, record the URL, exact commit and actual validation. Do not infer release approval from completion of this checklist.
