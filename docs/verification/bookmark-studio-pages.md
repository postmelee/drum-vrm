# Bookmark installer, in-browser conversion and YouTube co-playback verification

Scope is the isolated `codex/v051-bookmarks` branch based directly on `v0.5.0` (`151421fdafd29f2139f7a4ac4d498b6b3cb8842b`), keeping ongoing work in other local worktrees untouched. No tag, GitHub Release or GitHub Pages deployment is implied by this record.

## Automated checks

- macOS with Node 24.15.0, Rust 1.94.1 and wasm-pack 0.15.0.
- `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings` and `cargo test --workspace --locked` passed all 520 Rust tests.
- `npm run build:wasm -- -- --locked`, `npm run typecheck`, `npm test` (84 suites, 707 tests, including Songsterr public YouTube `video` ID extraction in `tests/score-bookmark.test.ts` and end-to-end `readScore` → `bookmark.worker.ts` CDN fallback → WASM `songsterrDownloader` planning), `npm run licenses`, `npm run docs:check` (157 files, 1,646 relative links, 23 bilingual pairs, zero errors) and `npm run build:web` passed.
- Verified `dist/`: includes `guides/bookmark.mp4` and the lazy `assets/bookmark.worker-*.js` module chunk, excludes `guides/midi.mp4`, external downloader links, soundfonts and music notation font files, and ships updated MPL-2.0 (`mediabunny`, `@coderline/alphatab`) and adapted MIT (`src/songsterr-converter/`) notices in `public/licenses.txt` and `THIRD_PARTY_NOTICES.md`.

## Fresh browser verification

Tested `npm run preview -- --port 4173 --strictPort` (`http://localhost:4173/drum-vrm/`) in newly created isolated Chrome profiles (`--user-data-dir`, headless Chromium with SwiftShader, muted audio) with zero uncaught page or worker exceptions:

1. **Landing bookmark tutorial and three-language layout**
   - Opening `/drum-vrm/?lang=ko#bookmark-guide` automatically opened the installation dialog, loaded `/drum-vrm/guides/bookmark.mp4` (24.00 s, HTTP 206 byte-range verified), seeked chapter 4 to 14.89 s with `aria-current="step"`, and exposed `#score-bookmark` targeting `/drum-vrm/?lang=ko&studio=1#drum-part=`.
   - Confirmed zero `songsterr-downloader.com` links and zero `midi.mp4` references.
   - Checked Korean, English and Japanese layouts on landing and Studio at `1440 × 860` and `390 × 844` with zero horizontal overflow.
2. **Songsterr-linked YouTube extraction and non-blocking bottom-left sync dock**
   - Verified `readScore` extracts public 11-character YouTube `video` IDs from Songsterr's player DOM, `<script id="state">` (`videos` / `videoPoints`, preferring `feature: null` full mix), `__store__` (verified by `songId`) and non-stale resource entries without reading cookies, account data or `X-Sr-Token` tokens.
   - Navigating to `#drum-part=` immediately cleared the URL fragment, loaded `jungle-pocket` in shared mode, and mounted `<aside id="sync-dock">` at bottom-left (`left: 12px; bottom: 12px; width: 300px`) with zero `<dialog open>` backdrop (`openDialogs === 0`). Confirmed `#stage` received pointer events and camera preset switching (`[data-camera="front"]`) worked live while tab conversion was still in progress, alongside direct `youtu.be/<id>` open/copy actions and optional audio pre-drop queuing.
3. **Drums-first arrival → in-place bottom-left YouTube sync co-playback**
   - When no stored/shared sync timing existed for the incoming `(midiSha256, videoId)` pair, Studio started crisp solo synthesized drums immediately (`status: "연주 중"`, zero duplicate loading toasts) while `#sync-dock` transitioned in place at `left: 12px; bottom: 12px` to **Enjoy with YouTube** (`YouTube와 함께 연주`).
   - Dropping a 34.5 s 48 kHz mono WAV synthesized with a `+1.250 s` leading offset onto `#sync-dock` matched `offsetSeconds = 1.25` (9 variable-tempo anchors), hid `#sync-dock`, mounted `#youtube-dock` in place at `left: 12px; bottom: 12px` co-playing in sync, and posted a single success notification offering one-click **Save sync** (`이 싱크 저장`).

## Limitations

- Headless verification used deterministic local HTTP responses for the external tab HTML, revision CDN payload and YouTube embed message protocol; live YouTube embed availability depends on each video's embed permission, browser autoplay policy and using `https://` or `http://localhost` (YouTube blocks official music embeds on IP-literal `127.0.0.1` with Error 150/153), and public Songsterr revision availability depends on Songsterr's CDN and terms.
- Uncalibrated Songsterr bookmarks do not carry Songsterr's token-gated `video-points` list, so Studio defaults to drums-first playback until stored timing, optional `VITE_SYNC_ORIGIN` shared timing, or a user-dropped MP3/WAV/M4A/FLAC waveform sync provides verified anchors.
