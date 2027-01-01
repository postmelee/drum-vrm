# Documentation

**English** · [한국어](README.ko.md) · [Drum VRM](../README.md)

[Try a demo](https://postmelee.github.io/drum-vrm/?demo=1&lang=en) · [Open a MIDI](https://postmelee.github.io/drum-vrm/?lang=en#import) · [From MIDI to video](../README.md#use-the-app)

[Open the English app](https://postmelee.github.io/drum-vrm/?lang=en). Use the globe menu on the home page or in the studio to choose **English / 한국어 / [日本語](https://postmelee.github.io/drum-vrm/?lang=ja)** without reloading.

## Work on a performance

| Task | Guide |
| --- | --- |
| Start from a link or a drum tab | [Bookmark setup and preview audio](projects.md#start-with-a-link-or-bookmark) |
| Find a character and check its terms | [Character models](models.md) |
| Compare performers on the same part | [Switch models](models.md#compare-the-same-performance-across-models) · [Demo scores](calibration.md#try-a-demo-score) |
| Adjust the seat, pedals or striking surfaces | [Fit the kit](calibration.md#fit-a-character-to-the-kit) · [Change drum bodies](calibration.md#replace-drum-bodies-while-keeping-hardware) |
| Check a hand assignment or an unreachable hit | [Inspect a passage](calibration.md#inspect-a-problem-passage) |
| Play along with a recording | [Align a WAV](export.md#align-a-wav) · [Review hits and timing](export.md#review-a-performance) |
| Save a session and relink the originals | [Local projects](projects.md) · [Saved corrections](projects.md#saved-corrections) |
| Set up a shot and save the result | [Edit the camera track](projects.md#edit-the-camera-track) · [Export a video](export.md#export-a-video) |
| Stage a band locally | [Prepare and render a take](../README.md#band-studio-on-your-computer) · [Transfer drums](../specs/architecture/drum-part.md) · [Edit guitar or bass](../specs/architecture/band-strings.md) |

## Develop and verify

Start with [local setup](../README.md#local-development) and the [work entrypoint](handoff.md). The [technical design](../specs/README.md) describes the code. [Development priorities](plan.md) explain how to select the next outcome. [Issues](https://github.com/postmelee/drum-vrm/issues) track work in progress.

| Question | Where to look |
| --- | --- |
| What must stay true across inputs? | [Product requirements](../specs/requirements.md) and [component boundaries](../specs/architecture/overview.md) |
| What was actually tested? | [Performance cases](verification/performance-cases.md) and [verification records](verification/) for a given revision and environment |
| What was published? | [Releases](https://github.com/postmelee/drum-vrm/releases) and [deployment history](approval.md) |

## Sources and credits

[Performance foundations](performance-foundations.md) cover grip and technique. [Design decisions](decisions/README.md) preserve the rationale behind the implementation. See [research and reuse](research/references.md), [VRM models](research/vrm-models.md), [drum assets](research/drum-assets.md) and the [follow-up survey](research/drum-assets-followup.md) for sources and terms.

The [30-second performance](../public/demos/transparent-girl-1-excerpt-provenance.json) and the [34-second “No mocap” demo](demo-credits.md) have distinct credits. For asset terms, see [bundled model credits](../public/models/README.md) and [distribution notices](../public/licenses.txt). Original application code uses the [MIT license](../LICENSE).
