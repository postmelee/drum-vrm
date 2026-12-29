# Preparing character models

**English** · [한국어](models.ko.md) · [Documentation](README.md) · [Open the app](https://postmelee.github.io/drum-vrm/?lang=en)

Choose from ten presets, save [VRoid Hub downloads](#save-models-from-vroid-hub) in your browser or import your own character.

## Bundled character presets

The home page uses Jungle Pocket when there is no [default character](#browser-default).
Choose a preset under **Character** to download that model. The app uses the same
import checks and selected motion mode as a local VRM. Use
**Cancel download** to keep the current model while stopping a preset download.

| Preset | Creator and terms | File notes |
| --- | --- | --- |
| [AvatarSample_A](../public/characters/avatar-sample-a-provenance.json) | VRoid Project, VRoid Hub license v1 and VRoid sample conditions | VRM 0.0, 4096 px textures reduced to 2048 px. |
| [AvatarSample_B](../public/characters/avatar-sample-b-provenance.json) | VRoid Project, VRM Public License and VRoid sample conditions | Pinned ChatVRM file, VRM 1.0. |
| [AvatarSample_C](../public/characters/avatar-sample-c-provenance.json) | VRoid Project, VRoid Hub license v1 and VRoid sample conditions | VRM 0.0, 4096 px textures reduced to 2048 px. |
| [Vita (β Ver AvatarSample_3)](../public/characters/avatar-beta-3-provenance.json) | VRoid Project, CC0 1.0 | Only the missing `specVersion` was restored to `0.0`. |
| [Victoria Rubin (β Ver AvatarSample_4)](../public/characters/avatar-beta-4-provenance.json) | VRoid Project, CC0 1.0 | Only the missing `specVersion` was restored to `0.0`. |
| [Seed-san](../public/characters/seed-san-provenance.json) | VirtualCast, Inc., VRM Public License, **credit required** | A different body and bone-constraint configuration. |
| [Twist sample](../public/characters/twist-provenance.json) | pixiv Inc., VRM Public License | Constraints and auxiliary rig. |
| [Low-Poly Godette](../public/characters/godette-provenance.json) | SirRichard94 & Lyuma, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), **credit required** | [Original model](https://github.com/SirRichard94/low-poly-godette) by SirRichard94, VRM adaptation © 2021 Lyuma. |
| [Unity-chan · Sporty](../public/characters/unity-chan-sporty-provenance.json) | 氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL, **credit required** | VRM 0.0 from [VRoid Hub](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270), [Unity-Chan License](https://unity3d.jp/unity-chan_contents/license.php?lang=ja). |
| [Jungle Pocket](../public/characters/jungle-pocket-provenance.json) | VRM conversion by felix catux, noncommercial use only | Original VRM 0.0 used on the home page. |

Each preset links to its source, file hashes, changes and terms. When publishing
videos with Seed-san, Low-Poly Godette or Unity-chan · Sporty, include the credit in that record.
The exporter does not add credits automatically or export avatar files.
Check **Analysis** for fitting and motion warnings.

### Unity-chan · Sporty

Choose **Character → Unity-chan · Sporty** to use the preset directly. For a public video, put **氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL** in the video or its description.

The [model listing](https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270) permits avatar use, commercial use, modification and redistribution with credit. It prohibits violent and sexual depictions. The [Unity-Chan License 3.0](https://unity3d.jp/unity-chan_contents/license.php?lang=ja) also restricts adult content, political statements, use for a specific religion and training or input for AI image generation. When redistributing model data, pass on the terms and include the credit and the [complete license package](../public/characters/License/UCL3.0.zip).

## Save models from VRoid Hub

1. In **Character → Discover**, choose a model and follow **1. Download on VRoid Hub ↗**. Sign in on Hub, choose Download and review the terms before accepting and saving the original `.vrm`. Models marked ✓ are ready to use.
2. Return to **2. Connect downloaded VRM** and click or drop files there. Numeric filenames work. One file is saved and applied immediately. A batch keeps the current character.
3. Choose a saved model in **My models**. Choose **Set as browser default** to load it next time. **Manage → Remove from browser** deletes the copy, preview and any default pointing to that copy.

The app compares size, VRM version and embedded redistribution, credit and commercial terms. For other files use **My models → Import VRM / ZIP / FBX…**. Models without embedded previews get a portrait on first use. Keep your originals.

Of the 18 Hub listings, Unity-chan · Sporty and Jungle Pocket are also bundled presets.

- If you already downloaded [Unity-chan · Sporty](#unity-chan--sporty), you can link the exact original using the same steps. The app reuses the verified browser copy and downloads the bundled preset if the copy is missing or damaged. To replace any saved model with a different file, remove its old copy first.
- Of the 17 conversions by [felix catux](https://hub.vroid.com/en/users/53092188), the owner confirmed redistribution rights for the [Jungle Pocket model](../public/characters/jungle-pocket-provenance.json) shown on the home page. The other 16, including the alternate outfit, require your own downloads. Commercial use is prohibited.

Check the source again before publishing or sharing. A file passing the import checks does not establish permission for your intended use.

## Browser default

In **Character**, import a VRM and choose **Save VRM in browser as default**.
This saves a copy of the imported file for this site. The model stays on the device.
On a shared computer, other users of the same browser profile can see it.
For a bundled sample or saved Hub model, **Set as browser default** saves its ID only.
**Clear browser default** removes the choice and any copy saved specifically for
that default. It keeps the current session and saved Hub models. Clearing site data
can remove both the default and saved Hub models.

New performances use **Shared skeleton** for motion. The visible character depends on how you start.

- A saved browser default takes priority over a preferred local development preset.
- With neither set, the home page shows Jungle Pocket. Opening the empty studio directly with `?studio=1` starts on the reference skeleton in the public app.
- A reopened project uses its saved character. Keep original files for standalone FBX imports.

## Private local presets

The loopback development app (`npm run dev`) can show an **On this computer** group.
The optional, ignored `.local/character-library/index.json` is a JSON array of
`{label, name, sha256, images?, config?, preferred?}` entries. Use the original VRM/FBX basename,
a lowercase SHA-256 digest and one unchanged `<sha256>.asset` file in that directory
per model or image. FBX companions are `{name, sha256}` entries. A validated
[FBX configuration](../src/fbx-config.ts) can skip manual setup. Restart the dev
server after changes. Set `"preferred": true` on one VRM or fully configured
FBX to select it automatically. Only selected models and images load. Manual FBX
preferences are kept separately. Ordinary file import does not add a preset.

Keep the directory private. The development server limits this feature to the
local computer over HTTP. Other local processes may still read these files.
The catalog is absent from the production build and Pages. Original terms apply.

## Compare the same performance across models

Pick a passage in your own MIDI where both hands change instruments. Without a file,
choose **Files / Audio → Demo → Posture study · 12 s → Load**.
In **Character**, switch between models with different limb lengths or clothing. Keep **Motion → Shared skeleton** (the default) to reuse the prepared song, kit, audio and playhead. Switching pauses playback. Hands and feet follow the shared targets using the model's measured limbs. If grip, reach or footwear looks wrong, choose **Fit to character** to recalculate the layout and performance. Switching back from a fitted character prepares the skeleton again.

In the posture study, open **Analysis → Pose and
synchronization review → Review checkpoint** for ready, groove, tom transfer,
ride, both crashes and ending. Check both front and side views; drag the stage to
orbit the camera. **Previous / Next hit** selects exact impacts.

**Inspect pose** separates attached-marker error, posture angles and proxy
clearance. Impact measurements compare the actual stick/sole/beater marker with
the shared planned surface point. Small marker error alone does not prove that
skin or the whole stick clears equipment. **Save review JSON** retains the setup
and numeric observations for a reproducible report, without uploading your files.

Developers can run `node scripts/public-posture-review.mjs` after building WASM
to repeat the geometry, marker and seek checks for AvatarSample_B, Seed-san and Twist. It verifies the
original model hashes and writes results under `.local/public-posture-review/`.
This texture-free numeric audit complements the browser views; it does not verify
visible clothing or certify a collision-free performance.

## Supported files

The table below describes VRM. [Rigged FBX](#import-a-rigged-fbx) has a separate setup and resource boundary.

| Property | Application limit |
| --- | --- |
| Character format | Self-contained VRM 0.0 or 1.0 `.vrm`, up to 256 MiB on input and 50 MiB after optimization |
| Humanoid | 15 required semantic bones; optional finger bones are reported |
| Scene | At most 10,000 nodes; valid bone references and hierarchy; finite transforms |
| Images | Embedded PNG/JPEG; at most 64 images, 4096 pixels on either side and 64 million pixels in total |
| Resources | Embedded buffers and textures; no external file or URL references |

Choose an unencrypted ZIP up to 1 GiB to load just the VRM. If it contains several, select one by path.
For VRMs over 50 MiB the browser removes shapes with zero default weight and no expression binding.
The original file and textures stay intact. If it is still too large, export with smaller textures.
To reopen a project, select the same original VRM or the same model in its ZIP.

Bone references must be valid and non-duplicated; the hierarchy cannot contain cycles or multiple parents. These are acceptance limits, not a promise that every device can comfortably render the largest accepted model. See the [rig input contract](../specs/architecture/rig-contract.md) for technical details.

VRM 0.0 imports directly, with facing and legacy thumb names normalized before body fitting. Unknown versions and files declaring both VRM extensions are rejected. `.vroid` is an editing source, not the runtime import format. Generic character GLB, OBJ, BLEND and GLTF mapping is not supported; binary FBX uses the explicit workflow below. Static drum GLB replacement is a [separate workflow](calibration.md#replace-drum-bodies-while-keeping-hardware) with a 25 MiB limit.

## Import and inspect

1. Choose a **Character** preset, or use **Character → My models → Import VRM / ZIP / FBX…** to select your own `.vrm` or a ZIP containing it. Local files are processed in the browser without uploading them.
2. Open **Model details / terms** for the name, author, version, required-bone and finger-bone counts and terms. VRM 1.0 optional rights fields show their specification defaults when omitted. VRM 0.0 shows its original usage and redistribution/modification fields; missing values stay unspecified and are never replaced with VRM 1.0 defaults. Metadata links are not opened or fetched automatically.
3. Load a demo or MIDI and choose **Model**, **Skeleton**, **Model + skeleton** or **Hidden** in the display selector. The adapter measures limb lengths and uses the same semantic-bone solver as the built-in skeleton. Available finger bones receive a grip pose; missing optional fingers do not prevent import.
4. Check the selected motion mode and, if needed, [adjust the seat and targets](calibration.md), then compare playback and arbitrary forward/backward seeks. Check the visible grip, attached stick tips, feet and pedals. Contact measurements use tool/foot sockets, not all skin, glove or shoe vertices.
5. Choose **Default skeleton** in the preset selector to restore the skeleton. A shared-mode reset keeps the performance. Neither mode changes original hit times.

Spring motion is reset for each evaluated pose so seeking and output are repeatable. Dynamic hair/clothing simulation, collision-free seating, precise skin/sole calibration and natural wrists at every target are not established by a successful import. Use a [local project](projects.md) to retain model/calibration choices across sessions; the same model file must be relinked.

## A legacy model looks washed out

VRM 0.0 MToon imports apply the [official shade-texture migration](https://vrm.dev/en/univrm1/migrate_vrm0/feature/): when a valid lit texture exists and the shade texture is absent, the runtime reuses the lit texture for shade. Existing shade textures, colors, other shaders and VRM 1.0 materials are preserved. This addresses the washed-out appearance caused by legacy/new MToon lighting differences; it is not an avatar-name heuristic or a change to the source file.

If this leaves the light and shade inputs identical, Clean keeps bright paint close to its original color. Try **Export → Space → Studio** for stronger directional shading and soft shadows on opaque surfaces. Explicit shade maps and expression-controlled colors keep their authored settings.

**Model details / terms** reports how many materials used the compatibility path. It runs for local files, presets and project restoration. It does not repair missing artwork, reconstruct arbitrary shaders or resolve fitting/contact warnings.

## Import a rigged FBX

1. Use **Character → My models → Import folder…** to select one extracted character package. The app finds VRM/FBX files and PNG/JPEG images in subfolders; choose the model if several are present. Other files are ignored. Extract FBX archives before import. Alternatively, select one binary FBX 7.4/7.5 with **Import VRM / ZIP / FBX…**, then choose companion images before **Inspect file**. Existing file/image limits still apply to the selected package.
2. Only unresolved required bones appear first. Use the dropdowns; already assigned bones and candidates incompatible with mapped ancestry are excluded. Matching names appear first; **Show candidates with other names** reveals other eligible bones. A current assignment remains visible so it can be cleared. **Review assigned bones** and **Optional bones / fingers** allow corrections. There is no arbitrary selection between ambiguous aliases.
3. Selecting a bone marks its position in pink in the 3D preview. Drag to rotate or scroll to zoom. This shows the source rest pose, not a deformation or performance guarantee. If no suitable candidate remains, check the assigned/optional ancestors and descendants and clear incorrect assignments.
4. Review **Colors and textures**. Unique filename matches suggest base-color images; ties and common shadow/normal/roughness maps are not guessed. Original texture bindings take precedence. Choose another image if necessary, or restore the original material by clearing the selection. **Material appearance** defaults to **File settings (automatic)**, including explicit FBX specular intensity. **Matte lighting** removes highlights and environment reflections; **Texture only (Unlit)** displays base colors without lighting or tone mapping. Choose Unlit to match a flat, texture-only reference. Lit preview modes use different lighting from the performance scene. No mode recreates authoring-tool toon shaders.
5. **Scale and file details** contains the metre conversion (`0.01` for centimetres, `1` for metres). Use a standing rest pose. **Use character** validates the full mapping and applies the selected motion mode without stretching bones. Cancel/failure preserves the active character.
6. Successful imports remember settings for the same FBX bytes in this browser, for up to 10 files. This stores mappings, units, image names and material appearance, not model/image contents; images must be selected again. Storage availability is optional. Save a project and keep original FBX/images for portable, hash-verified reopening.

After loading, compare the three modes in **Character → Material**. In Studio,
**Matte lighting** keeps most of the painted color and adds soft shading to
textured clothing. Choose **Texture only** to preserve hand-painted shadows
and highlights under any light. Both the stage and player views use your
choice. Save the project to keep it. The preset and remembered import settings
stay unchanged.

Images are local: up to 64 selected PNG/JPEG files totaling 50 MiB, each at most 4096 pixels per side, with a combined 64M pixel budget including used embedded images. External resources are never fetched. The [FBX import contract](../specs/architecture/rig-contract.md#fbx-import) owns further parser and scene limits.

FBX clips, Blender/MMD constraints, spring physics and toon node shaders are not playback inputs. Unmapped auxiliary bones retain their local rest transforms and follow their ancestors; complex twist/control rigs may therefore deform differently. First-person masking follows mapped head descendants. A successful import does not certify clothing clearance or natural motion. FBX has no VRM rights panel: consult the original source and model terms. No downloaded FBX is bundled by this feature.

## Find a model

| Source | What to use it for |
| --- | --- |
| [VRoid Studio](https://vroid.com/en/studio) | Create a character and export VRM 1.0; useful for controlled body-proportion comparisons. |
| [VRoid Hub](https://hub.vroid.com/en/) | Find downloadable models and follow the creator's download/consent flow. Check each file's version and conditions. |
| [Official VRM samples](https://github.com/vrm-c/vrm-specification/tree/master/samples) | Test documented standard features. Each model has its own notice and embedded settings. |
| [BOOTH](https://booth.pm/) | Find creator assets. Check package contents and terms; a free price does not establish redistribution permission or compatibility. |

The inspected Hub entries for [AvatarSample_A](https://hub.vroid.com/en/characters/2843975675147313744/models/5644550979324015604) and [AvatarSample_B](https://hub.vroid.com/en/characters/7939147878897061040/models/2292219474373673889) were VRM 0.0, with [custom sample conditions](https://vroid.pixiv.help/hc/en-us/articles/4402394424089-VRoidPreset-A-Z), not CC0. Verify the actual downloaded version.

For developers, the pinned [ChatVRM AvatarSample_B](https://github.com/pixiv/ChatVRM/blob/b542aa00e19dccf9fc48ba340cf7eee011d2329a/public/AvatarSample_B.vrm), [Twist sample](https://github.com/vrm-c/vrm-specification/tree/master/samples/VRM1_Constraint_Twist_Sample) and [Seed-san](https://github.com/vrm-c/vrm-specification/tree/master/samples/Seed-san) are the sources of the bundled VRM 1.0 presets. The inspected files contain the required bones and both hands' finger bones. Twist has separate VRM Public License settings; it does not inherit three-vrm's MIT license. Seed-san requires credit. Exact file identities, terms and test outcomes are preserved in the [model research record](research/vrm-models.md).

## Keep an editing source and runtime export

Retain `.vroid` for editing body parameters and `.vrm` for runtime use. A downloaded `.vrm` does not replace its original editable source. Studio's dress-up features can open VRM data; see the [official file formats](https://vroid.pixiv.help/hc/en-us/articles/23731198070809-About-file-formats-used-by-VRoid-Studio) and [dress-up VRM support](https://vroid.pixiv.help/hc/en-us/articles/39513464329881-What-is-VRM).

To prepare a controlled pair for body-fit testing:

1. Start from a permitted editable base and keep its clothing/texture terms.
2. Save short and tall `.vroid` variants with different limb proportions and comparable clothing. Prefer visible wrists and legs. Record the body settings and Studio version.
3. Export both as **VRM 1.0** with model/creator information, following the [official export guide](https://vroid.pixiv.help/hc/en-us/articles/15760756822297-I-want-to-learn-more-about-the-VRM-export-feature).
4. Inspect the exported hand/finger bones after any bone-reduction settings. Compare the same MIDI, contacts, seat fit, arbitrary seeks and output frames for both models.

This controlled pair is a documented test procedure, not a completed compatibility result.

## Check permissions for the intended use

| Intended action | Check |
| --- | --- |
| Import and evaluate locally | Download/use terms, allowed users and additional conditions. |
| Publish a rendered video | Avatar/video use, commercial use if relevant, content restrictions and required credit. |
| Share a `.vrm`, textures or modified model | Separate redistribution/modification terms. Video-use permission does not establish model-redistribution permission. |

Read embedded terms together with the source page. The [VRM Public License](https://vrm.dev/licenses/1.0/) incorporates per-model settings; clothing, textures and presets may have additional terms. See [VRoid model-use guidance](https://vroid.pixiv.help/hc/en-us/articles/4405813333657-Can-I-use-the-models-created-with-VRoid-Studio-Stable-Ver-for-commercial-purposes). This project's MIT license does not apply to your avatar. The exporter does not insert model credits automatically; include required credit in the published video or accompanying attribution as the terms require.

Keep other acquired models outside the repository's tracked/public files unless their exact distribution rights have been reviewed and recorded. `.local/vrm-test-models/` is an ignored local storage option; placing a file there does not authorize redistribution. The bundled presets are separately reviewed exceptions.

## What has been verified?

Pinned Twist, Seed-san and ChatVRM AvatarSample_B files have been exercised with the actual importer, VRM adapter, WebGL renderer and Rust/WASM evaluator. The records include assigned and unreachable hits, stick/foot-socket contact measurements, and repeatability under forward/backward seeking. They do not certify every strike, visible skin/clothing clearance or other files with the same model name.

- [Original model inspection and browser measurements](research/vrm-models.md)
- [Application import, playback and output checks](verification/vrm-studio-unreleased.md)
- [Seat/contact/shared-hardware checks](verification/calibration-unreleased.md)
- [Palm orientation checks and wrist limitations](verification/palm-orientation-unreleased.md)

The recorded VRM output runs completed encoding/muxing, but the browser provider could not retrieve those blob downloads for independent player/ffprobe verification. The controlled short/tall VRoid pair remains untested. Check your own model with the intended MIDI; successful format inspection alone is not a performance or video-compatibility guarantee.

[Body and kit fitting](calibration.md) · [VRM compatibility design](../specs/architecture/rig-compatibility.md)
