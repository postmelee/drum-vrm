# Bookmark installer, in-browser conversion and YouTube co-playback verification

Scope is the isolated `codex/v051-bookmarks` branch based directly on `v0.5.0` (`151421fdafd29f2139f7a4ac4d498b6b3cb8842b`), keeping ongoing work in other local worktrees untouched. No tag, GitHub Release or GitHub Pages deployment is implied by this record.

## Automated checks

- macOS with Node 24.15.0, Rust 1.94.1 and wasm-pack 0.15.0.
- `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings` and `cargo test --workspace --locked` passed all 520 Rust tests.
- `npm run build:wasm -- -- --locked`, `npm run typecheck`, `npm test` (84 suites, 695 tests, including end-to-end `readScore` → `bookmark.worker.ts` CDN fallback → WASM `songsterrDownloader` planning), `npm run licenses`, `npm run docs:check` (156 files, 1,645 relative links, 23 bilingual pairs, zero errors) and `npm run build:web` passed.
- Verified `dist/`: includes `guides/bookmark.mp4` and the lazy `assets/bookmark.worker-*.js` module chunk, excludes `guides/midi.mp4`, external downloader links, soundfonts and music notation font files, and ships updated MPL-2.0 (`mediabunny`, `@coderline/alphatab`) and adapted MIT (`src/songsterr-converter/`) notices in `public/licenses.txt` and `THIRD_PARTY_NOTICES.md`.

## Fresh browser verification

Tested `npm run preview -- --port 5591` in a newly created isolated Chrome profile (`--user-data-dir`, headless Chromium with SwiftShader, muted audio) with zero uncaught page or worker exceptions:

1. **Landing bookmark tutorial and three-language layout**
   - Opening `/drum-vrm/?lang=ko#bookmark-guide` automatically opened the installation dialog, loaded `/drum-vrm/guides/bookmark.mp4` (24.00 s, HTTP 206 byte-range verified), seeked chapter 4 to 14.89 s with `aria-current="step"`, and exposed `#score-bookmark` targeting `/drum-vrm/?lang=ko&studio=1#drum-part=`.
   - Confirmed zero `songsterr-downloader.com` links and zero `midi.mp4` references.
   - Checked Korean, English and Japanese layouts on landing and Studio at `1400 × 860` and `390 × 844` with zero horizontal overflow.
2. **Paired YouTube link → bookmark click → Studio co-playback and optional WAV drop sync**
   - Submitting `https://youtu.be/CD-E-LDc384` on the landing YouTube tab stored `drum-vrm:pending-video` (`CD-E-LDc384`).
   - Executing the saved bookmarklet on an isolated 16-bar 120 BPM drum tab page opened a new Studio tab, immediately cleared `#drum-part=` from the URL, loaded `jungle-pocket` in shared mode, converted the drum revision JSON in `bookmark.worker-*.js`, mounted `#youtube-dock` (`https://www.youtube.com/embed/CD-E-LDc384?...`), closed `#arrival` unobstructed, and advanced the Studio clock with YouTube co-playback (`00:00` → `00:01`).
   - Clicking **정밀 싱크 · MP3/WAV** (`#add-recording`) opened the waveform sync dialog (`정밀 파형 분석 · 원곡 싱크`) and attaching a 34.5 s 48 kHz mono WAV synthesized with a `+1.250 s` leading offset matched `offsetSeconds = 1.25` (`tempoPercent = 100`, 9 variable-tempo anchors) while keeping `#youtube-dock` connected.
3. **Unpaired Songsterr bookmark arrival**
   - Executing the same bookmarklet on an unlinked tab (`s888`) started synthesized drum playback automatically (`#play` active) with `#youtube-dock` hidden, exposed the inline YouTube URL row (`#arrival-youtube-row`), and connected `#youtube-dock` immediately when a YouTube link was submitted.

## Limitations

- Headless verification used deterministic local HTTP responses for the external tab HTML, revision CDN payload and YouTube embed message protocol; live YouTube embed availability still depends on each video's embed permission and browser autoplay policy, and public Songsterr revision availability depends on Songsterr's CDN and terms.
- Initial YouTube co-playback without stored, shared (`VITE_SYNC_ORIGIN`) or user-dropped waveform anchors starts at zero offset until the user adjusts offset/anchors or drops a matching MP3/WAV/M4A/FLAC file in the tab.
