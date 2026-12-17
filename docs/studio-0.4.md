# Drum VRM v0.4.0 release notes draft

**English** · [한국어](studio-0.4.ko.md)

This local candidate is awaiting review. The [public app](https://postmelee.github.io/drum-vrm/?lang=en)
is recorded at `faf021d`. The [v0.3.0 download](https://github.com/postmelee/drum-vrm/releases/tag/v0.3.0)
is the earlier build at `6b8a70d`.

## Play and direct a song

- Preview the 3D demo on the home page or choose **Import → Open MIDI**.
  **Open studio** loads Studio Groove. Load a WAV to sync a recording with the performance.
  The YouTube and Songsterr link controls are marked in development and are disabled in this build.
- [Planner v62](verification/snare-swings.md) refines wrist motion in snare rolls and
  changes of arm direction. The [default kit](verification/ride-reach.md) brings
  the ride closer and adjusts bell and bow targets.
- The planner smooths the return from cymbals, the transition into rolls and
  the elbow path across the kit. Shared motion reduces wrist bend on long
  reaches. The drummer looks ahead to the next phrase. MIDI hit times stay fixed.
- **Director** follows accents, rests and fills. Choose Live, Cinematic,
  Drum cam or Fixed. With reduced motion, new songs start on Fixed.
- On phones, choose a view, import MIDI or prepare a demo from the initial stage.
  Once ready, **View** keeps a miniature piano roll under the player.
  Wide shots fill more of the screen while close shots leave room for the sticks.
  Try **Player** for a view over the drummer’s shoulder. Full screen
  hides the roll on phones and desktops.
- Open **Edit** on phones or **Piano roll** on desktop to [edit the camera track](projects.md#edit-the-camera-track).
  Drag a cut, split a shot or save two views for a move. Drag the stage and
  select **Pin to shot** to save and lock a view. Each **Regenerate** tries
  new framing and replaces unlocked edits. Undo or redo the entire generation
  in one step. On phones, use **Edit shot** to step between shots and move
  either edge in 50 ms increments.
- Studio adds lighting, shadows and seated garment adjustment. In
  [Export](export.md), follow the camera track or hold the current view
  for the whole video. Optional motion blur respects cuts.
  The final view holds if you keep a longer WAV ending.

## Reopen a project

Save the project to keep the camera track. A matching project without a track
opens at its saved view. Engine checks still apply. Keep the original files
and matching build for older projects. Reimport MIDI and relink audio and models
to start a new performance if the engine differs.

## Known limits

Long scores can take time to prepare. Reach depends on the kit layout
and body proportions. Sleeves, hair and cymbals can hide the hands. Skirts can
overlap the thighs. Check close shots before exporting. Private review
models and recordings are excluded. [Asset terms](../README.md#research-and-licenses)
still apply.
