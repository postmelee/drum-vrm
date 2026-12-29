# Documentation

**English** · [한국어](README.ko.md) · [Drum VRM](../README.md)

See [Use the app](../README.md#use-the-app) to play a demo or open a MIDI file.

[Open the English app](https://postmelee.github.io/drum-vrm/?lang=en). Use the globe menu on the home page or in the studio to choose **English / 한국어 / [日本語](https://postmelee.github.io/drum-vrm/?lang=ja)** without reloading.

## Use and customize

| Goal | Guide |
| --- | --- |
| Find a model, check its terms and load VRM | [Character models](models.md) |
| Fit the seat, hands and feet; replace drum parts | [Calibration and drum parts](calibration.md) |
| Save a setup and relink its local files | [Local projects](projects.md) |
| Align your WAV and export video | [WAV and video export](export.md) |
| Understand the instructional basis and source credits | [Performance foundations](performance-foundations.md) |
| Models and drums in the 34-second “No mocap” demo | [Creators and terms](demo-credits.md) |

## Explore the design

The [technical design index](../specs/README.md) explains requirements and implementation boundaries. Useful starting points are [architecture](../specs/architecture/overview.md), [body/kit calibration](../specs/architecture/calibration.md), [VRM compatibility](../specs/architecture/rig-compatibility.md), [performance expression](../specs/architecture/performance-expression.md), and [dependency choices](../specs/architecture/dependencies.md).

[Research and reuse](research/references.md) records animation papers, tools and data. [VRM models](research/vrm-models.md), [drum assets](research/drum-assets.md) and the [follow-up asset survey](research/drum-assets-followup.md) retain source-specific findings and permissions. [Design decisions](decisions/README.md) preserve accepted tradeoffs.

## Verification

A verification record describes one environment and tested revision, not universal support or a new release.

| Scope | Evidence |
| --- | --- |
| Nine character presets and the browser library for VRoid Hub | [Earlier Pages deployment](verification/character-presets.md#guided-character-library-on-pages) |
| Complete performance, WAV, saved projects and export | [0.6.0 integration checks](verification/studio-0.6-candidate.md) |
| v0.4.0 performance and camera editing | [Release notes](studio-0.4.md) · [Integration checks](verification/studio-0.4-candidate.md) |
| v0.3.0 with three presets, projects and studio comparison | [Release archive and checksum](https://github.com/postmelee/drum-vrm/releases/tag/v0.3.0) · [Local checks](verification/studio-0.3-candidate.md) |
| Hat transfers, roll wrists and shared motion | [v49 motion checks](verification/hat-release-and-roll-wrists.md) |
| Common time, simplified studio and stick recovery | [Studio and motion review](verification/studio-motion.md) |
| Detailed tom holders, cymbal stands and multi-view layout | [Hardware checks](verification/detailed-hardware.md) |
| Automatic fit, measured body clearance and temporal coordination | [Body-clearance checks](verification/body-clearance-measurements.md) |
| Published browser batches | [Pages deployment evidence](verification/pages-browser-performance.md) |
| Public MIDI-to-video workflow | [v0.2 studio checks](verification/studio-0.2.md) |
| Acoustic kit and lighting | [Finish checks](verification/acoustic-finishes.md) |
| VRM application and output path | [VRM checks](verification/vrm-studio-unreleased.md) |
| Seat, contact points and shared hardware | [Calibration checks](verification/calibration-unreleased.md) |
| Palm direction and remaining wrist limits | [Palm checks](verification/palm-orientation-unreleased.md) |

For asset terms, see [bundled model credits](../public/models/README.md) and [distribution notices](../public/licenses.txt). Original application code uses the [MIT license](../LICENSE).
