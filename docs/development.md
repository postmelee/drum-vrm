# Local development

**English** · [한국어](development.ko.md) · [User guides](README.md) · [Work entrypoint](handoff.md) · [How it works](../specs/architecture/overview.md)

Run commands from the repository root. Drum Studio and Band Studio share a WebAssembly engine. Once you build it, you can run the web app or [prepare a local band performance](band.md#make-your-first-take).

1. [Install the tools](#install-the-tools)
2. [Run Drum Studio](#run-drum-studio)
3. [Check the code and build the site](#check-the-code-and-build-the-site)
4. [Check a band performance](#check-a-band-performance)
5. [Inspect the audience](#inspect-the-audience)
6. [Build and verify motion loops](#build-and-verify-motion-loops)

## Install the tools

Use Node.js 24 or newer and Rust 1.94.1 with the `wasm32-unknown-unknown` target. [rust-toolchain.toml](../rust-toolchain.toml) specifies the Rust toolchain. [package-lock.json](../package-lock.json) and [Cargo.lock](../Cargo.lock) pin the dependencies.

```sh
npm ci
cargo install wasm-pack --version 0.15.0 --locked
npm run build:wasm
```

The build generates `src/wasm/`. Run `npm run build:wasm` again after changing Rust. For local band work, install FFmpeg, ffprobe and desktop Chrome as well. [Continue to Band Studio](band.md#make-your-first-take) to build the standalone HTML.

## Run Drum Studio

Run `npm run dev` and open `/drum-vrm/` at the address Vite prints. Select English, Korean or Japanese on the home page or in Drum Studio. Append `?lang=ko` for Korean or `?lang=ja` for Japanese. To start in an empty studio, open `/drum-vrm/?studio=1`.

The web examples at `band/`, `strings/` and `instruments/` use the same base path and support English and Korean. The [sample](band.md#try-it-in-your-browser) is generated at build time or on first request in development. Restart the dev server after changing the engine or score.

For optional shared timing, run `npm run sync:server` in a separate terminal and set `VITE_SYNC_ORIGIN` to that server’s origin in the development environment before starting Vite.

## Check the code and build the site

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
npm run typecheck
npm test
npm run docs:check
```

### Generate license notices

Build the Rust code first or run `cargo fetch --locked`. Then run `npm run licenses` to generate [distribution notices](../public/licenses.txt) from installed npm packages, Rust packages in `Cargo.lock` and the original licenses.

### Preview the production build

```sh
npm run build
npm run preview
```

Vite serves the files in `dist/` under `/drum-vrm/`. Open that path at the address it prints. Use a fresh browser profile to check first use separately from repeat visits.

## Check a band performance

[Prepare a take and build Band Studio](band.md#make-your-first-take) before running these commands. Replace `take` with the folder name you chose. After a Rust change, rebuild WASM and prepare a new take. Include any edited parts, gear and audience settings in the HTML for the run. Keep the take, generated pages, reports and movies private.

```sh
npm run band:audit -- take
npm run band:audit -- take --frames
```

The first command measures posed fingers against the strings in Chrome and writes contact results and drum diagnostics to a private JSON file. The second adds a full 60 fps pass. Check peak overlap times between adjacent fingers on both hands, including rests, contact with both faces of the pick and maximum picking-wrist bend. See [what the checks measure](../specs/architecture/band-stage.md#checking-fretboard-contact).

## Inspect the audience

Build the take with `npm run band:studio -- take --audience`. The [audience guide](../specs/architecture/audience.md) covers movement, collisions, recovery and how to export individual entrants and solo clips.

### Replay collisions and visits

| Command | What to look for |
| --- | --- |
| `npm run band:render -- take --replay auto --replay-lang en` | Silent `Replay.mp4` shows up to six collisions at one-third speed. Compare the concert and the isolated pair side by side, with a contact strip for each foot. |
| `npm run band:render -- take --visits auto --replay-lang en` | `Visits.mp4` follows each person in a mint shirt from entry to exit at half speed. |

Omit `--replay-lang en` for Korean captions.

### Inspect a two-hand catch

Run `npm run audience:rim -- take` and open `.local/band.noindex/take/Hands.html`. Use **1**, **2** and **3** to see the palms, the side view and the chain of people behind the pair. **Nearby** reveals who blocks the elbow after release. **GLB** saves the group through recovery at real speed. Quiet takes may have no catches.

Run `npm run audience:sleeves:check -- take --fps 240 --group` to check both sleeves from the first reach until the back row regains balance. See [catch mechanics and checks](../specs/architecture/rim-support.md).

### Follow one person

Run `npm run audience:focus -- take` and open `.local/band.noindex/take/Focus.html`. [Select a gesture or catch](../specs/architecture/rim-support.md#follow-a-listener), zoom to the chest and toggle the arm fit and skeleton at the same recording time.

## Build and verify motion loops

```sh
npm run audience:live
npm run audience:live:check
```

Open `.local/audience.noindex/Live/Pit Room.html` to review the silent loops or play `Club.glb` on repeat in a 3D scene. To make the original six-person `Pit.glb`, run `npm run audience:build` and check it with `npm run audience:check`.

### Reuse a movement

Follow the [local video guide](../specs/architecture/audience.md#motion-from-a-local-video) to extract motion and share it across the crowd using `--motion`. Use the same motion file for the build and the check. Full-body clips go in `Loops/` and upper-body rotations in `Layers/`. Upper-body clips preserve the existing footwork.

To [combine a step and an upper-body movement](../specs/architecture/rim-support.md#combine-a-step-and-an-upper-body-movement), pass `--mix StepName+UpperName` for each pair in both commands. Substitute names from your motion file. Open `Pairs.html` to compare the results.
