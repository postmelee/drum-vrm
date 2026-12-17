# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

**English** · [한국어](README.ko.md)

Drum VRM is a free, open-source 3D drum studio. Open a drum MIDI file in your browser to see a character play the part. Use the built-in drum sounds or sync the performance to a WAV file, choose a camera view and export a video. MIDI, WAV and character files stay on your device.

**[Open the app](https://postmelee.github.io/drum-vrm/?lang=en) · [한국어로 실행](https://postmelee.github.io/drum-vrm/?lang=ko) · [Guides](docs/README.md) · [Technical design](specs/README.md)**

![Posture study on the reference skeleton in the repository build of Drum VRM](docs/images/studio-v49.png)

*The studio shown here uses [Drum VRM v0.3.0](#which-version-am-i-using) with motion planner v49.*

## Direct a performance in the local v0.4.0 candidate

Choose **Import → Open MIDI** on the home page to load a file. **Open studio** starts with the 30-second Studio Groove demo. In **Files / Audio**, load a WAV to use a recording in place of the synthesized drums.

**Director** follows the music. On phones, **View** lets
you try camera angles without changing shots. Switch to **Edit** → **Edit shot**
to select shots and fine-tune their edges. On desktop, open **Piano roll**.
In the editor, drag the stage and choose **Pin to shot** to keep a view.
**Regenerate** tries new angles for unlocked shots each time. Choose a fixed
view to inspect the motion. In **Export**, choose **Follow camera track** to export the sequence.
See [editing and saving shots](docs/projects.md#edit-the-camera-track).
The [release notes draft](docs/studio-0.4.md) covers motion, camera editing and project compatibility. This candidate is awaiting review.

## Use the app

**Short demo.** In **Files / Audio → Demo**, select **Posture study · 12 s**, then **Load** and **Play**. Open **Character** to [compare the same performance](docs/models.md#compare-the-same-performance-across-models) on AvatarSample_B, Seed-san and Twist.

In the public app, **Character** offers **nine presets**, including Unity-chan · Sporty. Only the selected model downloads. You can also [save VRoid Hub downloads in this browser](docs/models.md#save-models-from-vroid-hub).

Use **Character → Discover** to download and connect original VRMs. Choose **My models** to reopen or manage saved characters.

**Full song.** In **Files / Audio → Demo**, choose **Transparent Girl 1 · 3 min 13 s** and press **Load**. The [arrangement](docs/calibration.md#try-a-demo-score) has 1,720 strikes and ends on both crashes and the kick. The demo uses synthesized drums. Supply your own WAV for a recorded soundtrack.

### Use your own music

1. **Import MIDI.** Choose a `.mid` or `.midi` file. Check the drum tracks, channels and mapping in **MIDI settings**. Press **Apply settings** after changes.
2. **Review the part.** Press **Play** and seek on the timeline. Expand **Piano roll** to see bars, beats and notes. To loop a passage, turn on **Repeat**, move to each boundary and press **Set start** and **Set end**. The loop applies only to preview.
3. **Choose a drummer.** Keep the reference skeleton, select a sample or use **Character → My models → Import VRM / FBX…**. The default **Shared skeleton** reuses the performance and kit when you change characters. Switch to **Motion → Fit to character** to recalculate the seat, kit and motion for one body.
4. **Sync a recording.** Under **Files / Audio → Performance audio**, choose **Load WAV…**. A WAV replaces the synthesized drums. Adjust the start position, select **Keep WAV ending after MIDI** for a longer fade, then press **Apply audio settings**. [Check the timing](docs/export.md) at the beginning and end.
5. **Save or export.** [Save project](docs/projects.md) writes a local `.drumvrm.json` with note data, edits and settings. Keep the original files and matching engine build to reopen it. **Export → Export video** renders 1280 × 720 at 30 fps with your selected audio. Choose **Export without audio** for a silent video.

The home page uses Korean for Korean browsers and English otherwise, unless a link or saved preference specifies a language. **EN / 한국어** changes languages without disturbing files or playback position. The browser remembers the choice when storage is available.

## Playing and inspecting the drums

- **Hand and foot movement.** The planner looks ahead across a phrase to assign hands, prepare the next strike and follow the rebound. It preserves MIDI timing and bone lengths. The kick and hi-hat use separate pedals.
- **Stick contact.** The engine checks whether the kit and available time allow [snare rimshots, cross-stick grips and hi-hat edge strikes](specs/architecture/performance-expression.md#stroke-articulation). Moving cymbals respond to strike position and velocity, including repeated strikes during a swing.
- **MIDI interpretation.** Imports compare General MIDI, Logic Drum Kit Designer (GM mode) and Songsterr Downloader by playable-note coverage. Equivalent ties favor GM. Review conflicting ties, count-ins and short open/close hi-hat pairs in **MIDI settings**. For [Songsterr Downloader files](specs/architecture/midi-interpretation.md#songsterr-downloader-compatibility), select only drum tracks and channel 10. The app reads exported files and cannot identify the source DAW or import a link.
- **Corrections.** In [Analysis](docs/calibration.md#inspect-a-problem-passage), inspect unassigned hits, marker errors and stick paths. Omit a strike or choose a hand without changing the original MIDI. The toolbar bell reopens session messages and outstanding warnings.
- **Stage and kit.** Orbit in **Stage** or compare **Front**, **Top**, both sides and the fixed **Player** view. Toggle hit feedback and switch between light and dark backgrounds. [Adjust the seat, contacts and palm direction](docs/calibration.md) or undo a fit. Choose Studio, Vintage, Electronic or models by Innerscene, Batoski and smoj. Changing drum bodies keeps the shared hardware and leaves audio unchanged.

In this checkout, **Character → Head and eye movement** anticipates the next
stroke and follows strong beats. Choose **Export → Space → Studio** for a
rug, soft self-shadows and a subtle rim on supported surfaces. With a lit
imported character, watch the sticks cast shadows on the drumheads and
the player cast a shadow on the seat. For FBX,
choose **Character → Material → Matte lighting** for gentle shading or
**Texture only** to keep painted colors independent of the light.
**[Motion blur](docs/export.md)**
retains the stick outline in exported video. Use Clean and leave blur off to
inspect contact.

## Which version am I using?

| Build | What it covers |
| --- | --- |
| Local v0.4.0 candidate | [Planner v62](docs/verification/snare-swings.md) refines snare strokes, wrist motion and elbow transitions. The [updated kit](docs/verification/ride-reach.md) brings the ride closer. The studio adds automatic camera direction and a shot editor. |
| [Public app on Pages](https://postmelee.github.io/drum-vrm/) | [`faf021d`](https://github.com/postmelee/drum-vrm/commit/faf021d3889030d8db35593a49e508e67494c9a0) offers nine presets and links to 18 VRoid Hub models. Unity-chan · Sporty appears in both lists. [Pages deployment record](docs/verification/character-presets.md#guided-character-library-on-pages). |
| [v0.3.0 archive](https://github.com/postmelee/drum-vrm/releases/tag/v0.3.0) | The download and its SHA-256 checksum cover the earlier build at [`6b8a70d`](https://github.com/postmelee/drum-vrm/commit/6b8a70d0cffd2082b18bcf32ac101ae6179fa4e7). It includes AvatarSample_B, Seed-san and Twist, **Shared skeleton**, repeat playback and WAV endings. |
| [Tagged v0.2.0](https://github.com/postmelee/drum-vrm/releases/tag/v0.2.0) | [Historical release](docs/verification/studio-0.2.md) with MIDI playback and export, the reference skeleton, procedural and Innerscene kits and static GLB replacement. |

**Before upgrading**, keep your original MIDI, any linked assets and the build used to save your [project](docs/projects.md). Opening a saved project requires the same WASM engine. To move to a different engine, prepare the MIDI again and reapply your edits.

## Supported input and limits

| Input | Supported boundary |
| --- | --- |
| MIDI | `.mid` / `.midi`, SMF 0/1 with PPQ timing. Up to 10 MiB, 300 seconds across selected tracks, 512 tracks, 200,000 events and 50,000 selected supported hits. |
| WAV | Mono or stereo PCM or float, up to 100 MiB and 300 seconds. Start offset ±300 seconds. [Formats and trimming](docs/export.md). |
| Character | Self-contained VRM 0.0/1.0 or rigged binary FBX 7.4/7.5, up to 50 MiB. FBX supports folder import, manual bone mapping, a 3D preview, local PNG/JPEG suggestions and automatic, matte and unlit appearance modes. [Bone, image and format limits](docs/models.md#supported-files). |
| Drum appearance | Static GLB 2.0 (`.glb`) with embedded resources, up to 25 MiB. Skinned models are unsupported. [Preparation and fitting](docs/calibration.md#replace-drum-bodies-while-keeping-hardware). |

Dense scores can reach the [6,000 control times](specs/architecture/engine-contract.md#preparation-and-worker-boundary) allowed for humanoid motion before reaching the MIDI input limits. You can cancel replanning without losing the current setup.

SMF 2, SMPTE timing and malformed files are rejected with a reason. Unmapped notes are reported and excluded from drum synthesis. Supported hits the rig cannot perform retain their original sound, time and source-note display, but do not show an impact effect. The planner reports unreachable strikes.

A full song can take tens of seconds to prepare. Fast passages, distant targets, clothing and differing body proportions can still cause abrupt motion or overlap. Check the rendered pose as well as the contact markers. [Verification records](docs/README.md#verification) document the tested scores and models.

For later visits, choose a [browser default](docs/models.md#browser-default). The local development server can also load [private presets](docs/models.md#private-local-presets). A saved project uses its own model.

## Browser and export requirements

The verified target is desktop Chromium on macOS with WebGL, WASM, Web Audio and WebCodecs. Use HTTPS or localhost for export. The app tests MP4 (H.264/AAC) and WebM (VP9/Opus or VP8/Opus) with a short encode/decode trial. It reports audio failures. Actual support depends on the browser and OS.

Video includes 0.5 s of preparation and a 0.25 s tail. A 30-second score produces 923 frames, about 30.77 s. Hair and clothing dynamics reset for repeatable seeking and export. Audio and encoded output stay in memory. Safari, Firefox, mobile and maximum-length performance need separate verification.

## Local development

Use Node.js 24 or newer, Rust 1.94.1 from [rust-toolchain.toml](rust-toolchain.toml) with `wasm32-unknown-unknown`, and wasm-pack 0.15.0. Dependencies are pinned in `package-lock.json` and `Cargo.lock`.

```sh
npm ci
cargo install wasm-pack --version 0.15.0 --locked
npm run build:wasm
npm run dev
```

Open `/drum-vrm/` on the local URL printed by the server. Use `/drum-vrm/?lang=ko` for Korean or `/drum-vrm/?studio=1` to start with an empty studio. `src/wasm/` is generated. Rebuild it after Rust changes with `npm run build:wasm`.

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

`npm run licenses` generates notices from installed npm dependencies, the Cargo lock graph and original license texts. Fetch or build the locked Rust dependencies first. Production output is `dist/`, with Vite base path `/drum-vrm/`.

## How it works

Rust interprets MIDI and builds a `PerformancePlan`. The WASM evaluator computes the pose at a requested song time, so playback, seeking and video export can follow the same motion. A `RigAdapter` applies the pose to the measured skeleton, VRM or FBX in Three.js. The selected WAV or synthesized drums share the song clock.

See the [architecture diagram](specs/architecture/overview.md), [MIDI interpretation](specs/architecture/midi-interpretation.md), [body and kit calibration](specs/architecture/calibration.md), [rig compatibility](specs/architecture/rig-compatibility.md) and [dependency choices](specs/architecture/dependencies.md).

## Roadmap

[Future studio work](specs/requirements.md#studio-direction-and-development-principles) includes separate bass and guitar parts on one stage, and eventually DAW integration. Technique profiles, expression controls, generic humanoid GLB mapping, finer skin clearance, higher resolutions and 3D motion export also remain future work. [Issues](https://github.com/postmelee/drum-vrm/issues) track implementation.

## Research and licenses

The project develops its own motion rules using **Keiichi Nagata’s [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), grip instruction and animation research. See [performance foundations](docs/performance-foundations.md), the [research and reuse register](docs/research/references.md) and [recorded drummer MIDI studies](docs/research/drummer-midi.md). Citation does not imply endorsement.

- Original code is [MIT](LICENSE). [Distribution notices](public/licenses.txt) list dependencies, versions, sources, licenses and the Mediabunny MPL-2.0 corresponding-source link.
- [Drum assets](public/models/README.md) retain Innerscene’s CC0 and Batoski and smoj’s CC BY 3.0 provenance, credits and adaptations.
- [`투명소녀1.mid`](public/demos/transparent-girl-1-provenance.json) has separate permission for distribution with this project. MIT does not cover the song.
- [Bundled VRM samples](docs/models.md#bundled-character-presets) have individual terms. Add credits yourself when publishing videos with Seed-san, Low-Poly Godette or Unity-chan · Sporty.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) by 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan License](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- External sound samples, motion datasets and ML weights are excluded. Check data and weight licenses separately from paper licenses.
