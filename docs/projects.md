# Save and reopen a local project

**English** · [한국어](projects.ko.md) · [Documentation](README.md) · [Open the app](https://postmelee.github.io/drum-vrm/?lang=en)

The repository build can save a prepared performance and its setup as a local
`.drumvrm.json` file. This is separate from the [measurement report](calibration.md#inspect-a-problem-passage).

Selecting or dropping a MIDI starts playback when the browser allows it. For a long song, pause once motion preparation finishes to enable saving. If a replacement MIDI fails validation, the current performance and settings remain available.

1. Prepare MIDI, choose its mapping and interpretation, and set up the character
   and kit. Align the [WAV](export.md) if used.
2. In **Files / Audio**, press **Save project**. Save again after changing settings.
3. To return, choose **Open project…**. The current session stays
   available while required files are missing or a file fails validation.
4. Use **Relink source files…** to select the same MIDI and any
   WAV, VRM, FBX, selected textures or custom drum GLB. Names may change, but file contents must match the
   saved SHA-256 and size. Bundled drum presets do not need relinking.
5. Once all references match, the app restores the prepared plan, selected tracks,
   interpretation and explicit note edits, motion mode, seat, kit, appearance,
   camera, hit response, WAV offset, tempo sync and ending choice, visibility and playhead.
   Play and seek to check the result.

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

## Restoring corrections

**Review → Phrases** saves an accepted group as one choice. Reopening restores the selected hand, paired kick times and snare choice, or the softened or omitted fill. When the source notes or limbs change, an incompatible group is discarded as a whole. Analyze the same stereo recording again to restore waveform comparisons and unselected suggestions.

**Apply recommendations** groups the available timing, hit and dynamics changes. **Undo recommendations** keeps your individual choices and the initial WAV sync. This shortcut lasts for the current analysis. After reopening, the saved edits are individual choices. Analyze the same WAV to compare them again. Save before changing the WAV or turning off tempo sync, as either clears ending edits.

**Second pass** stores each accepted addition separately, even when you audition a whole roll. You can undo one stroke without removing its neighbours. To undo a fine sync change needed by an addition, return that addition to **Original** first. Uncertain hits stay in the original performance until you explicitly change them. The project saves your choices and timing points. Reanalyzing the same WAV restores the comparisons without resetting accepted edits.

**Check audio** recomputes the four F1 scores from the current contacts, including the ending. The project retains accepted tom additions, softened strokes and omissions. The scores, transient measurements and review filters exist only while the recording is attached. Reanalyze the same WAV after reopening to compare signals again.

With no video selected, **Open MP3 in this tab…** fits a temporary playback clock to the MIDI. This timing goes away with the tab audio. Reopen the MP3 to match it again.

With a video selected, **Auto-sync from audio…** uses a local recording for timing. On a successful match it also becomes available for playback in the current tab. A project keeps the resulting anchors, so reopening does not require that recording. **Save timing here** separately remembers the anchors for the MIDI file digest and video ID in this browser on this site. A restored project takes precedence. **Forget timing** removes this local copy while keeping the current project settings. Removing the link does not clear saved browser timing.

When the optional server is configured, a fresh connection can look up a combined fingerprint of the MIDI file and video ID. Disable **Apply shared timing on connect** before connecting to avoid this request. Check the beat and use **Undo shared timing** if needed. A different file name is fine, but even a small edit to the file bytes changes the fingerprint.

**Publish timing** shares the applied anchors with people who have the same combination. Do this only for timing you can share. The first contributor can update or withdraw the entry from the same browser. Clearing site data loses that permission. Withdrawal stops future lookups and leaves existing project and browser copies intact. Saving a project or local timing never publishes it.

**YouTube preview** saves the connected video ID, MIDI start and motion tempo. The project stores up to 64 applied sync anchors. With two anchors, changing the offset or tempo clears the pair. With more anchors, changing the offset shifts the entire curve and the average tempo is read-only. Unapplied edits and suggestions stay out of the project. Reopening restores the settings offline. Press **Connect YouTube** to contact YouTube again. **Use local audio** retains the settings. Choose **Remove link** before saving to omit them.

**Character → Motion** is saved with the project. **Shared skeleton** lets you
switch characters on the same prepared performance. **Fit to character** plans
motion for the selected body. Both modes require the original model files on
reopen. Older VRM and FBX projects retain **Fit to character**. Older projects
with only the default skeleton use **Shared skeleton** when you add a model.

The project **contains MIDI note data and the performance plan**. Keep it private
when the source performance is private. It does not include raw MIDI/WAV/VRM/FBX/textures/GLB
files, decoded audio or model geometry. Keep the original files alongside your
project; saving it does not grant permission to redistribute those assets. Project files are never
uploaded automatically or autosaved in browser storage.

Exact reopening requires the same WASM engine binary and compatible measured rig.
If the app reports a version or rig mismatch, use the matching app build or prepare
the original MIDI as a new performance. A newer engine does not silently reinterpret
the stored project. The current schema does not migrate projects across engine
revisions. The [project contract](../specs/architecture/project-format.md) describes
the format and validation boundaries.

FBX projects also preserve explicit humanoid bone paths, metre conversion, material-image assignments and the automatic file settings/matte/unlit appearance choice. Keep every selected PNG/JPEG companion with the FBX; renamed identical files are accepted by their hashes. See [FBX import](models.md#import-a-rigged-fbx).

## Edit the camera track

In the repository build, **Director** starts with a new performance. Open
**Edit** on a phone or **Piano roll** on desktop, then expand **Camera**. Pick Live, Cinematic, Drum cam or Fixed
and adjust Intensity.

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
