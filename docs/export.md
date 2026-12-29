# Align your WAV for playback and video

**English** · [한국어](export.ko.md) · [Open the app](https://postmelee.github.io/drum-vrm/?lang=en)

1. Load MIDI and prepare the performance in **Files / Audio**.
2. In the same panel, choose **Load WAV…** under **Performance audio**. The WAV
   replaces synthesized drum sound for both preview and video; it is not mixed with it.
3. For changing tempos, choose **Auto-sync tempo to WAV** with at least 12 seconds of the same performance. Isolated drums work best. Check the entrance, fills and ending. Fast snare and tom rolls are checked again automatically. Missing repeats and endings are not added. A successful match includes the WAV ending, so continue to step 5. **Undo tempo sync** restores manual settings. Uncertain matches leave settings unchanged.
   For manual alignment, set **WAV start position** relative to MIDI time. Positive values delay the WAV and
   negative values advance it. Try zero if both files share the same origin. When
   **Use tempo markers** appears, press it to fill the field from matching tempo changes.
   This suggestion uses metadata and leaves your audio unchanged until you apply it.
4. Select **Keep WAV ending after MIDI** if the mix continues beyond the drum part.
   Press **Apply audio settings**. Compare a clear hit near the start, another in the
   middle and the last crash. Check that the fade ends naturally.
5. In **Export**, check **Video camera**. **Follow camera track** uses your
   sequence, including edits. **Hold current view for entire video** freezes the
   current framing across the song. The choice also changes the preview.
   Leave **Export without audio** off to include the selected WAV.
   To soften fast stick motion while retaining the outline, enable **Motion blur**.
   It affects only the exported video and draws five poses per frame, so allow
   more time. Leave it off to check individual contacts in a sharp frame.
   Choose **Space → Studio** for bronze cymbals, coated heads and chrome reflections
   on the built-in acoustic kit. Try **Concert** for a bright blue rim or **Cinematic**
   for gentler reflections and a warm side light. **Clean** restores the neutral look.
   **Lighting** changes both the lights and the reflections in preview and export.
6. Press **Export video**. Download the completed file and check its sound and picture.

**Restore synthesized sound** removes the WAV choice. A failed WAV
load preserves the previous audio. Audio changes invalidate a previously prepared
video, so export again after changing the file or offset. WAV and offset settings
can be preserved through [local project save/open](projects.md); files are processed locally in the browser.

The 0.5-second preparation window is added automatically. Do not add it again to
the offset. With an offset of +0.25 seconds, WAV sample zero starts at output
0.75 seconds. A negative offset can use the preparation window; only audio before
output zero is cut. Audio beyond the video end is cut, and missing portions are silent.
By default, selected MIDI tracks set the duration. Keeping the ending can extend an overlapping WAV to the seven-minute project limit plus the standard margins, rounded up to a video frame.

Supported input is one RIFF/WAVE file, at most 100 MiB and seven minutes, mono/stereo,
8–192 kHz, uncompressed PCM 8/16/24/32-bit or Float 32-bit. The browser prepares
48 kHz stereo audio. Compressed WAV and other formats need conversion first.
For decoder, time and memory details, see the [audio/export contract](../specs/architecture/audio-export-contract.md).

Long files require memory for the decoded source, aligned audio and encoded video.
Available MP4/WebM combinations depend on browser codecs. Silence is an explicit
export choice, not an automatic fallback when an audio encoder fails.
