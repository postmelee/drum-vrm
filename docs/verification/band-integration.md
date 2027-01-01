# Band Studio integration checks

This local integration starts with the committed band stage at `5c86c55`,
the instrument work through `03d14a3` and the optional audience through
`45f4964`. The merge at `6ffa677` and the accompanying catalog change
leave the public entry point and Rust engine unchanged. The checks below
cover the [offline studio](../../specs/architecture/band-stage.md#instruments).
They exclude work in progress in other sessions.

## Checks on macOS with Node 24.15.0 and Chrome

- TypeScript and the documentation checks passed. The final run of
  `npm test -- --maxWorkers=1 tests/band-*.test.ts` passed all 129 tests
  in 15 files with the standard time limits. Earlier concurrent runs hit
  wall-clock limits in kit and audience tests. No thresholds were changed.
- The CLI returned three string models and six kits without reading a take.
  An empty kit, a bass in a guitar slot and an incomplete list each failed
  before replacing a previously built HTML file.
- Two builds used the same prepared project and engine. The first opened
  with TL62B, Jazzmaster, 4001 and Ludwig. The populated floor opened with
  reversed guitar order, 4001 and Pearl. The offline viewer loaded all nine
  models. The studio offered only compatible choices and the original models.
- In offline Chrome, a camera edit and a direction change were followed by
  switching both guitars and the kit, then changing language. All 64 shots,
  the pit view and the playhead at 1.250 s survived both reloads. Render
  mode overriding only the kit to DW retained the embedded string choices.
  No page errors or HTTP requests were observed.

Checks sampled frames including the end of the take. They do not establish
new full-length motion clearance, re-encode a film or verify production
deployment. Private inputs and captures remain outside version control.

## Shared planner and concert playback on 2027-01-01

Code under test `2e3da679b46b2c603d45392f36090300aebf3943` builds on
`bbd3ffc`. It includes the concert floor through `0e27b18` (including
`2f53663`), WAV edit preservation through `dd900d9`, the sixth layout
pass through `c4c22f2`, the accent guard at `800f391` and the cast,
instrument fit and stick changes through `905045e`. Later merges of the
[wrist](layout-wrist-continuity.md) and [WAV](layout-wav-motion.md)
reports added evidence only. Neither report measures the integrated engine.

The combined planner uses v78 and internal transfer format 11. Planning
and restoration share the recovery sequence. Returning to the original
drummer reloads the evaluated plan, including derived crossing and choke
cues. Rebuild WASM and prepare a fresh take. Keep the original engine for
[older solo projects](../projects.md#reopen-a-project). The WASM SHA-256
for this run was `fc92b600c54fbb12203ff61d4de193d3f37e0d91e6d917d074640338a10841ae`.

### Repeatable checks

Local macOS arm64, Node 24.15.0, Chrome 159 and FFmpeg 8.1. Scores,
recordings, local models, generated pages and captures stayed private.

- Formatting, Clippy, the debug and release workspace suites (561 drum and 20 fret
  tests), type checking and the production web build passed. Vitest passed
  1,455 tests in 162 files with three workers and a 30 s timeout. The band
  subset passed 375 tests in 45 files. The review commands passed 32 tests.
  Five synthetic landmark checks passed with NumPy 2.1.3 and SciPy 1.15.3.
  The dependency notices regenerated without changes.
- The Korean production preview showed the preferred shared drummer on
  Studio Groove. All 193 hits had assignments. Play, pause, seek from
  11.250 s to 3.500 s and back, then reset. The stage canvas matched on
  returning to 11.250 s. This checks transport and images with sound muted.
- Replayed the [partial accent loss](layout-wav-motion.md#switching-bodies-and-preserving-edits)
  using the recorded v76 plan and its 37 limb changes on 3,097 source hits.
  Three hand assignments disappeared. Restoring without the guard lost
  one of 2,536 edits in each of two corrected saves. The new check rejected
  both staged changes, preserving all 2,536 entries. Valid hand changes
  and edits only on surviving hits passed. This is a replay of the review
  and selection functions. It does not retest that song's fitted solver.

### Four performers

Prepared the [same 136-bar arrangement](band-playing-fit.md#input-and-timing)
from Guitar Pro, the separate MIDI and the recording. All 1,609 drum hits
kept their source identities and times. The map had 1,007 points, including
974 drum anchors, of which 931 were near mix attacks. The shared stick pass
reported 22 adjustments and zero unresolved intervals. The attack audit
covered 784 and 492 guitar grips and 655 bass grips, with one fallback on
the first guitar and no obstructed or unprojected notes. This samples grips,
not every frame of the concert.

Compared a fresh offline build with the same build carrying a precomputed
floor. Before reuse, checked the recording and MIDI bytes, drum inputs,
time map, all five response arrays, 19 motion clips, trajectories for 228
people, visits, impacts and 12 regenerated audience meshes. This comparison
isolates playback from the cost of fitting the crowd.

1. In each build, jump to 12 times between 0 and 256.563 s, then repeat
   out of order. All 10,272 sampled performer and camera values per build
   matched. All 10,176 performer values also matched between the builds.
2. At 122.357 s, change shot 31 and reverse the side. Save, undo, reload
   the cut file and move the players from order 3,1,2 to 2,1,3. Swap the
   guitar models, switch to the original bass and change Ludwig to Gretsch.
3. Both builds retained all 64 shots, the playhead, chosen view, track
   identities and cast. The visible instruments and physical order matched
   the selections. There were no page errors or HTTP requests.

Repeated the comparison after fitting all 228 listeners from the same
19 motion clips for this 136-bar arrangement. The new fit produced 267
visits and 1,507 contact pairs. All 12 shuffled seeks matched again.
Performer samples agreed with the empty room, and all 64 cuts survived
reload, reordering and gear changes. This checks playback and edit
retention. The contact counts do not measure collision clearance.

### Independent input and limits

A 16-bar, 120 BPM bass and drum exercise used a 33 s mono test recording
with 375 ms of lead-in. Derive MIDI from the score. Both the v74 baseline
and v78 matched all 94 onsets and assigned all 94 hits. The rig, kit,
bass, recording, parts and time map matched. At 60 fps the bass hand
audit found no issues in 1,980 frames. Shared stick adjustments went from
5 to 8 and unresolved intervals from 8 to 5. These are proximity warnings
against approximate geometry. They include small positive gaps. The 1 s
720p30 command-line export decoded to 30 H.264 frames with one second of
AAC. The midpoint showed the selected drummer, kit and bass player.

Adding a guitar part to the exercise gave a three-person cast. A shorter
six-bar version did not provide a unique alignment. The full 16-bar
exercise matched all 94 drum onsets. A fresh build with the same 19 motion
clips generated 228 listeners and 40 visits. The forward and shuffled
seeks matched in both rooms. All 7,296 sampled performer values agreed
with the empty room. All seven shots on the edited track survived file reload,
a position swap, and instrument and kit changes.

### Fitted restore remains open

Repeated one of the [previously rejected transfers](layout-wrist-continuity.md)
on v78. Use arrangement A, the Raised layout (floor tom at 82 cm) and
the recorded Seed-san fitted profile. Pass the same source plan, rig and
kit to `Performance.from_json_with_profile`, then serialize with
`prepared_json`. Restore in that same WASM module with the original MIDI
hash and requested profile. The plan contained 3,097 hits, including 1,913
assigned to hands and three unassigned. The conservative grip was selected.
`from_prepared_json` rejected a hand orientation under the requested grip
policy. This reproduces an internal transfer failure from v76 and v77.
The browser project-opening workflow and the Mounted layout were not
retested here. No corruption of a saved user project was demonstrated.

For the next restore change, check the selected grip in both serial and
worker planning. Require a same-build round trip with the original
assignments and edits, plus a rejected-input control that keeps the
previous performance usable. Keep the hand orientation check in force.

Keep the [crowd recovery limits](arm-recovery.md) and earlier fitted
rejection cases as separate regressions. Coverage here excludes clearance
through every dance transition, listening tests and a complete second
commercial arrangement. Save the parts and cuts separately until the
[concert project](../plan.md#proposed-ensemble-work) can retain and reopen
the whole edit. This is local integration evidence only.
