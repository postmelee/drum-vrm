# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

**English** · [한국어](README.ko.md)

Drum VRM is a free, open-source 3D drum studio that runs in your browser. Open a drum MIDI file to watch a character play the part. Listen with the built-in drum sounds or sync the performance to a WAV recording. You can also edit the camera shots and save a video.

**[Open the app](https://postmelee.github.io/drum-vrm/?lang=en) · [User guides](docs/README.md) · [Technical documentation](specs/README.md) · [Releases](https://github.com/postmelee/drum-vrm/releases)**

![Drum VRM showing the Studio Groove performance, camera track and piano roll](docs/images/studio.png)

*Studio Groove demo · [AvatarSample_B](public/characters/avatar-sample-b-provenance.json) by VRoid Project (© pixiv Inc.)*

## Use the app

Choose **Open studio** on the home page, then press **Play** to watch the 30-second **Studio Groove** demo. For a shorter exercise or a full song, go to **Files / Audio → Demo**, select **Posture study** (12 seconds) or **Transparent Girl 1** and press **Load**. [About the demos](docs/calibration.md#try-a-demo-score)

### Start with a link, bookmark or tab audio

Choose **Play your song** and paste a YouTube or Songsterr link, or select **How to play** to watch the silent bookmark walkthrough and jump between steps. Drag **Drum VRM** to your browser's bookmarks bar once. When viewing a Songsterr drum tab, click the **Drum VRM** bookmark to open Studio in a new tab with a non-blocking bottom-left sync dock (leaving the 3D camera and controls usable while loading) and automatic detection of any linked YouTube video. If saved sync timing exists—or if you drop an audio file while loading—Studio plays the YouTube video and 3D drummer together immediately; otherwise it starts with built-in drums while keeping the bottom-left sync dock ready. You can also drop a drum MIDI directly on the import section or choose **Open MIDI**.

To play in sync with YouTube or refine beat and tempo alignment, drop an MP3, WAV, M4A or FLAC recording (12 seconds to 7 minutes, up to 100 MiB) onto the bottom-left sync dock or stage, or choose **YouTube sync** / **Precise sync · MP3/WAV**. Studio analyzes the waveform in your browser and switches in place to synced YouTube co-playback (with one-click **Save sync**), or plays the synced audio in this tab when no video is linked. You can also manage audio in **Files / Audio → Open MP3 in this tab** or **Auto-sync from audio**. Remove tab audio, reload or close the tab to release it. Projects and video exports exclude this preview. [Save and restore timing](docs/projects.md)

### Open your own music

1. Choose **Import → Open MIDI** on the home page or **Files / Audio → Import MIDI** in the studio.
2. In **MIDI settings**, check the drum tracks, channels and instrument mapping. Choose **Apply settings** if you make changes.
3. Press **Play** and expand **Piano roll** to see the notes for each instrument. To loop a passage, turn on **Repeat**, move to each boundary and choose **Set start** and **Set end**. The loop applies only to the preview.

To play along with a recording, choose **Files / Audio → Performance audio → Load WAV**. The WAV replaces the built-in drum sounds. Adjust the start time and choose **Apply audio settings**. If the recording continues after the last MIDI note, enable **Keep WAV ending after MIDI**. [How to sync a WAV](docs/export.md)

### Compare snare strokes

After opening a MIDI, choose **Files / Audio → Analyze drum audio**. Select a local recording, preferably isolated drums (12 seconds to 7 minutes, up to 100 MiB).

1. Open **Review strokes** or select a timeline marker. The camera frames the hands and snare.
2. Choose **Original**, **Flam** (alternate hands) or **Double** (same hand). The choice applies immediately and previews twice. Use **Play / Pause** or Space to pause and resume. Turn on **Repeat preview** for continuous playback.
3. Drag the waveform to inspect a frame. Choose **Adjust** to change the gap and rebound. **Original** removes that edit. Close with **×** or Esc to return to the song position and camera.

[Stroke choices](specs/architecture/project-format.md#snare-stroke-review) affect playback and video. The project saves the choices. Reattach the reference to hear it again. The recording stays out of the export mix.

### Choose a character and set up the drums

- In **Character**, select one of ten presets or choose **My models → Import VRM / ZIP / FBX** to open your own model. Use **Discover** to [add models from VRoid Hub](docs/models.md#save-models-from-vroid-hub).
- **Shared skeleton** keeps the performance and kit layout when you switch characters. Choose **Motion → Fit to character** to adjust the seat, drums and movement to the character’s proportions.
- Adjust the seat in **Character**. In **Drums**, [move the contact points](docs/calibration.md) or change the look of the kit.
- In **Analysis**, [review difficult passages](docs/calibration.md#inspect-a-problem-passage), change which hand plays a note or skip a hit without editing the original MIDI.

### Edit the camera track

**Director** switches camera angles as the song plays. To stay with one view, choose an angle such as **Front**, **Top** or **Player**. On a phone, changing the angle in **View** mode leaves your saved shots and exported video unchanged.

1. Open **Piano roll → Camera** on desktop or **Edit → Edit shot** on a phone.
2. Select a shot and drag the scene to frame it. Choose **Pin to shot** to lock the view and both ends of the shot.
3. **Regenerate** creates a new sequence for all unlocked shots, including ones you edited by hand. Use **Undo** and **Redo** to compare the results.

**Crash focus** follows a strong crash from the cymbal to the drummer’s face. Drag the marker on the camera track to time the shift, or choose **Shot → Crash focus** to add it yourself.

[How to edit focus, split shots, move cuts and save views](docs/projects.md#edit-the-camera-track)

### Save a project or export a video

**Files / Audio → Save project** saves notes, edits and settings in a `.drumvrm.json` file. [Reopening a project](docs/projects.md) requires the same engine build. Keep the original MIDI, audio and model files with your project. If you switch engines, you’ll need to import the original MIDI and reapply your edits.

In **Export**, choose **Follow camera track** to use your shot sequence or select a fixed view. Choose **Space → Studio** for studio lighting and shadows. You can also enable **Motion blur**.

**Export video** saves a 1280 × 720 video at 30 fps with the selected audio. Choose **Export without audio** for a silent video.

## Supported files and browsers

Your browser processes MIDI, WAV and model files on your device without uploading them to a server.

| File | Formats and limits |
| --- | --- |
| MIDI | `.mid` or `.midi` (SMF 0 or 1 with PPQ timing). Up to 10 MiB, 512 tracks and 200,000 events. The selected tracks can span up to 7 minutes and contain up to 50,000 supported hits. |
| [WAV](docs/export.md) | Mono or stereo PCM or floating-point audio. Up to 100 MiB and 5 minutes. Adjust the start time by up to 300 seconds in either direction. |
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

After building, run `npm run preview -- --port 5503` to check the static site. To test optional shared timing, run `npm run sync:server` and set `VITE_SYNC_ORIGIN=http://localhost:5420` in the development environment.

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

## How it works

Rust interprets MIDI and builds a `PerformancePlan`. The WASM evaluator computes the pose at a requested song time, so playback, seeking and video export can follow the same motion. In Three.js, a `RigAdapter` adapts the pose to the built-in skeleton or a VRM or FBX character. The selected WAV or synthesized drums use the same playback position.

See the [architecture diagram](specs/architecture/overview.md), [MIDI interpretation](specs/architecture/midi-interpretation.md), [body and kit calibration](specs/architecture/calibration.md), [rig compatibility](specs/architecture/rig-compatibility.md) and [dependency choices](specs/architecture/dependencies.md).

## Research and licenses

The project develops its own motion rules using **Keiichi Nagata’s [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), grip instruction and animation research. See [performance foundations](docs/performance-foundations.md), the [research sources and terms of use](docs/research/references.md) and [recorded drummer MIDI studies](docs/research/drummer-midi.md). Citation does not imply endorsement.

- Original code is [MIT](LICENSE). [Distribution notices](public/licenses.txt) list dependencies, versions, sources, licenses, the Mediabunny and `@coderline/alphatab` MPL-2.0 corresponding-source links, and the adapted MIT `src/songsterr-converter/` notice.
- [Drum assets](public/models/README.md) retain Innerscene’s CC0 and Batoski and smoj’s CC BY 3.0 provenance, credits and adaptations.
- [`투명소녀1.mid`](public/demos/transparent-girl-1-provenance.json) has separate permission for distribution with this project. MIT does not cover the song.
- The [Jungle Pocket model](public/characters/jungle-pocket-provenance.json) on the home page is for noncommercial use only. The [Almond Eye performance excerpt](public/demos/transparent-girl-1-excerpt-provenance.json) and its soundtrack are outside the MIT license.
- [Bundled VRM samples](docs/models.md#bundled-character-presets) have individual terms. Add credits yourself when publishing videos with Seed-san, Low-Poly Godette or Unity-chan · Sporty.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) by 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan License](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- External sound samples, motion datasets and ML weights are excluded. Check data and weight licenses separately from paper licenses.
