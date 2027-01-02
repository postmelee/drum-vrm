# Stage a band performance

**English** · [한국어](band.ko.md) · [User guides](README.md) · [Local setup](development.md#install-the-tools) · [How it works](../specs/architecture/overview.md)

[Try the web example](#try-it-in-your-browser) or prepare a Guitar Pro score and matching recording on your computer.

1. [Make your first take](#make-your-first-take)
2. [Choose performers and a singer](#choose-performers-and-a-singer)
3. [Choose instruments and stage positions](#choose-instruments-and-stage-positions)
4. [Edit individual parts](#edit-individual-parts)
5. [Add an audience](#add-an-audience)
6. [Direct and export the video](#direct-and-export-the-video)

## Try it in your browser

Choose **Band Studio** on the home page to open **Side Street**, a 26-second example for guitar, bass and drums. Press play at the top. Choose **Stage & gear** or **Edit cuts** to open its panel. Use **TAB** below the stage to follow the notes.

- In **String parts**, open **String Studio** next to a part to change fingering and pick direction at the same song position. Choose **Save part** and load that file in the band.
- In **Drum part**, open **Drum Studio** to edit the same MIDI. Export the part in **Files / Audio** and load it in the band.
- In the **Instrument gallery** on the home page, select an instrument and drag to rotate it.

The band plays the original mix throughout. Save edited parts and camera cuts separately. The setup below is for staging your own music.

## Make your first take

A **take** is the local folder for one performance. Give each arrangement or cast a new name to keep earlier versions for comparison.

- [Install the tools and build WASM](development.md#install-the-tools). Band Studio also uses FFmpeg, ffprobe and desktop Chrome.
- Choose a Guitar Pro score with drums and one to three guitar or bass parts played with a pick. Use an MP3 or WAV of the same arrangement.
- If you have a matching MIDI file, include it. Otherwise omit `--midi score.mid` to use the playback events in the score.

Run these commands from the repository root. Replace the example filenames with yours. The examples throughout this guide use `take` as the folder name.

```sh
npm run band:prepare -- --tab score.gp --audio mix.mp3 --midi score.mid --name take
npm run band:studio -- take
```

Open `.local/band.noindex/take/Band Studio.html` in Chrome. Press **Space** to play or pause. Check a clear attack near the start, a busy passage and the ending against the recording. For a first video, choose **Export video**.

**Keep the take and HTML private.** They contain the recording and models. Save edited parts and cuts separately. Changes in a browser tab leave the HTML on disk unchanged. The [command-line renderer](#direct-and-export-the-video) reads that saved file.

## Choose performers and a singer

Use the bundled players or choose your own [VRM models](models.md) when preparing a take. Number guitar and bass parts from 1 in TAB order. Omit unused slots. One model can play several roles. To compare hands, pick grips and straps across casts, prepare each cast as a separate take.

For example, add these options to `band:prepare` for a drummer and three string players.

`--drummer drums.vrm --player-vrm 1=lead.vrm --player-vrm 2=rhythm.vrm --player-vrm 3=bass.vrm`

When the score has a vocal line, the first guitarist sings at a boom mic. With no guitarist, a separate singer takes the part. Add `--vocalist solo` to choose a separate singer or a part number such as `--vocalist 2` to give the mic to another player.

## Choose instruments and stage positions

Open **Stage & gear** to change guitars, bass and drums. Compatible parts start with the TL62B, Jazzmaster, 4001 and Ludwig Classic Maple. You can [browse the instruments](#inspect-an-instrument-without-a-song) before preparing a song.

**Stage order** lists players from the audience’s left. Keep the original TAB numbers when moving them. For example, if guitar 1 sings alongside guitar 2 and bass, the bass starts on the left and guitar 2 on the right. Choose the reverse order and **Apply** to swap sides around the singer. The browser stores these changes in the URL.

For a reusable lineup, run `npm run --silent band:studio -- --list-instruments` to see IDs and defaults. For two guitars followed by bass, add `--instruments jazzmaster,tl62b,4001 --kit tama` to `band:studio`. The [contact check](development.md#check-a-band-performance) and renderer inherit the built settings unless you override them.

### Inspect an instrument without a song

Run `npm run band:instruments` and open `.local/band.noindex/Instruments.html` in Chrome. Rotate the instrument, compare fingerboard finishes, examine the tuners or save a static GLB. Switch among [six drum kits](../specs/architecture/band-stage.md#instruments) to inspect snares, wires, cymbals and pedals from the same angle.

## Edit individual parts

### Bring in corrected drums

1. In Drum Studio, open the same MIDI used for the take. If you prepared the take without a MIDI file, use `.local/band.noindex/take/score.mid`.
2. Make your corrections and choose **Files / Audio → Export drum part**.
3. In Band Studio, choose **Drum part → Open part or project…**. Select your [drum part](../specs/architecture/drum-part.md) or a saved `.drumvrm.json` project. **Restore original** returns to the drums prepared with the score. The band recording and cuts stay in place.

To include the corrections in the saved HTML before checking or rendering, run `npm run band:studio -- take --drum-part "take.drumpart.json"`.

### Refine guitar or bass

Run `npm run string:studio -- take --player 1` for the first string part. Open `.local/band.noindex/take/String Studio.html` in Chrome. [String Studio](../specs/architecture/band-strings.md) plays the full recording.

- Select **Pick grip** to inspect the thumb and index finger. Press **G** to find palm mutes or power chords.
- Select a TAB note to edit it in **Fingering**. Use **Save part** for each track and **Part → Open part** to reopen it.
- In Band Studio, use **String parts → Open parts…** to load several `.stringpart.json` files for the same take.

To build both pages together, use `--with-strings`. Include every edited part you want in the movie. Under **String parts**, choose **String Studio ↗** beside a track to inspect the grip at the same time and stage position.

```sh
npm run band:studio -- take --with-strings --drum-part take.drumpart.json --string-part lead.stringpart.json --string-part bass.stringpart.json
```

### Read the picking motion

Open **TAB** and slow playback to **0.25×**. Arrows under the notes show the current and upcoming strokes. Watch for a silent return between consecutive guitar strokes in the same direction. Fast bass lines alternate picks, and the hand and pick turn together to keep the wrist aligned with the forearm.

**PM** marks palm-muted downstrokes. Nearby open strokes stay close to the bridge. For two-note power chords, preparation compares the player’s hand span with the distance between fretted notes to choose fingers while keeping the instrument’s physical dimensions.

## Add an audience

Run `npm run band:studio -- take --audience` to add 228 concertgoers. Include the same part and instrument options on each rebuild. Omit `--audience` to return to an empty floor.

The score and recording drive the pit. People move in, collide, regain their footing and leave as the music changes. Try **Pit overview**, **Follow collisions**, **Follow dancer** and **Follow catches** under **Camera**. The director keeps the existing cut times. See [slow-motion replays and audience tools](development.md#inspect-the-audience) to study a particular encounter.

## Direct and export the video

Choose **Camera → All fretboards** to compare parts. In **TAB**, select **Follow fretboard** for a close-up of the selected player. Open **Edit cuts** to change a shot, loop it and **Save cuts** before reloading. A cut file stores camera choices. Keep the part files and instrument settings with it.

**Export video** saves the current view for one cut or the whole performance at 1280 × 720 and 30 fps. For a 1920 × 1080 MP4 at 60 fps, run the local renderer. Use a fresh label for each movie.

| View | Command |
| --- | --- |
| Automatic cuts | `npm run band:render -- take --label Live` |
| Saved cuts | `npm run band:render -- take --cuts path/to/cuts.json --label Edit` |
| All fretboards | `npm run band:render -- take --view boards --label Fretboards` |
| First player’s pick grip | `npm run band:render -- take --view grip --player 1 --label Pick` |
| Reversed positions in the [three-player example](#choose-instruments-and-stage-positions) | `npm run band:render -- take --stage-order 2,1,3 --label Reverse` |

Add `--pipe` to skip the intermediate H.264 file. See [input formats, shortcuts and limitations](../specs/architecture/band-stage.md).
