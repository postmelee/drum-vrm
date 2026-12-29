# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

**English** · [한국어](README.ko.md)

Turn a drum MIDI file into a 3D performance in your browser. Choose a character, play along with a recording, direct the camera and export a video. Drum VRM is free and open source.

**[Try an interactive demo](https://postmelee.github.io/drum-vrm/?demo=1&lang=en) · [Open your own MIDI](https://postmelee.github.io/drum-vrm/?lang=en#import) · [User guides](docs/README.md)**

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

## How it works

Rust interprets MIDI and builds a `PerformancePlan`. The WASM evaluator computes the pose at a requested song time, so playback, seeking and video export can follow the same motion. In Three.js, a `RigAdapter` adapts the pose to the built-in skeleton or a VRM or FBX character. The selected WAV or synthesized drums use the same playback position.

[Technical design](specs/README.md) · [Development and testing](docs/handoff.md) · [Open issues](https://github.com/postmelee/drum-vrm/issues)

## Research and licenses

The project develops its own motion rules using **Keiichi Nagata’s [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), grip instruction and animation research. See [performance foundations](docs/performance-foundations.md), the [research sources and terms of use](docs/research/references.md) and [recorded drummer MIDI studies](docs/research/drummer-midi.md). Citation does not imply endorsement.

- Original code is [MIT](LICENSE). [Distribution notices](public/licenses.txt) list dependencies, versions, sources, licenses, the Mediabunny and `@coderline/alphatab` MPL-2.0 corresponding-source links, and the adapted MIT `src/songsterr-converter/` notice.
- [Drum assets](public/models/README.md) retain Innerscene’s CC0 and Batoski and smoj’s CC BY 3.0 provenance, credits and adaptations.
- [`투명소녀1.mid`](public/demos/transparent-girl-1-provenance.json) has separate permission for distribution with this project. MIT does not cover the song.
- The [Jungle Pocket model](public/characters/jungle-pocket-provenance.json) on the home page is for noncommercial use only. The [Almond Eye performance excerpt](public/demos/transparent-girl-1-excerpt-provenance.json) and its soundtrack are outside the MIT license.
- [Bundled VRM samples](docs/models.md#bundled-character-presets) have individual terms. Add credits yourself when publishing videos with Seed-san, Low-Poly Godette or Unity-chan · Sporty.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) by 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan License](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- External sound samples, motion datasets and ML weights are excluded. Check data and weight licenses separately from paper licenses.
