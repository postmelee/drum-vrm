# Performance regression cases

Use the row closest to a reported symptom. Each linked report owns its input, revision, environment, measurements and limitations. The examples below preserve earlier comparisons. The [requirements](../../specs/requirements.md) define behavior across inputs and the [work entrypoint](../handoff.md) explains how to select checks.

## Choose a starting point

| Symptom | Reproducible comparison | Prior evidence |
| --- | --- | --- |
| First play is slow or a new file replaces a good take | Start in a clean browser. Measure selection to first sound and full preparation separately. Repeat with a warm cache and try an invalid replacement. | [First MIDI playback](first-midi-playback.md), [selection timing](arm-transitions.md#browser-selection-to-play), [browser work](browser-natural-performance.md) |
| A recording drifts or a fill looks wrong | Use a known recording with transients near the start, middle and end. Compare initial sync, applied edits and undo at the same position. Test external playback separately. | [Corrections](recommended-corrections.md), [kit changes with a corrected WAV](layout-wav-motion.md), [controlled WAV and export](studio-0.6-candidate.md), [external clock](pages-youtube-playback.md) |
| A shot changes after reopening | Pin a view, change an adjacent cut, save, relink, seek back and inspect the exported frames. Compare the same lighting with blur off first. | [Crash focus](crash-focus.md), [camera integration](studio-0.4-candidate.md), [private render measurements](arm-transitions.md#private-studio-render) |
| A seat or contact shifts | Save the complete starting setup. Change one mount, reverse the selection and compare both results with the saved project. Check the pedals and entire stick path in motion. | [Mount and return](hardware-layout.md), [published baseline](https://github.com/postmelee/drum-vrm/issues/77), [reference layout](reference-layout.md), [hardware](detailed-hardware.md), [equipment and count-in](equipment-contact.md) |
| A character changes reach | Compare the same part on the reference skeleton and different proportions. Record shared and fitted results separately. | [Shared replay](full-song-performance.md#shared-skeleton-follow-up), [shared fit](shared-fit-integration.md), [common motion](common-motion-fit.md), [VRM fit](public-vrm-fit.md), [body clearance](body-clearance-measurements.md) |
| A cymbal stroke snaps or stays low | Inspect the previous release, intervening stroke and next accent at normal speed, then inspect contacts and reversals. | [Stroke dynamics](stroke-dynamics.md), [cymbal repeats](cymbal-strokes.md), [ride reach](ride-reach.md), [connected strokes](connected-strokes.md), [rebound](hat-rebound.md), [wrist lift](wrist-lift.md) |
| The upper body turns abruptly | Inspect the complete transfer in front and profile views. Compare trunk rotation, both elbows, wrists and contact timing. | [Shoulder phrasing](shoulder-phrasing.md), [two transitions](snare-swings.md#two-transitions-before-integration), [elbow follow-up](snare-swings.md#shared-elbow-follow-up), [crossings](crossing-and-reach.md) |
| A stick crosses a sleeve or hair | Compare moving surfaces with their rest seams. Inspect clearance, compression and stretch separately from marker error. | [Sleeves](sleeve-clearance.md), [folds](garment-folds.md), [shoulder seams](shoulder-seams.md), [elbow and hair](elbow-and-hair.md), [strain](sleeve-strain.md) |
| A shot is hard to read | Hold the pose and camera still while changing one light, surface or shadow setting. Check playback and export. | [Lighting](performer-lighting.md), [shadows](studio-shadow-performance.md), [kit finishes](acoustic-finishes.md) |

## Full-song reference

The [reviewed demo](../../public/demos/transparent-girl-1-provenance.json) uses [explicit selection settings](../../specs/architecture/midi-interpretation.md#bundled-demo-selections). Choose **Transparent Girl 1** in Demo to reproduce that arrangement. Direct import can choose different defaults. This case has 1,760 positive note-ons, 1,720 arranged hits, a paired stick count-in and two crashes with kick at the end. The extra final snare is retained as an omitted source event.

The [v0.6.0 publication record](https://github.com/postmelee/drum-vrm/issues/77) distinguishes the public score from the privately relinked stereo mix. In that run the project had 2,135 contact events, 59 camera shots and a +1.375 s WAV offset. Reopening at 198.5 s and checking the 6,116 decoded frames tested that specific setup. The [controlled export](studio-0.6-candidate.md) used different inputs. Neither run sets a target shot count, offset or duration for other music.

The [earlier comparison](full-song-performance.md#four-profiles-and-four-scores) used the native skeleton and three public profiles with three shorter scores in addition to the full song. Later studies used different profile sets. Keep coverage counts with their original reports. For a new motion change, also check independent arrangements and [recorded drummers](../research/drummer-midi.md). Keep private inputs and review renders local.

## Exact reproduction windows

The following links freeze the original notes at the source revision used for this catalog. Times may refer to song or output time. Follow the linked report for the clock, rig mode and camera.

- [Full studio sequence and preview example](https://github.com/postmelee/drum-vrm/blob/497deb73713a1018fa0b4a5f6aee677288149ef2/docs/handoff.md#L3-L30)
- [Elbows, seams, hair and fast crossings](https://github.com/postmelee/drum-vrm/blob/497deb73713a1018fa0b4a5f6aee677288149ef2/docs/handoff.md#L35-L70)
- [Snare transfers, camera, lighting, independent arrangements and first play](https://github.com/postmelee/drum-vrm/blob/497deb73713a1018fa0b4a5f6aee677288149ef2/docs/handoff.md#L72-L117)
- [Reference score, count-in and articulation checks](https://github.com/postmelee/drum-vrm/blob/497deb73713a1018fa0b4a5f6aee677288149ef2/docs/handoff.md#L129-L155)
- [WAV, hardware, fit, mixed strokes and profile comparisons](https://github.com/postmelee/drum-vrm/blob/497deb73713a1018fa0b4a5f6aee677288149ef2/docs/handoff.md#L157-L239)

## Earlier comparisons by topic

| Topic | Records |
| --- | --- |
| Transfer and articulation | [Paired recovery](paired-recovery-and-cross-stick.md), [cross-stick](cross-stick-and-arm-transfers.md), [flams](arm-recovery-and-flams.md), [rimshots](shoulders-and-rimshots.md), [elbow and snare](shared-elbow-and-snare.md), [moving cymbals](moving-cymbal-contact.md), [articulation](stroke-articulation.md), [hand travel](independent-hand-travel.md), [hand roles](groove-hand-roles.md) |
| Reach and preparation | [Shared reach](shared-reach-and-timing.md), [return](shared-return-and-preparation.md), [grip](full-performance-v35.md), [layout](full-performance-v34.md), [crash](full-performance-v33.md#left-crash-follow-up), [shaft and count-in](shaft-count-in-and-path-followup.md), [coupled path](coupled-hand-path-and-preparation.md), [natural contact](natural-contact.md) |
| Character and kit | [Import and output](vrm-studio-unreleased.md), [calibration](calibration-unreleased.md), [palm orientation](palm-orientation-unreleased.md), [model library](character-presets.md#guided-character-library-on-pages), [published presets](character-presets.md#pages-publication) |
| Studio integration | [MIDI to video](studio-0.2.md), [saved projects](studio-0.3-candidate.md), [v0.3.0 archive](https://github.com/postmelee/drum-vrm/releases/tag/v0.3.0), [camera release notes](../studio-0.4.md), [rolls](hat-release-and-roll-wrists.md), [shared clock](studio-motion.md), [language](pages-english-interface.md), [Pages](pages-browser-performance.md) |

The [documentation decisions](documentation-simplification.md) explain how these reports, design decisions and source credits are preserved.
