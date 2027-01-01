# Choose audio, review a performance and export video

**English** · [한국어](export.ko.md) · [Documentation](README.md) · [Open the app](https://postmelee.github.io/drum-vrm/?lang=en)

| Goal | Audio source | What goes into the video |
| --- | --- | --- |
| Hear the drum part immediately | Built-in drums | Synthesized drums |
| Play to a local mix | [Performance WAV](#align-a-wav) | The WAV replaces the drums |
| [Compare strokes with a recording](#review-a-performance) | Reference audio for analysis | Accepted motion edits, with the selected performance audio |
| [Preview a link or tab recording](projects.md#start-with-a-link-or-bookmark) | YouTube or temporary tab audio | Only the selected performance audio |

For a silent video, choose **Export without audio**. To keep the built-in drums, go straight to [video export](#export-a-video).

## Align a WAV

Load a MIDI in **Files / Audio** and choose **Performance audio → Load WAV…**. Use a recording of the same arrangement. Check a clear hit near the start, a fill in the middle and the final decay.

- **Constant offset.** Set **WAV start position** relative to MIDI time. Positive values delay the WAV and negative values advance it. Try zero for a shared origin. If available, **Use tempo markers** suggests a value from matching tempo metadata. Enable **Keep WAV ending after MIDI** if the recording continues beyond the part, then choose **Apply audio settings**.
- **Changing tempo.** Choose **Auto-sync tempo to WAV** with at least 12 seconds of audio. Isolated drums work best. Motion and camera cuts follow the recording at its original speed and level. The app rechecks fast snare and tom fills and keeps a refinement only if the match improves. Successful sync includes the WAV ending. An uncertain match leaves settings unchanged. **Undo tempo sync** restores the manual settings.

Automatic timing alone does not add missing strokes. If drums continue beyond the final MIDI hit, open **Review ending** after sync. **Apply suggested** adds the stronger attacks to the animation. Use **Check hit** to audition uncertain ones individually. **Undo suggested** keeps your individual edits. Save the project before undoing sync or replacing the WAV, as either clears the ending edits.

**Restore synthesized sound** removes the WAV choice. A failed WAV
load preserves the previous audio. Audio changes invalidate a previously prepared
video, so export again after changing the file or offset. WAV and offset settings
can be preserved through [local project save/open](projects.md). Files are processed locally in the browser.

## Export a video

Pause after preparation finishes. Check the [camera track](projects.md#edit-the-camera-track) and choose **Export**.

1. Under **Video camera**, choose **Follow camera track** to use your edits or **Hold current view for entire video** for one angle. This choice also changes the preview.
2. Leave **Export without audio** off to include the selected audio. Choose **Export video** and download the result. Check the picture and sound at the beginning, during a busy passage and at the end.

For softer stick motion, enable **Motion blur** before exporting. It draws five poses per frame and takes longer. Leave it off to check individual contacts. Choose **Space → Studio** for bronze cymbals, coated heads and chrome reflections on the built-in acoustic kit. Try **Concert** for a bright blue rim or **Cinematic** for gentler reflections and a warm side light. **Clean** restores the neutral look. **Lighting** changes both the lights and the reflections in preview and export.

Output is 1280 × 720 at 30 fps, with 0.5 seconds before the performance and 0.25 seconds after it. The [browser and available codecs](../README.md#supported-files-and-browsers) determine whether you get MP4 or WebM. Long files need memory for decoded audio, aligned audio and video. If audio encoding fails, the app reports the error. Select silent output explicitly if that suits your project.

## Review a performance

Open a MIDI file and use **Files / Audio → Load WAV… → Sync & analyze WAV**. If tempo sync is already on, choose **Analyze loaded WAV**. For a reference you only want to audition, choose **Analyze drum audio…** or **Analyze another recording…**. Isolated drums work best (12 seconds to 7 minutes, up to 100 MiB).

After analysis, try **Apply recommendations** and **Undo recommendations** at the same point in the song. The first sync stays in place. To keep one passage at its original timing, open **Fine-tune → Review → Fine sync**, choose **Original** and press **Apply**. Reapplying recommendations respects that choice in the current review. Undo also keeps any timing needed by a hit you edited. The button appears when there are supported changes. **Key passages** opens up to five optional comparisons, including ambiguous flams or doubles. **Fine-tune** opens the full timeline. Save the project to keep your choices.

1. In **Performance corrections → Dynamics**, pick all instruments or hi-hat, snare, toms, cymbals, kick or hi-hat pedal. Adjust mix, contrast and rebound. Press and hold **Hold original** to compare. Choose **Apply** for the selected group.
2. In **Review**, filter by Snare (Flam or Double), Missing hit, Remap or Pedals. Use the arrows or timeline markers. A choice takes effect immediately and plays twice from the same camera angle. Use **Adjust** for spacing and rebound or drum and hit strength. **Original** removes the edit.
3. Drag the waveform to scrub. Space plays or pauses. Enable **Repeat preview** for continuous playback. Close with **×** or Esc to restore the song position and camera.

[Applied motions](../specs/architecture/project-format.md#audio-based-performance-corrections) appear in playback and video and are saved in projects. MIDI and sound stay unchanged. Reattach the reference to hear it again. See [which choices survive reopening](projects.md#saved-corrections).

### Adjust timing and missing hits

To save **Fine sync**, first run **Auto-sync tempo to WAV** and analyze the same WAV as the drum recording. Compare **Original** with **Sync** and choose **Apply** or **Apply all**. **Undo all** here restores the initial automatic sync.

**Run** moves nearby timing points together. Check **Quiet attacks** again after applying sync. **Soft** indicates a renewed attack with a low level. **Keep** preserves normal strength. Compare **Check** and **Unclear** by ear, switching to one hit for individual decisions. Eligible quiet, unclear hits also offer a skip preview.

Open **Review → Second pass** to listen for missing kicks, snares and toms after stereo analysis. **Fine sync ↗** leads to the timing change a hit needs. Apply it to return to the hit. Use **Group** to switch from the whole run to one stroke. The short ticks on either side show existing contacts. **Original** removes just the additions.

### Compare repeated strokes and dynamics

Use **Kick patterns → Apply kicks** for recurring offbeats. **Undo kicks** preserves individual choices. **Rolls** lets you audition an extra or skipped snare or tom stroke. Check uncertain metal sounds under **Hats & cymbals**. With a reliable tempo match, both flam or double contacts can follow the recording. Adjusting its gap manually overrides the match.

Use **Dynamics → Ghost notes** to soften supported quiet strokes. Under **Review → Roll density**, compare Original, Soft hit and Skip hit. Switch between the group and one hit with the count button. **Remap** also compares isolated toms in this recording. Under **Unmatched**, switch between **Strong** and **Soft + pairs** to include quiet attacks and closely spaced snare hits. Use the arrows to audition differences. The app checks the original recording before suggesting omissions. A protected hit may appear under Ghost notes instead.

Use **Review → Phrases** to compare a slowing tom roll, low-end decay or a repeated fill. For a grouped choice, the short orange ticks show the written notes and the longer lines follow your selection. Try two hits or one with either hand, move two kicks with or without the snare, or soften or skip a pair of toms. Select **Original** (or **Two hits**) to undo the whole choice. The recording stays the same.

Choose **Kick** or **Hi-hat pedal** to see the footboard close up. **Review → Pedals** shows both feet. Listen before accepting a suggestion, especially when a ride or crash overlaps a foot close.

### Check overlapping sounds

Choose **Review → Check audio** to compare each contact with the reference spectrum, the app detector, Soft + pairs and the supplemental kick and tom peaks. **F1** switches between timing offsets and scores for the whole performance. **Contact vs peak** compares the stereo signal at the gesture and a nearby peak. **Separate hits** shows how many of three windows distinguish two strokes. These readings estimate timing. They cannot identify every voice in a chord.

Choose **Review → Both unmatched** for passages missed by both the reference spectrum and Soft + pairs. **Priority** narrows these to places with little local support. Switch between a group and one hit to compare character motion. Preview a softer hit or suggested skip, then choose **Apply** to keep it. For contested peaks or chords alone, compare the original with the current motion.

Use **Quiet attacks** to audition tom, snare and kick dynamics. **Shared peaks** shows competing strokes together. Under **Duplicates**, check the original note numbers before combining simultaneous contacts by the same limb.

With a stereo recording, **Review → Snare & kick** frames the stick and pedal together. Choose **Snare**, **Kick** or **Both together**. In **Tom resonance**, compare the original, a soft hit and a skip. An ambiguous sustained tone offers a softer preview with **Apply**. Use **Roll density** for cymbal wash and weak kicks. **Roll spacing** lets you compare a distinct inner attack with the written stroke. Hover over **Motion** for the offset in audio and animation time. These choices affect the displayed performance and leave the MIDI and recording intact.

Under **Check audio → Fading hits**, preview a single hit with **Original**, **Try softer** or **Skip hit**, then choose **Apply**. When a tom may still be ringing or only one channel suggests an attack, compare the original and a softer hit. In **Shared peaks**, orange marks the unmatched stroke and blue connects a peak with its existing owner. **Band rise** indicates that the same band rose in both channels. This supports keeping a motion without changing the timing score.

## WAV format and timing limits

Supported input is one RIFF/WAVE file, at most 100 MiB and seven minutes, mono/stereo,
8–192 kHz, uncompressed PCM 8/16/24/32-bit or Float 32-bit. The browser prepares
48 kHz stereo audio. Compressed WAV and other formats need conversion first.
For decoder, time and memory details, see the [audio/export contract](../specs/architecture/audio-export-contract.md).

The 0.5-second preparation window is added automatically. Do not add it again to
the offset. With an offset of +0.25 seconds, WAV sample zero starts at output
0.75 seconds. A negative offset can use the preparation window. Only audio before
output zero is cut. Audio beyond the video end is cut, and missing portions are silent.
By default, selected MIDI tracks set the duration. Keeping the ending can extend an overlapping WAV to the seven-minute project limit plus the standard margins, rounded up to a video frame.
