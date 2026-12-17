# Full-song Studio shadow checks

Local review on 2026-12-17 for [#17](https://github.com/postmelee/drum-vrm/issues/17)
and [#16](https://github.com/postmelee/drum-vrm/issues/16). The reference
was the [performer-only lighting](performer-lighting.md) at `c04d60a`.
The candidate keeps planner v57, MIDI timing and the 720p30 export contract.
No private asset or capture belongs to the public build.

## Setup

A private harness used Chromium headless shell build 1248, WebGL 2,
ANGLE Metal on Apple M4 Pro, macOS and a 1280 × 720 canvas. Vite served the
reference TypeScript from Git and the candidate from the working tree.
Both loaded the preferred Jungle Pocket VRM in shared mode with gestures,
the Transparent Girl 1 demo and the owner's stereo WAV. The harness
checked the selected asset against the private catalog and matched the
1,720-hit worker result to the saved v57 preparation. Studio used 94%
light and a blue-gray background. Browser launch, loading and planning
were outside all rendering measurements.

## Throughput

For each setting, draw 50 warm-up poses, then all 6,116 output times in
order, one color draw per pose without shutter sampling. Keep the camera
fixed and the UI loop out of the test. Read one pixel every 30 frames and
after the final partial block to bound the GPU queue. The numbers below
are elapsed time per pose, including evaluation and periodic readback.
They describe unpaced work on one machine. They are not screen refresh
rates or isolated GPU timings.

| Scene | Key shadow | First run (ms) | Second run (ms) | Mean (ms) | Draw calls at the end |
| --- | --- | ---: | ---: | ---: | ---: |
| Reference | Off | 2.228 | 2.227 | 2.228 | 121 |
| Reference | Performer only, 1024 | 2.181 | 2.142 | 2.162 | 126 |
| With seat and kit | Off | 2.302 | 2.262 | 2.282 | 123 |
| With seat and kit | On, 768 | 2.493 | 2.895 | 2.694 | 132 |
| With seat and kit | On, 1024 | 2.687 | 2.669 | 2.678 | 132 |

Run order was off, on, on, off for the reference and off, 768, 1024,
1024, 768, off for the candidate. All ten passes returned no GL error.
The current shadow pass added about 0.41 ms per pose on average against
the same scene with the key shadow disabled. The two new seat meshes
added two regular draws. Two moving heads and two sticks added four
shadow draws to the five skin draws. The 768 map has 43.75% fewer
texels than 1024. Run-to-run variation exceeded the timing difference
between map sizes, so we claim a smaller preview allocation only.

## Contact checks

At song time 98.205 s, the scene reported five skin casters, both sticks
and two procedural playing surfaces. The measured cushion top was 0.651 m.
With the camera and pose held fixed, disabling only key shadow intensity
showed darkening on the snare and the cushion when enabled.

| Camera | Region (x, y, width, height) | Darkened pixels | Largest channel change (0–255) |
| --- | --- | ---: | ---: |
| Overhead, snare | 578, 415, 88, 80 | 1,425 | 10 |
| Side, cushion | 500, 267, 140, 48 | 5,386 | 10 |

The measurements use the original canvas pixels with a 1024 shadow map.
The seated profile estimates cushion height from the upper legs.
A side view still shows a hanging costume panel crossing the cushion.
The seat is visual and does not constrain cloth, tails or limbs. The
[rendering contract](../../specs/architecture/overview.md) limits which
lit surfaces participate. The rug retains its baked equipment shading.

## Wall-clock playback

After the throughput passes, restore the normal application loop, set
the Studio preview to 1280 × 720 and 768 shadow texels per side, then play
from zero through the entire 203.867 s Web Audio transport. Only preview
gain was zero. Capture a timestamp immediately after each scene draw while
the transport is running. Sample the renderer's resource counters every
five seconds.

| Output time (s) | Draws | Draws/s | p95 interval (ms) | p99 (ms) | Longest (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0–68 | 4,082 | 60.016 | 17.4 | 17.6 | 23.9 |
| 68–136 | 4,081 | 60.002 | 17.5 | 17.7 | 18.2 |
| 136–end | 4,071 | 60.002 | 17.3 | 17.6 | 17.8 |
| Full run | 12,234 | 60.007 | 17.4 | 17.6 | 23.9 |

No interval exceeded one 30 fps video frame. All 41 samples reported
83 geometries, 15 textures and 21 programs after warm-up. These are
application draws and renderer counts in one browser on one machine.
They cannot establish display presentation times, leak freedom, or
performance on integrated mobile GPUs and other models.

## Depth reuse and image differences

For a second browser run, isolate each contribution at 98.205 s. Disabling
only the stick casters changed the same 1,425 snare pixels. Disabling the
two active playing-surface casters changed 182 pixels in a 120 × 30 thigh
patch at (192, 262), by up to 7 channel levels. Disabling only cushion
reception changed the same 5,386 cushion pixels. This distinguishes the
equipment contribution from body self-shadowing.

Compare the actual export exposure function with and without depth reuse.
Use the final camera on frames 0, 96, 319, 721, 1830, 2347, 2900, 2938,
2958, 2960–2965, 3295, 4606, 5368, 5749 and 6115. In each case read both
the blended canvas and its exact final pose before encoding.

- All 20 exact center poses matched pixel for pixel. An interrupted pair
  followed by a preview draw and return to export restored identical RGB.
- The blended images differ slightly. Across 18,432,000 compared pixels,
  42,613 (0.23%) differed by more than two levels in at least one channel.
  The mean absolute RGB error was 0.017 on a 0–255 scale. The largest
  single-channel difference was 50. This is a sampled quality trade-off.
- Comparing the 768 and 1024 maps on those exact poses changed 6,541 pixels
  by more than two levels, with a peak change of 8. The renderer reported
  the requested sizes on switching back and no GL error.

## Private full-song export

The application saved the Studio performance in shared mode with
gestures and [motion blur](../../specs/architecture/audio-export-contract.md#encoding).
A slightly elevated fixed view kept the drummer and both sides of the kit
in frame. The export renderer recorded 30,580 color draws at 1024 shadow
resolution and 18,348 requests for fresh shadow depth. Pairing adjacent
samples avoided 12,232 depth passes (40%). This is a pass count, not an
encoding time reduction. Browser and WebGL checks reported no errors.

The local viewing copy is H.264/AAC, 1280 × 720 at 30 fps. All 6,116
frames decoded, spanning 203.867 s. Twelve inspected frames cover the
count-in, attacks, fast returns and the WAV tail. The shot favors the
hands and crops the bottom of the kick drum. As in the
[previous render](arm-transitions.md#private-studio-render), the AAC track
uses the stereo 48 kHz WAV directly with 90,000 leading samples. That
includes 0.5 s of pre-roll and the existing +1.375 s musical offset.

The first viewing copy inherited 18 WAV tempo chapters without the offset.
The final remux excludes the chapters. Both encoded stream hashes, the
decoded mono 8 kHz waveform and the 12-frame contact sheet matched across
the remux. At source times 8, 53, 97, 153, 189 and 197 s, waveform
correlations peaked at the intended 1.875 s file offset, all at least
0.9996. This verifies preservation of the selected alignment.

## Engineering checks

TypeScript without emit, 539 tests across 60 files, the Vite production
build and the documentation check passed. A focused rerun covered the
equipment, Studio environment and shutter tests. The existing bundle size
warning remains. WASM was unchanged. No changes were deployed.
