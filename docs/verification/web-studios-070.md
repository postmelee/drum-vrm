# Web studio preview for v0.7.0

## Scope

Local release review of application commit `bdc6af9269d155470b610e70c1418c5c50a0c03a`
on top of the [integration checks](band-integration.md) at `9b43ac2`.
The last published Pages run reviewed was [v0.6.0](https://github.com/postmelee/drum-vrm/actions/runs/52465872020)
at `497deb7`. The candidate includes the manual WAV decisions from
[PR 81](https://github.com/postmelee/drum-vrm/pull/81), the integrated kit,
cast, instrument, string and audience tools, and the [v79 grip fix](fitted-restore.md).
There was no dispatch, tag, public release or PR merge for this check.

The site builds the original [Side Street score and recording](../../scripts/studio-sample.mjs)
in memory. The [build check](../../scripts/check-web-studios.mjs) verifies
four entry pages and the four sample assets against the generated score
metadata, audio, prepared drums, three catalog models, notices, kit and engine.
Side Street uses AvatarSample A, AvatarSample C and the VRM constraint sample.
They retain their original terms. Only the offline workflow prepares arbitrary
Guitar Pro arrangements, local casts and audience motion. A concert still saves
parts and cuts separately.

## Local checks on 2027-01-02

macOS arm64, Node 24.15.0, Rust 1.94.1, desktop Chrome and FFmpeg.
The web suite passed 1,456 tests in 163 files. Rust passed 563 drum and
20 fret tests in both debug and release. Formatting, Clippy, type checking,
WASM, production build and notice generation passed. The development server
returned the same four sample assets as the production site. Generated
performances and browser captures stayed outside the repository.

- Open the home page, enter Drum Studio and return. Check English, Korean
  and Japanese on the landing page. Check English and Korean in the sample
  editors. Exercise the controls with a desktop viewport and
  inspect layout at 360 and 390 CSS pixels. These are viewport simulations.
  Open all nine gallery models. Force the mix download to fail once, retry,
  then supply edits for another revision and confirm the warning.
- Open Side Street in Band Studio. The 13 bars have 160 assigned drum hits
  and 114 synchronization anchors. Change a camera cut and save the track.
  Follow the guitar link at 4.50001 seconds, change pick direction and save
  the part. Open the drum link, export the part, save the solo project and
  reopen it. The hit list and selection matched. Import the guitar and drums
  into the band. Swap stage positions, change guitar and kit, then check both
  loaded parts and compare the re-exported cuts. Also prepare the same
  music with the local commands and play both standalone pages.
- Save the full show with the browser's video command. Decode the VP9/Opus
  result and check 795 frames at 1280 × 720 and 30 fps. Inspect frames at
  1, 7, 13, 20 and 26.25 seconds. Cross-correlate 1.5-second mono windows
  at 8 kHz starting at 1, 11 and 24 seconds against the WAV. Correlations
  exceeded 0.998 with no measured sample shift in those windows.

## Review boundary

The first visit to the full band loads three model files. Performance on
physical phones, browsers other than Chrome and the public Pages host remains
unverified. Existing saved projects still need the matching engine.
Review the homepage, editor controls and decoded example before choosing
a release commit on main under the [release policy](../release-policy.md).
