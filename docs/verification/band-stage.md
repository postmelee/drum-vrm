# Local band performance verification

Measured on 2026-12-29 UTC in a local worktree based on `497deb73713a`.
The machine ran macOS 26.5.2 on arm64, Chrome 159.0.8154.113, Node
24.15.0, Rust 1.94.1, wasm-pack 0.15.0 and FFmpeg 8.1. These measurements
belong to the local [Band Studio](../../specs/architecture/band-stage.md)
workflow. Nothing was uploaded or deployed.

## Material and evidence boundaries

The owner supplied a Guitar Pro score, an SMF and an MP3 of one complete
arrangement. The private working data, derived note lists, performance
caches, AV files, VRMs and browser profiles stayed outside Git and the
public app. No external music retrieval, instrument synthesis, learned
motion model or recording separation was involved. The source assets in
the character and kit libraries have [individual terms](../models.md).

The shared-mode drummer was Jungle Pocket. The selected asset agreed
byte-for-byte with the preferred private catalog file. Its displayed
identity was checked before recording. The standing players used
AvatarSample_B, AvatarSample_A and VRM1_Constraint_Twist_Sample in score
order. The optional singer used AvatarSample_C. Vocal gestures use the
score's pitch and phrase boundaries. No word or phoneme timing was tested.

## Score and recording

- The playback sequence had 136 measures. All 6,744 note-ons matched
  the submitted SMF by track, tick and pitch, including percussion
  interpretation. The counts were 278, 2,396, 1,811, 650 and 1,609.
  This comparison excludes velocity, duration and audio timing.
- The score gave string and fret assignments. The original string staves
  had no explicit fingers or stroke directions. The planner inferred those
  choices with no unresolved grips. It preserved the original courses and
  frets, including 80 ties and 68 connecting legato slides among 5,005
  string entries. Of these, 1,253 used open strings without a finger,
  154 were dead notes and 3,752 had an assigned pad, including mute touches.
  The three parts used 761, 460 and 650 pick strokes.
- The recording spanned 257.5935 s on the 16 kHz analysis clock. The
  monotone map had 1,007 points, including 974 drum groups. Of those
  groups, 931 had nearby peaks under the primary detector. The independent
  [stereo comparison](../research/band-alignment.md) placed 968 of 1,043
  distinct played times within 25 ms of a detected attack. Median absolute
  distance was 3.8 ms and the 95th percentile was 29.5 ms. The 99
  strongest peaks all had an event within 27 ms. Other instruments in
  the mix can explain a transient. These are proximity checks on a
  mixed recording, with no claim of per-note alignment to isolated tracks.
- A second in-memory import omitted the SMF. The GP playback events
  produced the same bar sequence, 296 voice entries and all three
  complete string plans, including finger numbers and picking directions.
  This is an input equivalence check for the supplied arrangement.

## Hands on the fretboard

The [contact audit](../../specs/architecture/band-stage.md#checking-fretboard-contact)
used each model's own deformed hand and the corresponding wire mesh.
Distances are millimetres along the board normal. The 1 mm threshold is
an engineering tolerance on these surfaces. It is not a claim of measured
pressure, pitch, anatomical accuracy or the original performer's choices.

| Part | Grips | GP entries | Assigned pads | Median gap | 95th | Maximum | Moving samples | Moving maximum |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Guitar 1 | 784 | 2,455 | 1,793 | 0.022 | 0.064 | 0.808 | 469 | 0.068 |
| Guitar 2 | 492 | 1,895 | 1,474 | 0.024 | 0.185 | 0.454 | 1,136 | 0.243 |
| Bass | 655 | 655 | 485 | 0.018 | 0.043 | 0.050 | 312 | 0.079 |

No pad missed the sampled wire. There were no crossings by a different
left digit in 4,851 sounding entries at grip starts or the 1,917 loaded
gesture samples. The calibration selected feasible poses in 106, 56 and
19 distinct grip contexts. Another 62 skipped courses on guitar 2 had a
separate light contact on the swept string. Maximum gap there was
0.037 mm. These inferred mutes are excluded from the GP totals.

### Recording frame pass

For each of 15,456 recording times at 60 Hz, the stage evaluated the same
pose as the renderer. Contact measurements ran during active notes.
The frame pass counted 62,250 loaded pad samples. A fretted note that the
hand had already released during a change was counted separately. The
per-course checks used index through little fingers, excluding any assigned finger.
An incoming digit pre-seating an open string was measured separately.

| Part | Loaded | Released | Max gap | Speaking | Early seats | Palm overlap | Thumb overlap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Guitar 1 | 30,771 | 1,884 | 0.912 | 44,633 | 4 | 0 | 0 |
| Guitar 2 | 24,641 | 1,747 | 0.673 | 33,533 | 0 | 0.989 | 0.665 |
| Bass | 6,838 | 694 | 0.065 | 10,644 | 5 | 0 | 0.570 |

No missing pad projection, unrelated crossing or gap over 1 mm was
observed in that pass. Maximum incoming penetration was 0.341 mm. Palm
and thumb measurements compare dominant skin vertices with a tapered
neck proxy. The small negative clearances above remain. Neither pass
proves full skin, hair, clothing or cable collision clearance between
frames. The arm reach clamp and the pick's thumb and index targets were
within 0.001 mm on this grid.

The investigation also sampled the right hand at five offsets around
every third stroke. It used projected triangles and the bridge-side
wire segments. The pick itself was excluded. A separate 300-sample
check per player compared the strumming arm, cuffs and torso against
the body outline and approximate instrument thickness. These spot
checks informed the hand posture and sleeve treatment. They cannot
certify the entire moving mesh.

## Drum path checks

The measured library kit used a 20-inch ride, the bell and outer surface
from the same mesh and a high tom raised 10 mm. The chosen spacing also
increased snare Z by 10 mm, hat height by 20 mm and right crash Z by
20 mm in the planner frame. Across full preparation all 1,609 hits kept
their source IDs and microsecond timing. The static unresolved equipment
list was empty. No pose limit warning remained in the selected plan.

- The planner reported two samples of stick-pair overlap with a worst
  signed proxy clearance of −6.1 mm. Its sample times differ from those
  used to encode the video.
- At the 60 fps recording times, a stick-pair proxy crossed by 1.85 mm
  at 51.800 s. Stick-to-equipment proxies overlapped at 147.850 and
  217.983 s, reaching 6.0 mm. Additional body proxies registered seven
  negative torso samples and six negative cross-body samples. These
  proxies do not report visible contact between rendered triangles.
- Nine further complete arrangements of the kit were checked. Shifting
  the high tom 10 mm left and the right crash 10 mm right reduced the
  tool count to one negative frame but added an upper-core overlap
  and increased the torso count to nine. At 120 Hz the worst tool
  reading increased from 6.00 to 11.04 mm. Moving the raised tom 20 mm
  away from the performer cleared the 60 fps tool frames but introduced
  21 posture findings. The original spacing was retained.

## Studio and rendering

The standalone HTML ran from a file URL. The Korean and English interface
checks covered playback, a TAB seek and part change, 0.25× and 0.5×
preview, a 60 Hz step, orbit dragging, a camera override, saving and
reloading cut JSON and rejection of a foreign edit without changing the
current shots. There was no horizontal overflow at a 390 px viewport.
Six non-monotonic visits to the same recording instants gave identical
canvas images. In a separate layout check, the stage rendered a drummer
and one bassist, then a drummer, a guitarist, a bassist and a singer.
These two smaller instrument sets reused subsets of the prepared show
for framing checks only.

Cancelling an in-browser movie export returned to the original playhead.
A single cut export produced 111 frames at 1280 × 720 and 30 Hz, VP9
with two-channel Opus. Decoded audio against the corresponding part of
the recording gave a zero-sample best lag in five windows at 16 kHz,
with minimum correlation 0.99479. Matroska timestamps were within 0.334 ms
of the frame grid.

The concert and simultaneous fretboard movies used the same recording
and the same 15,456 recording timestamps. The automatic camera plan had
64 cuts, including 12 fretboard shots. Both MP4s carried H.264 at
1920 × 1080, 60 Hz, and stereo AAC at 44.1 kHz. The video track length
was 257.600 s. The AAC stream reported 257.593 s after rounding.

The decoded video and audio were checked separately. Sorted video packet
timestamps differed from the intended 60 Hz grid by at most 0.334 µs.
Both movies were sampled visually at four-second intervals and at the
last frame. For each movie, 64 non-silent windows of 1.26 s were
cross-correlated with the original recording within ±300 ms after mono
conversion to 16 kHz. The best lag in every window was zero samples.
The lowest correlation was 0.9972. This checks the movie mux and audio
transport. The score-to-mix timing has its own uncertainty above.

The final delivery folder was also opened with Chrome set offline.
The standalone studio made zero HTTP requests, reported no page errors
and restored the supplied cut file with all 64 shots unchanged. Both
films opened at 1920 × 1080 and sought to the same 119.617 s position.
A separate 15 s preview switches between the two views on one audio
timeline. It decoded to 900 frames at 1280 × 720 with a zero-sample
best lag against the excerpt in seven windows at 16 kHz.

## Engineering checks

- Rust formatting and Clippy for the workspace with warnings denied,
  then the locked release tests, 532 drum-engine and 11 fret-engine.
- A fresh release WASM build, TypeScript checking, 125 Vitest files
  with 1,113 tests, notice generation, documentation checks and the
  independent production Vite build.
- The first local public build included Cargo registry paths in the
  compiled error strings. For the final check, a local build used
  `--remap-path-prefix` for the registry and worktree. The 114 production
  files were checked for input byte identities, track and file names
  and local path markers. No match remained. No public deployment was made.
- Re-preparing from the source files under a fresh take name with the
  remapped WASM yielded the same song data, models, alignment, string
  plans and byte-identical prepared drum data. The WASM identity changed.
  The full grip and frame audit results matched exactly after separating
  the vocal and coordinate modules. The camera timeline also matched.
  The standalone studio and rendered media still contain private material.
  Keep them out of version control and public builds.
