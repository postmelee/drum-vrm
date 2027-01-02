# Checking ensemble timing against a mixed recording

An attack in a stereo mix can come from any player. A drum clock can appear
well supported while following the guitarist for part of a bar. Measure timing
in both directions. Check whether a played event has a nearby attack and
whether the clock leaves an unusually strong attack unexplained.

[Ewert, Müller and Grosche, 2009](https://www.audiolabs-erlangen.de/content/resources/MIR/SyncRWC60/2009_EwertMuellerGrosche_HighResAudioSync_ICASSP.pdf)
combine pitch and onset information for fine-grained audio alignment.
Here the runtime matcher uses attacks. Pitch-class agreement supplies
a separate check on large shifts in repeated passages.

## When to revise the clock

The [ensemble pass](../../src/band/alignment.ts) starts with the existing
[recording match](../../src/tempo-sync.ts). The audio plays at normal speed.
Only the mapping between score seconds and recording seconds can change.
Original note times, event identities and ordering stay fixed. An ambiguous
initial match still fails. Coarse offset maps lack the individual strike
groups needed for the two checks below.

- **Cymbals during a break.** Hold the two surrounding drum landmarks fixed.
  If the mapped cymbals depart substantially from the straight line between
  them, look for a short sequence of high-frequency attacks near the line.
  Require every hit to have a separate feasible match, at least 50% more
  combined brightness and at least two additional strong attacks at
  independent string picks. Doubled parts, ties, legato-only frames and
  picks at drum times cannot provide additional votes.
- **Delayed closing fill.** A held pause can exceed the normal drift limit.
  Consider a later snare only when at least two existing matches are weak,
  the release has clear mid and high energy, and no further pitched picks
  follow. Competing accents and continued loud activity veto the change.
  Dynamic programming assigns a distinct strong peak to every strike
  after the pause. The cost penalizes weak peaks and the squared logarithm
  of each interval ratio. A missing peak leaves the original fill intact.
  Remaining light cymbal hits need treble support. A short cluster of muted
  follow-up picks can supply extra anchors if the whole cluster fits.

The [onset detector](../../src/recording-sync.ts) uses 5 ms hops. The
ensemble pass compensates for one hop of rise delay. The 99th percentile
of each flux plane supplies the reference level for mid and treble evidence.
A sparse plane falls back to its maximum. All replacement
segments must pass the existing monotone tempo bounds. The tolerances and
strength thresholds are engineering choices. Quiet attacks, missing notes,
unusual dynamics and other players sharing a transient can make the
evidence inconclusive.

## Independent check

A separate measurement used 44.1 kHz stereo, 1,024-sample Hann windows
and a 110-sample hop. It measured positive changes in log magnitude over
three hops in six bands from 40 Hz to 16.4 kHz. Each channel and band was
scaled by its 95th percentile. The combined flux weighted the average
of left and right channels by 0.43, the mid channel by 0.36 and the side
channel by 0.21. Local maxima within 34 ms counted as candidate attacks at
a normalized level of 0.30 or higher.

The following measurements describe one full-length evaluation. The
baseline already included the ordinary supplemental string anchors.

| Measurement | Baseline | With both checks |
| --- | ---: | ---: |
| Distinct played times within 25 ms of a detected peak | 962 / 1,043 | 968 / 1,043 |
| Drum groups within 25 ms of a detected peak | 914 / 974 | 914 / 974 |
| Median absolute distance across all played times | 4.0 ms | 3.8 ms |
| 95th percentile absolute distance | 30.8 ms | 29.5 ms |
| Strong peaks at level 1.60 or above within 50 ms of a played time | 98 / 99 | 99 / 99 |
| Largest distance from those strong peaks to a played time | 371 ms | 27 ms |

The two measures diverged in the break. Drum groups already had nearby
peaks, but only 10 of 16 distinct drum and pick times were within 25 ms.
The revised clock covered all 16. At the ending, all ten peaks above 0.90
were within 25 ms, up from seven. A faint pedal release registered only
in the high band and fell below the broadband detection threshold.

The 12 drum anchors changed by more than 100 ms were also checked across
nine linear input gains from 0.05 to 2.0, applied to floating-point samples
without clipping. Their revised positions stayed in the same 5 ms bins.
The initial global matcher still showed some sensitivity to level elsewhere.

A separate pitch-class comparison used the side channel for guitars and
the mid channel for bass. Across the whole performance the chosen clock
scored higher than offsets of half, one, two, four or eight quarter notes
in either direction. Repeated passages can still favor another offset in
short windows. Neither nearest-peak distance nor pitch-class agreement can
identify a particular player or prove contact timing for every note.

Run `npm test -- tests/band-alignment.test.ts` for the
[authored regression cases](../../tests/band-alignment.test.ts).
They exercise accepted corrections, ambiguous or missing evidence,
unchanged score events and round trips through both time domains.
