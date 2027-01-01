# Local project format

**English** · [한국어](project-format.ko.md)

[project.ts](../../src/project.ts) owns schema 1 of `drum-vrm-project`.
The app validates and downloads the same compact UTF-8 JSON, with a 32 MiB
limit on both save and open. Saving and relinking keep files local.
See the [user workflow](../../docs/projects.md). The local Band Studio
[drum part reader](drum-part.md) can also use the performance in this
document. Saving a part keeps the project schema unchanged.

| Field | Responsibility |
| --- | --- |
| `format`, `schemaVersion`, `engineModuleSha256` | Container identity and exact WASM binary used for replay |
| `plan` | Full schema-2 performance plan, including selected source messages, interpretation, controls, original timing and assignment |
| `stickFit` | Optional [stick path adjustment](drum-part.md) for one shared VRM. Holds the VRM and result digests. Recompute on reopen and warn if the paths cannot be restored. |
| `selection` | Tracks/channel, mapping profile, count-in choice, hi-hat policy/aperture, omitted source IDs and manual hand overrides |
| `profile`, `motionMode`, `rig` | Planning profile, choice of shared or fitted motion, and native/VRM/FBX character source |
| `calibration`, `kit` | Seat and palm settings and physical layout for the planning profile |
| `assets` | Kind, display name, SHA-256, byte size and optional drum-piece ID; never a fetch URL or embedded binary |
| `appearance` | Bundled preset and per-piece procedural/library/imported choice, finish, explicit `finishOverride`, scale and rotation. A displayed default color must not tint original library/imported materials unless it was chosen as an override. |
| `camera`, `hitResponse`, `view` | Actual camera position/target, view mode, feedback, theme/background, visibility and piano-roll zoom |
| `youtube` (optional) | `videoId` (11 ASCII letters, digits, underscores or hyphens), finite `offsetSeconds` from −360 to 86400 and finite `tempoPercent` from 50 to 200. Optional `points` stores 2–64 ordered `{midi, video}` pairs in seconds. Validate every adjacent segment and recompute the first-to-last fit on load. Reject inconsistent settings. Restore offline until explicit connection. No media bytes or share parameters. |
| `audio`, `outputTime` | Synthesized/WAV choice, explicit song-time WAV offset, optional `keepEnding` boolean (default false, WAV only), volume and output-time playhead |

Optional `cameraTrack` stores enabled state, style (live, cinematic, drums or
fixed), intensity from 0 to 1 and 1–3,100 ordered shots in song seconds.
Starts begin at −0.5 and leave at least 0.1 seconds per shot through the
frame-rounded MIDI output end. A shot stores its lens, signed motion from
−1.5 to 1.5, manual and lock flags, and optionally both validated camera
keys for a manual edit. Missing tracks retain the saved inspection view
with direction off. Reopening restores both flags and all saved keys.
Regeneration preserves only locked intervals, including their exact boundaries,
lens, motion, framing offset and keys. Optional shot `offset` defaults to 0.
The sum of its absolute value and half the absolute motion must be at most
0.75. This keeps both endpoints on the fitted lens path. The manual flag
records an edit without protecting it.
This rule applies to Regenerate, style and intensity changes, and camera
regeneration after replanning the same score within its new duration.

Only the `crashFocus` lens requires a `focus` object. It stores `piece`
(`crash` or `crashRight`), `at` in absolute song seconds, `duration` from
0.1 to 2 seconds and `blur` from 0 to 1. The editor displays `at` plus
pre-roll. A split copies the absolute anchor into both shots, so the pull
can start outside a fragment without restarting. Custom view keys can
coexist with focus. The optional `focus.angle` stores the generated approach
(`across`, `profile`, `raised`, `close` or `low`). Framing and depth are
derived from the current layout and score. Omitting the angle preserves
the original bell-centered shot. Earlier projects need no migration.

[Camera edit history](../../src/camera-history.ts) is local to the open
performance. Only the current state is serialized. Undo and redo cover up to
50 changes, including regeneration, style, intensity, boundary moves, splits,
deletions, locks, lens and key edits. One committed change is one step.
An unchanged result consumes no step. A new change clears redo. Restoring
a step evaluates the track at the current playhead or restores the inspection
view if direction was off. Seeking and orbiting alone add no steps. Loading,
clearing or replanning the score resets both stacks.

Optional `view` fields are `space` (`clean` or `studio`), `lighting` (0 to
1.5) and the booleans `gestures` and `motionBlur`. Missing fields restore
Clean, 100%, no head or eye gestures and sharp export for older projects.
New sessions start with gestures enabled. Changing these fields leaves
the prepared plan intact.

The project preserves selected MIDI messages and derived motion data. It is **not**
the privacy-minimized review report and should not be published as if it contained
only settings. It excludes raw input files, audio PCM, model geometry and asset
permissions. Hashes establish same-content relinking, not authorship or reuse rights.

Both the project and the separate [review report](../../src/performance-review.ts)
use the track and channel selection that prepared the performance. Pending UI
edits enter neither file until applied. Review schema 1 stores the zero-based
channel as a string or `all` and omits individual source IDs from the selection.
The review's `setup.motionMode` and `setup.displayedRig` identify how the
displayed character relates to the planning profile.

## Audio-based performance corrections

[Analysis](../../src/performance-analysis.ts) shares the recording and alignment with snare
review below. Nearby isolated pairs refine local timing. The analyzer measures energy
rises across four frequency bands. With at least five examples per instrument it
compares relative dynamics with MIDI velocity. **Dynamics** starts at 80% mix.
**Apply** changes approach and rebound for the selected group. Closing discards a preview.

Gaps between locally aligned beats and isolated written hits are compared with solo
timbres from the recording. At least four nearby examples and a 70% vote are needed.
The first pass reserves up to 32 additions and 32 remaps each for hands and pedals.
Kick dynamics use low-band attacks. Hi-hat pedal dynamics need a brief treble rise
above the preceding sound and subsequent wash. Overlaps can still mislead either estimate.
Choosing a candidate updates [display motion](../../src/performance-motion.ts) and kit
response. The review camera follows the instrument and stays fixed between alternatives.

Optional `correction` stores applied `accents` and `moves` only. Accents carry a source
`id`, integer `value` (−180 to 180) and `bounce` (−324 to 324). Up to 512 moves carry
`id`, song seconds `at`, `hand` (0/1 for hands, 2 for hi-hat pedal, 3 for kick),
`target` and integer `strength` (10–100). Remaps include `from` and keep the source time.
Ordinary hand remaps retain the hand. A pedal swap transfers the gesture to the other foot.
Additions use `extra-` followed by microseconds. Ordinary moves require 280 ms between edits.
Hand edits reserve 120 ms from same-hand notes, 65 ms from other notes and 240 ms
from paired snare starts. Pedal edits reserve 120 ms from either pedal and 65 ms
from hands. A foot close needs 160 ms clear of earlier hat events and a closed hat.
Older projects still load.

[Passage review](../../src/passage-review.ts) retains the first pass before adding more compatible kicks up to 320 total moves at this stage. Group at least three kicks within 10 percentage points of the midpoint of similar note intervals (within 12%). Batch apply and undo preserve individual choices. Reanalysis keeps accepted edits ahead of new candidates.

With a refined clock, the optional move field `method` can also be used for the following proposals. These use the same 512-move total. Review them individually or in short groups.

- `roll` adds up to 80 drum strokes where a seven-band onset and renewed short-window energy agree inside a dense run. Five-note instrument and relative-time patterns support softer attacks in repeated fills. Require 105 ms from same-hand notes and 50 ms from others. Pairs of roll additions need 105 ms on the same hand or 55 ms across hands.
- `skip` references an existing snare, tom or kick. The first roll pass allows 112 roll and skip candidates combined. The subsequent [phrase pass](../../src/phrase-analysis.ts) proposes unsupported strokes between nearby attacks, subject to the overall 512 limit. Remove the display contact and lift the tip or rebuild the kick pedal track. Never delete a MIDI event.
- `ghost` keeps the original snare, tom or kick contact with lower velocity and a reduced stick arc or pedal preparation. Like `skip`, it references the original limb, ID, target and time. Require 50 ms between these choices and protect paired strokes. Two simultaneous toms on separate hands can be reviewed together or individually. Leave at least 120 ms on the same hand or 65 ms on the other hand from roll additions or hand remaps. Group candidates at most 390 ms apart across at most 1.05 s. Save choices by hit, without group IDs. Ordinary weak-hit dynamics use accents. Tom votes compare attack spectra and decay with at least four isolated examples per eligible family and two eligible families. Exclude the query stroke.
- `merge` references only the second of exactly two distinct source IDs on the same instrument, limb, articulation and instant. Retain the first contact and the source MIDI. Remove only the second display contact. Exclude duplicates with snare pair edits.
- `cross` and `layer` compare a single snare centre with a kick at the same instant, in either direction. Keep `id`, `from` and `at` from the source. Store the destination limb and instrument. `cross` replaces the display contact. `layer` retains it and gives the added contact a separate display ID. Count the combination once for timing. Reserve 120 ms around the destination limb and kicks, 50 ms around other notes and 240 ms around snare pairs.
- `shift` keeps the written snare or tom centre, limb and ID. The display time `at` can differ by up to 25 ms in song time. Require 50 ms around the written instant, 105 ms from the same hand and 50 ms from other notes at the adjusted instant, and 240 ms from pairs. The softer alternative uses `ghost` at the original time. The audio clock and authored MIDI hit times stay unchanged.
- `metal` adds up to 80 hat or cymbal candidates. Compare treble attack, brightness and sustain independently of broadband energy. At least five distinct source examples of a type allow separate level measurements. A hand hit may coincide with a kick and a short pedal close with a snare. The other occupancy checks still apply. Overlaps and instrument estimates need listening.

One [grouped correction](../../src/motion-sequence.ts) uses `method: "sequence"` and counts once towards 512. The first ID and `sequence.others` (1–3 more IDs) must cover every source in the inclusive interval `sequence.start` to `sequence.end`, in score order. These are song seconds. Reject source reuse, missing members, collisions with other corrections and paired members. Expand only for contact display, motion and timing review. An incomplete group cannot be applied or restored. The `sequence.kind` values are as follows.

- `single` replaces two opposite-hand strokes on one tom 50–150 ms apart with one at `at`. Keep at least 24 ms from both sources, within the middle half of the interval, and at least 105 ms from either neighbouring hand. Store the selected `hand`. Link the arc to nearby strokes on that head so the original motion does not produce an extra dip.
- `kicks` and `layeredKicks` own a kick, kick and snare in order, at least 55 ms apart over at most 300 ms. Use the snare time for the first kick and `sequence.second` for the second, 55–150 ms later. Reserve 105 ms from other kicks and 50 ms from other notes. Only the layered option keeps the snare contact. Protect a preceding pair for 240 ms and a following pair for 150 ms from the original snare.
- `rest` and `lighter` omit or soften two tom instants 50–150 ms apart. Only identical co-located notes with the same limb and articulation can be folded together. Preserve each source in the original plan. Both tom group types reserve 240 ms from paired snare starts.

[Pedal motion](../../src/pedal-correction.ts) uses the original board hinge and solves
the leg before shared retargeting. Kick accents shape foot lift and beater recovery.
Hi-hat accents change the height and timing of the release before the close. The
same opening drives the left foot and movable cymbal. Authored open and closed
hand endpoints and control peaks are preserved.

## Ending motions

Optional `audio.ending` stores up to 160 accepted [ending motions](../../src/ending.ts) with WAV `audio.tempo`. The last clock anchor must be within 40 ms of the final MIDI hit. Each move has score time `at` in seconds rounded to microseconds, an `ending-` ID suffixed with that microsecond count, integer strength 10–100, a hand drum or cymbal target with limb 0 or 1, or kick with limb 3. There is no source replacement. Keep these separate from the in-score `correction.moves`.

Require ascending times 280 ms to 24 seconds after the last hit, at least 50 ms apart, 100 ms per hand and 120 ms per kick. Check the mapped time against the relinked WAV. Recompute unaccepted suggestions locally. Saved motions take priority over conflicting new candidates. Clearing tempo sync, replacing either source or changing the last strike clears these edits.

## Recommended corrections

[Analyze the loaded WAV](../../src/stroke-review.ts) reuses the decoded performance buffer and the most recent review for identical analysis inputs. Choosing sync and analysis together installs the initial clock only on a reliable match. A separate reference can be auditioned without changing playback. A shared notification reports the result and keyboard focus moves to the review controls. The timeline offers up to five optional passages at least 1.5 seconds apart and keeps all filters in **Fine-tune**.

[Recommendations](../../src/recommended-review.ts) require a valid recording clock and at least 12 matches covering half the contact times on each of the fixed and soft lists. Prepare one draft against the current edits. On the same synchronized WAV, try protected fine sync before testing additions. Require a free peak within 25 ms on all three lists (fixed, current spectrum and soft), preserve existing owners, validate the limb reservations, then check the final assignments again. Eligible additions include recurring kicks, repeated rolls, supported second-pass hits and strong linked ending attacks. Leave ambiguous hand technique, remaps, omissions and supplemental-only evidence to individual review.

Apply measured dynamics and rebound at 80% for assigned notes with matching identity, instrument and time within 35 ms of their audio anchor. Keep existing adjustments. Undo preserves the initial sync and any later individual choices. Each fine sync adjustment owns its supporting knots as a group. Only a successful manual commit claims a group, including a return to **Original**. Auditioning has no effect on ownership. Further recommendations skip claimed groups for the current analysis. Undo restores the remaining groups together when safe, or individually if needed to preserve retained hits and pairs. An independently replaced clock is left intact. The project stores the resulting edits, clock and ending using their existing fields. Review evidence, cache, highlights and grouped undo stay in memory. Reloading treats accepted edits as individual choices.

## Snare stroke review

The optional `strokeEdits` array stores one visual override per unique eligible
source event. Each entry has `id` (source event ID), `choice` (`flam` or `double`),
integer `gap` (20–75 ms) and integer `strength` (10–100% rebound). Original means
no override. Revalidate against the active plan when changing rigs or replanning.
An assigned center snare needs at least 125 ms since the previous hand strike
and 180 ms before the next. Pedal notes do not occupy hands.

[Local analysis](../../src/stroke-analysis.ts) uses the tab recording limits
(12–420 seconds, 100 MiB), a 16 kHz mono copy and recording alignment when available.
Without a match, the search assumes matching clocks. Two peaks with a valley in
the snare body band are review candidates. Decay or overlapping sounds can
produce similar peaks. The waveform and reference loop use the local audio anchor.
Neither sound nor timing evidence identifies the hands.

After refined alignment, map the measured second transient back to score time relative to the original contact. Store the result as optional integer `scoreGap` (20–140 ms, about 60 ms recovery before the next hand strike). Keep `gap` for reference audition and legacy projects. Use the original gap if the mapped contact is unsafe. Flag large offsets for review. Optional integer `firstMs` offsets the first display contact by up to ±100 ms from the source when `scoreGap` exists. Require at least 95 ms since the preceding hand hit, a nonnegative first time and 16–140 ms between contacts. A manual gap edit clears both offsets. MIDI and synthesis times stay fixed.

[Timing review](../../src/attack-review.ts) uses the analysis clock, mono 16 kHz audio and separate strong and quiet rises. Count simultaneous contacts once. Match in order within ±50 ms without sharing peaks, maximizing count and then minimizing total error. F1 equals twice the matches divided by the sum of peak and motion counts. This measures timing only. Recompute evidence on analysis without storing audio or peak lists in projects.

- [Spectral review](../../src/quiet-attacks.ts) compares 20 ms Hann windows at 5 ms steps. A peak at least 1.25 times the local mean needs a seven-band response of at least 0.53 within 10 ms and enough level to supplement weak evidence. Keep at least 45 ms from existing peaks. A 1.5 ratio alone can block omission without adding a reference hit.
- [Omission review](../../src/phrase-analysis.ts) checks the assignments before and after proposed skips for ordinary 16 kHz strong and quiet peaks and separate 48 kHz peaks. Recheck up to 32 original excerpts per message. Protect a rise within 25 ms at 1.4 times the local mean. For a 1.2 ratio with roll response ≥0.5, require spectral assignment, renewal or a roll response ≥0.65. Retain saved manual edits.
- [Run analysis](../../src/run-review.ts) uses spacing-dependent 8–25 ms windows to compare mid, high and overall energy against a decay estimate from two prior windows. Add a missing subdivision at 56–115 ms spacing only with alternating hand and rhythm support, detectors agreeing within 15 ms, renewal and hand clearance. Compare tom attack and decay using equal quotas from families with at least four isolated examples. Exclude the query vicinity, existing swaps and skips, and strong leave-one-out contradictions. Similarity is not a probability.
- [Both unmatched](../../src/miss-review.ts) intersects misses from the 48 kHz spectrum computed in 12-second blocks and Soft + pairs. Priority excludes contested peaks and roll, guard or renewal evidence within 30 ms. Group gaps up to 250 ms over at most 1.05 seconds, with individual review available. Compare original and current motion and audition softer or skipped single hits. Only Apply persists the preview. Keep the evidence out of projects.
- [Instrument-specific quiet attacks](../../src/instrument-edges.ts) subtract projected decay in four bands with 9–21 ms windows. Calibrate by the median when at least four isolated examples of an instrument agree across both detectors. Assign local peaks once in order within 25 ms. Compare spacing, band colour, velocity and written hand patterns across a run. Save accepted dynamics as accents without adding reference peaks. Alternative hands for added rolls must clear both the score and other proposals.
- [Attack confidence](../../src/attack-confidence.ts) compares a 28 ms waveform predictor's next 6 ms error with positive spectral change. Calibrate against up to 320 inter-contact gaps, using the 90th percentile with minimum thresholds. Require peaks within 8 ms and a 20 ms RMS level at least 5 dB below the same instrument's median of four or more isolated examples to recommend softening a residual. Estimate tom resonance from 70–350 Hz and decay across 24 ms windows. Resonance alone can flag a review. A quiet unclear solo may offer an individual skip preview. Additional skip proposals require both neighbors supported, no local attack veto, at least 8 dB attenuation and no band rising above 1.1 times the projected tail.
- [Stereo checks](../../src/stereo-attacks.ts) read separate 224 ms windows at 48 kHz in batches of 12 for stereo sources. Other inputs keep the existing mono pass. Compare a 12-tap 28 ms predictor's next 6 ms error in the 49–1400 Hz band with positive spectral changes in 14 ms Hann windows at 1 ms steps. Use the weaker channel at each step within ±16 ms. Compare each maximum to the 95th percentile of up to 192 inter-note controls with floors of 1.35 and 1.2. Fewer than 32 controls use 1.8 and 1.6 and disable new skips. Peaks must agree within 8 ms. Softening needs a 5–28 dB deficit against the median of at least four isolated hits on that instrument.
- [Precision review](../../src/precision-review.ts) samples up to 512 residual or provisional sites, 96 possible hand/foot swaps and 24 calibration hits per drum. Exclude chords and instants moved by fine sync. Compare the previous and following 42 ms of energy. A kick candidate needs at least 65% at 35–95 Hz, an 8 dB rise and a dominant low peak at or below 90 Hz. A renewed 180–500 Hz body supports retaining the snare. Reverse proposals need a strong new attack, more than 28% body energy and a rise above 6 dB. Compare the alternatives before accepting them.
- Follow a dominant tom partial from 75–310 Hz at 4 ms steps. Compare phase drift, amplitude growth and continuity. A sustained partial above half the energy with limited growth and no new edge can offer a skip in an anchored run. Keep uncertain sustained tones available for a softer preview. Check weak kicks and cymbal-masked runs against both peak assignments before and after skips and fine sync. Stereo renewal can withdraw a provisional skip. A roll spacing proposal needs separate crests with an intervening trough on both channels, a supported neighbour and a 4–16 ms audio offset. Protect closer owners. The audio and animation offsets may differ under local tempo changes. These checks never create reference peaks or serialize audio windows.
- [Fine sync](../../src/fine-sync.ts) tests an interior knot up to 60 ms toward the midpoint of unused peaks within 100 ms when the two detectors agree within 20 ms. Suggest at most 64 separated edits. If a single knot cannot recover a match, retry ordered assignment with up to two supported neighbors per side within 320 ms, moving each by at most 30 ms. Apply and undo the group together. Require adjacent interval ratios and local score slopes within 0.575–1.48. Require gains under both references while retaining matched instants and peaks. Check current edits again at commit. Persist only explicit choices on the same decoded WAV and automatic clock in the existing `audio.tempo` field.
- [Phrase comparisons](../../src/sequence-review.ts) request up to 256 additional stereo windows with at least 32 calibration gaps. Keep both peak lists unchanged. Recheck ownership with and without fine sync. If any previously assigned peak disappears, roll back the group of proposals and retry up to 32 individually. A coherent edge and spectral change on one side with renewed band energy can veto a deletion. Check unassigned instants including chords without giving the sound an instrument label.
- Low decay needs an isolated, unassigned kick or tom between anchors, no independent edge, at least 50% in 35–95 Hz, less than 1.5 dB bass and body rise, falling upper bands and a deficit of at least 5 dB. Reassign two kicks only when the later snare has a clear bass attack and a separate, unused second bass attack follows it. A disputed tom needs just one common central attack and no independent attack at either written position.
- Search 240–850 ms gaps from a tom to the same tom or a kick. An extra `roll` needs 120 ms on either side in the recording, unused onsets agreeing within 15 ms, a matching tom vote, aligned stereo attacks and rises of at least 6 dB at 180–500 Hz and 3 dB above 500 Hz. A repeated two-hit omission needs comparable surrounding instruments and intervals more than two seconds apart, similar sustained pitch, falling body and upper bands and at least 8 dB attenuation at both instants. Compare by ear before accepting.
- [Sync-dependent dynamics](../../src/sync-dynamics.ts) recheck affected contacts against both assignments in the worker. Recalculate supported solo levels and withhold unresolved measurements after a clock change. Restore the original candidates on undo. Refresh only session-generated slider accents. Protect pair timing and instrument proposals from displacement to another onset.
- [Second pass](../../src/final-review.ts) uses the final proposed clock and at least 32 stereo controls. It reuses measured windows and requests up to 256 more, with up to 192 gap probes spread over the recording. Independently assign seven-band onsets in order within 25 ms. A fresh attack may protect a motion or inform dynamics. It never changes the reference lists.
- [Voice evidence](../../src/voice-evidence.ts) uses the lower of the channel gains. Protect kicks with a 5 dB bass rise, snares with a 2 dB body rise plus brightness or spectral support, and toms with a 2 dB head or body rise plus a disrupted partial and renewed energy. Require a calibrated edge. A steady partial alone cannot confirm a stroke. Use the same 5–28 dB level deficit for quiet dynamics.
- For snare and kick additions, require four or more aligned, isolated examples of that instrument and a pitch cluster covering at least 65% of usable examples. Match unused ordinary peaks from both lists once within 15 ms, outside all 50 ms windows. Keep 75 ms from existing contacts, within a gap of at most 1.2 s and between supported neighbours within 850 ms on each side. Require stereo edge and flux within 8 ms, a rise of at least 4 dB in both channels, and at least 18% of the median level. Kicks need over 65% bass, more than 8 dB bass rise and a dominant bass frequency at most 90 Hz. Snares need over 50% body, at least 6 dB body rise, at most 15% bass and at least 6% high-frequency energy. Limit absolute log pitch ratios to 0.20 for kicks and 0.12 for snares.
- Compare up to 32 hand paths in each gap. Keep at least 105 ms for a hand or 120 ms for the kick in both score and audio time. Store each chosen addition using the existing move or `roll` format. Enable it only within 8 ms of its audio anchor. Recheck the assigned peak and its owner on both references, on the base and adjusted clocks where applicable, and on the current selection. If the full set fails, retry up to 32 individual edits. Changing sync must preserve previously matched pairs. Undo an incompatible addition before undoing its sync.
- Shared peaks groups conflicts for up to 2 s if consecutive contacts are at most 220 ms apart. Show competing contacts, peaks and owners. Priority excludes local spectral, learned, band and fine-sync support. Only unclaimed, isolated notes can offer individual omission comparisons.
- [Reference timing](../../src/fixed-spectrum.ts) uses the same 48 kHz mono blocks as the app spectrum. Compare the first 280 bins of an unpadded 960-point Hann DFT at 5 ms steps with a 10 ms lag and log gain √8. Exclude four leading comparisons and the incomplete final frame. Keep the padded 1,024-point app analysis separate. Both unmatched uses reference timing and Soft + pairs. Protect assigned contacts on the original and adjusted clocks even with mono input or insufficient stereo controls. Hide the supplemental score when the stereo check did not run.
- [Supplemental peaks](../../src/support-peaks.ts) require stereo and at least 32 controls. Test up to 4,096 uniformly sampled candidates with a seven-band response ≥0.46 or spectral ratio ≥1.5, at least 45 ms from Soft + pairs and from each other after suppression. Require a calibrated bilateral edge, both offsets under 16 ms and agreement within 8 ms. Kicks need ≥65% bass, a centre ≤90 Hz, a rise ≥6 dB on both sides, spectral score ≥1 and response ≥0.46. Toms need a calibrated spectral rise and a partial above 95 Hz and up to 180 Hz at ≥35% of energy. Require either a spectral ratio ≥1.5 with a phase jump ≥0.38 rad or snap ≥1 dB, or a response ≥0.53 and a head or body rise ≥2 dB with partial gain ≥6 dB or snap ≥1 dB.
- Keep all Soft + pairs assignments. Add only unclaimed peaks in order between existing owners. A fixed or app peak within 20 ms with a different owner blocks that supplemental assignment. Count every selected peak in the new denominator. Keep the other three scores unchanged. On fine sync a supplemental match can give way to three ordinary peaks within 20 ms of each other on the same contact if nobody takes its old peak.
- [Contact vs peak](../../src/band-review.ts) compares up to 128 disputed solo kicks and toms at the contact and an assigned or local peak 1–50 ms away. Reuse stereo windows and skip another contact's assigned peak. Show the two readings separately. A rise or sustained tone can veto omission. The check adds no matches.
- [Run separation](../../src/roll-separation.ts) tests up to 256 disputed intervals of 24–250 ms in batches of six, with 130 ms margins. Require both channels to separate peaks in at least two of the 12, 14 and 16 ms windows with respective lags of 4, 6 and 8 ms. Peaks must lie within 12 ms of the contact, agree across channels within 5 ms, reach 1.2 times the local baseline and at least 40% of the larger peak, with a trough below 64% of the smaller peak. Protect these contacts. A solo hand return at 4–28 dB below its instrument median and at most 80% of its neighbour can receive a softer dynamic. Preserve gentler prior levels.
- [Tom additions](../../src/tom-recovery.ts) check at most 32 gaps up to 320 ms long, with ≥75 ms on each side. Require two separately measured flanks, centre agreement within 5 ms, a crest ratio ≥0.30 and trough below 48%. A supplemental tom needs two solo neighbours on the same tom with three assignments each and spacing ratio ≤1.4. An ordinary gap requires three free references, spacing ratio ≤1.5, a renewed partial, bilateral body/snap rises ≥3/1 dB and kit support within five points of the best fingerprint. Allow a pedal alongside a single hand. For a crash or ride landing require two preceding strokes on that tom and a decisive fingerprint. Validate both clocks, hand clearance and all owners again on selection.
- [Check audio](../../src/audio-checks.ts) groups disputed peaks and chords first, then isolated fading hits and other observations. Compare original and current motion for a disputed group. Compare a sustained tom or a one-sided snare with a softer return. Offer optional omission for an isolated, unsupported fade with no protected neighbour. Apply one choice at a time. Leave all observations, filters and scores out of saved projects.
- Soft + pairs fixes its reference before user choices. A detected snare pair can split an onset within 20 ms of its first attack when the second is distinct and has no competing ordinary onset. Match ordinary peaks first. Credit the extra peak only for two consecutive snare contacts within 35 ms of their targets and within 10 ms of the measured gap. For simultaneous score contacts within 40 ms and first-attack offset up to 20 ms, keep the first contact fixed and map the interval from there.
- During fills, a simultaneous kick and crash may follow a distinct bass attack within 60 ms if neighbouring support does not drop and interval ratios stay within 0.575–1.48. When necessary, try the other hand on the preceding added roll. Strong additions (response ≥0.8) can search up to 5 ms either side of the peak. Revalidate hand constraints and conflicts. Never move an original MIDI event.

[Playback and export](../../src/stroke-motion.ts) keep the original contact and add
a gesture on the opposite or same hand after the chosen gap. The attached pose
is sampled by absolute time. MIDI, planner diagnostics, synthesis and export
audio stay unchanged. Exclude reference audio, waveforms, automatic candidates
and review speed from project data. Restored edits loop silently until reanalysis.

The [review player](../../src/stroke-playback.ts) pauses the song. A single strike
gets 320 ms of lead-in and 360 ms of follow-through. A phrase extends the preview
through its last contact. For a group of recovered hits, include 100 ms before
the preceding contact and 360 ms after the following contact. Clip the window
to the available recording and animation.
Selecting a gesture starts two passes at the current rate (initially 0.5×).
Repeat is independent of play and pause. Disabling it finishes the current pass.
The preview camera frames the selected instrument, including the feet for pedal
work and both hand and foot for overlapping snare and kick choices. Neither
the saved camera nor the playhead moves while reviewing. Closing ends playback,
resets repeat and restores the song view. Choice, spacing and rebound changes
apply immediately and survive closing.

## Motion and character

New projects record `motionMode`. The browser checks that the resolved mode,
the character source and the saved profile ID agree.

| Mode | Profile used to prepare and validate motion |
| --- | --- |
| `shared` | Native skeleton (`humanoid-native-v1`) for every character. A VRM or FBX follows the prepared motion. |
| `fitted` | Selected character, identified by `vrm1:<sha256>` or `fbx:<sha256>` using the model file hash. With no model, the native skeleton still drives motion. |

Older schema-1 files omit this field. They reopen in `fitted` mode for VRM
and FBX and in `shared` mode for the native skeleton. When no model is
present, an explicit choice still determines how a later model is attached.
In both modes, `rig` determines the required model, textures and FBX settings.
The browser rechecks the original files, rebuilds the character and compares
the entire calibrated **planning** profile on restore. In shared mode, the
profile's body envelopes describe the native skeleton. They cannot certify
clearance for the character's hands, footwear or clothing.

## Hardware changes

The [hardware history](../../src/hardware-change.ts) belongs to one open editor.
Neither its undo state nor an uncommitted proposal enters the project. The active
setup and existing appearance references remain authoritative. Replacing the
song, arrangement, project, rig or measured appearance invalidates history.
A cosmetic finish change stays independent.

Start at the accepted seat with the measured kit. Only a mount edit invokes
[the local search](../../crates/drum-engine/src/fit_mount.rs). On an unresolved
support, Rust can rotate the ride tripod for a clamp or the floor legs for
the reverse change. It tries up to 24 phases on the 15° grid, nearest zero
first. This search respects a specified angle. If the preceding assembly was
already unresolved, only a conflict confined to the affected pair qualifies
for the rotation pass.

Try unchanged surfaces first. When the preceding supports were clear and
the new mount fails at the current seat, try translating one member of the
pair along one axis. Try 5 mm before 10 mm. At each distance try the less
played instrument first, then the other. The [active arrangement](../../src/kit-layout-presets.ts)
breaks the tie between instruments by hit count, with the tom first for equal
counts or no song. Axis order is +Z, −Z, +X, −X. Each trial starts from the
same request and checks support angles, reach, both pedals, seated legs and
paired hands. Stop at the first complete static fit. This adds at most 16
translations and 17 sets of up to 24 orientation trials within the existing
[fit budget](calibration.md#bounded-kit-fitting).

If these trials fail, resume the ordinary seat and layout search without
carrying over a trial translation. Require a complete fit with the requested
mount. The manual fit reference retains the support choice separately from
the proposed offsets.

With a song loaded, [compare both players](../../src/hardware-review.ts) before
installation. Use the selected Rust plan's per-class counts and maxima, including
the union of posture warnings and its arm and palm components. Retain these
measurements with their evaluator in memory. A serialized player with a warning
but no supporting measurement requires a fresh plan. A clean score is never
inferred from a smaller count in another class.

Inspect both players on the same [30 Hz score grid](../../src/performance-review.ts)
with hits, 60 ms neighbors, count-in cues, boundaries and the first warning times
from both plans. Check body overlap at hand impacts. Check equipment, torso and
stick paths throughout. Use the [packed-pose tolerance](../../src/review-clearance.ts)
for signed clearances. Record the first new or deeper overlap, affected hits,
peak depth and longest sampled run. A single sample spans zero time. A gap over
one frame breaks a run. These observations supplement the planner's refined times.

Compare the two wrist positions on the same grid using each player's exact
77-float pose before avatar retargeting. Record the largest Euclidean distance
above the packed-pose tolerance and offer a jump to that score time. This
captures changes between unchanged hits. A malformed or nonfinite pose
leaves the comparison incomplete. The maximum describes sampled movement,
not the distance between visible meshes.

- Keep the active setup on a changed score or edit, new unassigned hit, lost
  planned contact, changed foot assignment, infeasible override, unresolved
  support, pitch or count-in, worsening stick obstruction or incomplete evidence.
- Show signed millimetre deltas for seat height and depth, piece centre and
  radius changes above `1e-10` m. Count the shared hi-hat surface once. Any
  such change needs an explicit decision, including unused pieces and sessions
  with no song. A support or tripod angle alone does not trigger this rule.
- Also require review for a changed wrist path, automatic sticking change
  or a worse posture, body or equipment warning. An increased count, greater
  maximum, changed first warning or worse paired sample can trigger review.
  Seek and save still use the accepted setup. An explicit decision applies the
  retained candidate or frees it. Replacing the underlying plan invalidates it.
- Apply other complete fits directly. With no song, report static checks only.
  The comparison, pending evaluator and one-step history stay outside the file.

Stage the new player before changing the scene. Commit only after the scene
resolves its supports. On failure or cancellation discard the candidate and
retain the accepted player and previous undo. A successful switch retains at
most one prior player for the same source, profile and layout. Undo restores
the calibration, measured kit, manual reference and prior automatic-fit undo
at the current playhead. If the player cannot be reused, prepare the stored
layout without fitting. Reselecting the previous mount is an undo only until
the next manual or automatic adjustment. The explicit undo includes those edits.

## Restore transaction

The browser checks schema/version, finite bounded settings, required piece identities,
unique asset references and consistency between selected policies/layout and plan.
The renderer and project validator use the same layout comparison. Object key
order, an omitted default instrument and numeric round-off up to `1e-10` are
equivalent. A changed contact position or playing surface outside that tolerance
prevents saving or reopening the inconsistent project.
Missing references leave the active session intact. Relinking matches SHA-256 and
byte size; a renamed identical file is accepted, a same-name modified file is not.
MIDI is required even though the plan retains selected messages, so later track and
mapping edits still have the original input. WAV/VRM/FBX/selected images/custom GLB are required only
when used by the project. Bundled drum geometry comes from the app's own preset assets.

The same tab can reuse its last validated worker response when the complete
plan, normalized layout and measured profile match the cached inputs exactly.
The candidate owns a separate evaluator and still goes through source and asset
checks. It never borrows the active instance. A fresh tab prepares the project
again. The worker payload is never written to the project.

Before committing, the app re-parses the matched MIDI and compares retained source
events, timing maps, interpretation and controls with the saved plan. It constructs
the actual rig, reapplies calibration, checks the planning profile, asks Rust to
validate/rebuild the performance, decodes WAV and prepares all external drum geometry.
The candidate evaluator checks the saved pose on the incoming rig. The browser
keeps the current evaluator, audio, character and original drum sources until it
has rebuilt the hardware and configured that rig. On failure during appearance,
equipment or rig preparation, it discards the candidate and restores the previous
kit and score. This reuses the existing renderer. It does not provide crash recovery
or rollback of an unexpected UI failure after the ownership transfer.

Rust remains authoritative for plan/rig validity. The browser does not accept stored
limb assignments, velocities or controls merely because the JSON parser succeeded.
The source/mapping/intent boundary remains in [MIDI interpretation](midi-interpretation.md);
Optional WAV-only `audio.tempo` contains 2–8,192 increasing `{midi, video}` points in seconds. Each MIDI interval is at least 20 ms and each recorded interval is 0.5–2 times that interval. Check both columns against the score and relinked WAV durations. Retain manual settings for undo.

WAV alignment remains in [audio/export](audio-export-contract.md).


Saved profiles include optional numeric body envelopes, not mesh vertices. The browser validates their bounds and compares the restored measured profile; reopening does not rerun automatic layout fitting. Optional equipment body rotations round-trip with their local half-extents and planning-relative centres; omitted rotation keeps the legacy identity interpretation rather than being inferred from appearance. Old files without geometry retain their original schema interpretation, but exact engine-hash compatibility is still required.

## FBX project settings

Schema 1 also accepts `rig: "fbx"` with a required `fbx` object containing
`bones` (semantic names to stable child-index paths), `metersPerUnit` and
`textures` (material traversal indices to normalized companion basenames). Optional
`materialMode` accepts only `original`, `matte` or `unlit`; omission in older
projects restores automatic file settings (`original`). The choice is applied with materials/textures
without changing bones, body measurements or the performance plan. Original mode
also receives the [FBX contract](rig-contract.md#fbx-import) specular-factor correction.
Native/VRM projects omit this object. The original FBX has one `fbx` asset reference;
selected PNG/JPEG files use distinct `fbxTexture` references. At most 77 total asset
references and 64 FBX images are accepted; selected image bytes total at most 50 MiB.
The [FBX contract](rig-contract.md#fbx-import) owns bone/unit/image bounds.

Reject inconsistent rig/source kinds, duplicate case-folded image names, or material
assignments without matching image references. Restore reconstructs original names
from the saved manifest after hash/size matching, so renamed identical files still
resolve texture bindings. It reruns the loader, mappings and measured-profile check;
settings are committed only after the existing restore transaction succeeds.
Existing native/VRM schema-1 projects remain accepted without FBX settings.

## Compatibility and evidence

Schema 1 requires the exact stored WASM SHA-256 and matching planner version. A mismatch
blocks exact restore with an instruction to use the original app build or prepare
the original MIDI again. There is no silent engine migration, asset substitution,
automatic download or upload. Source assets can be relinked through the local file
picker. The engine hash alone does not certify identical pixels across renderer,
browser, hardware or model-loader revisions; retain the matching app build for review.

Verification must compare original times and interpretation, arbitrary-time poses,
camera/settings and WAV alignment before/after reopening. A project reopening with
all events accounted for does not establish naturalness or skin clearance. Export
quality extensions and cross-version migration are separate work.
