# <img src="public/icons/headphones.png" width="40" height="40" alt="" align="middle"> Drum VRM

**English** · [한국어](README.ko.md)

Make a 3D performance video in your browser. Play drums with your MIDI or try an example song to edit guitar and bass parts and direct a band. Drum VRM is free and open source.

**[Choose a studio](https://postmelee.github.io/drum-vrm/?lang=en) · [Drum demo](https://postmelee.github.io/drum-vrm/?demo=1&lang=en) · [Open your own MIDI](https://postmelee.github.io/drum-vrm/?lang=en#import)**

[Use the app](#use-the-app) · [Features](#features) · [Where we’re headed](#where-were-headed) · [Documentation](#documentation)

https://github.com/user-attachments/assets/3f3fd9a9-35c7-4031-88a0-d5da38ce787e

*Almond Eye performing “Transparent Girl 1” · [Open the 30-second video](https://postmelee.github.io/drum-vrm/demos/transparent-girl-1-excerpt.mp4) · [Video and audio terms](public/demos/transparent-girl-1-excerpt-provenance.json)*

## Use the app

1. **Start** with a demo or [load your drum MIDI](docs/projects.md#from-midi-to-video).
2. **Edit** your [character](docs/models.md), kit and [camera shots](docs/projects.md#edit-the-camera-track).
3. **Save** a [project](docs/projects.md#save-a-performance) to keep editing or export a [video](docs/export.md#export-a-video) to share.

Your browser processes imported MIDI, WAV and model files locally. Keep the original files and the same engine version to [reopen your project](docs/projects.md#reopen-a-project).

## Features

| Studio | What you can do | Where it runs |
| --- | --- | --- |
| [Drum Studio](docs/projects.md) | Change which hand plays a hit, adjust accents and [sync to a WAV](docs/export.md#align-a-wav). | Web browser |
| [String Studio](docs/band.md#refine-guitar-or-bass) | Edit guitar and bass [fingering and picking directions](specs/architecture/band-strings.md#fingering-and-picking) on the TAB. | [Web example](docs/band.md#try-it-in-your-browser) |
| [Band Studio](docs/band.md#try-it-in-your-browser) | Change instruments and stage positions, edit camera cuts and save a video. | Web example |
| [Instrument gallery](docs/band.md#choose-instruments-and-stage-positions) | Rotate and compare guitars, basses and drum kits. | Web browser |

To stage your own Guitar Pro score with a recording or [add an audience](docs/band.md#add-an-audience), [prepare a local performance](docs/band.md#make-your-first-take).

## Where we’re headed

**Edit one part and pick up the whole show where you left off.** Today you save [individual parts](docs/band.md#edit-individual-parts) and [camera cuts](docs/band.md#direct-and-export-the-video) separately. Our next goal is to reopen the cast, stage, edits and playback position together.

```mermaid
flowchart TB
  P["Shared concert project · planned"] -.-> T["Score, audio and timeline"]
  P -.-> C["Performers and instruments"]
  P -.-> V["Vocal Studio · proposed"]
  P -.-> D
  P -.-> S
  D["Drum Studio"] -->|Drum part| R["Play the parts in sync"]
  S["String Studio"] -->|Guitar or bass part| R
  V -.-> R
  T --> R
  C --> R
  R --> B["Band Studio"]
  B --> L["Venue, lights and audience"]
  B --> A["Automatic and edited shots"]
  B --> X["Preview and video"]
  classDef core fill:#dbeafe,stroke:#2563eb,color:#10244b
  classDef upcoming fill:#ffedd5,stroke:#c65d16,color:#5f280b,stroke-dasharray:4 3
  class P,V upcoming
  class R,B core
```

Dashed lines show [planned or proposed features](specs/requirements.md#local-ensemble-and-direction).

## Documentation

- **Using the studios** · [Guides by task](docs/README.md#work-on-a-performance) · [Supported files](docs/projects.md#supported-files-and-browsers) · [Stage a band](docs/band.md)
- **How it works** · [Architecture overview](specs/architecture/overview.md) · [Playing technique](docs/performance-foundations.md)
- **Development** · [Local setup](docs/development.md) · [Technical specifications](specs/README.md)

The code uses the [MIT license](LICENSE). Models, music and videos have separate terms. Check [licenses and credits](docs/README.md#research-and-licenses) before publishing.
