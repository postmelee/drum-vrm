# Work entrypoint

## Integrate parallel band work

Follow the [Band Studio worktree and integration procedure](../AGENTS.md#band-studio-work-across-sessions).
Resolve `codex/band-integration` from Git for each new task. From a checkout
without the band sources, read `git show codex/band-integration:AGENTS.md`
before creating a task worktree. Hand off exact commits and test results
to the designated integrator. Keep active checkouts and private takes in place.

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
`band:audit` and `band:render` as in the [quick start](../README.md#band-studio-on-your-computer).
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
Re-prepare with the intended models for the hand-span estimates and
shared vocal role. See [the combined playback checks](verification/band-playing-fit.md).
Check same-time seeks, both hands during transitions, string contacts,
paths between hits and the decoded movie. The production drum workflow below remains independent.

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

## Test the complete performance

Start with [the integrated studio](verification/studio-0.6-candidate.md)
and [issue #77](https://github.com/postmelee/drum-vrm/issues/77). Use
`npm run preview -- --port 5503` after the production build. Open
`http://localhost:5503/drum-vrm/` with a clean profile.

1. Verify the landing model, five-chapter [bookmark guide](../public/guides/bookmark.mp4)
   and MIDI drop. Recover from a bad replacement. Check English, Korean and
   Japanese at desktop and phone widths. Keep sync controls usable on arrival.
2. For the arranged score, choose **Transparent Girl 1** under Demo. Check
   1,720 hits through the tail with the preferred shared rig. Direct file
   import uses its own mapping defaults. Check [first playback](verification/first-midi-playback.md)
   separately from a cache hit and [external clock behavior](verification/pages-youtube-playback.md)
   separately from recording accuracy.
3. Use a known local WAV. Review and undo [recommended corrections](verification/recommended-corrections.md),
   edit and lock [crash focus](verification/crash-focus.md), pause, save, relink
   and export. Compare source events, the reopened position, decoded audio and
   shutter samples. Exact project restore needs the matching engine binary.
4. Use the [scope and outcome sequence](plan.md) for planning. Prioritize
   failures visible in a complete performance. The detailed pose controls
   below support reproduction when a regression warrants investigation.

Keep the [published builds](approval.md) separate from the checkout.
Follow the [release policy](release-policy.md) for every candidate. Keep
private inputs, captures, service experiments and local catalogs out of Git
and Pages. Preserve the shipped bookmark flow from
[PR #76](https://github.com/postmelee/drum-vrm/pull/76).

<details>
<summary>Motion, framing and equipment regression references</summary>

## Sleeve strain, fasteners and spacing between locks on v73

Start with the [eleventh-pass comparison](verification/sleeve-strain.md).
Keep the shared pose, moving cymbal targets and the
[tenth-pass controls](verification/elbow-and-hair.md) fixed.
Replay the three collar frames at 21.250, 61.567 and 72.167 s.
Keep fixed shirt seams separate from moving sleeve crossings.
Inspect compression at 75.404 s and stretch at 34.013, 75.113 and
106.133 s. Preserve both elbow views, the right sleeve at 121.679 s
and the dense intervals at 78.48–79.40 s and 159.45–159.82 s.

Check the outer locks and the nape near 21.250 and 153.317 s.
Measure hair compression as well as crossings. Replay the
near-surface changes at 10.800, 75.950 and 106.667 s of video.
Separate rigid joins around ears and scalp from locks that move. Keep the
fast tip test at 121.733 s, the short locks at 42.55 s and the other
jacket near 10.43, 110.69, 156.40 and 165.11 s. Preserve the
[shoulder checks](verification/shoulder-seams.md), the lining at
41.338 s, all four trim controls and the hooded outfit's left
forearm margin at 106.139 s.

Retain the [underarm and cuff checks](verification/garment-folds.md).
Check the quick right elbow reach near 153.150 s against the native
trajectory. Recheck the long sleeves near 64.692 and 143.075 s. Keep the long-cuff
margins around the handle near 10.329 s and the other stick near 19.40,
66.75 and 172.94 s.

Keep the [sixth-pass transfers](verification/sleeve-clearance.md)
at 56.267, 97.313, 98.104 and 132.479 s and the
[shoulder and torso motion](verification/shoulder-phrasing.md) at
41.704 and 164.660 s. Retain the
[v72 cymbal returns](verification/cymbal-strokes.md), including the 17
conservative routes, and the [v71 head strokes](verification/stroke-dynamics.md).
Check the long inner ride reach with an intervening snare before widening
coverage. The 5/8 take, Tunnel and Andromeda are still missing for the
wider [#71](https://github.com/postmelee/drum-vrm/issues/71) matrix.

## Previous regression windows

The [v0.4.0 publication](approval.md#v040-publication) restored the landing
preset and video. Retain the [camera integration checks](verification/studio-0.4-candidate.md)
and the shared clock in playback, seeks and every shutter sample.

Review the [final two transitions](verification/snare-swings.md#two-transitions-before-integration)
for [#71](https://github.com/postmelee/drum-vrm/issues/71). Replan v61 buffers.
Preserve both demo rolls at 56.5–58.81 and 67–69.5 s and the
[12 corrected samples](verification/snare-swings.md#shared-elbow-follow-up).
Compare the demo at 59.1 and 153.5 s and the 5/8 take at 165.858 s.
Keep the Tunnel elbow at 53.475 and 53.550 s and the 5/8 wrist at
124.692 and 124.742 s continuous. Keep the v60 reach changes and the complete #71 series together.
Preserve the
[v61 hat accents](verification/connected-strokes.md) and quiet 5/8 snare.
Follow the [current priorities](plan.md#current-order-of-work). Inspect
the [v60 ride, arm, clothing and timing checks](verification/ride-reach.md)
against [v59](verification/crossing-and-reach.md).
Review the [performer lighting comparisons](verification/performer-lighting.md)
and [full-song Studio shadow checks](verification/studio-shadow-performance.md)
before changing casting surfaces, resolution or shutter timing. Check the
linked motions in Clean without blur and compare the Studio
appearance with the [prior private render](verification/arm-transitions.md#private-studio-render).
Review continuous turns around 59.1 s on the demo and 116.9–117.5 s
on Andromeda. Check the remaining Andromeda posture warnings. Preserve all 45,198 event markers
including the ride bells in Tunnel and the bow in Andromeda. Keep
the four right elbow transitions smooth, including count-in and tail,
and preserve the wrist reversal at 101 s in Tunnel. Keep all nine
profiles within 60° on all four scores. Preserve the left hat lift
at 103.149 s and the quiet snare exchanges at 102–106 s on the 5/8 take,
the right wrists at 59.925 s on the take and 64.508 s on the demo, and the
eight clear sleeve windows. Check the remaining right thigh overlap on
the casual FBX and the extra casual VRM's cushion intersections. Measure
restoration separately from the worker reply and keep the 18 s first
selection target. Preserve the 97.578–97.781 s
elbow fixes and the right-hand hat return at 98.234 s on the demo,
the left elbow entering the roll at 56.517 s and left crash recovery
at 60.536 s in Tunnel.
Keep the smooth right wrist rebounds at 59.25, 170.71 and 175.95 s.
Protect the first tom at 10.102 s, the right elbow at 100.701 s and
cuff clearance at 86.918 and 181.450 s in the demo. Preserve the returns
at 52.286 and 58.286 s in Tunnel and 38.566 s in Andromeda.
When integrating camera work, check the camera target during seated
reach, marker positions after seeking, and the new default kit in
preview and export. Repeat the [Crash focus checks](verification/crash-focus.md)
when changing depth rendering or camera timing.

The restored studio has [ten bundled presets](models.md#bundled-character-presets).
Jungle Pocket and Unity-chan · Sporty also appear in the
[18 Hub listings](models.md#save-models-from-vroid-hub). Preserve its
[credit and complete UCL files](../public/characters/unity-chan-sporty-provenance.json).
The other 16 felix catux conversions remain links and
browser-local imports. Keep private files and the development catalog
out of the bundle. The earlier posture review covers only the first three rigs.

Pages includes Discover and My models. Preserve the manual download workflow, stable ordering, local previews and default restoration.

**Prioritize human playing motion through a complete performance of Transparent Girl 1.**
Review the gesture before and after each hit at normal speed. Check every
motion change against [independent songs and human takes](research/drummer-midi.md).
Use timestamps for reproduction only. The [v54 comparison](verification/wrist-lift.md)
tracks the elbow path, wrist bend, actual sleeve crossings and first
preparation against [v53](verification/hat-rebound.md).
Use the [recorded arrangement](../public/demos/transparent-girl-1-provenance.json)
and a locally relinked mix. Keep the count-in, 1,720 arranged hits, dual crash
plus kick ending and explicit omission of the extra snare. Check the
[v43 arm and mixed-stroke checks](verification/paired-recovery-and-cross-stick.md),
[v42 joint, sleeve, cross-stick and timing checks](verification/cross-stick-and-arm-transfers.md),
[v41 arm recovery, sleeve and snare checks](verification/arm-recovery-and-flams.md),
[v40 shoulder, seat, recovery and rimshot results](verification/shoulders-and-rimshots.md),
[v39 posture, wrist and snare checks](verification/shared-elbow-and-snare.md),
[v38 moving contact and joint checks](verification/moving-cymbal-contact.md),
[v37 stick and cymbal checks](verification/stroke-articulation.md),
[v36 hand travel and contact measurements](verification/independent-hand-travel.md),
[shared reach and timing measurements](verification/shared-reach-and-timing.md),
[shared return and timing checks](verification/shared-return-and-preparation.md),
[v35 grip and motion checks](verification/full-performance-v35.md),
[v34 layout comparison](verification/full-performance-v34.md) and
[v33 crash comparison](verification/full-performance-v33.md#left-crash-follow-up)
before changing the planner. Follow the [studio direction and development
principles](../specs/requirements.md#studio-direction-and-development-principles).
Keep the common song clock and stage independent of drum poses. Make frequent
actions simple and reveal detailed controls on demand. Ensemble instruments
and DAW integration follow camera review.

1. [#13](https://github.com/postmelee/drum-vrm/issues/13) and
   [#15](https://github.com/postmelee/drum-vrm/issues/15) cover WAV playback
   and project continuity. Start, pause, seek, let the ending finish, reopen
   with the original assets and compare the position and setup. Keep failed
   replacements reversible. The [audio](../specs/architecture/audio-export-contract.md)
   and [project](../specs/architecture/project-format.md) contracts define the checks.
2. [#18](https://github.com/postmelee/drum-vrm/issues/18) and
   [#23](https://github.com/postmelee/drum-vrm/issues/23) own the remaining
   physical motion and preparation work after [PR #65](https://github.com/postmelee/drum-vrm/pull/65).
   Keep the open crash/snare chords in Tunnel and the two-handed hat pickup
   in Andromeda. Protect both elbows in Tunnel near 58.35 s and the right
   elbow in Andromeda near 107.67 s. Protect the wrist at 107.7 s.
   Preserve the smoother shared elbow turn on the approach to the ride
   around 108.175 s and both elbows in Tunnel at 52.286 s. Keep the
   receiving wrist at 58.286 s, the early release at 52.286 s and the
   left crash at 66.429 s. Keep the left elbow at 107.7, 19.2 and 69 s.
   Preserve the softer wrist changes near 33.2 s in 5/8 and the elbow
   release at 130.809 s and return at 131.475 s. Preserve the right elbow at
   31.304 and 36.493 s. Check the right elbow and wrist at 69.298 s
   in the demo. Compare the 120 Hz change of direction and
   the 3,840 Hz step on both the common and shared rigs.
   Keep the punk tom and ride on their original onsets and pieces.
   Check actual cuff surfaces around 31.628 and 86.918 s. Preserve the
   nine-profile wrist bend result while reducing rapid changes in wrist
   direction. Preserve reach at 185.951 s.
   Protect the left cuff before the rimshot at 70.042 s on Agnes Tachyon.
   Inspect the remaining Tamamo wrist bends on the 5/8 performance.
   Repeat the [v56 browser timing](verification/arm-transitions.md#browser-selection-to-play)
   on lower core counts and under load. Profile the time between the worker
   reply and Play. Aim for the low twenties in seconds and verify that
   serial and parallel preparation produce identical bytes.
   Preserve moving upper-plate contact at 150.915 s and the crash at 92.988 s.
   Protect the 168.184 s roll, elbow release at 170.650 s, wrist recovery at
   191.804 s and sleeve clearance at 92.988 s. Preserve the 102.824 and
   146.861 s recoveries and the snare clearances at 56.600 and 151.563 s.
   Protect the elbow at 106.267 s, wrist at 180.790 s, next tom at 181.050 s
   and sleeve at 153.185 s. Protect the right elbow at 149.131 s and right wrist
   at 69.298 s. Protect the left elbow at 62.898 s and right wrist at 10.166 s.
   Recheck the 97.655 and 123.711 s clearance arcs after optimization.
   Reduce arm, palm and equipment warnings. Check whether the open hat can
   keep a shoulder stroke at 176.135 s without losing the smoother transfer.
   Protect all 153 central and four edge rimshots, including the two flams.
   Keep the cross-stick regrip, butt contact and planted support together.
   Protect the 450 and 525 ms mixed transitions. Inspect the cuff near the rear
   shaft and idle-arm core at 1.015 s in the separate 450 ms single side-stick phrase.
   Keep [stick articulation and motion sources](research/stick-articulation-and-motion.md) separate from tuning constants.
   Review the arm and equipment proxy warnings near 153.5 and 162.6 s.
   Preserve the lowered paired crash rest at 111–121 s and the shorter-arm fallback.
   Keep the local right-hand waits near 74.985 and 153.185 s, the 45.056 s
   crash recovery and the fitted crossing at 93.28 s. Recheck sleeve clearance
   before 178.280 s and at 61.572 s. Preserve the shoulder return near 41.78 s, tip reach
   near 74.817 s, wrist recovery around 75.1 s and cold selection under 60 s.
   Keep the recovered index curl, the crossing at 173.020 s, the alternate
   rig elbow at 10.117 s and the fitted 3,840 Hz results. Protect the right elbow near 64 s and
   left wrist near 107.415 s. Revisit the rebound offset at 191.496 s on alternate
   layouts. Preserve the reference 3,840 Hz results, the right-hand
   hi-hat to left-crash transitions at 23.520, 26.115 and 28.709 s and
   the left-hand exit from the floor-tom fill at 20.926 s. Recheck both
   count-in boundaries and the Interpretation return around 7.918 s.
   Preserve wrist snap, the 13 cm reference hat height, the fitted kit,
   source timing and bone lengths. Keep body and costume estimates separate
   from required tool, core, contact and posture checks. Profile initial planning
   separately from worker reuse and synchronous evaluator installation.
3. Recheck all 8,192 arranged hits across the four scores and four profiles.
   Confirm the [reference layout](verification/reference-layout.md),
   [calibration](../specs/architecture/calibration.md), [equipment](../specs/architecture/equipment-contact.md)
   and [rig](../specs/architecture/rig-contract.md). Review matched views of
   count-in, groove, fills, crashes and ending with the owner. Keep broader
   FBX/VRM 0.0 validation and expression changes separate until this passes.

Use the native reference kit without a startup search. New sessions default to
[shared skeleton motion](../specs/architecture/rig-contract.md#shared-skeleton).
Repeat the [model-switch checks](verification/full-song-performance.md#shared-skeleton-follow-up)
and review wrist swing and visible shoe clearance. Select **Fit to character**
before reproducing the historical per-body matrix. Keep the [ergonomics research](research/ergonomics-and-sticking.md),
[hardware references](research/drum-hardware.md), [v21](verification/shaft-count-in-and-path-followup.md),
[coupled-path evidence](verification/coupled-hand-path-and-preparation.md),
[shared fitting](verification/shared-fit-integration.md), [common motion](verification/common-motion-fit.md)
and [public VRM review](verification/public-vrm-fit.md) as historical measurements.
The [PR #64 publication](https://github.com/postmelee/drum-vrm/pull/64#issuecomment-6483189872)
covers that earlier batch only. See the [v0.3.0 approval](approval.md#v030-studio-release)
for the v49 scope and the [character library approval](approval.md#character-library-pages-approval)
for the newer Pages deployment. Later releases need [separate approval](release-policy.md).

</details>

## Earlier evidence and provenance

[Natural posture/contact](verification/natural-contact.md),
[body clearance](verification/body-clearance-measurements.md),
[equipment/contact/count-in](verification/equipment-contact.md),
[browser performance](verification/browser-natural-performance.md) and
[groove-hand correction](verification/groove-hand-roles.md) preserve their own
measured commits and limits. An earlier public batch was
`d23a9400abc9461633f26a9b805659026626a633`; its
[preset publication](verification/character-presets.md#pages-publication),
[English interface](verification/pages-english-interface.md) and
[earlier Pages batches](verification/pages-browser-performance.md) remain historical.

[Model guidance](models.md), [MIDI provenance](../public/demos/transparent-girl-1-provenance.json)
and per-model provenance under `public/characters/` own redistribution terms.
No private uploads are authorized by these exceptions.
[Documentation decisions](verification/documentation-simplification.md),
[requirements origin](context/source-conversation.md) and the
[pre-refactor handoff](https://github.com/postmelee/drum-vrm/blob/66951cd69015e43cfe132a6ba61545b175a25412/docs/handoff.md)
preserve earlier context. [Approval history](approval.md) and the
[release policy](release-policy.md) require explicit approval for later batches.
