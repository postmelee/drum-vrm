# First MIDI playback in the Pages candidate

Local verification on 2026-12-26, work in progress on top of 151421fd.
The published site was unchanged. Keep the input MIDI, browser profiles and
traces private. No song data is needed by the optimization.

## Measurement

- Chrome 159.0.8154.113 on macOS, headless, 1120 × 720, native studio setup.
  The planner had 12 logical processors and a 16 GB browser memory hint.
  Used the local production preview, with external requests blocked.
- Dispatched a real file drop to the general studio MIDI target using Chrome's
  input protocol. The private long score selects the Songsterr Downloader
  mapping, 3,097 strikes and a 394.467 s output timeline. No video or backing
  track was connected. The file and its output stayed local.
- Ready runs from the drag sequence until Play is enabled and the seek range
  exists. First progress runs from AudioBufferSourceNode.start until an
  animation frame observes a positive position. It measures visible clock
  motion, not time to first drum sound.
- Monitored the synthesized signal at the source with an AnalyserNode and the
  context clock at 100 ms intervals. The Chrome output was muted. A missing
  device sample or a glitch shorter than this interval cannot be ruled out.

## First preparation

Tested both engines in reverse-paired order in one browser with a new studio document for every drop.
Held the current UI and transport constant. The probe records worker boundaries
and substitutes only the WASM binary. Both variants use five slices per grip.
The earlier binary starts with 5265d7377f8a414b and the revised binary starts
with d51fa8cd8b02e869 (SHA-256). All four serialized prepared plans had the
same SHA-256 digest as the baseline.

| Engine | Plan request to worker reply (s) | Reply to source start (s) | Ready (s) |
| --- | ---: | ---: | ---: |
| Revised | 39.033 | 4.668 | 43.76 |
| Earlier | 38.966 | 4.707 | 43.71 |
| Earlier | 34.934 | 4.858 | 39.83 |
| Revised | 33.364 | 4.114 | 37.52 |

Mean ready time fell from 41.77 s to 40.64 s (1.13 s, 2.7%). The spread is
larger than the difference. The host was shared and load varied over the run.
This sample does not establish a stable speedup. Reopening the same bytes in
the same tab is a different path and is excluded.

In the last revised trial the open-grip owner spent about 6.7 s up to torso
planning, 7.5 s on the torso and route workers, 10.9 s on the hand graph
and curve workers, and 7.0 s on final checks and motion finishing. The two
grips run concurrently. Do not add their times. Remaining work includes the
global hand graph and curve fitting, a complete 480 Hz check in the grip
owner, and reconciliation of the second grip. The graph cannot be cut into
independent musical bars without changing the boundary conditions.

The owner now reuses exact swivel and approach witnesses. Each response
stores repeated angles once and checks all indices. After a full merged
curve check the owner can supply a one-use fingerprint to the rendering
thread. The renderer still validates the response, the physical interval
boundaries, control keys, endpoint poses and hit neighborhoods. See the
[engine contract](../../specs/architecture/engine-contract.md).

## Playback clock

The old source started when the newly opened context had only advanced 5.33 ms.
A timestamp of zero persisted as the device opened. The first valid output
samples lagged the render clock by about 176 ms with 168 ms reported latency.
The existing 20 ms scheduling allowance and frame sampling added to this wait.
The first visible change took 247.5 ms despite regular frames at 16.7 ms.

Opening the device alongside synthesis and checking actual silent samples
allows the hardware queue to cover part of the half-second pre-roll.
At 168 ms reported latency the revised transport first moved in 8.3 ms with
the earlier engine. A full run under concurrent load on an intermediate build
had first progress at 12 ms, one start and one end, no sampled clock stalls,
and an 83.4 ms maximum seek update gap. Keep this separate from the final run.
See the [audio contract](../../specs/architecture/audio-export-contract.md).

## Production preview, end to end

The earlier 37.59 s and 248.1 ms measurements were from a different run.
The following runs used the same final preview without swapping engines or
instrumenting worker bundles. The second run started while the first was
already playing. These two trials are for end-to-end behavior, not a controlled
speed comparison. The browser instrumentation watched the output clock,
source events, synthesized signal and timeline. It did not change playback speed.

| Run | Ready (s) | First progress (ms) | Device estimate (ms) | p99 frame (ms) | Longest seek gap (ms) | End reached after (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 38.33 | 10.2 | 24 | 16.8 | 1666.6 | 396.145 |
| 2 | 62.30 | 9.1 | 16 | 16.8 | 83.3 | 394.470 |

Both trials reached 394.466 s with one source start, one end, zero
reverse seek steps, zero plan diagnostics and no page errors. The prepared
bytes matched the old engine in both cases. In the first run, MIDI inspection
returned at 24.5 ms. Planning occupied 33.62 s and the source started
4.65 s after the plan reply, including concurrent synthesis and validation.

In run 1 a single long gap contained 15 successive 100 ms observations
without audio clock progress. Animation frames continued and no context
state interruption was signaled. macOS audio service stop/start events
occurred in the same window. The reported output latency also differed
between the initial play and reopen (24 vs 16 ms). This is consistent with
an audio device transition but does not establish its cause. The output
timeline followed the stalled clock. Its largest forward step was 56 ms.

Run 2 recorded 0 stalled clock observations, 0 context interruptions and
0 position gaps longer than 100 ms. Its longest frame was 83.3 ms.
A separate 100-hit authored MIDI dropped on the guide target reached ready
in 2.98 s and first progress in 7.8 ms. This short check covered startup only.

## Checks and follow-up

The release Rust library suite passed 523 tests. The web suite passed
714 tests across 85 files. The release WASM, TypeScript and web builds
passed. No release or upload was performed.

Separate cold preparation from exact reimport in future benchmarks. Keep
the device and concurrent load stable and repeat enough times to estimate
variance. Profile the whole-song graph and final curve pass before making
another change to startup. No continuous playback guarantee is implied for
output device switches or a suspended audio context.

## Follow-up experiment with foreground playback and background refinement

The following local candidate on the same base adds a first-pass player.
The earlier measurements above still describe the prior candidate. The new
player changes when work happens and which poses appear before refinement.
It does not make the global optimizer finish in three seconds.

The input, browser, viewport and native studio setup were unchanged. The test
used a new profile, no earlier plan and ordinary MIDI drag and drop. Wall
times are individual observations under variable load. The clocks for drop
dispatch and the Play-button assertion differ slightly from the page event
clock. Use the same column when comparing observations.

| New run | Ready from dispatch (s) | Source from drop (s) | First progress from source (ms) | Device estimate (ms) |
| --- | ---: | ---: | ---: | ---: |
| Pause probe | 2.86 | 2.949 | 64.1 | Initially 0, then 16 |
| Whole song | 2.85 | 2.844 | 8.2 | 16 |

The planning worker was still computing at source start. In the full run,
MIDI inspection returned at 83.5 ms, synthesis was requested at 465.9 ms,
and PCM returned at 2.789 s. The first refined pose block arrived at
37.15 s from drop and the last at 37.54 s. The test observed 96,410 samples
in 101 blocks. It counted views taken from the transferred arrays after
the join search to distinguish a real handoff from a completed worker.
The first such frame followed a displayed position of 35.976 s.

The opening player assigned all 3,097 strikes on this setup. Independently
evaluated the 211 hand contacts before the measured handoff using the
same profile and kit reported by the studio. All stick tips landed within
1 mm of their numeric targets. This measures the evaluator at the event,
not the desktop refresh phase, skin collision, posture or audio latency.
The kit matters. A separate trial using only the development layout
constant without the studio's loaded hardware reported 13 unassigned
strikes. It was not the browser setup.

A second browser replaced the long MIDI during background planning with a
112 s authored exercise of 728 hits. The old worker never installed.
Ordinary file selection stayed paused at zero. Manual playback used the
new result by roughly 15 s. Pausing at 16.63 s made project save and
export available after installation. No page errors were observed.
This was a replacement and handoff test, not another whole-song run.

The initial pause probe exposed a roughly 4.1 s synchronous editing
installation. The revised client waits for a stable stop and displays
the finalization state before doing that work. The opening player and
display blocks stay separate from the validated editor cache. The
full stereo buffer and approximately 30 MB of display blocks for this
input are a memory tradeoff. No low-memory mobile run was performed.

### Playback and regression results

Chrome reached the 394.466 s seek endpoint at 394.475 s from source start
and showed the completion state. It recorded one source start and one end,
zero audio underruns, zero stalled 100 ms audio-clock observations, zero
context interruptions, zero backwards seek steps and no page errors.
The analyser saw a non-silent signal in 3,794 of 3,944 samples. Output was
muted at the browser level. This is a local synthesized-drum test.

The monitor counted 23,670 animation frames. The 99th percentile and maximum
frame intervals were both 16.8 ms. The largest seek-progress gap was 16.8 ms.
The first pass used 21,511 refined display samples through 394.462 s.
The final prepared transfer matched the prior SHA-256 digest for all
3,097 hits. Reopening the file reached audio in 3.03 s without another
full planning request. These values describe this run on this device.

The release WASM and web builds, 523 Rust tests, 720 web tests in 86 files,
TypeScript, Rust formatting and the documentation checks passed locally.
Nothing was published.

### Refining the handoff

The first full run exposed a discontinuity even though audio and frame
timing were stable. A separate serial WASM replay matched the worker
digest and all limb assignments. Reconstructing the first join at about
35.493 s of song time (the last observed playhead minus pre-roll plus
one 60 Hz frame) showed that the tips were still but wrist rotations
differed. Maximum displacement across the two hands in the same frame
changed as follows.

| Measurement (mm per frame) | Immediate switch | 450 ms joint solve |
| --- | ---: | ---: |
| Wrist | 130.79 | 8.57 |
| Elbow | 64.76 | 3.55 |
| Stick tip | 0 | 0 |

Across 29 frames around that reference point the largest new wrist
displacement was 8.73 mm. This reference interval contained no impacts.
The client separately checks assigned hand impacts in each proposed
interval and rejects a candidate exceeding 1 mm at any such impact.
The WebAssembly integration test checks the arm and tool lengths and
absolute-time repeatability at intermediate transition weights.

A new cold run with the joint solve overlapped other verification builds.
The test observed Play enabled at 4.12 s from dispatch, source start at
3.828 s from drop and first visible progress at 7.9 ms from source start.
The worker delivered 101 blocks between 59.49 and 60.07 s from drop.
Playback used the new samples from a displayed position of 57.557 s.
The join time depends on worker completion. This second join includes
ordinary movement. Its observed peak wrist displacement over 31 frames
was 61.59 mm. Do not compare two different musical intervals as a
controlled measure of the fix.

The landing file picker was then wired to the same start mode while
preserving manual Play. An independent production preview check saw
the MIDI paused at zero and manual playback advance beyond 1 s.
The device clock in that separate cold context took about 0.57 s to
show progress after starting. Only autoplay primes the device during
synthesis. This change to the manual entry point did not affect the
ongoing studio drop test.

The second complete run reached the last displayed position at 394.478 s
from audio start. There was one start and one end. The analyser observed
3,797 active reads in 3,944 samples. No underrun, context interruption,
sampled clock stall, backwards step, progress gap over 100 ms or page
error was observed. Of 23,667 frames, the 99th percentile interval was
16.8 ms. One interval reached 66.7 ms at 196.289 s, well after the
transition. The test observed 20,213 reads of refined poses through
394.462 s. The prepared digest matched the previous run and the baseline.
Reopening reached source start in 3.09 s without another planning job.

The joint-solve build passed 523 release Rust tests and 721 web tests
across 86 files. A further test for rejecting unsafe transition windows
passed along with the other four opening player tests in a focused rerun.
The final web build, typecheck, documentation and formatting checks passed.

## Keeping the verified editor in the worker

The earlier 4.1 s pause cost came from constructing and checking the
editing evaluator a second time. The first-play worker now owns its verified
Rust evaluator until disposal. The editor requests exact continuous-time
poses there. Real-time playback and rewind retain a shared display track.
This score used 96,410 samples, about 29.1 MiB of typed array payload
(77 floats and one double per sample), excluding the evaluator and audio.

Measured the same private file on the production preview in Chrome using
the native rig. Separate browser runs shared the host, so background
completion times vary. A capture listener recorded the Pause click. A
mutation observer recorded READY with camera editing, replanning, project
save and video export all enabled. This measures UI availability, excluding
the duration of any subsequent edit, download or encoding.

- During development the pause at 42.912 s unlocked controls in 13.7 ms.
  Encoding started, cancellation returned control and playback resumed.
- On the final build the worker finished at 48.010 s from drop. At a
  playback position of 49.687 s the control delay was 12.1 ms. Locked a
  camera shot and saved the project. It retained the shot, playback position,
  3,097 hits and zero plan diagnostics. The single-time inspector returned
  both stick and foot distances as 0.00 mm at the displayed precision.
- Exported the entire timeline at 1280 × 720, 30 fps, motion blur off,
  with synthesized drums. Chrome reported 11,834 frames. The saved WebM
  contained VP9 and Opus streams and had a duration of 394.480 s. Decoding
  frames at 0, 100 and 392 s yielded different checksums. A full audio
  decode measured a peak of −0.3 dBFS. Playback resumed from the saved
  position after export.
- Pausing early at 1.607 s kept the editor locked until the outstanding
  work finished. Playback stayed stopped at 1.607 s for 39.84 s, then the
  controls unlocked without a second click. Manual resume advanced from
  that position. These changes do not shorten the underlying planner.
- In a second final-build pause test, controls unlocked in 14.9 ms at
  47.030 s. Checked 17,027 time points in chronological and shuffled order.
  Maximum difference, invalid value count and proxy intersection count were
  all zero. This does not check skin or cloth. Restoring the edited project
  and saving again preserved its full plan, locked camera track and position.

### Uninterrupted run with worker-owned evaluation

From a cold studio drop, Play was available in 2.85 s. Web Audio started
2.844 s after drop and the first visible progress followed in 8 ms.
The transfer was ready in 49.941 s under concurrent test load. The first
pass consumed 20,659 refined samples from 50.189 s through 394.466 s.
The prepared data digest matched the prior baseline. A single start and
end covered the full output. No context interruption, buffer underrun,
sampled clock stall, backwards movement or page error was observed.
The analyser had 3,795 active reads out of 3,944. Across 23,670 animation
frames the maximum and 99th percentile intervals were both 16.8 ms.
The playhead reached the end 394.489 s after source start. Controls were
available 37.6 ms after the source ended. Reopening the same file in this
tab started audio in 2.95 s with no additional planning request.

The production web build and typecheck passed. The web suite passed
727 tests in 87 files, including worker disposal, out-of-order replies,
incomplete transfers, input mismatch and rewind. No Rust code changed
during this follow-up. Low-memory and cross-browser timings remain unmeasured.

## First visit from a link

On 2026-12-26, opened the local production preview under `/drum-vrm/` in
fresh Chrome 159.0.8154.113 contexts on macOS. The shipped song catalog was
empty. Started from Home, followed the link to Import, submitted each URL,
checked the suggested title and chose a matching private MIDI. The Enter
Sandman MIDI came from the owner's saved project. The two Number Girl files
were owner-supplied MIDI. No private material was bundled or published.

The desktop test used a 1360 × 808 viewport, real-time studio rendering and
synthesized drums. Songsterr defaulted to drums. For the full YouTube-link
run we cleared the video checkbox. Chrome output was muted. A Web Audio
analyser sampled the source signal every 100 ms. The run checked source
starts and ends, transport progress, browser audio statistics and page errors.
It cannot establish speaker output, original-recording alignment or every
sample's continuity.

| Input | First step | Strikes | Output (s) | Underruns with three sessions |
| --- | --- | ---: | ---: | ---: |
| Enter Sandman | Songsterr | 2,102 | 340.267 | 3 |
| Young Girl Seventeen Sexually Knowing | YouTube | 1,321 | 210.400 | 3 |
| Omoide In My Head | Songsterr | 3,097 | 394.467 | 0 |

All three concurrent runs reached Performance complete. Each had one source
start and end, a nonzero signal, zero sampled clock stalls, zero backwards
steps, zero context interruptions and zero page errors. The underruns prevent
a claim of glitch-free listening.

In a separate replacement check, paused Studio Groove after locking a camera
shot, saved the project, then tried a corrupt MIDI, cancellation and a file
one byte over 10 MiB. Each new save retained the original fields and the
playhead. Playback resumed from the retained position. Opening the long
Number Girl score from the ordinary studio picker automatically played it.
Rejecting a corrupt replacement during background review kept the new song
and position. When review completed, the saved project had all 3,097 strikes.

With one playback at a time, the same YouTube-to-file flow for Young Girl
finished with zero underruns. Enter Sandman reached the end from a real
Chrome file drop on the confirmation panel. Its audio clock never stalled
in the samples, but Chrome counted two underruns totalling 18.7 ms between
roughly 64 and 74 seconds. No other song was playing. This was a development
Mac with concurrent background work, so the cause remains undetermined.
Both runs had a single start and end. Omoide In My Head was measured in the
concurrent run above. These full runs preceded the final file-picker guard
that rejects unsupported sizes and extensions before reading the file.

### Touch layout and video handoff

With a fresh 390 × 844 touch context per input, checked automatic start,
advancing position, nonzero Web Audio signal, View mode and a closed inspector.
Exercised the Enter Sandman picker in Japanese, the Omoide In My Head guide
and invalid-file retry in Korean, and the Young Girl flow in Korean and English.
A broken file kept the landing card and its song title. The next selection
started the intended performance. The studio rejected oversized and non-MIDI
files before reading them or asking to discard changes.

The embed URL was intercepted in the test browser. A controlled widget sent
clock messages or a startup error. Error 5 triggered one new frame, then the
second failure returned to synthesized drums. In the success case the player
drove the visible position during background review on desktop and mobile.
There was no simultaneous local source. After disconnect, pressing the visible
play control resumed the studio drums. No external recording was streamed.

The initial mobile controls overlapped the lower edge of the iframe. After
the CSS correction, the iframe stayed inside the stage and its intersection
with the playback bar measured zero square CSS pixels at 390 × 844, 667 × 375
and 844 × 390. These are Chrome emulation checks of startup and layout.
Physical devices, mobile full runs, live video and speaker output remain
untested.

## Output buffering and local recording alignment

Local follow-up on 2026-12-26 with the same production path, Chrome version
and desktop viewport. No test player was used in these runs. The browser
permitted local assets only. No remote recording was requested. These checks
leave live YouTube buffering, the current mix of each video and actual
speaker output open.

### Diagnosing the earlier underrun

The original two events occurred in synthesized playback. The PCM was
available in a single buffer and playback did not wait for more MIDI,
frequency analysis, the network or animation frames. The events came
after motion verification. There is no event trace of the OS audio thread
from that run. We cannot attribute the missed output to a particular
background task or to a specific drum pattern.

In separate 82 s runs through the previous interval, changed only the
requested latency category during context construction. Both used the
same 48 kHz buffer and Web Audio clock. Neither reproduced an underrun.
Chrome reported these values on this Mac.

| Context request | Base latency | Output latency | Frame interval p99 | Clock difference p95 |
| --- | ---: | ---: | ---: | ---: |
| Interactive | 5.33 ms | 24 ms | 16.8 ms | 1.63 ms |
| Playback | 21.33 ms | 40 ms | 16.8 ms | 1.58 ms |

The clock comparison uses the displayed seek position and the device
timestamp projected to the animation frame timestamp. They share a clock.
This checks scheduling consistency, without measuring display scanout
or synchronization with a microphone. The longer queue gives the
browser more time to supply the output. User interaction can take longer
to reach the speakers. See the [playback contract](../../specs/architecture/audio-export-contract.md).

### Timing check

Used the current WASM automatic selection and the same three private MIDI
inputs as above. The two earlier recordings have retained 5 ms mixed-audio
attack strengths, with no playable audio in those measurements. They were
associated with the Enter Sandman and Young Girl video IDs by the private
run log. The simultaneous instrument groups matched the current MIDI after
sorting within groups, but the MIDI bytes differed. Enter Sandman timestamps
were 1.707–1.737 s later than the earlier input. Young Girl differed by
at most 0.056 ms. Computed a fresh alignment for both from the stored
attack strengths. Omoide In My Head used the owner's MP3 and the actual
in-tab analysis worker with the video setting empty.

For each distinct MIDI time within the recording, measured absolute distance
to the nearest normalized peak above 0.30. The table compares the same
onsets before and after fitting, within both ranges. This proxy includes
other instruments and can favor dense passages. It does not identify a
specific drum, prove a perfect match or measure live player latency.

| Input | Timing source | Anchors | Onsets compared | Median before → after | After p90 | Within 50 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Enter Sandman | Earlier features | 64 | 1,249 | 22.46 → 11.99 ms | 39.75 ms | 93.0% |
| Young Girl | Earlier features | 51 | 861 | 24.01 → 16.84 ms | 53.38 ms | 87.8% |
| Omoide In My Head | Local MP3 | 64 | 1,738 | 27.13 → 15.07 ms | 53.01 ms | 89.0% |

Withholding every fifth MIDI onset from the fit gave absolute medians of
12.54 ms for Enter Sandman (250 observations), 16.84 ms for Young Girl
(172) and 18.52 ms for Omoide In My Head (348). The audio features were
still shared with the fit. The previous Enter
Sandman recording ended before 15 individual hits at eight distinct times.
There was no corresponding reference for those hits.

### Full runs after the change

Ran the production build with staggered starts and overlapping playback in
three Chrome sessions. Used one local MP3 for Omoide In My Head, selected
after background verification. The other two sessions used the normal
synthesized mix. Opened Enter Sandman by drag and drop, Young Girl by file
picker. The same device reported base latency 21.33 ms and output latency
56 ms for these runs. Each run produced a nonzero signal. Each full run
had a single source start and end, no underruns, no sampled context
interruptions or clock stalls, no backwards transport motion and no
page errors. The original device event remains intermittent.

| Song | Score end (s) | Audio duration (s) | Active analyser reads | Clock difference p95 |
| --- | ---: | ---: | ---: | ---: |
| Enter Sandman | 340.266 | 340.267 | 3,127 / 3,401 | 2.51 ms |
| Young Girl | 210.400 | 210.400 | 1,865 / 2,103 | 2.30 ms |
| Omoide In My Head | 394.466 | 408.416 | 4,065 / 4,084 | 2.50 ms |

The MP3 ran for 408.448 s from scheduled source request to end event. Its
clock comparison used the fitted segments between score seconds 1 and 390,
excluding the intro clamp and closing rest. The animation frame interval
p99 was 16.8 ms in all three runs. Browser output was muted, with metering
inside Web Audio. The web build, typecheck and 742 tests across 89 files
passed. No Rust source changed in this follow-up. Pages was unchanged.

## YouTube startup on loopback

On 2026-12-27 the owner pressed Play in the same in-app browser using the
same private MIDI (hash checked), video ID and 64 sync anchors. The local
diagnostic build used the same player code and checked each test hostname
before enabling measurements. The numeric IPv4 address on port 5565
returned error 150 before any playback samples. The player clock advanced
past 23 seconds on `localhost:5565` and past 9 seconds on `localhost:5417`
without a player error in those intervals.

This rules out a blanket failure on port 5565. The hostname and embedding
origin changed, and the localhost listeners used IPv6. The attempts were
sequential. These results do not isolate YouTube's internal decision,
measure acoustic alignment, or establish full-song or Pages playback.
