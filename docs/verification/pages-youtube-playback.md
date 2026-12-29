# YouTube playback on GitHub Pages

## Deployed observations

The owner started playback in the in-app browser on the [live studio](https://postmelee.github.io/drum-vrm/?studio=1&lang=ko) running v0.5.0 at `151421fdafd29f2139f7a4ac4d498b6b3cb8842b`. Each tab used the owner's MIDI and a restored project with previously fitted sync anchors. These runs test playback with those settings. A new visitor entering only a link may have no anchors.

The observer read the studio position before and after reading the visible video clock. For each pair, compare the mean studio position with the expected output position from the project's video-to-MIDI map and pre-roll. Use millisecond-rounded anchors and keep reads taking at most 100 ms during active playback inside the score, excluding paused, insufficiently buffered and clamped samples. The table gives absolute position differences in milliseconds. Each run was sampled intermittently. The measurements do not capture every frame or speaker output.

| Recording | Video interval observed (s) | Valid samples | Median | p95 | Outcome |
| --- | ---: | ---: | ---: | ---: | --- |
| Enter Sandman | 10.086–330.961 | 1,754 | 17.4 | 32.5 | Video ended, studio paused early |
| Young Girl Seventeen Sexually Knowing | 10.817–226.941 | 1,562 | 18.6 | 33.0 | Studio and video finished |
| Omoide In My Head, initial segment | 9.295–238.809 | 1,079 | 17.0 | 30.4 | Paused |
| Omoide In My Head, final segment | 247.678–408.441 | 1,681 | 12.3 | 22.2 | Studio and video finished |

No observed embed refusal or sustained buffer starvation. The ranges reported by the media elements covered each video, but ranges can include earlier plays and cannot establish uninterrupted playback.

- Enter Sandman ended at studio time 332.437 s of 340.267 s. Fifteen hits at eight distinct times fell after the video endpoint. The first was about 13 ms past the join. Only 3.43 s of the remaining 7.83 s extended to the last hit.
- Young Girl passed the final hit and reached 210.400 s. A simultaneous hi-hat and snare left one crash without a hand assignment. This also reproduced with the local engine and matching profile. All 1,321 hit times were retained.
- Omoide In My Head paused at video times 238.809 and 241.291 s. The second attempt advanced 2.482 s. Both pauses showed ready state 4, with about 121 and 119 seconds buffered ahead. The deployed app pauses on loss of tab visibility, but did not retain the trigger. The tab was visible when inspected. Player focus alone cannot attribute either pause to a user, browser or studio action.
- On the final continuation there were 2,119 reads, no observed hidden tab, intermediate pause, insufficient ready state or backward movement. The largest interval between valid reads was 6.65 s. Samples straddled the final mapped strike at video time 396.750 s and studio time 393.043 s. The playhead reached its 394.467 s limit about 10.25 s before the video ended. No hit lay outside the video. All 3,097 hits had assignments.

For a separate estimate of musical alignment, see the [mixed-recording comparison](first-midi-playback.md#timing-check). The last project used the same 64 anchors as the earlier local MP3 check. Median distances to nearby mixed-audio peaks were 11.99, 16.84 and 15.07 ms respectively on the comparable onset sets in that report. These are distinct from live playhead differences. The two medians cannot be added to obtain an acoustic error.

## Local follow-up

The [preview contract](../../specs/architecture/audio-export-contract.md#studio-youtube-preview) covers bounded display prediction, pause feedback and transition to the remaining studio drums. This work was not deployed during the observations.

Simulated player events and an audio clock with the three project maps. The short video handed off once at 332.437 s, passed all 15 remaining hits and reached 340.267 s. Neither longer video started a local tail. This checks scheduling, not a gapless acoustic join. A separate 60 Hz simulation sampled eight instants per held frame with regular player reports. Midpoint prediction reduced mean frame-hold error from 8.39 to 4.19 ms, 8.41 to 4.20 ms and 8.30 to 4.15 ms respectively. Irregular rendering and device latency remain live-test items.

The 96 focused tests, typecheck and production build passed. Two full-suite runs each encountered a different five-second timeout. A run with four workers and a per-test timeout of 30 seconds passed all 781 tests in 89 files. The project timeout setting was unchanged.

## Opening alignment follow-up

The live playhead measurements started after the entrance. They checked the player against the saved map and could not establish that the map placed the first drum attack correctly. The owner reported a mismatch in the opening of Omoide In My Head.

Reanalyzed the owner's local MP3 in a browser tab with the matching MIDI plan. The previous 64-point result was reproducible. A strong broadband change at about 1.49 s preceded a sharper treble attack at about 1.64 s. The score starts with a snare. The smooth full-track path had put this strike at 2.685 s. Repeated attacks in the rolls allowed different beats to look very similar. The lag across the early breaks changed too quickly for that path to follow the first and last of them together.

The local matcher now checks both sides of isolated cymbal breaks when the waveform and score support the same structure. In this case five breaks supplied ten landmarks. The first mapped hit moved to 1.638 s. Two early cymbal returns moved earlier by about 1.17 s. The last differed from the old prediction by about 28 ms. These landmarks contribute to the fit, so they are not independent ground truth.

For a separate descriptive check, count distinct MIDI times and measure distance to the nearest normalized mixed peak above 0.15 within 150 ms. Cap missing observations at 150 ms. Each row reports the old and new results in milliseconds. A nearby peak may belong to another instrument or beat.

| MIDI interval | Times | Median | p90 | Within 40 ms |
| --- | ---: | ---: | ---: | ---: |
| First 5.2 s | 38 | 22.4 → 21.5 | 57.8 → 44.6 | 25 → 33 |
| First 35 s | 205 | 15.1 → 17.3 | 47.5 → 40.9 | 177 → 183 |
| After 35 s | 1,533 | 13.4 → 13.4 | 37.2 → 37.0 | 1,416 → 1,413 |

The opening median increased even as the worst mismatches became less frequent. Across the body starting at the first retained anchor near MIDI 35.96 s, four near-linear anchors were removed to stay within 64 points. The maximum change there was 15 ms. The last hit remained at 396.750 s. Feature-only checks for Enter Sandman and Young Girl reproduced their saved curves. Those checks lacked waveform energy and do not exercise the new branch.

A separate private project matched the browser result exactly. All 3,097 hits round-tripped through the map and the original plan stayed intact. The deployed studio restored the project, displayed 64 points and connected to the intended player at zero. This verifies compatibility. A fresh live listening check of the opening is still needed. The new analysis code remains local. All 782 tests passed with four workers and a 30-second test timeout. Type checking and the web build passed.

## Corrected playback recheck

The owner played the corrected project from the beginning in the deployed GitHub Pages studio. The first observed studio reading was 26.119 s. The first paired observation was at video time 35.474 s. Applying the same interpolation and 100 ms read filter as above gave these absolute playhead differences.

| Video interval (s) | Accepted pairs | Median (ms) | p95 (ms) |
| --- | ---: | ---: | ---: |
| 35.474 until the playhead reached its limit | 5,214 | 13.9 | 24.2 |
| 235–245, covering both previous pauses | 116 | 18.0 | 24.3 |
| 360–397 | 469 | 19.0 | 24.8 |

Across 5,796 observations through video end at 408.441 s, the only paused sample also showed ended. All observed media ready states were 4. No observed tab hiding or clock reversal. In the earlier pause window the minimum forward buffer was about 119 s. The last mapped hit at 396.750 s was crossed and both clocks reached their limits. The elapsed time between the first and last read starts exceeded video progress by about 22 ms. Read latency alone can account for a difference of this size.

Do not infer an uninterrupted render or a fixed presentation delay. Observations were intermittent, with a largest sample gap of 10.844 s. One 3.099 s read straddled 3.051 s of studio progress near video 325.85 s. The median read duration rose from 31 ms before 120 s to 65 ms after 240 s. Applying a fixed timing offset based on that difference would risk overcorrecting.

For independent coverage of the opening, the same studio tab played the owner's matching MP3 from zero to studio time 40.164 s using the same 64 points. The playhead crossed the first hit at output 0.5 s between two reads at 0.486 and 0.503 s. Of 2,122 reads, 2,004 were moving past the initial clamp and took at most 80 ms. Subtract each inverse-mapped recording position from its read midpoint and center on the median start estimate. The absolute residual median was 2.6 ms and p95 was 16.1 ms. A read took up to 451 ms. This checks local progression, not live YouTube startup or speaker alignment. The MP3 was released and the video reconnected at zero.

### Opening phrase check

The owner played the corrected 64-point project with the real YouTube embed on a local copy of the v0.5.0 Pages artifact. The continuous played range was 0–89.335 s. There were 337 playing reports, 10,722 visible frame callbacks and no rebuffer before the tab became hidden. A pause followed the visibility change by 4.6 ms. The first strike crossed the playhead between estimated video times 1.639 and 1.656 s. Linear interpolation gave 1.643 s for the 1.638 s target. The first 45 s had a 2.9 ms median absolute playhead residual and 5.0 ms p95 on 5,263 moving samples. The playhead followed the old mapping closely.

For the musical check, decode the owner's corresponding local recording in a separate offline browser tab. Use the same normalized mixed peaks above 0.15 and a 150 ms cap as in the earlier opening comparison. Keep the original 227 distinct strike times mapped into the first 45 video seconds. For each frame pair, convert the old studio positions to the old map's video coordinates, then interpolate the observed video clock at the crossing of each new target. This replays the logged timing conditions, including display lag. It is an estimate for the new map. A second live play and speaker-to-stick timing were not measured.

| Original video range (s) | Distinct times | Median distance (ms) | p95 (ms) | Over 40 ms |
| --- | ---: | ---: | ---: | ---: |
| 0–5 | 30 | 21.6 → 21.0 | 47.1 → 36.2 | 3 → 0 |
| 5–15 | 49 | 19.4 → 15.0 | 55.3 → 49.0 | 6 → 3 |
| 15–35 | 119 | 15.2 → 13.6 | 43.8 → 44.3 | 9 → 7 |
| 35–45 | 29 | 22.5 → 14.8 | 60.2 → 62.0 | 5 → 4 |
| 0–45 | 227 | 17.2 → 14.9 | 48.8 → 43.4 | 23 → 14 |

The original fit interpolated at constant speed through each phrase between breaks. Five consecutive events near 41 s were 23–48 ms behind nearby peaks. Other events were ambiguous. Two neighbouring times around 11 s had the same nearest peak and opposite residuals. Close peaks in a roll can change identity. The new fit added four interior points and reused four slots by simplifying supported body spans. Eleven of the original 23 moved within 40 ms and two others crossed outward near 9.75 and 39.79 s. A value rounded to 40.0 ms can be inside the limit. Individual observations may worsen even when a whole span improves.

Using mapped times alone, the same opening fell from 26 to 14 above 40 ms. Across 1,738 distinct score times the count fell from 142 to 127, the median from 13.7 to 13.3 ms and p95 from 45.1 to 44.6 ms. These in-sample mixed-peak distances are sensitive to weak drums, other instruments and compression. The reopened private project retained all 3,097 original hits, the 1.638 s first target and the 396.750 s last target. All hit times survived forward and inverse mapping.

Five other recordings had retained band features and millisecond energy. Comparing the first 45 s from the first score hit, Buddy Holly changed from six to five distances over 40 ms among 182 distinct times. All the Small Things, American Idiot, Blitzkrieg Bop and Last Nite kept identical curves. Nine feature-only inputs, including Enter Sandman and Young Girl Seventeen Sexually Knowing, also kept identical curves as expected because they skip waveform refinement. No media was fetched or published.

### Live run with the refined project

The owner played the 64-point phrase project in a local copy of the v0.5.0 Pages build matching the project's engine. The official embedded player reported one played range from 0 to 408.441 s and ended. The passive observer saw 1,540 playing clock reports and 49,017 visible animation callbacks. After startup there were no buffering, pause, hidden-tab, seek or error events. No report interval failed the interpolation checks. The maximum frame sampling gap was 19.8 ms. The studio position stepped back once by 14 ms at video 3.043 s and repeated a position once for 5.6 ms at 139.568 s. Neither crossed a strike. Playback state remained active. These observations cannot rule out a short acoustic dropout.

Use the previous run's same 227 distinct opening times and the same local MP3 analysis described above. For each run, interpolate the player time between reports at each studio frame, then interpolate each strike crossing between adjacent frames. Compare those crossings to the nearest mixed peaks. The new column below uses the actual second run, superseding the estimate for this comparison only.

| Opening video range (s) | Times | Median distance (ms) | p95 (ms) | Over 40 ms |
| --- | ---: | ---: | ---: | ---: |
| 0–5 | 30 | 21.57 → 20.91 | 47.12 → 36.45 | 3 → 0 |
| 5–15 | 49 | 19.45 → 15.20 | 55.29 → 48.12 | 6 → 3 |
| 15–35 | 119 | 15.21 → 14.20 | 43.81 → 44.55 | 9 → 8 |
| 35–45 | 29 | 22.51 → 16.88 | 60.16 → 62.70 | 5 → 4 |
| 0–45 | 227 | 17.15 → 15.62 | 48.79 → 44.05 | 23 → 15 |

Eleven old misses moved inside and three crossed outward. Near 9.75 s the distance increased from 39.99 to 55.65 ms. Near 39.79 s it rose from 28.09 to 42.73 ms. The additional crossing relative to the projection was near 22.68 s. The target stayed at 22.677322 s. The observed crossing moved about 4.85 ms earlier, changing the distance from 37.20 to 42.05 ms. Removing the eleven landmarks used for opening alignment left the same 23 to 15 improvement among 216 other times.

| Video range (s) | Distinct times | Median mixed distance (ms) | p95 (ms) | Over 40 ms |
| --- | ---: | ---: | ---: | ---: |
| 0–45 | 227 | 15.62 | 44.05 | 15 |
| 45–120 | 305 | 12.98 | 54.30 | 32 |
| 120–240 | 504 | 12.34 | 41.21 | 29 |
| 240–360 | 497 | 13.07 | 41.16 | 31 |
| 360–last hit | 205 | 13.51 | 63.87 | 20 |
| Full performance | 1,738 | 13.26 | 45.19 | 127 |

The largest mixed distances were near 48.87, 387.00 and 392.11 s, all over 100 ms with the 150 ms cap. The measured player-to-target differences there were only 4.26, 2.79 and 2.56 ms. These are candidates for a musical check. A nearby mixed peak does not identify a drum. No player audio was captured. The local MP3 and player may differ in padding. The earlier live run stopped at 89.335 s, so a paired comparison of the entire song is unavailable.

Through the final target, 47,473 active frame comparisons gave median absolute playhead residual 2.81 ms and p95 4.61 ms. The first and last strike crossings were about 1.646 and 396.753 s against targets 1.638 and 396.750 s. No sustained divergence appeared. All 3,097 score hits were covered at 1,738 distinct times. The playhead reached its 394.466 s limit near video time 398.196 s. Only post-performance video remained for the last 10.245 s. This run did not exercise the candidate closing-rest extension.

### Residual timing check before replay

The earlier full run had three distances above 100 ms. Around 48.866 s the closest mixed peak was 119 ms later. Around 387.001 s no peak cleared the threshold within ±150 ms. Around 392.115 s the peak 105 ms later was closer to the following snare. At all three times both adjacent hits were within 13 ms of peaks. The strongest low, mid or high rise within ±25 ms was at most about 3% of the corresponding local maximum within ±400 ms. These observations cannot establish a 100 ms timing slip. Six of the 15 opening misses were closer to an adjacent strike when assigning the mixed peak. Opposite signs and isolated weak responses argue against one offset.

The candidate uses only independent, stable peak assignments for local votes. It can change the slope around a rest while keeping the two observed attacks fixed. In the browser, a fresh analysis of the owner's local recording reproduced the saved 64 points exactly. The ten measured attacks bracketing the five breaks retained their times. The largest change across both sets of knots was 16 ms. The project round trip preserved the plan and inverted all 3,097 hit times within 1e-8 s.

| Same comparison set | Distinct times | Previous over 40 ms | Revised over 40 ms | Previous → revised p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Target times, first 45 s | 227 | 14 | 13 | 42.32 → 41.83 |
| Target times, full track | 1,738 | 127 | 118 | 44.58 → 43.59 |
| Prior frame trace, first 45 s | 227 | 15 | 11 | 44.05 → 39.34 |
| Prior frame trace, full track | 1,738 | 127 | 110 | 45.19 → 42.62 |

The last two revised rows are projections. Map each revised target back through the previous inverse curve and interpolate its crossing in the earlier frame trace. Keep the same local mixed peaks, 0.15 threshold and 150 ms cap, including the three unresolved distances. Four opening misses crossed inward and none outward in the projection. Across the track, 22 crossed inward and five outward. The peak near 22.68 s changed identity. An improvement in this metric does not prove a more accurate isolated drum attack. A new live run is still needed.

In separate archived feature checks with decoded energy, full-track target distances above 40 ms fell from 39 to 34 for American Idiot and from 15 to 12 for Buddy Holly. The other three maps were identical. Nine inputs without decoded energy also retained identical maps. These checks did not involve new playback.

### Live replay after residual timing refinement

The owner played the revised 64-point project with the official YouTube player in the same local v0.5.0 playback build. It reached the end at 408.441 s. The only pause followed a tab switch by 6 ms, at video time 175.830 s. The player returned to playing 14.022 s later, at 176.046 s, including 260 ms of buffering during resume. No additional buffering, pauses, seeks or player errors appeared after startup. The five seconds immediately after resume had a median absolute playhead residual of 2.93 ms and a maximum of 8.87 ms.

Interpolate only inside continuous visible playback, using active player reports on both sides of each frame. Two distinct targets, at 175.710 and 175.903 s, lacked this coverage. The former has surrounding frames but lacks a later active clock report before the pause. The latter lies in the gap around resume. Exclude both from both runs. This leaves 3,094 of 3,097 hits at 1,736 of 1,738 distinct times. Neither excluded time previously exceeded 40 ms. Keep the first forward crossing if the displayed position passes a time twice. Apply the preceding mixed-peak test to the same local MP3, with groups fixed by the earlier video times. The median column retains the earlier upper-middle convention.

| Video range (s) | Paired times | Median distance (ms) | p95 (ms) | Over 40 ms | Over 60 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0–45 | 227 | 15.62 → 14.30 | 44.05 → 40.96 | 15 → 13 | 5 → 6 |
| 45–120 | 305 | 12.98 → 12.84 | 54.30 → 52.01 | 32 → 31 | 15 → 12 |
| 120–240 | 502 | 12.44 → 11.65 | 41.21 → 38.60 | 29 → 22 | 1 → 1 |
| 240–360 | 497 | 13.07 → 12.77 | 41.16 → 40.39 | 31 → 28 | 3 → 3 |
| 360–last hit | 205 | 13.51 → 12.57 | 63.87 → 62.97 | 20 → 22 | 12 → 12 |
| Paired total | 1,736 | 13.29 → 12.44 | 45.19 → 42.72 | 127 → 116 | 36 → 34 |

Nineteen moved inside 40 ms and eight moved outside. The two opening gains were near 23.27 and 39.77 s. Two other projected gains missed the cutoff at 40.82 and 40.96 ms. The same three weak or shared peaks remained above 100 ms near 48.87, 387.00 and 392.12 s. The studio crossings there were only 5.84, 2.85 and 2.89 ms past their targets. The mixed-peak metric cannot establish exact drum onset or rule out differences in padding between the local file and the video.

The new run had 1,539 active player reports and 48,956 visible frame callbacks. Through the last target, 47,413 active frame comparisons gave 3.04 ms median absolute playhead residual and 4.79 ms p95, slightly above the earlier 2.81 and 4.61 ms. The maximum was 33.17 ms. Median signed residuals in the first and last 15 s of strikes were −3.18 and −3.13 ms. First and last crossings were 1.642 and 396.756 s. The largest frame gap through the performance was 33.7 ms. A 114.1 ms gap near 407.06 s was after both the last strike and the studio limit at 398.20 s.

Four frame updates moved back 14–18 ms, each immediately after a player clock update. At 192.25 s one of these crossed a strike time again. The two forward crossings were about 33 ms apart. Both fall inside 40 ms of a peak. This is a display position observation. The log contains no speaker output or rendered contact evidence to establish a duplicate audible hit or a brief dropout.

### Playback clock and late phrase revision

Four playing reports arrived 22–26 ms behind the extrapolation from their predecessors. Replacing the display position immediately caused backwards steps of 14–18 ms at 171.93, 190.13, 192.25 and 289.21 s. At 192.25 s this crossed the same strike twice. The revised preview limits the speed of display corrections during uninterrupted playback. Scrubbing, player state and transport retain their own clocks.

The two new late distances above 40 ms near 379.08 and 381.85 s came from targets shifted later by 6.14 and 4.16 ms. Each target still passed at 39.92 and 38.63 ms, but actual crossings were another 3.18 and 4.73 ms later. A nominal improvement masked the sensitivity to display timing. The revised search tests both adjacent 5 ms bins and allows more room to relocate an interior anchor in a long span. The additional time displacement is still bounded by 16 ms. The source MIDI produced the same 3,097 instruments and hit times when planned again with the current engine. The earlier project used the released engine. The new project retained 64 anchors, with four replacements.

Replayed 48,956 recorded frame observations and the original player events. Reconstructed the prior sampling instants from the recorded studio position, its inverse mapping and the last clock report, keeping the actual observer timestamps for comparisons. The unsmoothed baseline reproduced all 1,736 paired crossings. The new run uses reconstructed frame intervals because the observer did not log the browser's frame timestamps.

| Metric | Earlier live trace | Candidate replay |
| --- | ---: | ---: |
| Backwards steps | 4 | 0 |
| Repeated forward crossings | 1 | 0 |
| Median absolute playhead residual (ms) | 3.04 | 1.14 |
| p95 absolute playhead residual (ms) | 4.79 | 3.22 |
| Maximum absolute playhead residual (ms) | 33.17 | 27.40 |
| Frames over 20 ms | 37 | 42 |
| Mixed distances over 40 ms in the first 45 s | 13 | 15 |
| Mixed distances over 40 ms from 360 s to the final strike | 22 | 20 |
| Mixed distances over 40 ms across paired times | 116 | 117 |

The two late distances were projected at 38.07 and 38.06 ms. Late p95 fell from 62.97 to 57.41 ms but the upper median rose from 12.57 to 13.89 ms. Five late times moved inward and three moved outward. The three distances over 100 ms remained. The total went from 118 to 114 above 40 ms when comparing the two maps alone, without display timing. This is a local simulation with the same mixed reference and two missing crossings. A new live run must verify the display and the mixed distances independently.

### Live check of the revised clock and late anchors

The owner played Omoide In My Head from zero to the end in the local candidate with the official YouTube player. One click preceded 521 ms of initial buffering. From the first playing state to the ended state at 408.441 s the observer recorded 1,540 playing reports and 48,964 visible frames. There was no further buffering, pause, hidden tab, seek or player error. The studio first reached its displayed endpoint about 28 ms before the ended event. No speaker output was captured.

All 1,738 distinct times covering 3,097 hits had one forward crossing each. Backwards steps fell from four to zero and repeated crossings from one to zero. The strike near 192.25 s crossed once at 192.2467 s, 1.67 ms before its new target. Its distance to a mixed peak decreased from 37.82 to 18.32 ms. The first and last strikes crossed at 1.63885 s and 396.75140 s.

Across 47,428 active comparisons through the last target, median absolute playhead residual fell from 3.04 to 1.17 ms and p95 from 4.79 to 3.86 ms. The maximum rose from 33.17 to 56.25 ms. All 28 frames over 20 ms (previously 37) occurred from 137.03 to 137.49 s. A 320 ms report interval covered 275.53 ms of video, followed by 220.7 ms covering 256.34 ms. Display position advanced up to 64 ms in one update. The largest interval between observer readings was 39.6 ms, up from 33.7 ms through the last strike. The new browser frame timestamps had a maximum interval of 41.8 ms. A brief visible hitch was possible. The closest measured strike at 137.296 s was 23.12 ms ahead of its mapped target and 14.07 ms from a mixed peak. The first and last 15 s had signed median residuals of +0.33 and +0.26 ms, respectively.

Recomputed both live traces with the same bracketed interpolation. All former first crossings matched the saved set within 0.0001 ms. Kept the earlier grouping, upper median and browser-decoded local MP3 peak test. The two previously unpaired times were 15.43 and 7.09 ms from peaks in this run. Including them gives 119 over 40 ms among all 1,738 times. These distances use peaks in the full mix and cannot identify the isolated drum sound or establish the absence of short audio dropouts.

| Video range (s) | Paired times | Median distance (ms) | p95 (ms) | Over 40 ms | Over 60 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0–45 | 227 | 14.30 → 14.66 | 40.96 → 40.92 | 13 → 15 | 6 → 6 |
| 45–120 | 305 | 12.84 → 12.92 | 52.01 → 52.15 | 31 → 32 | 12 → 14 |
| 120–240 | 502 | 11.65 → 11.58 | 38.60 → 40.98 | 22 → 26 | 1 → 2 |
| 240–360 | 497 | 12.77 → 12.58 | 40.39 → 40.54 | 28 → 27 | 3 → 4 |
| 360–last hit | 205 | 12.57 → 13.96 | 62.97 → 57.74 | 22 → 19 | 12 → 10 |
| Paired total | 1,736 | 12.44 → 12.50 | 42.72 → 43.52 | 116 → 119 | 34 → 36 |

Five late distances moved inside 40 ms and two moved outside. The two near 379.08 and 381.85 s fell from 43.10 and 43.36 ms to 38.67 and 36.43 ms. Across paired times 18 moved inside and 21 outside. Three remained above 100 ms near 48.86, 387.00 and 392.11 s. The count above 40 ms for targets alone fell from 118 to 114. For the measured crossings it increased by three. This run confirms the improvement in display continuity, with mixed results for attack alignment.

### Local ending change

The deployed score reached its limit at about video 398.2 s, with another 10.25 s to play. In local event simulations using all three actual project maps, the corrected Omoide closing rest began at video 397.003 s and ended at 408.441 s. Young Girl extended only its empty rest to 226.941 s. For each, 1,000 inverse seek checks passed. No strike moved in any plan. Enter Sandman retained its 15-hit synthetic handoff. The live site has not received this change.
