# Drum VRM

**English** · [한국어](README.ko.md)

Turn drum MIDI from a DAW into a video of a 3D drummer, directly in your browser. Rust/WASM plans the performance; Three.js renders the drummer and kit.

**[Try the app](https://postmelee.github.io/drum-vrm/?lang=en) · [Documentation](docs/README.md) · [Technical design](specs/README.md)**

## Features

- Upload MIDI, select tracks and channels, and review a piano roll with bars, beats and notes.
- Automatically compare General MIDI, Logic Drum Kit Designer (GM mode), and Songsterr Downloader mappings on MIDI import, or select one manually, retain source events, and inspect count-in, hi-hat control and unassigned-hit diagnostics.
- Play, pause, reset and seek with synthesized drums or a local WAV replacement.
- Choose the reference skeleton, a bundled VRM 1.0 sample or your own VRM/FBX. **Shared skeleton** keeps the prepared performance and kit when switching models. Set a [browser default](docs/models.md#browser-default) for the next visit. The loopback development app can also select a [private local preset](docs/models.md#private-local-presets) at startup.
- Choose **Fit to character** to recalculate the seat, kit and motion for the model. Undo fitting or adjust contacts and palm direction manually. Replace drum bodies while keeping shared stands and pedals.
- Choose Studio, Vintage or Electronic procedural kits, or models by Innerscene, Batoski and smoj.
- Use a white/black workspace, focused settings and a separate Analysis panel, stage/front/top/player views and optional hit feedback. Task results appear in shared toasts; the toolbar bell reopens session history and unresolved notices.
- Export 1280 × 720 video at 30 fps with the selected audio as MP4 or WebM, depending on browser codecs.
- Inspect individual source notes, omit a mistaken strike or choose its hand without rewriting the MIDI. Review measured contact errors and stick paths.
- Save a local project with interpretation, appearance, calibration, audio offset and view settings; relink original files when reopening.
- Process selected MIDI, WAV and models in the browser without automatically uploading them.

### Which version am I using?

| Version | Availability |
| --- | --- |
| Repository / local build | Includes VRM 0.0/1.0 and mapped FBX local import and the MIDI interpretation, phrase planning, body/kit fitting, motion inspection, WAV and local-project features described here. See the separate Pages row for the public build. |
| [Pages build](https://postmelee.github.io/drum-vrm/) | The [last recorded publication](https://github.com/postmelee/drum-vrm/pull/64#issuecomment-6483189872) is the PR #64 batch at `6dea42f`. The [earlier hardware batch](docs/verification/detailed-hardware.md) has its own verification record. |
| [Tagged v0.2.0](https://github.com/postmelee/drum-vrm/releases/tag/v0.2.0) | Historical release: MIDI playback/export, reference skeleton, procedural/Innerscene kits and static drum GLB replacement. [Original verification](docs/verification/studio-0.2.md). |

The guides describe this repository build. Check the deployed commit before assuming a newer local change is public; detailed development checks remain in the linked [verification records](docs/README.md#verification).

## Use the app

The interface defaults to English and remembers your language choice when browser storage is available. Use **EN / 한국어** in the toolbar to switch languages without reloading your files or losing the current playback position. Direct links: [English](https://postmelee.github.io/drum-vrm/?lang=en) · [한국어](https://postmelee.github.io/drum-vrm/?lang=ko).

1. Open **Files / Audio** and choose a `.mid`/`.midi` file, or expand **Demo**, choose a [demo score](docs/calibration.md#try-a-demo-score), and press **Load**. The initial **Prepare demo** button uses the 12-second Posture study; [review it with the three public characters](docs/models.md#compare-the-same-performance-across-models).
2. Review tracks, channels and mapping under **MIDI settings**; diagnostics are in **Analysis**. Count-in and short open/close hi-hat interpretation are explicit policies, offered when relevant notes exist; the app does not claim to identify the producing DAW. Press **Apply settings** after changes. New uploads compare all supported mappings by playable-note coverage and prepare with the best candidate. Equivalent ties prefer GM; conflicting ties are marked provisional for review. You can override the choice here. Songsterr Downloader combined/separate named tracks both work; use channel 10 and only the drum tracks. This is a compatibility heuristic, not exporter identification or link importing; see the [mapping limits](specs/architecture/midi-interpretation.md#songsterr-downloader-compatibility).
3. Press **Play**. Seek on the timeline and use the viewpoint buttons or drag/scroll to adjust the camera. **Player** view locks rotation, panning and zoom; closing drum editing restores the previous view.
   Scrub the song overview or expand **Piano roll** for individual notes. Turn on **Repeat**, move the playhead to each boundary and press **Set start** and **Set end**. Repeat affects preview only.
4. Open **Character** and choose a bundled sample from the dropdown, or use **Import VRM / FBX…** for your own file. [Model choices and terms](docs/models.md); [seat, contact-point and drum-part fitting](docs/calibration.md).
5. In **Files / Audio → Performance audio**, [load a WAV and adjust its start offset](docs/export.md). If available, check the suggested start from tempo markers. Select **Keep WAV ending after MIDI** to include the fade in playback and video.
6. [Save a local project](docs/projects.md) to retain settings and explicit note edits. **Export** remains available for video; the selected audio is included unless **Export without audio** is selected.

Drum appearance changes do not change the sound, and the app does not reproduce the source DAW's instruments. Export adds 0.5 seconds of preparation and a 0.25-second tail: an exactly 30-second song produces 923 frames, approximately 30.7667 seconds.

## Supported input and limits

| Input | Supported boundary |
| --- | --- |
| MIDI | `.mid` / `.midi`, SMF 0/1 with PPQ timing; 10 MiB; 300 seconds across selected tracks; 512 tracks; 200,000 events; 50,000 selected supported hits. |
| WAV | PCM or float, mono/stereo; up to 100 MiB and 300 seconds. Start offset ±300 seconds. [Formats and trimming](docs/export.md). |
| Character | Self-contained VRM 0.0/1.0 or rigged binary FBX 7.4/7.5, up to 50 MiB. FBX supports folder import, remaining-bone dropdowns, a 3D preview, local PNG/JPEG suggestions and automatic file settings/matte/unlit appearance. [Bone, image and format limits](docs/models.md#supported-files). |
| Drum appearance | Self-contained static GLB 2.0 `.glb`, up to 25 MiB; embedded resources, no skinned models. [Preparation and fitting](docs/calibration.md#replace-drum-bodies-while-keeping-hardware). |

Humanoid motion preparation has a separate [6,000-control-time budget](specs/architecture/engine-contract.md#preparation-and-worker-boundary); dense scores may reach it before the MIDI input limits. Setup replanning can be cancelled without losing the current setup.

SMF 2, SMPTE timing and malformed files are rejected with a reason. Unmapped notes are reported and excluded from drum synthesis; supported hits the rig cannot perform retain their original sound, time and source-note display, but do not show an impact effect. The planner does not move notes or stretch bones to hide reach problems.

Motion is rule-based. Dense hits, distant targets, body proportions and clothing can still produce awkward poses or intersections. The [model guide](docs/models.md) distinguishes input acceptance from measured compatibility. Generic humanoid GLB mapping, detailed collision/skin calibration, explicit playing styles, expression controls, higher resolutions and 3D motion export remain future work. Save a project to retain appearance and calibration across sessions; source files must be relinked and exact replay requires the same engine build.

## Local development

Use Node.js 24 or newer, Rust 1.94.1 from [rust-toolchain.toml](rust-toolchain.toml) with `wasm32-unknown-unknown`, and wasm-pack 0.15.0. Dependencies are pinned in `package-lock.json` and `Cargo.lock`.

```sh
npm ci
cargo install wasm-pack --version 0.15.0 --locked
npm run build:wasm
npm run dev
```

Open `/drum-vrm/` on the local URL printed by the server; use `/drum-vrm/?lang=ko` for Korean. `src/wasm/` is generated; rebuild it after Rust changes with `npm run build:wasm`.

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
npm run typecheck
npm test
npm run licenses
npm run build
npm run preview
```

`npm run licenses` generates notices from installed npm dependencies, the Cargo lock graph and original license texts; fetch or build the locked Rust dependencies first. Production output is `dist/`, with Vite base path `/drum-vrm/`.

## Browser and export requirements

The verified target is desktop Chromium on macOS with WebGL, WASM, Web Audio and WebCodecs. Export requires HTTPS or localhost. MP4 (H.264/AAC), WebM (VP9/Opus) and WebM (VP8/Opus) are probed using the actual configuration and a short encode/decode trial. A failed audio combination is not silently accepted as successful silent output.

Codec support depends on browser and OS. PCM and encoded output remain in memory, so longer songs need more memory; the five-minute input limit is not a performance guarantee. Safari, Firefox, mobile and maximum-length performance need separate verification. Hair/clothing dynamics reset to keep seeking and export repeatable.

## How it works

```mermaid
flowchart LR
    MIDI[Drum MIDI] --> Engine[Rust / WASM<br/>analysis and motion plan]
    Engine --> Pose[Pose at a requested time]
    Pose --> Rig[Shared rig adapter<br/>skeleton or VRM]
    Rig --> Scene[Three.js scene]
    Engine --> Synth[Synthesized drums]
    WAV[Local WAV and offset] --> Audio[Selected audio on shared clock]
    Synth --> Audio
    Scene --> Video[Video export]
    Audio --> Video
```

Read the [architecture](specs/architecture/overview.md), [MIDI interpretation contract](specs/architecture/midi-interpretation.md), [body and kit calibration](specs/architecture/calibration.md), [VRM compatibility](specs/architecture/rig-compatibility.md), [performance-expression design](specs/architecture/performance-expression.md), and [dependency rationale](specs/architecture/dependencies.md). [Requirements](specs/requirements.md) describe scope; [issues](https://github.com/postmelee/drum-vrm/issues) track implementation work.

## Research and licenses

Performance research draws on **Keiichi Nagata's [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), other grip instruction and animation research. We design and test our own motion rules from these references. See [performance foundations and source credits](docs/performance-foundations.md) and the [research/reuse register](docs/research/references.md) for authors, source locations and rights boundaries. Technique profiles and a 0–100 visual expression control are planned.

Original project code is [MIT](LICENSE). Third-party materials retain their own terms; citation does not imply endorsement. [Distribution notices](public/licenses.txt) contain versions, sources and license texts, including Mediabunny's MPL-2.0 corresponding-source link. The [bundled drum assets](public/models/README.md) preserve Innerscene's CC0 and Batoski/smoj's CC BY 3.0 provenance, attribution and adaptations. The bundled `투명소녀1.mid` has separate [source and distribution terms](public/demos/transparent-girl-1-provenance.json); permission to distribute it with this project does not place it under MIT. The [bundled VRM samples](docs/models.md#bundled-character-presets) retain their VRM Public License settings and additional terms; Seed-san requires credit. No external sound samples, motion datasets or ML weights are bundled. Paper licenses are not assumed to cover data or weights.
