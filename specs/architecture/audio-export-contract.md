# Audio, transport and export contract

**English** · [한국어](audio-export-contract.ko.md)

The public studio uses the song clock below. The offline [Band Studio](band-stage.md)
passes `clock: 'recording'` for a trimmed recording. That path starts at zero,
samples each frame at `i / 30` and rounds the selected duration up to a
whole frame, with silence to the next frame boundary.

## Shared time axis

Source MIDI time remains unchanged. Output time adds a 0.5-second preparation window
and a 0.25-second tail. At output frame `i`, evaluate song time `i / 30 - 0.5`.
The default output frame count is `ceil((0.5 + sourceDuration + 0.25) * 30)`; a 30-second
source therefore produces 923 frames. Apply the same shift to synthesized audio
and to the song-time placement of imported WAV audio.

[studio-time.ts](../../src/studio-time.ts) owns browser timing constants, mirrored in the
[Rust model](../../crates/drum-engine/src/model.rs). A future timing change must update
preview, synthesis, export and boundary tests together; expressive movement must not
silently extend or clip these windows.

## Sound and playback

[synthesis.ts](../../src/synthesis.ts) generates deterministic 48 kHz stereo PCM from
supported hits; this is not reproduction of a user's DAW samples or WAV mix.
For fresh MIDI without a WAV, the synthesis worker can start from the planning
worker's draft while the main thread validates the evaluator. Reuse the buffer only
if the full plan matches the validated copy. Discard a rejected draft without
canceling a newer request. Commit motion and audio together after both succeed.
Unassigned supported hits remain audible. Web Audio provides the running playback clock, with paused/seeking
states evaluated from the same absolute timeline.
For synthesized MIDI autoplay, open the device during preparation. At output zero, a live timestamp can place the first part of the silent pre-roll in the device queue. Advance the source offset and its clock reference by the same whole-sample amount only if it fits strictly within the pre-roll and all skipped samples are exactly zero on every channel. Manual playback, loops, recordings and WAV keep their entire start. Export is independent of the output device.

For sustained playback, both the primed and the lazy device use the Web Audio [playback latency hint](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/AudioContext#latencyhint). Devices can choose a different latency. The live stroke tool retains its interactive context. Acquire both the main buffer and any synthesized ending before scheduling. Use the reported base latency clamped to 20–100 ms as scheduling lead, defaulting to 20 ms. For the final source, allow the remaining queue to drain for up to the pre-roll duration. Compute the endpoint in device seconds, including the actual recording length and any remaining score time, or fall back to reported output latency if there is no live timestamp. A pause, new start or seek cancels the old completion callback.
While waiting for the first Web Audio output timestamp, the transport uses the reported output latency when available. Elapsed time cannot regress within a source run. Loop wrapping happens after this check and a new playback or seek resets the clock.

An open-hi-hat voice is truncated at the next closed-hat/pedal hit or explicit close
control while retaining its original onset. This is approximate choke behavior,
not velocity-layer or partial-open sample playback. The
[MIDI interpretation contract](midi-interpretation.md) owns control meaning.

A half-open hat has a 240 ms synthesized decay window. A choked cymbal hit
stops its plate and earlier ringing on that piece after 120 ms. The visual
swing damps over the same interval. These are procedural approximations.
An imported WAV remains unchanged.

### First playback of a long MIDI

A newly selected or autoplayed MIDI without a WAV can use the
[opening player](../../src/opening-playback.ts) from 512 hits. Prefer an exact
evaluator reuse when available. Project restoration and settings changes keep
their ordinary validation. Rust assigns the entire score on the original clock,
selects contact orientations for the current rig and kit, then solves each
stroke and pedal pose at the current song time. Synthesis fills one complete
PCM buffer. Opening poses precede path refinement and clearance review. They
cannot be saved, edited, reviewed or exported.

Concurrently the worker plans the full motion and validates the transfer in
Rust. It sends 240 Hz display samples plus exact strike poses in blocks of up
to 960. Only join the running performance if the MIDI hash, duration, controls
and synthesis inputs match. After completion compare up to 120 positions
spaced 1/30 s apart, starting 0.3 s ahead. Center a 450 ms transition at the smallest sum of squared arm
joint and stick tip displacements among feasible candidates. Rust eases the
torso angle, tool orientations and tips, then solves the wrist and elbow using
the actual segment lengths. Reject a window if a hand impact assigned by the
opening player misses its target by more than 1 mm. Keep the join fixed across
seeks and use the nearest display sample after it. Keep the opening player on
an incomplete transfer or without a feasible transition. This never retimes a
hit or restarts the audio.

The [worker-backed player](../../src/worker-performance.ts) retains the
validated Rust evaluator. Check the MIDI and calibration identities and
display coverage before accepting it. Prepare any replacement PCM in the
background and switch it only while stopped. When ready, the first pause or
end enables editing, saving and export without another validation. An earlier
pause holds the position until validation completes. Retain the display
blocks for playback and rewind. For paused poses, inspection, review and
every export shutter sample, query Rust at the requested time. Discard
superseded replies. Releasing the evaluator terminates its dedicated worker
and rejects pending queries. Project restoration keeps its independent checks.

### Preview loop

The [transport](../../src/studio-transport.ts) repeats a half-open interval in
output seconds. The initial range covers the entire audio buffer. Minimum
length is one video frame. Paused inspection may seek anywhere. Starting
playback outside the interval returns to its start. Web Audio repeats the
samples while the displayed position wraps against the same audible clock.
Toggling repeat preserves the range for that buffer. Replacing the buffer
resets it. Loop state is transient and leaves the project, plan and full
export duration unchanged.

## Studio YouTube preview

After MIDI preparation, Connect opens a visible cross-origin YouTube embed with the selected video ID. The [preview clock](../../src/youtube-preview.ts) accepts widget messages from that frame and YouTube origin only. This message protocol depends on the embed implementation. The studio loads no remote player script into the editor document. Playback may be unavailable for a particular video, network or site origin.

For constant tempo the player drives output time as `clamp((videoSeconds − offsetSeconds) × tempoPercent / 100 + PRE_ROLL, 0, bufferDuration)`. Studio seeks invert the mapping, bounded below by video time zero. Motion follows player pauses, buffering and seeking. Between timestamps it extrapolates at player speed for up to 0.5 s while playing. First-hit alignment sets the offset from the first planned hit. A constant tempo adjustment cannot follow variable drift or different arrangements.

Connecting stops local PCM and disables repeat. The player controls listening volume. Disconnect or player errors return to paused local audio. Project [settings](project-format.md) restore without contacting YouTube. Export still uses local PCM or silence. The player is outside the captured canvas.

A timeline drag previews the pose immediately and sends a seek on release or after 220 ms without input. Reset starts at video zero. Clamp requests to 50 ms before the end when duration is known. Pending seeks hold the pose. After eight seconds of waiting, offer local audio. Error 5 returns to paused local audio at the last confirmed player time and offers reconnection.

### Automatic recording sync

After connecting, choose a local copy of the same recording with the same start as the video. [Decoding](../../src/recording-analysis.ts) accepts browser-decodable audio up to 100 MiB, 12–420 seconds. The file is separate from the WAV mix. No microphone, tab or player audio capture, file upload or analysis service is involved. The editor transfers 16 kHz mono samples to a one-shot worker. Cancel discards pending decode results and terminates any running worker.

The [matcher](../../src/recording-sync.ts) measures peaks and low, mid and high energy increases in 5 ms bins. Instrument weights preserve simultaneous parts. It needs 24 distinct strike times over at least 12 seconds after a hat-only intro. Otherwise the peak-only method tries the full score with the same minimum. Compare 3.3-second windows at most one second apart over ±12 seconds in 10 ms steps. Lag can change by up to 100 ms per step. Reject a mean score below 0.30, a competing shift of at least 140 ms scoring over 94%, or a separate path retaining at least 99% of the score after drift penalties. Repetition, dense mixes and different takes can still lead to a wrong beat. When a competing shift exceeds 94%, a full-kit path can still pass if a second pass excluding hi-hats has at least 24 distinct times over 12 seconds, passes the mean and competing-shift checks and agrees within 50 ms on at least 95% of rows. The full-kit drift check still applies. A competing drift path in the second pass alone is acceptable only if both paths being compared for agreement place the first and last kick-bearing boundary bins within 50 ms of the first and last low-band rises reaching 25% of the low-band maximum. Both boundary bins must include kicks and the maximum must reach 0.01.

Refine the path by up to 10 ms using strong attack edges. Check irregular hat intros separately within ±160 ms of the predicted times. Sample every fourth step and include the final usable point. Remove the most linear interior points first to fit 64 anchors. Validate with the same anchor rules as manual edits. Failure leaves settings intact. Check the result by ear. Undo restores the previous timing before further adjustments. Extra video silence requires an offset adjustment. The displayed constant tempo and offset summarize the endpoints.

With a decoded local waveform, recheck a dense opening if its first strong rise is 0.3–3 s earlier than the fitted start. Skip hat-only count-ins. Within the first 45 s of playing and before the midpoint, require at least three isolated cymbal strikes, each with at least 550 ms of space before and 450 ms after. Each phrase must have at least eight distinct strikes within 12 s. Match the final attack before each break and a unique sustained rise after quiet. At least two returns must be over 300 ms earlier than predicted and the last must agree within 180 ms. Preserve the two measured times by extending the segment around a short break to meet the normal spacing rules.

Accept only if the opening's instrument-weighted score improves and the complete mapping passes validation. Keep the first retained body anchor and the ending fixed. To fit the 64-point limit, remove nearly linear points only if the interpolated time differs by at most 16 ms at every retained or removed body anchor. Missing, conflicting or weak evidence keeps the original fit. This pass runs during analysis, never when restoring a project.

After path validation, refine each anchor using treble attacks less than four seconds away on either side. Within ±7 bins of the prediction, require a mixed peak of at least 0.3. Search from four bins before to two after that peak for a treble maximum of at least 0.005 within seven bins of the prediction. Bins are 5 ms. Skip repeated peaks and observations fewer than five bins apart. Require at least eight samples and at least 60% within 15 ms of the median offset. Apply the median capped at ±5 ms. Skip out-of-recording adjustments and retain the initial path if validation fails. MIDI times stay intact.

With decoded audio, check for residual drift after the first refinement. In each millisecond, sum squared differences of disjoint adjacent sample pairs and divide by twice the sample count. Within ±30 ms of the prediction, maximize the rise in fourth-root mean energy from the preceding 12 ms to the following 12 ms. Require a rise above 0.02, space the inspected strikes by at least 40 ms and skip consecutive duplicate peaks. Require evidence spanning 40 seconds and the same sample count and consensus in both the first and last 20 seconds. Only when their median offsets differ by more than 5 ms, apply the local median residual with the same consensus less than eight seconds either side of each anchor. Limit the combined shift to ±5 ms from the original path. Failed validation preserves the first refinement. Feature-only requests skip this pass.

After the opening check, [local tempo refinement](../../src/phrase-sync.ts) requires decoded energy, no initial hat-only passage and a first mapped point within 300 ms of the detected rise. Before both 45 s of playing and the score midpoint, try one interior anchor per segment containing at least 12 distinct interior strike times. Test positions every 250 ms at least one second from the endpoints, with ±35 ms adjustments in 5 ms steps. Keep both endpoints fixed. Count simultaneous hits once and average support across their distinct instrument families.

Measure distance to a mixed peak above 0.15, capped at 75 ms. Require smaller total distance and squared distance, stronger band support, fewer distances over 40 ms and no increase in the count over 60 ms. Neither interleaved half may lose or tie. Require at least 1.5 ms mean improvement and four different peaks each gaining more than 5 ms without changing peak identity. Reject a move from within 35 ms to beyond 40 ms. These comparisons use the predicted map. A nearby mixed peak may come from a different instrument.

If the 64-point budget is full, try replacing two adjacent interior body anchors with one. Keep the surrounding anchors fixed and use disjoint spans with at least 12 distinct interior times. Limit deviation to 16 ms against both the current body and its pre-opening reference. Require lower total and squared distances, stronger band support, and no increase in capped p95 or counts above 40 and 60 ms in that span. Use only available slots, prioritizing greater error reduction. Validate the complete map or retain the previous result. This never rewrites MIDI or automatically refits restored projects.

Finally, check non-overlapping spans throughout the recording with at least 12 distinct interior times and a mixed distance above 40 ms. Search in each direction along the existing map in 100 ms steps, up to one quarter of the adjacent span on that side, with the search radius clamped to 1–3 s. Test video offsets up to ±16 ms in 1 ms steps. For an identified rest, slide its two endpoints along their common line by at most 150 ms each in 5 ms steps, keeping both measured strikes on that line. Preserve the entrance, the body join, and the final point. Bound the additional change at the union of old and new knots to 16 ms, including the original body reference for spans extending past the opening.

Only a peak within 75 ms that stays closest to the same strike in both maps contributes an independent vote or instrument support. Require four gains over 3 ms, lower distance on each interleaved subset of these reliable observations, stronger band support, lower total capped distance and squared distance, and no more misses over 40 or 60 ms. Require at least 0.5 ms mean improvement for a single knot or fewer misses over 40 ms for a rest. Additionally, re-evaluate the nearest mixed peaks one bin (5 ms) early and late. Reject the candidate if either shift adds two or more distances above 40 ms compared with the equally shifted baseline. Rank improvements by the reduction in summed distance, squared distance divided by 100 and twice the excess above 30 ms. Reject crossings from ≤35 to >40 ms, ≤60 to >70 ms or ≤100 to >100 ms. Measure distant peaks up to 150 ms for this guard. Above 100 ms allow at most one 5 ms bin of movement and no increase in the capped distance. Retain these uncertain times in comparisons.

[Timing reuse](../../src/sync-library.ts) is opt-in and local to the browser origin. On a fresh connection, validate stored anchors for the exact MIDI SHA-256 and video ID before consulting any build-time reviewed entries. No public entries ship here. Reconnection keeps current or restored settings. A project stores only the applied timing, independently of browser storage.

### Song catalog

The home action scrolls to the import form. The catalog build keeps each service’s draft in memory. The [catalog](../../src/song-catalog.ts) reads `songs/index.json` once per page, up to 1 MiB in 3 seconds. A missing, empty, invalid or ambiguous index leaves search and manual import available. A matching video ID or numeric score ID, including track links, opens the same song as its demo button. The studio match action can also open the song when no MIDI is loaded.

For static hosting, place only reviewed, distributable files in `public/songs/`. The index is a JSON array, empty by default. Each entry needs a unique lowercase slug `id` (up to 64 letters, digits and hyphens, starting with a letter or digit), `title` (1–160 characters), unique 11-character `videoId`, unique decimal string `scoreId` (1–16 digits without leading zeros), lowercase hexadecimal `midiSha256` and 2–64 ordered `points` with `midi` and `video` seconds. The client verifies `<id>.mid` (up to 10 MiB) before import and checks timing against the resulting duration. Optional `motionSha256` identifies `<id>.motion.json` (up to 16 MiB) with `wasm`, `midiSha256`, `settings`, `midiHash` and `prepared`. A cache miss or incompatible evaluator falls back to planning from MIDI. Playback requests the visible YouTube player. A playback gesture may still be required.

### Tab audio lifetime

With no video selected, opening a tab MP3 runs the recording matcher against the active MIDI. Accept only a validated fit for the same plan and transport. If matching fails, report it and keep uncorrected preview available. Keep standalone anchors with the recording in memory. They never enter video settings, projects, local storage or shared timing. When a video is selected, loading a backup still uses its existing clock.

User files decode in the browser. The decoded recording lives only in the tab's Web Audio buffer. Removing tab audio, replacing the song or receiving `pagehide` cancels pending work and releases buffer references. Original files stay intact. The OS controls physical memory reclamation. Browser storage, projects, shared timing and exports exclude this preview audio.

In continuous playback, preserve the sync through 0.25 s after the latest strike, hi-hat control or explicit sync anchor. If recording time remains, map the empty closing rest linearly for playback and seeking. For a shorter recording allow up to twice real time, or three times for a shortfall of at most two recording seconds. A matched recording may keep up to 15 extra seconds under the same conditions as the video preview. For a standalone local recording, two anchors suffice. Other longer recordings can keep up to one extra second of decay if the rest can progress at least at one-third speed. Otherwise trim the outro to the projected end. Recording speed, strike times and exports are unchanged.

Otherwise the remaining score runs at native speed. Linearly crossfade to synthesized drums over up to 60 ms before the recording ends, starting at least 10 ms after the preceding attack. Limit the overlap to available playback time and the current seek position. With no room, switch immediately. The synth reaches full level at the join. A user WAV keeps its previous timing and handoff.

With audio available and video playback confirmed, error 5 switches at the requested seek or last confirmed time. A pending seek or buffering for 1.5 seconds during playback can also trigger a switch. Pause, mute, a hidden tab or a locked player prevent automatic audio restart. Errors 101 and 150 do not trigger recovery.

### Shared timing service

The optional [Node 24 server](../../scripts/sync-server.ts) uses a persistent SQLite file. Without a valid `VITE_SYNC_ORIGIN`, the [client](../../src/shared-timing.ts) hides sharing and makes no requests. For local development run `npm run sync:server` and, in a separate shell, `VITE_SYNC_ORIGIN=http://localhost:5420 npm run dev`. Open `http://localhost:5173/drum-vrm/`. Use an exact origin without a path or trailing slash.

When configured, automatic preparation of a MIDI and video pair checks the shared pair after local and reviewed timing, before waveform matching. An opt-out, missing entry, invalid response or failed lookup preserves the normal analysis path. Reusing timing skips analysis but the player still needs audio. Sharing is always an explicit action. Use **Undo shared timing** to discard a community match.

For a public installation run one Node process with `SYNC_ORIGIN` set to the HTTPS studio origin and `SYNC_DB` on a private persistent volume outside the site. Defaults are `http://localhost:5173` and `.local/sync/timing.sqlite`. The API listens on IPv4 loopback at `SYNC_PORT` (5420 by default). Put it behind an HTTPS reverse proxy. Only set `SYNC_TRUST_PROXY=1` when the proxy overwrites X-Real-IP and blocks direct access. Keep request bodies out of logs. Set the repository variable `VITE_SYNC_ORIGIN` to the public API origin for a separately approved Pages build. Pages hosts only the client.

On a new connection, current, project, browser and reviewed build settings take precedence. Automatic lookup defaults on when configured. Users can disable it before connecting. The client posts the SHA-256 of the UTF-8 string `drum-vrm:sync:v1:<lowercase MIDI SHA-256>:<video ID>` to `/v1/lookup`. Anyone with the same inputs can compute the key. It is not a secrecy guarantee. The server sees the network address. A miss returns null. Validate points against the current plan before applying. Cancel stale lookups on edits or replacement. Network failures leave the player usable.

Explicit `/v1/share` sends the key, 2–64 validated anchors and a random 256-bit management token. The first writer controls updates and `/v1/remove`. The browser keeps the token for this origin and pair. The database keeps its SHA-256 digest. No audio, MIDI, raw link, file name or project is included. The server accepts JSON POST bodies up to 8192 bytes, limits reads and writes separately to 120 and 12 per address per minute, and caps the database at 50,000 entries. Origin checks and these limits do not establish musical accuracy or identity. Public operators should plan abuse handling, backups and removal of incorrect entries. Recheck timing by ear before saving.

### Two-point sync

The [fit](../../src/two-point-sync.ts) pairs MIDI song seconds with video seconds. Capture the nearest planned hit and player time independently or enter each value. Each column must increase by at least one second from A to B. MIDI times must lie within the plan and video times within 0–86400 seconds. Compute `rate = (midiB − midiA) / (videoB − videoA)` and `offsetSeconds = videoA − midiA / rate`. Round the offset and `tempoPercent = 100 × rate` to three decimals. Reject an out-of-range fit without changing playback settings. This is a linear correction over the entire preview. It does not detect beats or infer cuts.

Add a new pair from A to retain existing anchors. For 3–64 anchors, interpolate linearly between adjacent pairs in either direction and extend the nearest segment outside the anchors. Apply pre-roll only at the output boundary. Both columns must increase by at least one second per segment with a MIDI/video rate of 50–200%. The first and last anchors determine the displayed average tempo and offset. Offset edits shift every video anchor equally. Applying A and B replaces all anchors.

### Song matches

**Find matches** requests the public video title through YouTube oEmbed or reads a Songsterr tab ID and slug locally. The [matcher](../../src/song-matches.ts) normalizes title variants, checks session results and a small list of public links, and offers an editable external search. A video choice becomes a preview link. No tab content, original player sync map or MIDI is fetched. Results are suggestions, not evidence of which recording Songsterr uses.

The local development build can look up a track with [TheAudioDB's development API](https://www.theaudiodb.com/free_music_api), trying up to three artist boundaries for an ambiguous slug. The test key is excluded from the production build. For wider coverage set `BRAVE_SEARCH_API_KEY` for drum links and/or `YOUTUBE_DATA_API_KEY` for embeddable videos in the server environment before starting Vite. [Search middleware](../../scripts/song-search.ts) runs in dev and preview. Restart Vite after changing keys. A preview build needs the provider flags at build time and keys on its server. Only enabled flags enter the client. The same-origin endpoint receives the search text and destination. A static Pages deployment has no such middleware. Build without provider variables for static hosting. Retain the built-in links and search fallbacks there.

## Landing page

The hero introduces the project and the playing model. **Play your song** scrolls to the import section. Choose Studio Groove or Transparent Girl 1 on `?demo=1`.

### Songsterr bookmarks and arrival sync

Both the home page and **Play from link** in Studio share [song-start.ts](../../src/song-start.ts) and the 24-second silent [bookmark walkthrough](../../public/guides/bookmark.mp4) (chapters at 0, 3.8, 9.4, 14.6 and 17 s). Submitting a YouTube link resolves its public title for up to six seconds, offers an editable Songsterr search or direct score link, and stores one 15-minute video choice locally. Once a bookmark arrival succeeds on this origin, submitting a Songsterr link opens the tab directly while keeping **How to play** available.

The [bookmarklet](../../src/score-bookmark.ts) reuses [readScore](../../chrome-extension/score.js) to pass only the public tab URL, single drum-track metadata and any public 11-character YouTube `video` ID visible in the Songsterr player or state in `#drum-part=`. If client-side navigation left stale page state, it fetches the current public Songsterr path once on the same origin without credentials, query parameters or redirects (bounded to 8 s and 8 MiB). Studio consumes and clears the fragment immediately, skips the landing demo, and runs character setup concurrently with [bookmark.worker.ts](../../src/bookmark.worker.ts). The worker fetches the drum revision JSON (up to 8 MiB and 1,024 measures, trying the secondary CloudFront host only on an initial 403/404) and converts it to channel-10 MIDI (up to 10 MiB, preserving 1/128 and 1/256 drum durations).

When a recent YouTube choice, a Songsterr-linked `video` ID or a built-in [video match](../../src/song-matches.ts) applies, [bookmark-arrival.ts](../../src/bookmark-arrival.ts) mounts a non-blocking bottom-left sync dock on the stage (without a modal backdrop, keeping camera and Studio controls interactive during preparation) with direct YouTube open and copy-link actions alongside an optional audio dropzone. If local or optional shared sync anchors already exist for the exact MIDI SHA-256 and video ID, or if an audio file was queued during loading, Studio connects the bottom-left YouTube preview in place and co-plays immediately. Otherwise synthesized drums start immediately while the bottom-left sync dock remains ready: dropping a matching MP3, WAV, M4A or FLAC file (12–420 s, up to 100 MiB) onto the dock or stage runs browser waveform matching and switches in place to synced YouTube co-playback (offering one-click local save and retaining decoded audio as backup), or plays the synced recording directly in Web Audio when no video is paired.

## Local WAV replacement

[wav.ts](../../src/wav.ts) validates a local RIFF/WAVE file before browser decoding.
It accepts uncompressed PCM 8/16/24/32-bit or IEEE Float 32-bit, including their
WAVE_FORMAT_EXTENSIBLE subtypes. Input is mono/stereo, 8–192 kHz, at most 100 MiB
and 420 seconds. Compressed WAV, RF64, multiple data chunks, nonfinite float samples,
invalid size/rate/frame metadata and other channel layouts are rejected.

`loadLocalWav(file)` decodes once through a 48 kHz `AudioContext`, validates the
decoded length/channels and finite samples, then closes that decoder context.
The unshifted source buffer remains local and unchanged. Mono is copied equally to
stereo. There is no loudness normalization, limiter, stem extraction or mixing with
the synthesized drums.

`alignWavToPlan(source, plan, offsetSeconds, keepEnding = false)` returns the aligned stereo buffer and
trim/padding information. Offset is finite and bounded to −300…300 seconds. Its sign
refers to song time: positive places WAV sample zero later; it never moves MIDI.
The integer output-sample shift is:

`round((PRE_ROLL + offsetSeconds) * SAMPLE_RATE)`

At +0.25 seconds, source sample zero occurs at output 0.75 seconds. At −0.25 seconds
it occurs at output 0.25 seconds, inside the preparation window. Only samples before
output zero are trimmed from the beginning. Samples after the selected video end are
trimmed; uncovered output samples are zero. The buffer length always matches the
frame-rounded video duration. Alignment reports copied duration, start/end trimming,
leading/trailing padding and the effective sample-rounded offset, including zero
overlap. The UI displays trimming and lack of overlap rather than hiding them.

[Tempo marker matching](../../src/wav-tempo.ts) reads RIFF cue points and
`LIST/adtl/labl` tempo labels before decoding. It bounds parsing at 4,096 chunks,
4,096 cues and 64 bytes per label. A suggestion needs matching initial tempos at
zero and at least three subsequent changes in the same order, with equal counts,
BPM error at most 0.05 and a spread of at most 2 ms across all noninitial MIDI
minus WAV times. It rounds the median to milliseconds. A suggestion only fills
the input. Missing or ambiguous metadata leaves manual alignment available.

When `keepEnding` is true and the WAV overlaps the original output, take the
larger of the default frame count and `ceil((shift + sourceSamples) / 1600)`,
capped at the default for 420 seconds of MIDI. Include any final partial frame
with silence padding. Preview, timeline, seek and video share this endpoint.
The MIDI duration, motion plan, hit times and review source remain unchanged.
With no overlap, retain the original silent result and warning.

Preview and export use the same aligned buffer. Loading WAV replaces drum synthesis;
removing it restores synthesis. Reapplying an offset starts from the unchanged source,
so edits do not accumulate resampling or trimming. A changed plan realigns that source
to the new duration. [Local projects](project-format.md) retain the offset and ending choice and require the same WAV file to be relinked; a silent export is still an
explicit choice. See the [export guide](../../docs/export.md) for controls.

## Encoding

[export.ts](../../src/export.ts) renders 1280×720 at 30 fps with backpressure rather
than recording frames at the wall-clock rate. Candidate profiles are MP4 H.264/AAC,
WebM VP9/Opus, then WebM VP8/Opus, subject to actual support.

Motion blur defaults to off. When enabled, each frame has a centered 90° shutter
(8.33 ms at 30 fps). Evaluate the stage at the midpoints of four equal slices,
at offsets of ±1/960 and ±3/960 seconds. Clamp samples at the start of pre-roll.
A cut belongs to the incoming shot. When a sample crosses a directed cut,
use the frame center for every track in that sample. The last camera pose
holds across any retained WAV extension. WAV offset changes audio alone.
Average the opaque sRGB draws on one reusable 2D canvas, then draw the exact
frame pose at 40% opacity to preserve the outline. This leaves 15% for each
surrounding sample. The first draw replaces the preceding exposure. Check for
cancellation between draws and release the canvas on exit. Only one frame goes
to the encoder at its original timestamp. Preview, pose planning, audio, duration
and frame count are unchanged.

For Studio shadows the first two samples share one depth map. The next
two share another. The maximum time difference within a pair is 1/480 s.
The final sharp pose refreshes depth. This reduces five shadow passes to
three while retaining all five color draws. Reuse is an export-only hint.
The first sample of a new frame, a retry and a return to preview never
depend on a borrowed map.

Before offering an audio profile, run its real configuration and a short A/V encoding,
then demux/decode the sample. Validate decoded onset and audio duration against the
expected time axis within one frame. Check final audio duration as well. API presence
alone is not codec compatibility, and an unsupported codec must not silently produce
a silent file. Explicit silent output follows the user's separate choice.

Cancellation applies during probing and encoding. Close frames, encoders and buffers
on completion/failure/cancellation. Browser flush may require cleanup time; do not
claim immediate forced termination or present an aborted result as a completed file.

## Resource and compatibility limits

The renderer does not accumulate an array of all raw video frames. PCM and the encoded
file remain in memory; a single five-minute stereo Float32 PCM allocation is roughly
110 MiB before copies and encoded data. WAV retains its decoded source and an aligned
output buffer, in addition to decoder temporaries and encoded data. Alignment writes
directly into the output buffer rather than retaining a third full PCM copy.
Input limits do not certify peak memory or
successful maximum-duration output on all devices.

WebCodecs requires a secure context and a browser/OS-supported codec combination.
A local encoding result, an independently decoded downloaded file and a public-site
check are separate evidence levels. Record exactly which checks ran, the tested commit, environment and remaining limits
in the linked issue or verification report.

Historical codec latency measurements remain in the
[v0.1 evidence](../../docs/verification/mvp-0.1.md); they must not be generalized
to every AAC encoder or used to shift source MIDI timing.
