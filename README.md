# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

**English** · [한국어](README.ko.md)

Turn a drum MIDI file into a 3D performance in your browser. Choose a character, play along with a recording, direct the camera and export a video. Drum VRM is free and open source.

**[Try an interactive demo](https://postmelee.github.io/drum-vrm/?demo=1&lang=en) · [Open your own MIDI](https://postmelee.github.io/drum-vrm/?lang=en#import) · [User guides](docs/README.md)**

You can also [stage a band locally](#band-studio-on-your-computer) from Guitar Pro and a recording. [See how the studios fit together](#how-it-works).

https://github.com/user-attachments/assets/3f3fd9a9-35c7-4031-88a0-d5da38ce787e

*Almond Eye performing “Transparent Girl 1” · [Open the 30-second video](https://postmelee.github.io/drum-vrm/demos/transparent-girl-1-excerpt.mp4) · [Video and audio terms](public/demos/transparent-girl-1-excerpt-provenance.json)*

## Use the app

Choose **Studio Groove** in the [demo list](https://postmelee.github.io/drum-vrm/?demo=1&lang=en). Press **Play** if needed. Drag the stage to look around, or choose **Player** to see the kit from the drummer’s seat. No files are required.

<details>
<summary>See the studio, camera track and piano roll</summary>

[![Drum VRM showing the Studio Groove performance, camera track and piano roll](docs/images/studio.png)](https://postmelee.github.io/drum-vrm/?demo=1&lang=en)

*Studio Groove demo · [AvatarSample_B](public/characters/avatar-sample-b-provenance.json) by VRoid Project (© pixiv Inc.)*

</details>

1. **Load a part.** Drop a drum MIDI onto the home page’s **Import** section or choose **Files / Audio → Import MIDI** in the studio. Long parts can start playing while motion is still being prepared. Pause once preparation finishes, then check tracks, channels and drum mapping in **MIDI settings**. Confirm changes with **Apply settings**.
2. **Listen.** Start with the built-in drums or choose **Files / Audio → Performance audio → Load WAV**. The recording replaces the drums. Check a hit near the start, a fill and the ending.
3. **Frame the performance.** Open **Piano roll → Camera** on desktop or **Edit → Edit shot** on a phone. Select a shot, drag to frame it and choose **Pin to shot** to keep it when regenerating the sequence.
4. **Save your work.** Pause and choose **Files / Audio → Save project** to create an editable `.drumvrm.json` file. **Export → Export video** produces a 1280 × 720 video at 30 fps.

**To reopen a project**, keep the original MIDI, any audio and model files, and the same WASM engine build. Use the matching [release](https://github.com/postmelee/drum-vrm/releases) or start a new performance from the MIDI. [Project compatibility](docs/projects.md#reopen-a-project)

## Explore the studio

| I want to… | Start here |
| --- | --- |
| Play from a YouTube or Songsterr link | [Links, bookmarks and preview audio](docs/projects.md#start-with-a-link-or-bookmark) |
| Change the performer without changing the part | [Character models](docs/models.md) and [seat, kit and contact points](docs/calibration.md) |
| Check a difficult passage or change the playing hand | [Piano roll and analysis](docs/calibration.md#inspect-a-problem-passage) |
| Match a recording or adjust individual hits | [WAV sync and corrections](docs/export.md#align-a-wav) |
| Edit cuts, lock shots or follow a crash | [Camera track](docs/projects.md#edit-the-camera-track) |
| Choose the view, lighting and sound for a video | [Video export](docs/export.md#export-a-video) |

YouTube and tab audio are for preview. Use a performance WAV to include your recording in a video. See [all guides](docs/README.md).

## How it works

Our goal is to let musicians direct a whole concert, one part at a time. You should be able to change a bass fingering, keep the drummer’s edits and film the same chorus from a different angle.

| Where to start | What you can do today |
| --- | --- |
| **Drum Studio** · [web app](https://postmelee.github.io/drum-vrm/?lang=en) | Play a MIDI file, align a WAV, adjust the performance and save a solo project or video. |
| **[String Studio](specs/architecture/band-strings.md)** · local build | Edit guitar or bass fingering and picking against the recording. Save each track separately. |
| **[Band Studio](specs/architecture/band-stage.md)** · local build | Stage a Guitar Pro score with VRM performers, a singer and an optional audience. Direct cuts and export a concert with the supplied mix. |

The diagram shows the local workflow. Dashed lines mark future work. You can start a concert directly from the score and recording. The part editors are optional.

```mermaid
flowchart TB
  P["Shared concert project · planned"] -.-> T["Score, audio and timeline"]
  P -.-> C["Cast, VRMs and instruments"]
  P -.-> V["Vocal Studio · proposed"]
  P -.-> D
  P -.-> S
  D["Drum Studio"] -->|Drum part| R["Shared performance runtime"]
  S["String Studio"] -->|Guitar or bass part| R
  V -.-> R
  T --> R
  C --> R
  R --> B["Band Studio"]
  B --> L["Venue, lights and audience"]
  B --> A["Automatic and edited shots"]
  B --> X["Preview and video"]
  classDef core fill:#dbeafe,stroke:#2563eb,color:#10244b
  classDef upcoming fill:#ffedd5,stroke:#c65d16,color:#5f280b,stroke-dasharray:4 3
  class P,V upcoming
  class R,B core
```

Rust plans drum motion and assigns fingers to the written TAB. WebAssembly exposes both planners to the browser. Three.js puts each performer on the stage at the requested time. The [architecture overview](specs/architecture/overview.md#one-stage-for-independent-parts) follows a frame from the recording to the camera.

**Next goal.** Reopen the whole show with the same parts, cast, instruments, stage, cuts and playhead, then render that exact setup. Today, keep the part and cut files. Changes in an open tab do not update the standalone HTML used by the command-line renderer. [Project direction](specs/requirements.md#local-ensemble-and-direction)

[Technical design](specs/README.md) · [Development and testing](docs/handoff.md) · [Open issues](https://github.com/postmelee/drum-vrm/issues)

## Supported files and browsers

Your browser processes MIDI, WAV and model files on your device without uploading them to a server.

| File | Formats and limits |
| --- | --- |
| MIDI | `.mid` or `.midi` (SMF 0 or 1 with PPQ timing). Up to 10 MiB, 512 tracks and 200,000 events. The selected tracks can span up to 7 minutes and contain up to 50,000 supported hits. |
| [WAV](docs/export.md) | Mono or stereo PCM or floating-point audio. Up to 100 MiB and 7 minutes. Adjust the start time by up to 300 seconds in either direction. |
| [Character](docs/models.md#supported-files) | Self-contained VRM 0.0 or 1.0, including VRM inside ZIP (up to 1 GiB). VRM up to 256 MiB must fit 50 MiB after optimization. Rigged binary FBX 7.4 or 7.5 up to 50 MiB. |
| [Drum model](docs/calibration.md#replace-drum-bodies-while-keeping-hardware) | Static GLB 2.0 with embedded resources. Up to 25 MiB. |

Preparing a full song can take tens of seconds. Dense scores can reach the [motion planning limit](specs/architecture/engine-contract.md#preparation-and-worker-boundary) even for small files. Fast passages, body proportions and clothing can cause abrupt movements or visible overlap with the drums.

The app requires WebGL, WebAssembly and Web Audio. Video export also requires WebCodecs and HTTPS or localhost. Depending on the browser and operating system, the app can save MP4 (H.264/AAC) or WebM (VP9 or VP8 with Opus). Videos include 0.5 seconds before the performance and 0.25 seconds after it.

This guide describes the source in this repository. Features may vary between the web app and downloadable releases.

## Local development

Use Node.js 24 or newer, Rust 1.94.1 from [rust-toolchain.toml](rust-toolchain.toml) with `wasm32-unknown-unknown`, and wasm-pack 0.15.0. Dependencies are pinned in `package-lock.json` and `Cargo.lock`.

```sh
npm ci
cargo install wasm-pack --version 0.15.0 --locked
npm run build:wasm
npm run dev
```

Open `/drum-vrm/` on the local URL printed by the server. Choose English, Korean or Japanese on the home page or in the studio. Use `?lang=ko` for Korean, `?lang=ja` for Japanese or `/drum-vrm/?studio=1` to start with an empty studio. `src/wasm/` is generated. Rebuild it after Rust changes with `npm run build:wasm`.

After `npm run build`, run `npm run preview` and open `/drum-vrm/` at the address printed by Vite. For optional shared timing, run `npm run sync:server` and set `VITE_SYNC_ORIGIN` to that server’s origin in the development environment.

<details>
<summary>Checks, license notices and production build</summary>

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
npm run typecheck
npm test
npm run docs:check
npm run licenses
npm run build
npm run preview
```

`npm run licenses` generates license notices from installed npm packages, the Rust packages listed in `Cargo.lock` and the original licenses. Run `cargo fetch --locked` or build the Rust code first. Production output is `dist/`, with Vite base path `/drum-vrm/`.

</details>

## Band Studio on your computer

Build WASM and install the packages as above. This separate local workflow
also uses FFmpeg, ffprobe and desktop Chrome. Supply your own Guitar Pro
score with percussion and one to three picked guitar or bass parts, and
a matching MP3 or WAV. Omit `--midi score.mid` to use the score's own
playback events. With a vocal staff the first guitarist sings at a boom mic.
Use `--vocalist solo` during preparation for a separate singer, or pass a
part number such as `--vocalist 2` to give the mic to another player.

```sh
npm run band:prepare -- --tab score.gp --audio mix.mp3 --midi score.mid --name take
npm run band:studio -- take
npm run band:audit -- take
npm run band:render -- take --label Live
npm run band:render -- take --view boards --label Fretboards
```

Open `.local/band.noindex/take/Band Studio.html` in Chrome. Use **All fretboards** to compare parts, edit a cut and choose **Export video** for 720p30. The local renderer defaults to 1080p60. Keep the take and HTML private because they contain the recording and models.

<details>
<summary>Cast performers, edit parts and render a saved cut list</summary>

To cast local VRMs, add `--drummer drums.vrm --player-vrm 1=lead.vrm
--player-vrm 2=rhythm.vrm --player-vrm 3=bass.vrm` to `band:prepare`.
Use the string parts in score order and omit any unused slots. The same
model can play multiple roles. Give a new cast its own take name so
each player's hand, pick and strap fit can be checked side by side.

To use a [corrected drum performance](specs/architecture/drum-part.md),
open the same MIDI in Drum Studio and choose **Files / Audio → Export drum part**.
In Band Studio choose **Drum part → Open part or project…**. You can also
pick an existing `.drumvrm.json` project. **Restore original** returns to
the drums prepared with the score. Both paths keep the band recording and cuts.

For a reusable HTML file, run
`npm run band:studio -- take --drum-part "take.drumpart.json"` before
auditing or rendering. A live selection in a tab leaves the saved HTML unchanged.

To refine guitar or bass, run `npm run string:studio -- take --player 1`
and open `.local/band.noindex/take/String Studio.html` in Chrome.
In [String Studio](specs/architecture/band-strings.md), choose **Pick grip**
to inspect the thumb and index. Press **G** to find palm mutes or power chords.
Change fretting fingers or stroke directions on the TAB and choose **Save part**
for each track. Playback uses the full recording.

In Band Studio for the same take, choose **String parts → Open parts…**
to load several `.stringpart.json` files together. Include each file when
building a movie with corrected drums. Use `--with-strings` to build both
pages together. Under **String parts**, choose **String Studio ↗** for
a track to inspect its grip at the same time and stage position.

```sh
npm run band:studio -- take --with-strings --drum-part take.drumpart.json --string-part lead.stringpart.json --string-part bass.stringpart.json
npm run band:render -- take --view grip --player 1 --label Pick
```

Choose **Stage & gear** to change the guitar, bass and kit. Compatible parts
start with the TL62B, Jazzmaster, 4001 and Ludwig Classic Maple. Run
`npm run --silent band:studio -- --list-instruments` for the IDs and defaults.
For two guitars followed by bass, add `--instruments jazzmaster,tl62b,4001 --kit tama`
to the studio build command to set a different starting lineup. The audit and
renderer inherit it unless you override the corresponding option.

Under **Stage order**, read the positions from the audience's left. For guitar 1
singing with guitar 2 and bass, the bass starts on the left and guitar 2 on
the right. Choose the reverse order and **Apply** to swap the two in place.
To use this order for a movie, run `npm run band:render -- take --stage-order 2,1,3 --label Reverse`
for that track list. The browser keeps changes in the URL. Each number refers
to the original one-based TAB part, including the guitarist at the mic.

For a separate 3D viewer without a take, run
`npm run band:instruments` and open `.local/band.noindex/Instruments.html`
in Chrome. Compare fingerboard finishes, inspect the tuners or save a
static GLB. Switch among [six drum kits](specs/architecture/band-stage.md#instruments)
to inspect the snare, wires, cymbal or pedal from the same camera angle.

The arrows under the TAB show the current stroke and the ones ahead.
Palm-muted attacks use downpicking. Look for **PM** beside the arrow.
Nearby open strokes stay close to the bridge. The bass player turns the
hand and pick together to keep the wrist in line with the forearm.
For two-note power chords, preparation compares each guitarist's hand span
with the distance between stops. The instrument keeps its physical dimensions.
Guitar strums follow the written rhythm, including silent returns between
successive strokes in the same direction. A quick bass line alternates
the pick. Try 0.25× playback to see a grip change or a return in the air.

`band:audit` measures the posed fingers against the wires in Chrome and
writes contact and drum diagnostics to a private JSON file.
For a full 60 fps contact check, run `npm run band:audit -- take --frames`.
The report records peak overlap times for adjacent fingers on both hands,
including rests, contact with both faces of the pick and maximum wrist bend.
**Follow fretboard** tracks one player. For a 1080p60 MP4 with your edits,
add `--cuts path/to/cuts.json` to the first render command and choose a new
label. Add `--pipe` to skip the intermediate H.264 file. [Inputs, shortcuts and limitations](specs/architecture/band-stage.md)

</details>

<details>
<summary>Add an audience, inspect a catch or export loops</summary>

Run `npm run band:studio -- take --audience` to add 228 concertgoers.
The score and recording drive the pit. People enter, collide, regain
their footing and leave as the music changes. Try **Pit overview**,
**Follow collisions**, **Follow dancer** and **Follow catches**. The director keeps the
same edit boundaries. Rebuild without `--audience` for the empty floor.
With an audience, run `npm run band:render -- take --replay auto --replay-lang en`
to see up to six collisions at one-third speed. The silent `Replay.mp4`
shows both the concert and the isolated pair, with a strip for each foot.
Use `npm run band:render -- take --visits auto --replay-lang en` for
`Visits.mp4`. Follow each mint shirt from entry to exit at half speed.

To examine a two-hand catch, run `npm run audience:rim -- take` after
building with `--audience`. Open `.local/band.noindex/take/Hands.html`.
Switch between palms, side and chain with **1**, **2** and **3**. Use
**Nearby** to see who blocks the elbow after release. **GLB** saves the
group through recovery at real speed. Check both sleeves from the first
reach until the back row recovers with
`npm run audience:sleeves:check -- take --fps 240 --group`. See
[catch mechanics and checks](specs/architecture/rim-support.md).

To [follow one person](specs/architecture/rim-support.md#follow-a-listener), run
`npm run audience:focus -- take` and open `.local/band.noindex/take/Focus.html`.
Choose an assigned gesture or catch, zoom to the chest and toggle the
arm fit and skeleton at the same recording time.

Run `npm run audience:live` and `npm run audience:live:check` for silent
loops. Open `.local/audience.noindex/Live/Pit Room.html` or play `Club.glb`
on repeat in a 3D scene. With `--motion`, full-body clips go in `Loops/`
and upper-body rotations in `Layers/`. To combine them, pass
`--mix StepName+UpperName` for each [pair](specs/architecture/rim-support.md#combine-a-step-and-an-upper-body-movement)
and open `Pairs.html`. The [audience guide](specs/architecture/band-stage.md)
covers extracting motion from a local video, sharing it across the
crowd with `--motion`, keeping footwork for upper-body clips, inspecting
individual collisions, exporting the entrants and solo clips, and building
the original six-person `Pit.glb` with `npm run audience:build`.

</details>

## Research and licenses

The project develops its own motion rules using **Keiichi Nagata’s [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), grip instruction and animation research. See [performance foundations](docs/performance-foundations.md), the [research sources and terms of use](docs/research/references.md) and [recorded drummer MIDI studies](docs/research/drummer-midi.md). Citation does not imply endorsement.

- Original code is [MIT](LICENSE). [Distribution notices](public/licenses.txt) list dependencies, versions, sources, licenses, the Mediabunny and `@coderline/alphatab` MPL-2.0 corresponding-source links, and the adapted MIT `src/songsterr-converter/` notice.
- [Drum assets](public/models/README.md) retain Innerscene’s CC0 and Batoski and smoj’s CC BY 3.0 provenance, credits and adaptations.
- [`투명소녀1.mid`](public/demos/transparent-girl-1-provenance.json) has separate permission for distribution with this project. MIT does not cover the song.
- The [Jungle Pocket model](public/characters/jungle-pocket-provenance.json) on the home page is for noncommercial use only. The [Almond Eye performance excerpt](public/demos/transparent-girl-1-excerpt-provenance.json) and its soundtrack are outside the MIT license.
- [Bundled VRM samples](docs/models.md#bundled-character-presets) have individual terms. Add credits yourself when publishing videos with Seed-san, Low-Poly Godette or Unity-chan · Sporty.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) by 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan License](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- External sound samples, motion datasets and ML weights are excluded. Check data and weight licenses separately from paper licenses.
