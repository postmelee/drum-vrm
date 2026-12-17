# Painted surfaces and performer shadows

Local review on 2026-12-17 for the rig work in [#17](https://github.com/postmelee/drum-vrm/issues/17).
The comparison baseline was `188e1c8` with planner v57. The candidate changes
the renderer only. See the [rendering contract](../../specs/architecture/overview.md)
and [earlier Studio measurements](tom-transfer.md). No release or Pages deployment
is part of this check.

## Controlled comparison

On Apple silicon macOS, Chromium headless shell build 1248 rendered the same
saved common pose from the demo in both builds. A private Vite harness served
the baseline TypeScript from Git and the candidate from the working directory.
The browser confirmed the preferred Jungle Pocket VRM first, then Gold Ship
VRM and Almond Eye Casual FBX, all in shared mode. These private assets,
captures and review page stay outside the repository and public build.

Each pair held the camera, background, 100% lighting, space, material selection
and pose constant. The close view was 820 × 800 at 10.10 s. The wider stage
views at 10.10 and 23.52 s were 1180 × 820. The browser rendered the frames
directly in export mode without shutter blending. This checks rendered frames,
not an encoded video or sustained playback rate.

| Surface and space | Median RGB before | Median RGB after | Sample rectangle x, y, width, height |
| --- | --- | --- | --- |
| Gold Ship upper arm, Clean | `#F3F0ED` | `#FFEBD9` | 514, 571, 22, 22 |
| Gold Ship upper arm, Studio | `#F9E3D2` | `#FDE7D6` | 514, 571, 22, 22 |
| Jungle Pocket cheek, Studio | `#E8C5AB` | `#F5D3BA` | 386, 531, 22, 15 |
| Almond Eye cheek, Studio Matte | `#D2BFAF` | `#F5D6BD` | 355, 505, 23, 18 |
| Almond Eye cheek, Studio Unlit | `#FFE0C6` | `#FFE0C6` | 355, 505, 23, 18 |

These are channel medians of small sRGB regions in the unscaled captures.
The Gold Ship Clean sample matches the base skin tone. The samples cannot
establish the lighting parameters used by a third-party viewer.

## Effect isolation and limits

- Toggling only shadow intensity between 0 and 0.42 changed 59,872 pixels on
  Gold Ship, 71,242 on Jungle Pocket and 48,923 on Almond Eye Matte.
  All changed pixels became darker. With only the new VRM rim disabled,
  78,984 and 62,095 pixels respectively lost some brightness. These counts
  include differences of one code value. They measure effect coverage.
- Clean and Studio Unlit on the FBX each matched their own baseline at every
  pixel, as did Clean Matte. Original FBX materials retain their properties
  and can receive Studio shadows. Repeating the same Studio render after
  space, pose or material switches yielded identical RGB on all three models.
  The sampled cheeks reached black under zero light in the three lit modes.
- On the close view, moving poses added five, seven and six shadow draws for
  Jungle Pocket, Gold Ship and Almond Eye Matte. Studio Unlit kept the same
  24 calls as its baseline. The shadow covers selected opaque skinned
  surfaces within the seated bounds. Transparent hair cards, mixed outline
  groups and contact with the drums or stool are outside this pass.
- Chromium loaded all 20 comparison choices on the private review page
  without a console exception. Both a desktop pair and a narrow split view
  were checked. No private model was placed in the site output.

## Checks

TypeScript without emit, all 532 tests across 59 files with both worker
pools, the Vite production build and the paired documentation check passed.
A focused fork run initially timed out waiting for workers. The full rerun
succeeded. The existing large bundle warning remains.
