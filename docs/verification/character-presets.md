# Bundled character preset verification

## Scope and provenance

The owner requested on 2026-10-26 that the previously local test VRMs be
selectable from a dropdown and published on Pages. The preceding public batch
`2f9ca06cfa9fa19b493608e3e8f6881ac41257dc` did not include character VRMs.
This change is scoped to three unchanged official sample artifacts; it does not
publish other user models or change their licenses to MIT.

`public/characters/*-provenance.json` owns the exact source commits, original
hashes, embedded rights settings, notices and the distribution decision. All
three permit redistribution. Seed-san requires credit. AvatarSample_B retains
additional VRoid sample conditions, including restrictions on paid sample
redistribution and character-creation-service reuse. The application performs
transient posing; it does not generate or export modified avatar files.

## Implementation boundary

- Character offers the native skeleton and three samples. Model bytes download
  only after selection, from the application's own deployment base.
- Size and SHA-256 must match provenance before the existing VRM 1.0 preflight,
  semantic adapter, automatic fitting and staged adoption run.
- Download errors/cancellation retain the committed character; the UI returns
  to its previous selection. Local VRM import remains available.
- Model creators and source/license/provenance links are visible in Character.
  Language changes preserve the model, score and playback position.
- No Rust planner, source MIDI times, fitting bounds or collision tolerances
  changed. Fresh-session project restore retains its existing file-relink policy.

## Checks

- 207 tests across 28 files passed; TypeScript and production build passed.
- Preset tests use all three real public binaries and the actual VRM inspector.
  They cover deployment-base URLs, size/hash mismatch, HTTP errors, unknown IDs,
  and cancellation before/after download.
- `npm run licenses` verifies every bundled model/legal-file hash and compares
  recorded rights against the binary's embedded VRM metadata. Generated notices
  include the full license, original source notices and additional sample terms.
- Documentation check and `git diff --check` passed. Independent review found
  no blocking selector, state-retention or provenance regression.
- Actual local browser: import AvatarSample_B from the dropdown, prepare and
  play the 30-second Studio demo, pause/seek to 12.5 s, switch to Seed-san, then
  switch English to Korean. The score retained 193 notes/193 hits and 12.5 s;
  both models reported an applied automatic fit. Seed-san attribution appeared.
- Twist loaded through the same selector and displayed the existing bounded-fit
  failure, retaining the prior kit and the 12.5 s position. The dropdown labels
  this sample's fit limitation; import success is not claimed as fit success.

## Remaining limits

Preset distribution makes testing easier; it does not complete #17/#18/#23.
Twist automatic fitting, remaining tom/cymbal approach contacts and visible
skin/clothing interference retain their existing evidence and follow-up scope.
See [equipment contact evidence](equipment-contact.md), [model guidance](../models.md)
and [rig contract](../../specs/architecture/rig-contract.md).


## Pages publication

[PR #52](https://github.com/postmelee/drum-vrm/pull/52) merged the tested head
`e16fee1a700cc851a18786cf415722239b108ac6` as
`d23a9400abc9461633f26a9b805659026626a633`; the trees are identical.
[PR CI](https://github.com/postmelee/drum-vrm/actions/runs/40286637305) and
[Pages run 40287177636](https://github.com/postmelee/drum-vrm/actions/runs/40287177636)
passed. Pages repeated the complete Rust/WASM/browser/build/license/doc pipeline.
No tag or GitHub Release was created.

All 35 served non-source-map files matched that CI artifact byte-for-byte,
including all three VRMs, provenance and legal notices. Artifact ID:
`12635065942`; archive digest:
`sha256:950eca15998fc7261fa1092e6eacfcb78a3812d3ab857d083efb1c3893b861f3`.
The deployed WASM hash remains
`688482e465bd9c2e18d6124caf6b8b776a678cfd44c42db95c6cceeac4d73a37`.

[English](https://postmelee.github.io/drum-vrm/?lang=en) ·
[한국어](https://postmelee.github.io/drum-vrm/?lang=ko).

In the actual public browser, Seed-san, Twist and AvatarSample_B each downloaded
and loaded from the selector. Seed-san and AvatarSample_B applied automatic fits;
Twist retained its explicit failure. AvatarSample_B prepared the Studio demo
(193 source notes/193 hits), played, paused and sought to 12.5 s. Switching to
Korean retained the model and time. No console errors were observed.

An existing fit-message issue was also recorded on #17: after switching from a
failed Twist fit to a successful preset before loading MIDI, Character shows the
new successful result but the bottom prior-fit warning remains until score
preparation. The current model result and prior footer must not be conflated;
message clearing remains a follow-up with fit UX. Returning to the native rig
was verified locally with the score and 12.5 s position retained.

## Character library on Pages

### Reviewed changes

The [approval record](../approval.md#character-library-pages-approval)
identifies the reviewed commit, merge and matching tree for
[PR #67](https://github.com/postmelee/drum-vrm/pull/67), related to
[#17](https://github.com/postmelee/drum-vrm/issues/17). Six presets join
the original three. The [model guide](../models.md#bundled-character-presets)
lists changes to the VRoid samples, creator credits and license terms.
The [Unity-chan · Sporty record](../../public/characters/unity-chan-sporty-provenance.json)
identifies the unmodified VRM and complete UCL package.

### Local acceptance

The production build under `/drum-vrm/` passed TypeScript, 480 Vitest
tests and 14 Node tests. The notice generator covered all nine models.
Documentation checks covered 133 files and 23 bilingual pairs. The
existing Vite warning about the main JavaScript bundle remains.

All 33 character resources returned the expected hashes from the local
preview. The nine VRMs total 118,474,676 bytes. Each loads on demand.
The public and built directories and Git inventory contained the same
nine models. No unapproved development models were included.

In the in-app browser on macOS, the Korean selector loaded all nine
presets. Switching to English retained the selected model. The Hub
panel applied Sporty without a login and showed the required credit.
Saving a copy kept one entry in the main selector. Removing it kept
the public preset available. The Jungle Pocket listing linked to the
source and offered local storage. No Hub sign-in is built into the app.

### Public verification

On 2026-12-16 KST [main CI](https://github.com/postmelee/drum-vrm/actions/runs/49703390192)
and [Pages run 49703456216](https://github.com/postmelee/drum-vrm/actions/runs/49703456216)
passed for `319b3fc210c82d2a36bc6502e5e678eeadb58412`.
The Pages workflow repeated the checks before publishing.
The [v0.3.0 download](https://github.com/postmelee/drum-vrm/releases/tag/v0.3.0)
remains the earlier three-preset build. No tag or GitHub Release changed.

The GitHub Pages artifact `16955769203` had one-day retention. Its downloaded
ZIP matched GitHub's digest. All 65 public files, including seven source
maps, nine VRMs, provenance, license documents and the UCL archive, matched
the artifact byte for byte. The public WASM was unchanged from the previous
deployment. The three SHA-256 values identify different files.

| File | SHA-256 |
| --- | --- |
| GitHub Actions ZIP | `bb7a33db726661f2f6870a67457d195b43e91dc73dd8787a10bc7fab517bfd8c` |
| Inner `artifact.tar` | `4d15c67970fde5c58fd833547c41660a655d2c405400aed9ed6b16fd8fc420dd` |
| Deployed engine WASM | `35e000af41ce464ac9a8ff5f28110e2d70bf4cb2c6327646e8c77737ff1e5576` |

The [Korean app](https://postmelee.github.io/drum-vrm/?lang=ko) opened
with the skeleton in the in-app browser on macOS. All nine presets loaded
in shared mode without a Hub login. Sporty's credit, source, distribution
record and license package were accessible. The 18 source links pointed
to distinct Hub model URLs. Both Jungle Pocket entries offered a link
and browser storage. Switching to [English](https://postmelee.github.io/drum-vrm/?lang=en)
and back retained the active model. The 12-second posture demo remained
ready at 0:00 when switching to AvatarSample_A, Vita and Victoria Rubin.
No browser console errors were observed.

These checks cover availability, import and selection. They do not
establish skin or garment clearance, full-song motion quality or video
export on each model. Visitors supply their own files for the 17
source-only conversions. Original mesh redistribution permissions remain
unverified.

## Guided character library on Pages

On 2026-12-16 KST the [approved](../approval.md#guided-character-library-approval)
[PR #69](https://github.com/postmelee/drum-vrm/pull/69) shipped at
`faf021d3889030d8db35593a49e508e67494c9a0`.
[PR checks](https://github.com/postmelee/drum-vrm/actions/runs/49715478260),
[main CI](https://github.com/postmelee/drum-vrm/actions/runs/49717185834)
and the [Pages build and deployment](https://github.com/postmelee/drum-vrm/actions/runs/49717247413)
passed. GitHub reported Node 20 action deprecation warnings. The deployment
ran successfully under Node 24. The v0.3.0 archive and tags remain unchanged.

The ZIP matched the digest for Pages artifact `16962279808` (one-day retention).
All 65 files fetched from Pages matched the artifact by SHA-256.
The nine bundled VRMs remain the only model files in VRM format.
The WASM digest is unchanged from the earlier library deployment.

| File | SHA-256 |
| --- | --- |
| GitHub Actions ZIP | `9cd8cef5d389580536aaf2faef53398ed269e3ac37d9335e5cb80f9f3160ff31` |
| Inner artifact.tar | `c5877e9972221db46d74b3e4beed8e6bc7fd0c97e46d9d8878971c6d90cfc8d7` |
| index.html | `067228bce2fd9f7486946a2c596fa8443c2271b045c558eaa8d318646296ac08` |
| Engine WASM | `35e000af41ce464ac9a8ff5f28110e2d70bf4cb2c6327646e8c77737ff1e5576` |

The [public studio](https://postmelee.github.io/drum-vrm/?lang=ko)
opened in the macOS in-app browser with the default skeleton. Presets
listed nine characters. Discover selected Jungle Pocket first. All 18
entries resolved to distinct Hub model links in the UI. In My models,
the file picker connected a copy of the published Unity-chan · Sporty VRM.
The model, credit and shared mode survived a reload after setting it as
the browser default. Switching to English retained the selection.
Clearing the default preserved the saved copy. After removing that test
copy and reopening in Korean, the skeleton returned. No console errors
were observed.

Local checks included 483 tests, a production build, a numeric filename,
batch import and portrait restoration. Public verification used the
file picker and a bundled sample. It did not exercise drag-and-drop,
remote account sign-in or every source file. Visitors supply their own
downloads for the other 17 entries. No API integration was deployed.
