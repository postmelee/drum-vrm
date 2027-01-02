# Save and reopen a local project

**English** · [한국어](projects.ko.md) · [Documentation](README.md) · [Open the app](https://postmelee.github.io/drum-vrm/?lang=en)

Save an editable performance as a local `.drumvrm.json` file. Keep the original files with it. A [measurement report](calibration.md#inspect-a-problem-passage) is useful for diagnosing a problem, but you can only resume editing from a project.

[From MIDI to video](#from-midi-to-video) · [Supported files](#supported-files-and-browsers) · [Reopen a project](#reopen-a-project) · [Links and bookmarks](#start-with-a-link-or-bookmark) · [Audio edits](#saved-corrections) · [Camera](#edit-the-camera-track)

## From MIDI to video

Choose **Studio Groove** in the [demo list](https://postmelee.github.io/drum-vrm/?demo=1&lang=en). Press **Play** if needed. Drag the stage to look around, or choose **Player** to see the kit from the drummer’s seat. No files are required.

<details>
<summary>See the studio, camera track and piano roll</summary>

[![Drum VRM showing the Studio Groove performance, camera track and piano roll](images/studio.png)](https://postmelee.github.io/drum-vrm/?demo=1&lang=en)

*Studio Groove demo · [AvatarSample_B](../public/characters/avatar-sample-b-provenance.json) by VRoid Project (© pixiv Inc.)*

</details>

1. **Load a part.** Drop a drum MIDI onto the home page’s **Import** section or choose **Files / Audio → Import MIDI** in the studio. Long parts can start playing while motion is still being prepared. Pause once preparation finishes, then check tracks, channels and drum mapping in **MIDI settings**. Confirm changes with **Apply settings**.
2. **Listen.** Start with the built-in drums or choose **Files / Audio → Performance audio → Load WAV**. The recording replaces the drums. Check a hit near the start, a fill and the ending.
3. **Frame the performance.** Open **Piano roll → Camera** on desktop or **Edit → Edit shot** on a phone. Select a shot, drag to frame it and choose **Pin to shot** to keep it when regenerating the sequence.
4. **Save your work.** Pause and choose **Files / Audio → Save project** to create an editable `.drumvrm.json` file. **Export → Export video** produces a 1280 × 720 video at 30 fps.

## Save a performance

Selecting or dropping a MIDI starts playback when the browser allows it. For a long song, pause once motion preparation finishes to enable saving. If a replacement MIDI fails validation, the current performance and settings remain available.

1. Prepare MIDI, choose its mapping and interpretation, and set up the character
   and kit. Align the [WAV](export.md) if used.
2. In **Files / Audio**, press **Save project**. Save again after changing settings.

The project **contains MIDI note data and the performance plan**. Keep it private
when the source performance is private. It does not include raw MIDI/WAV/VRM/FBX/textures/GLB
files, decoded audio or model geometry. Keep the original files alongside your
project. Saving it does not grant permission to redistribute those assets. Project files are never
uploaded automatically or autosaved in browser storage.

## Reopen a project

For a project saved in v0.6.0, use `drum-vrm-v0.6.0-pages.tar.gz` from the [v0.6.0 release](https://github.com/postmelee/drum-vrm/releases/tag/v0.6.0). Keep the original project and linked files.

Use the [app build](https://github.com/postmelee/drum-vrm/releases) that saved the project. Exact reopening requires the same WASM engine binary and compatible rig measurements. Projects cannot migrate between engine revisions. If the version or rig differs, return to the matching build or start a new performance from the MIDI and reapply your edits. [File format and validation](../specs/architecture/project-format.md)

1. In **Files / Audio**, choose **Open project…**. The current session stays
   available while required files are missing or a file fails validation.
2. Use **Relink source files…** to select the same MIDI and any
   WAV, VRM, FBX, selected textures or custom drum GLB. Names may change, but file contents must match the
   saved SHA-256 and size. Bundled drum presets do not need relinking.
3. Once all references match, the app restores the prepared plan, selected tracks,
   interpretation and explicit note edits, motion mode, seat, kit, appearance,
   camera, hit response, WAV offset, tempo sync and ending choice, visibility and playhead.
   Play and seek to check the result.

**Character → Motion** is saved with the project. **Shared skeleton** lets you
switch characters on the same prepared performance. **Fit to character** plans
motion for the selected body. Both modes require the original model files on
reopen. Older VRM and FBX projects retain **Fit to character**. Older projects
with only the default skeleton use **Shared skeleton** when you add a model.

FBX projects also preserve explicit humanoid bone paths, metre conversion, material-image assignments and the automatic file settings/matte/unlit appearance choice. Keep every selected PNG/JPEG companion with the FBX. Renamed identical files are accepted by their hashes. See [FBX import](models.md#import-a-rigged-fbx).

## Play the drums in Band Studio

In the local builds, choose **Files / Audio → Export drum part** to save
a `.drumpart.json` for the ensemble. You can also open your existing
`.drumvrm.json` directly under **Drum part** in Band Studio.
Use the same MIDI and engine build. For **Fit to character**, use the
same VRM. With a shared VRM, you can also use **Character → Adjust stick
paths** before saving. This adjustment belongs to that VRM. To play with
a different cast, undo it and export with **Shared skeleton**.
The [part](../specs/architecture/drum-part.md) carries your drum edits.
Keep the full project to resume editing the solo setup, WAV sync and camera.

## Start with a link or bookmark

1. On the home page, choose **Play your song**. Paste a YouTube link to look up the song on Songsterr, or paste the Songsterr link directly. Choose **How to play** for the [silent bookmark walkthrough](../public/guides/bookmark.mp4).
2. Drag **Drum VRM** to the bookmarks bar once. Open the drum part on Songsterr and click the bookmark. Studio opens in a new tab and detects a linked YouTube video when available.
3. Use the sync controls at the lower left while the song loads. You can move the camera during preparation. With saved timing or a successful match from audio dropped during loading, Studio starts the video and the 3D performance together. Otherwise, the built-in drums play first.

For more precise timing, drop an MP3, WAV, M4A or FLAC file on the sync controls or stage. Use 12 seconds to 7 minutes of audio, up to 100 MiB. You can also choose **YouTube sync** or **Precise sync · MP3/WAV**. After matching, use **Save sync** to keep the timing.

**Tab audio is temporary.** Remove it, reload or close the tab to release it. Projects and video exports exclude this recording and the YouTube stream. To include your own sound in a video, [load a performance WAV](export.md#align-a-wav).

### What happens to preview timing

In **Files / Audio**, choose the option for your source.

With no video selected, **Open MP3 in this tab…** fits a temporary playback clock to the MIDI. This timing goes away with the tab audio. Reopen the MP3 to match it again.

With a video selected, **Auto-sync from audio…** uses a local recording for timing. On a successful match it also becomes available for playback in the current tab. A project keeps the resulting anchors, so reopening does not require that recording. **Save timing here** separately remembers the anchors for the MIDI file digest and video ID in this browser on this site. A restored project takes precedence. **Forget timing** removes this local copy while keeping the current project settings. Removing the link does not clear saved browser timing.

**YouTube preview** saves the connected video ID, MIDI start and motion tempo. The project stores up to 64 applied sync anchors. With two anchors, changing the offset or tempo clears the pair. With more anchors, changing the offset shifts the entire curve and the average tempo is read-only. Unapplied edits and suggestions stay out of the project. Reopening restores the settings offline. Press **Connect YouTube** to contact YouTube again. **Use local audio** retains the settings. Choose **Remove link** before saving to omit them.

### Optional shared timing

When the optional server is configured, a fresh connection can look up a combined fingerprint of the MIDI file and video ID. Disable **Apply shared timing on connect** before connecting to avoid this request. Check the beat and use **Undo shared timing** if needed. A different file name is fine, but even a small edit to the file bytes changes the fingerprint.

**Publish timing** shares the applied anchors with people who have the same combination. Do this only for timing you can share. The first contributor can update or withdraw the entry from the same browser. Clearing site data loses that permission. Withdrawal stops future lookups and leaves existing project and browser copies intact. Saving a project or local timing never publishes it.

## Saved corrections

[Review the recording](export.md#review-a-performance) before saving. The project keeps applied edits. To see the waveform and hear a comparison again, analyze the same recording after reopening.

**Apply recommendations** groups the available timing, hit and dynamics changes. **Undo recommendations** keeps your individual choices and the initial WAV sync. This shortcut lasts for the current analysis. After reopening, the saved edits are individual choices. Save before changing the WAV or turning off tempo sync, as either clears ending edits.

**Review → Phrases** saves an accepted group as one choice. Reopening restores the selected hand, paired kick times and snare choice, or the softened or omitted fill. When the source notes or limbs change, an incompatible group is discarded as a whole.

**Second pass** stores each accepted addition separately, even when you audition a whole roll. You can undo one stroke without removing its neighbours. To undo a fine sync change needed by an addition, return that addition to **Original** first. Uncertain hits stay in the original performance until you explicitly change them. The project saves your choices and timing points.

**Check audio** recomputes the four F1 scores from the current contacts, including the ending. The project retains accepted tom additions, softened strokes and omissions. The scores, transient measurements and review filters exist only while the recording is attached.

## Edit the camera track

**Director** starts with a new performance. For a single angle, choose **Front**, **Top** or **Player**. Open
**Edit** on a phone or **Piano roll** on desktop, then expand **Camera**. Pick Live, Cinematic, Drum cam or Fixed
and adjust Intensity.

### Follow a crash

**Crash focus** shifts focus from the cymbal to the drummer’s face.
In Live, Cinematic and Drum cam, the director reserves strong accents first.
If a long stretch has no focus pull, it checks the song’s usual crash
velocity and looks for a hit that fits between nearby cuts.
Even when the drummer keeps striking the same cymbal, the camera changes
angle and distance. It frames the stick’s contact point and the face together.
It varies front, angled and wide views based on the cymbal and nearby
shots to avoid looking down on the kit on both sides of the pull.
In existing projects, lock shots you want to keep before regenerating.
To add one yourself, select a shot, seek near a
crash and choose **Shot → Crash focus**. The nearest playable crash in the
shot supplies the time and side. Without a crash, the shot defaults to the
left cymbal and starts shifting 35% of the way in.

Zoom in and drag the small marker beneath the shot name. For precise edits,
open **Focus…** on desktop or **Edit shot** on a phone. Choose the drummer’s
left or right cymbal, set the start in playback seconds or use **At playhead**,
then adjust **Duration (s)** and **Blur**. Leave room before the next cut
for the shift to finish. Choose another shot type to remove the effect.
Lock the shot before regenerating to retain the edit.

### Edit cuts and keep shots

- On a phone, choose a preset from **Views** and change style and intensity
  in **Style…**. **Edit shot** opens at the playhead and zooms in on long songs.
  Use **Previous** and **Next** to select a shot. Adjust **Start** or **End**
  with the 50 ms buttons. A locked neighbor protects the shared edge.
- Zoom in to see longer labels. Choose a shot or seek, then change **Shot**.
  Drag the left edge to move a cut. With a shot focused, use Left/Right to
  select its neighbor and Alt + Left/Right to move the cut by 50 ms.
- **Split** cuts at the playhead. **Delete** extends the previous shot or,
  at the start, the next one. **Lock** protects both edges and the contents.
- On a phone, choose **View** to watch with a small piano roll. Drag the
  playback bar to seek, or tap the speaker to mute. Open the camera button
  and choose **Player** to look across the kit from the drummer’s shoulder.
  Choose **Director** or **Fixed view** to resume the original camera.
  Exploring a view leaves the shots, project and export unchanged.
- Tap the stage to show or hide controls. Full screen hides the piano roll.
  On desktop, use the full screen button beside **Player** and move the
  pointer to the bottom to reveal playback controls. Press Escape to exit.
  Mobile **Edit** keeps the playback controls above the timeline.
- In the editor, drag the stage, zoom or choose a view. Playback pauses. When **View changed**
  appears, choose **Pin to shot** to hold that view for the entire shot and
  lock it in one step. The lock button inside the editor also becomes
  **Pin to shot**. **Revert view** returns to the directed shot.
  To change a locked shot, choose **Unlock shot** first.
- **Save view** holds a view without locking it. Use **Set start** and
  **Set end** for a smooth move, then **Lock shot** to preserve the move.
  Return to **Director** to follow the camera track during preview and export.
- On phones, tap the song title to see the full filename. Open
  **Edit** and expand **Camera** to see the 16:9 video frame. The
  shaded area outside it is visible only in the editor.
- **Lock** (◆) every shot you want to keep before choosing **Regenerate**
  or changing Style or Intensity. All unlocked shots are replaced, including
  manual edits (•). Unlock a shot to replace it on the next pass.
- Each **Regenerate** tries new framing and angles to the same music.
  Fixed stays still. When every shot is locked, Regenerate is disabled.
- To compare a new sequence with your edits, use **Undo camera edit** and
  **Redo camera edit** on the left of the camera toolbar. One undo restores
  the whole sequence before regeneration, including keys, locks, style and
  intensity. The playhead stays in place.
- With the camera tools open, press **⌘Z** to undo and **⇧⌘Z** to redo.
  On Windows and Linux use **Ctrl+Z** to undo and **Ctrl+Shift+Z** or
  **Ctrl+Y** to redo.
  A new edit clears redo. The last 50 edits are available until you load
  a song, reopen a project or replan the MIDI.
- Saving and reopening a project keeps all shots and their lock states.
  Older projects without a camera track open on their saved view.

## Supported files and browsers

Your browser processes MIDI, WAV and model files on your device without uploading them to a server.

| File | Formats and limits |
| --- | --- |
| MIDI | `.mid` or `.midi` (SMF 0 or 1 with PPQ timing). Up to 10 MiB, 512 tracks and 200,000 events. The selected tracks can span up to 7 minutes and contain up to 50,000 supported hits. |
| [WAV](export.md) | Mono or stereo PCM or floating-point audio. Up to 100 MiB and 7 minutes. Adjust the start time by up to 300 seconds in either direction. |
| [Character](models.md#supported-files) | Self-contained VRM 0.0 or 1.0, including VRM inside ZIP (up to 1 GiB). VRM up to 256 MiB must fit 50 MiB after optimization. Rigged binary FBX 7.4 or 7.5 up to 50 MiB. |
| [Drum model](calibration.md#replace-drum-bodies-while-keeping-hardware) | Static GLB 2.0 with embedded resources. Up to 25 MiB. |

Preparing a full song can take tens of seconds. Dense scores can reach the [motion planning limit](../specs/architecture/engine-contract.md#preparation-and-worker-boundary) even for small files. Fast passages, body proportions and clothing can cause abrupt movements or visible overlap with the drums.

The app requires WebGL, WebAssembly and Web Audio. Video export also requires WebCodecs and HTTPS or localhost. Depending on the browser and operating system, the app can save MP4 (H.264/AAC) or WebM (VP9 or VP8 with Opus). Videos include 0.5 seconds before the performance and 0.25 seconds after it.

This guide describes the source in this repository. Features may vary between the web app and downloadable releases.
