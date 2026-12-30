# Audience loop study and playback checks

Local work on 2026-12-29 UTC, based on `5c86c55a3335`. The
[asset and playback contract](../../specs/architecture/band-stage.md)
describes how to reproduce the motion set with the locked dependencies.
The private recordings, generated assets and review frames stay out of Git.

## Visual reference

The owner linked a [NYHC and FLHC comparison](https://www.instagram.com/p/Df2Z9INRu6y/).
I inspected the visible poses at selected times in the muted video.
The following timings are approximate seconds measured from that player.
The regional names identify the two performances in the clip. They make
no claim about every dancer from either scene.

| Window | Visual observations used in the keys |
| --- | --- |
| Opening to 3.47 | Raised fist and restrained weight shift. This became the audience bounce. |
| 3.47–9.02 | NY two-step. Leg behind at 4.51, low crossing step around 4.74, another pickup near 5.09. |
| 9.02–14.44 | FL two-step. Wider outward leg action near 9.52 and 10.20. |
| 14.44–19.76 | NY stomp. Heel raised around 16.58 and 17.14, low bent-knee recovery around 16.82 and 17.41. |
| 19.76–25.66 | FL stomp. Arms across a long diagonal with alternating landings around 20.27 and 21.74, lift near 25. |
| 25.66–33.61 | NY mosh. Turn into a high kick around 30.66, chest folding over the support leg near 31.17. |
| 33.61–43.52 | FL mosh. Frontal kick around 33.84, alternating arm sweeps and another kick near 36.35. |

The [duel](../../scripts/audience/duel.mjs) uses those windows to retime
the loops. It fills the other lane with a reaction, eases the handovers
and returns to the opening pose at 44 seconds. The short loops condense
the steps into repeatable phrases. The camera angle and edits do not
determine the depth, hidden joints or motion between cuts. I inferred
these, limited travel to a fixed patch of floor and used two original
stylized figures. No motion capture, source pixels, likenesses or sound
from the reference are embedded.

## GLB checks

- Regenerated on Node 24.15.0, then parsed each binary with the Three.js
  loader while refusing external resources. The Khronos glTF validator
  (`gltf-validator` 2.0.0-dev.3.10 in a private verification directory)
  reported zero errors and warnings for all 11 GLBs.
- The [round trip](../../scripts/audience/qa.mjs) checked 37,991 instants
  across 23 actions, including half-key samples and the final key with
  wrapping disabled. It checked the joint bindings, weights, finite tracks,
  quaternion lengths and equivalent first and last transforms. The
  full turn can finish on the opposite quaternion sign.
- In the first 120 Hz duel bake, the maximum deviation at a planted
  ankle was 1.015 mm. Doubling just the duel sampling rate reduced it
  to 0.139 mm. The worst single-person action reached 0.427 mm and the
  six-person group reached 0.526 mm or less. The lowest sampled sole
  corner across all files was 0.345 mm or less below the floor. These
  figures compare the imported motion with the authored ankle targets
  and rectangular shoe bounds. They do not quantify accuracy against
  the film or certify absence of skin or clothing intersections.
- Tested the standalone viewer in Chrome offline, including the joint
  overlay, camera presets, frame wrapping, both languages, narrow layouts
  down to 320 CSS pixels and repeated seeks. A 14.5 s comparison and the
  44 s duel were encoded as silent 1280 × 720 H.264 at 60 fps with three
  temporal samples per frame. Blur belongs to those review movies only.

## Concert test

The private [band take](band-stage.md) retained its original performance,
recording and shared Jungle Pocket drummer. The studio embedded the two
single-person GLBs. I checked the displayed roster before recording and
compared the same wide and side shots after seeking in different orders.
The local edit contained 64 cuts including 15 side and seven full-band
views. The scene samples all 26 audience members from score beats.

The resulting film contained 15,456 H.264 frames at 1920 × 1080 and
60 fps, and a stereo 44.1 kHz AAC track. Decoding both the film and the
supplied mix at 16 kHz gave zero samples of lag in all 64 non-silent
comparison windows. The minimum normalized correlation was 0.9972.
Video packet times were within 0.4 microseconds of their grid. This
checks the mux against the supplied mix. Individual dance accents and
instrument contacts require separate evaluation.
