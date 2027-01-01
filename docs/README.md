# Documentation

**English** · [한국어](README.ko.md) · [Drum VRM](../README.md)

[Try a demo](https://postmelee.github.io/drum-vrm/?demo=1&lang=en) · [Open a MIDI](https://postmelee.github.io/drum-vrm/?lang=en#import) · [From MIDI to video](projects.md#from-midi-to-video)

[Open the English app](https://postmelee.github.io/drum-vrm/?lang=en). Use the globe menu on the home page or in Drum Studio to choose **English / 한국어 / [日本語](https://postmelee.github.io/drum-vrm/?lang=ja)** without reloading.

[Guides by task](#work-on-a-performance) · [How it works](../specs/architecture/overview.md) · [Development](#develop-and-verify) · [Licenses](#research-and-licenses)

## Work on a performance

| Task | Guide |
| --- | --- |
| Use your own files | [Supported files and browsers](projects.md#supported-files-and-browsers) · [Import MIDI](projects.md#from-midi-to-video) |
| Start from a link or a drum tab | [Bookmark setup and preview audio](projects.md#start-with-a-link-or-bookmark) |
| Find a character and check its terms | [Character models](models.md) |
| Compare performers on the same part | [Switch models](models.md#compare-the-same-performance-across-models) · [Demo scores](calibration.md#try-a-demo-score) |
| Adjust the seat, pedals or striking surfaces | [Fit the kit](calibration.md#fit-a-character-to-the-kit) · [Change drum bodies](calibration.md#replace-drum-bodies-while-keeping-hardware) |
| Check a hand assignment or an unreachable hit | [Inspect a passage](calibration.md#inspect-a-problem-passage) |
| Play along with a recording | [Align a WAV](export.md#align-a-wav) · [Review hits and timing](export.md#review-a-performance) |
| Save a session and relink the originals | [Local projects](projects.md) · [Saved corrections](projects.md#saved-corrections) |
| Set up a shot and save the result | [Edit the camera track](projects.md#edit-the-camera-track) · [Export a video](export.md#export-a-video) |
| Try a band in your browser | [Edit the example and explore instruments](band.md#try-it-in-your-browser) |
| Stage a band locally | [Prepare a take](band.md#make-your-first-take) · [Edit parts](band.md#edit-individual-parts) · [Camera and video](band.md#direct-and-export-the-video) |

## Develop and verify

Start with [local setup](development.md) and the [work entrypoint](handoff.md). The [technical design](../specs/README.md) describes the code. [Development priorities](plan.md) explain how to select the next outcome. [Issues](https://github.com/postmelee/drum-vrm/issues) track work in progress.

| Question | Where to look |
| --- | --- |
| What must stay true across inputs? | [Product requirements](../specs/requirements.md) and [component boundaries](../specs/architecture/studio-runtime.md) |
| What was actually tested? | [Performance cases](verification/performance-cases.md) and [verification records](verification/) for a given revision and environment |
| What was published? | [Releases](https://github.com/postmelee/drum-vrm/releases) and [deployment history](approval.md) |

## Research and licenses

The project develops its own motion rules using **Keiichi Nagata’s [Yamaha DTX402 Series — Drum Score / Instruction](https://data.yamaha.com/files/download/other_assets/7/1224887/DTX_DrumScore_Instruction_eng.pdf)** (© 2018 Yamaha Corporation), grip instruction and animation research. See [performance foundations](performance-foundations.md), the [research sources and terms of use](research/references.md) and [recorded drummer MIDI studies](research/drummer-midi.md). Citation does not imply endorsement.

- Original code is [MIT](../LICENSE). [Distribution notices](../public/licenses.txt) list dependencies, versions, sources, licenses, the Mediabunny and `@coderline/alphatab` MPL-2.0 corresponding-source links, and the adapted MIT `src/songsterr-converter/` notice.
- [Drum assets](../public/models/README.md) retain Innerscene’s CC0 and Batoski and smoj’s CC BY 3.0 provenance, credits and adaptations.
- [`투명소녀1.mid`](../public/demos/transparent-girl-1-provenance.json) has separate permission for distribution with this project. MIT does not cover the song.
- The [Jungle Pocket model](../public/characters/jungle-pocket-provenance.json) on the home page is for noncommercial use only. The [Almond Eye performance excerpt](../public/demos/transparent-girl-1-excerpt-provenance.json) and its soundtrack are outside the MIT license.
- [Bundled VRM samples](models.md#bundled-character-presets) have individual terms. Add credits yourself when publishing videos with Seed-san, Low-Poly Godette or Unity-chan · Sporty.
- [Unity-chan · Sporty](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) by 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL · [Unity-Chan License](https://unity3d.jp/unity-chan_contents/license.php?lang=ja).
- External sound samples, motion datasets and ML weights are excluded. Check data and weight licenses separately from paper licenses.

[Demo credits](demo-credits.md) · [VRM models](research/vrm-models.md) · [Drum assets](research/drum-assets.md) · [Follow-up survey](research/drum-assets-followup.md) · [Design decisions](decisions/README.md)
