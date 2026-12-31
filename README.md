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

1. Choose **Import → Open MIDI** on the home page or **Files / Audio → Import MIDI** in the studio. You can also drop the file. If the browser blocks automatic playback, press **Play**.
2. In **MIDI settings**, check the drum tracks, channels and instrument mapping. Choose **Apply settings** if you make changes. Long scores can start while the app finishes preparing motion. Pause after preparation to edit, save or export.
3. Expand **Piano roll** to see the notes for each instrument. To loop a passage, turn on **Repeat**, move to each boundary and choose **Set start** and **Set end**. The loop applies only to the preview.

**Opening an older project** requires the same WASM engine that saved it. Use the matching [release](https://github.com/postmelee/drum-vrm/releases) or start a new performance from the original MIDI. See [project compatibility](docs/projects.md).

To play along with a recording, choose **Files / Audio → Performance audio → Load WAV**. The WAV replaces the built-in drum sounds. Adjust the start time and choose **Apply audio settings**. If the recording continues after the last MIDI note, enable **Keep WAV ending after MIDI**. [How to sync a WAV](docs/export.md)

For changing tempos, choose **Auto-sync tempo to WAV**. Motion and camera cuts follow the recording at its original speed and level. Fast snare and tom fills get a separate timing pass when it improves the match. **Undo tempo sync** restores manual settings.

If drums continue beyond the final MIDI hit, open **Review ending** after sync. **Apply suggested** adds the stronger attacks to the animation. Use **Check hit** to audition uncertain ones individually. **Undo suggested** keeps your individual edits. Save the project before undoing sync or replacing the WAV, as either clears the ending edits.

### Correct a performance using drum audio

Open a MIDI and use **Files / Audio → Load WAV… → Sync & analyze WAV**. If tempo sync is already on, choose **Analyze loaded WAV**. For a reference you only want to audition, choose **Analyze drum audio…** or **Analyze another recording…**. Isolated drums work best (12 seconds to 7 minutes, up to 100 MiB).

After analysis, try **Apply recommendations** and **Undo recommendations** at the same point in the song. The first sync stays in place. The button appears when there are supported changes. **Key passages** opens up to five optional comparisons, including ambiguous flams or doubles. **Fine-tune** opens the full timeline. Save the project to keep your choices.

1. In **Performance corrections → Dynamics**, pick all instruments or hi-hat, snare, toms, cymbals, kick or hi-hat pedal. Adjust mix, contrast and rebound. Hold **Hold original** to compare. Choose **Apply** for the selected group.
2. In **Review**, filter by Snare (Flam or Double), Missing hit, Remap or Pedals. Use the arrows or timeline markers. A choice takes effect immediately and plays twice from the same camera angle. Use **Adjust** for spacing and rebound or drum and hit strength. **Original** removes the edit.
3. Drag the waveform to scrub. Space plays or pauses. Enable **Repeat preview** for continuous playback. Close with **×** or Esc to restore the song position and camera.

Use **Kick patterns → Apply kicks** for recurring offbeats. **Undo kicks** preserves individual choices. **Rolls** lets you audition an extra or skipped snare or tom stroke. Check uncertain metal sounds under **Hats & cymbals**. With a reliable tempo match, both flam or double contacts can follow the recording. Adjusting its gap manually overrides the match.

Use **Dynamics → Ghost notes** to soften supported quiet strokes. Under **Review → Roll density**, compare Original, Soft hit and Skip hit. Switch between the group and one hit with the count button. **Remap** also compares isolated toms in this recording. Under **Unmatched**, switch between **Strong** and **Soft + pairs** to include quiet attacks and closely spaced snare hits. Use the arrows to audition differences. The app checks the original recording before suggesting omissions. A protected hit may appear under Ghost notes instead.

Choose **Review → Check audio** to compare each contact with the reference spectrum, the app detector, Soft + pairs and the supplemental kick and tom peaks. **F1** switches between timing offsets and scores for the whole performance. **Contact vs peak** compares the stereo signal at the gesture and a nearby peak. **Separate hits** shows how many of three windows distinguish two strokes. These readings estimate timing. They cannot identify every voice in a chord.

Choose **Review → Both unmatched** for passages missed by both the reference spectrum and Soft + pairs. **Priority** narrows these to places with little local support. Switch between a group and one hit to compare character motion. Preview a softer hit or suggested skip, then choose **Apply** to keep it. For contested peaks or chords alone, compare the original with the current motion.

Use **Quiet attacks** to audition tom, snare and kick dynamics. **Shared peaks** shows competing strokes together. Under **Duplicates**, check the original note numbers before combining simultaneous contacts by the same limb.

With a stereo recording, **Review → Snare & kick** frames the stick and pedal together. Choose **Snare**, **Kick** or **Both together**. In **Tom resonance**, compare the original, a soft hit and a skip. An ambiguous sustained tone offers a softer preview with **Apply**. Use **Roll density** for cymbal wash and weak kicks. **Roll spacing** lets you compare a distinct inner attack with the written stroke. Hover over **Motion** for the offset in audio and animation time. These choices affect the displayed performance and leave the MIDI and recording intact.

Use **Review → Phrases** to compare a slowing tom roll, low-end decay or a repeated fill. For a grouped choice, the short orange ticks show the written notes and the longer lines follow your selection. Try two hits or one with either hand, move two kicks with or without the snare, or soften or skip a pair of toms. Select **Original** (or **Two hits**) to undo the whole choice. The recording stays the same.

Open **Review → Second pass** to listen for missing kicks, snares and toms after stereo analysis. **Fine sync ↗** leads to the timing change a hit needs. Apply it to return to the hit. Use **Group** to switch from the whole run to one stroke. The short ticks on either side show existing contacts. **Original** removes just the additions.

Under **Check audio → Fading hits**, preview a single hit with **Original**, **Try softer** or **Skip hit**, then choose **Apply**. When a tom may still be ringing or only one channel suggests an attack, compare the original and a softer hit. In **Shared peaks**, orange marks the unmatched stroke and blue connects a peak with its existing owner. **Band rise** indicates that the same band rose in both channels. This supports keeping a motion without changing the timing score.

To save **Fine sync**, first run **Auto-sync tempo to WAV** and analyze the same WAV as the drum recording. Compare **Original** with **Sync** and choose **Apply** or **Apply all**. **Undo all** here restores the initial automatic sync.

**Run** moves nearby timing points together. Check **Quiet attacks** again after applying sync. **Soft** indicates a renewed attack with a low level. **Keep** preserves normal strength. Compare **Check** and **Unclear** by ear, switching to one hit for individual decisions. Eligible quiet, unclear hits also offer a skip preview.

Choose **Kick** or **Hi-hat pedal** to see the footboard close up. **Review → Pedals** shows both feet. Listen before accepting a suggestion, especially when a ride or crash overlaps a foot close.

[Applied motions](specs/architecture/project-format.md#audio-based-performance-corrections) appear in playback and video and are saved in projects. MIDI and sound stay unchanged. Reattach the reference to hear it again.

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

After building, run `npm run preview -- --port 5503` and open `http://localhost:5503/drum-vrm/`. To test optional shared timing, run `npm run sync:server` and set `VITE_SYNC_ORIGIN=http://localhost:5420` in the development environment.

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
Open `.local/band.noindex/take/Band Studio.html` in Chrome. **All fretboards**
compares the hands with scrolling TAB. **Follow fretboard** tracks one
player. Edit the cuts, then use **Export video** to save a cut or the full
performance at 720p30. For a 1080p60 MP4 with your edits, add
`--cuts path/to/cuts.json` to the first render command and choose a new
label. Add `--pipe` to a render command to skip the intermediate H.264 file.
The take directory and standalone page include the local recording
and models. Keep them private. [Inputs, shortcuts and limitations](specs/architecture/band-stage.md)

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
