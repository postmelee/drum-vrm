# Lead hands, torso clearance and long rests in v45

Local review on 2026-12-16 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and [draft #65](https://github.com/postmelee/drum-vrm/pull/65).
Compare [v44 at f025711](phrase-motion.md) with the
[v45 planner](../../specs/architecture/engine-contract.md) on the same measured
Studio kit. The [independent MIDI record](../research/drummer-midi.md) identifies
the inputs and licenses. All timestamps below are reproduction points.
The final WASM SHA-256 is
`f56bc106fbaea996391d90ad143103f13bfc1106728c990c2063ad6039be4be5`.

## Independent arrangements

The public-input runner checked all 2,915 hits across Shoot 'em All,
Andromeda and Tunnel in WASM. All were assigned. The three gaps passed
at 120 Hz across 46,979 poses. Native and WASM runs can select
different physical solutions. The WASM posture and equipment counts were
56 and 5 for Andromeda, 121 and 65 for Tunnel. Elbow speed change p95
increased from 1.558 to 1.778 m/s and from 1.975 to 2.123 m/s respectively.
The WASM peaks were on the left at 19.200 s in Andromeda (5.703 m/s)
and the right at 58.286 s in Tunnel (6.762 m/s).

Both native and WASM scans cover pre-roll through tail at 3,840 Hz with a −1 µm
failure threshold. The three gaps measure stick pair, physical stick against
equipment and ordinary arm or stick against the torso core. The core excludes
clothing. An exact equipment contact can have zero gap.

| Arrangement | Hits | Reassigned | Poses per runtime | Failures in either | Native core min | WASM core min |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Andromeda | 677 | 4 | 572,545 | 0 | 0.0029 mm | 0.0201 mm |
| Tunnel | 978 | 10 | 506,470 | 0 | 0.0067 mm | 0.0067 mm |

In Tunnel, a crossed right hand reached the left crash over the snare.
The earlier path entered the torso by 132.68 mm at 59.508 s. Using the left
hand on the crash and the right on the snare at 53.357, 59.357 and 124.714 s
lets the arms open ahead of the next phrase. The other four hand changes
are in the fill at 96.857–97.178 s. Starting on the left gives L R L R L
on snare, snare, high tom, snare, snare before R R on the mid tom.
The right hand has 214 ms for the transfer. Native posture warnings fell from 627 to 133.
46 equipment proxy samples and two body or stick impact estimates remain.

In Andromeda, the first problem was an upper arm turning in during rebound.
The elbow swivel now keeps the upper arm pointing outward at the shoulder. A separate stick crossing
at 102.959–102.965 s was invisible at 120 Hz. Swapping only the last two hands
left an unreachable hat contact. Opening on right hat and left snare
at 102.600 s, alternating every 75 ms over two sectors of the same bow, and
finishing on left crash and right hat cleared the passage. The minimum
stick gap over the entire song was 1.155 mm. Five native equipment proxy samples
and 38 posture samples still warn.

## Human timing

In the punk take, the 0.709961 s low tom and 0.715820 s ride both required
the right hand at the ordinary contacts. The left hand reaches inside the
tom rim at 90% radius. Keep the ride position and its original time.
In the 5/8 take, three soft alternating snare returns took 37.037, 43.210
and 43.209 ms. Only these returns used the short roll exception.

In WASM all nine original takes retained 2,580 note-ons and 2,919 CC4
events with zero unassigned hits and no failures of the three gaps across
36,151 samples at 120 Hz. The rhumba, hip-hop and 5/8 takes still have
posture warnings. The other six takes include the punk pair.

The focused native plans retained 75/75 and 1,641/1,641 assignments, with
equal poses at every source impact on reverse-order restore. At 3,840 Hz
in 8,000-sample windows around the four bursts, all three gaps passed.
The 5/8 posture warning count rose from 114 to 137, and the body or
stick estimate count from 44 to 45 with up to 9.2 mm overlap. The first
soft roll exits into a left-hand recovery at 3.677–3.887 s worth reviewing.
The recordings supply onset and dynamics only. Hand choices are inferred.

## Transparent Girl 1

At 3,840 Hz the full four-score, four-profile native matrix passed all
three required gaps over 3,778,972 poses and 8,192 hits. A trial that
always favored alternating leads on repeated heads introduced a 1.10 mm
equipment scrape on another profile. Suppressing that bias when a transfer
would exceed 3 m/s over the last two intervals cleared the regression.

The native reference kept all 1,720 hits with the same time, velocity,
piece and source identity. The 20.926 s fill exit stays on the left and
the 23.520, 26.115 and 28.709 s single groove crashes stay on the right.
A trial swapped the 92.988 s crash and snare before a solo open hat.
The left elbow speed change rose from 0.934 to 5.136 m/s and the right
sleeve overlapped the torso estimate by 16.22 mm. Velocity differences
used 15 ticks on each side of the nearest 3,840 Hz tick. The global
grip selection also changed. Two browser samples grazed the torso in the
50.58–50.61 s interval by up to 0.138 mm, although the native scan passed.
The final plan rejected that change. A direct return to a solo hat keeps the ordinary groove
choice available for the preceding snare/crash pair.

The revised browser plan preserves every v44 hand assignment on this song.
Six previously tip-led hat accents use shoulder contact on the edge.
It retains 153 bead contacts and the six planned shaft contacts.
There were 661 posture samples, 172 equipment estimates and three body or
stick impact estimates. Reverse evaluation at 120 Hz gave identical poses
on all 23,254 frames. Seeking to the ending with the preferred model, the
private mix at +1.375 s and its full tail reached 203.866 s.
The 3,840 Hz scan passed all three gaps on 744,100 browser-prepared poses.
At the 1,307 hand strikes, elbow and wrist speed change p95 stayed at
2.733 and 2.214 m/s. The right wrist at 69.298 s stayed at 3.360 m/s.

To isolate the [shared rest correction](../../specs/architecture/rig-contract.md),
we replayed the same v44 source on nine profiles at 120 Hz. Only the 1,105
frames per profile at 111.675–120.875 s changed. Of 209,286 frames, none
changed either stick tip or leg. Reverse evaluation was identical. At
115 s Jungle Pocket's elbows lowered about 36 and 42 mm. The upper arms
went from 62.72° and 67.89° off vertical to 52.94° and 55.86°. The right
wrist bent more, from 21.41° to 30.39°. The chest leaned back up to 5.73°.
Gold Ship's estimated right sleeve overlaps in the rest fell from 1,105
frames to 69, with up to 25.05 mm remaining on entry and exit.

On the final v45 plan all nine shared rigs repeated the same poses during
reverse evaluation. At 92.988 and 168.184 s all had positive right sleeve
gaps. For Jungle Pocket they measured 41.2 and 19.7 mm. The proxy still
found a 0.122 mm overlap at 77.407 s on that rig. Across all nine profiles
the estimate flagged 1,074 of 11,763 hand impacts, up from 1,069. The largest
estimate was unchanged at 34.85 mm for Gold Ship at 185.951 s. These garment
estimates do not test the rendered triangles.

All 15,534 actual contact markers passed across nine shared rigs with
a maximum error under 0.000695 mm. Every rig retained 153 central and four
edge rimshots. On the moving cymbals, all 256 stick shoulder and 327 tip
contacts per rig approached and left the plane on the intended side
at the nearest samples to ±4 ms. Maximum normal error was 0.000590 mm.

## Visual comparison

Reviewed decoded frames of the private, silent Jungle Pocket comparison
at 1,536 × 740, 30 fps. Both columns use the same camera, layout and source
clock. The left column uses v44, the right column v45. The first 12 seconds
show Tunnel's crash and snare, Andromeda's hat pickup and Tunnel's tom fill
at quarter speed. The remaining 12 seconds show the long break and return
in Transparent Girl 1 at normal speed. The crash elbow still lifts high.
The comparison samples four windows and does not certify every rendered
frame of a full song.

## First playback

On an M4 Pro, Chromium reported 12 logical processors and a 16 GB device memory hint.
Each grip distributed its initial equipment search across four workers.
The same sampled times, full path solve, grip comparison and receiver
checks still apply. A serial and a split solve in the isolated conservative
grip experiment produced byte-identical prepared data. The complete version
comparison below also includes the motion changes.

With the preferred player and mix already loaded in Chromium, timing starts
at demo selection and ends when Play and project save are enabled.
During overlapping verification this took 44.549 s, including 40.704 s
to the planning response. Re-selection took 0.143 s. After the other project
checks finished, two fresh browser profiles produced the same prepared bytes.
The following times are in seconds. The first three columns of times are
cumulative from selection.

| Run | MIDI inspection returned | Plan returned | Play enabled | Plan return to Play | Re-selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| First | 0.046 | 37.322 | 41.052 | 3.730 | 0.145 |
| Second | 2.850 | 41.472 | 45.369 | 3.897 | 0.142 |

Both measurements exceeded the 40 s goal. Two v44 profiles took 46.026
and 46.038 s. Worker startup and module loading varied, so do not assume a
consistent five-second improvement. Profile the remaining grip solve and
validation of the selected plan separately, keeping the clearance checks.

## Checks

Formatting, Clippy with warnings denied, 426 Rust release tests, the WASM
rebuild, TypeScript check, web build and 450 web tests in 53 files passed.
These measurements describe local development, with no deployment change.
