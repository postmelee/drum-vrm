# Local review of recommended performance corrections

Scope covers the local work on top of `64719f2`. The run used Chrome on macOS with the preferred private shared rig. Follow the [recommendation contract](../../specs/architecture/project-format.md#recommended-corrections) and [WAV timing contract](../../specs/architecture/audio-export-contract.md#local-wav-replacement). There is no change to the saved schema. Recordings, animation data, screenshots and projects stayed local.

## Measuring the recommendation

Run **Sync & analyze WAV**, capture the current timing and edits, press **Apply recommendations** once and capture the same data again. Compare the same reference lists and check that the original hit array is unchanged. Count simultaneous voices at one instant once. Pair each motion time to at most one reference within 50 ms and each reference to at most one motion. F1 is twice the pair count divided by the sum of motion and reference counts. The soft list includes quiet and paired attacks. The last column counts instants without a match on either list.

| Local material | Fixed F1 | Soft + pairs F1 | Unmatched on both |
| --- | ---: | ---: | ---: |
| Omoide in My Head, isolated drum WAV | 79.25% → 87.80% | 77.44% → 85.85% | 182 → 172 |
| Transparent Girl, isolated drums decoded to WAV | 85.23% → 85.33% | 87.50% → 87.61% | 168 → 167 |
| Same Transparent Girl MIDI, alternate WAV | 83.95% → 84.05% | 86.54% → 86.65% | 166 → 165 |
| Independent mono timing fixture | 100% → 100% | 100% → 100% | 0 → 0 |

The Omoide score has 3,097 notes at 1,738 instants. Against the 2,002 fixed peaks, matches rose from 1,482 to 1,492 after fine sync, then to 1,759 with the additions. Against 2,123 soft peaks, the respective counts were 1,495, 1,505 and 1,772. All four inputs retained every previous pair on both lists. No prior match transferred to another peak.

The action adjusted 10 interior timing points, set 2,536 dynamics values and added 218 regular and 49 ending gestures. The 267 additions comprise 201 kicks, 57 snares, four mid toms and five low toms. No automatic omission, remap or flam/double choice was used. An experiment accepting every possible decision measures a different policy.

Audio peaks are proxies. The same recording supplies suggestions and evaluation evidence. These figures do not measure independent instrument labels or identify hands. High tom timing support stayed at 29 of 41 instants on the fixed reference and 26 of 41 on the soft one. The late run from 363.95 to 393.71 seconds had 38 unmatched instants on both lists before and after. The review deliberately leaves ambiguous activity for manual comparison.

## Cross-song controls

In a separate controlled test, the existing local synthesizer rendered each supplied MIDI in memory. Use the intact score, then change the recording clock by a fixed lead, slight drift and two smooth tempo fluctuations. Repeat the latter case with every second isolated kick removed from the analysis score. An eligible kick needs over 67 ms to both neighbours. Use the same worker and recommendation logic on the incomplete score. For credit require the correct target and a known missing time within 50 ms.

| Score | Unique times per pass | Recovered kicks | Unrequested additions on intact or retimed input |
| --- | ---: | ---: | ---: |
| Song 2 | 438 | 44 / 44 | 0 |
| Seven Nation Army | 420 | No eligible gaps | 0 |
| Come As You Are | 844 | 64 / 65 | 0 |
| Creep | 830 | 37 / 37 | 0 |

All 2,532 source times were within 50 ms of the known clock in each pass. There were 145 correct additions for 146 removed kicks and no extra additions. None of the 12 ordered wrong-song pairings qualified for recommendations. This is a controlled timing and kick test. Generalization to every genre or complex mix is unproven.

A separate diagnostic withheld each fifth onset in turn and used previously cached multiband features. Across five folds the ordinary alignment placed 432/438, 419/420, 820/844 and 686/830 withheld times near a peak of at least 0.17. Forcing finer refinement without PCM lowered these counts to 419, 381, 812 and 587. The feature-only worker continues to use ordinary alignment. Refined timing and the constant-offset fallback use local samples.

## Interaction, motion and media

- Compare Korean, Japanese and English at widths of 390, 810 and 1,440 CSS pixels. Exercise the main action, passage arrows, keyboard stop, close and focus return. Check cancellation, reanalysis, release, WAV removal, explicit snare dynamics and a manual double. Verify the linked sync and combined analysis produce identical clocks on both recordings. Turning sync off must clear the linked recommendation.
- Save and restore in the same session with the same assets. Compare the clock, edits, regular and ending moves, dynamics, and each display hit's ID, time, instrument, limb and velocity. Repeat after reanalysis. A project restored after applying the batch has no redundant apply action.
- Evaluate all 267 additions on the actual shared rig. An isolated cross-body mid tom was 3.635 mm out of reach. Selecting the nearer hand using kit geometry brought the maximum marker-to-planned-surface distance below 0.001 mm. At the 3,097 original contacts the largest before/after marker displacement was below 0.001 mm. Revisit 340 sampled times in shuffled order. Maximum marker difference was zero. These measurements cannot establish skin clearance or natural posture.
- Export the two complete performances at normal speed, 1280 × 720, 30 fps, VP9 and stereo Opus at 48 kHz. Decode the files and count 12,268 and 5,872 frames. Inspect sampled frames from the opening, fast passages and ending. Cross-correlate decoded audio to the original at 16 kHz in 13 and seven five-second windows respectively. After the 0.5 s preparation interval, the measured residual lag was zero samples in all windows. Minimum normalized correlations were 0.99391 and 0.99036. This tests placement after encoding, without a claim of bit-identical audio.
