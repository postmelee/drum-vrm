# Crowd arms, clothing and motion coverage

This is a local verification of the [catch contract](../../specs/architecture/rim-support.md)
and [band stage](../../specs/architecture/band-stage.md) on the audience
branch. The starting revision was `cf851cfacd184217153b4d3156694508b720faaf`.
The earlier [two-hand measurements](rim-support.md) still describe that
revision. These runs use the same private 257.5935 s recording and
five performers. All recordings, references, tracks, GLBs, app bundles and
renders remain private. No review build was deployed.

> **Correction to the original coverage**. The 378 mm outer ring was stored
> at 377.999991 mm in Float32. The original double-precision comparison
> excluded that ring. Its self-contact results below cannot establish that
> short sleeves cleared the shirt. The check against other people included
> the full arm. The current contract includes the full hem from 356 mm.

## Measurement

Each sample is one side of a receiver at one recording time in one
event. An arm that crosses its own shirt and two people counts once
in the failure total. At the front both arms are loaded. A rear supporter
loads one and recovers with the other free. The
50 front pairs and 137 one-handed supports give 237 loaded and 137
free arms. The 197 pressure transfers also include people taking a
step or absorbing pressure without a hand.

The planner uses dressed envelopes and forward kinematics. The independent
[triangle test](../../scripts/audience/sleeve-surface.mjs) checks edges
in both directions after skinning. Include the whole arm against other
people. For self contact count the arm from 378 mm out from the rig's
centreline in the bind pose. This earlier rule aimed to include the
short sleeve and elbow while omitting the shoulder attachment. Never allow a forearm to pass through
a neighbour. Count a hand reaching the assigned upper back as intended
contact only on that side, from at most 1/240 s before the hold through
30 ms past release, with penetration at most 1 mm. The early allowance
applies when the test includes the approach.

There are three different comparisons.

- Reload the previous evaluator, skin and take with the same independent
  triangle test. Resample each hold through 0.6 s after release at 60 Hz.
  Include the exact touch, peak, release and end. The release instant
  belongs to the withdrawal. The earlier take used 11 motion clips.
- Keep the new 19-clip choreography, support decisions and contact points.
  Remove the fitted arm paths only. Compare at the same individual times.
  This isolates a part of the change. The new stance fit, selected hand,
  arm preparation and neighbouring choreography are still present.
- For each complete group, begin 0.85 s before the first touch. Continue
  through 1.36 s after the last release or rear response, whichever is
  later. Include the free arm and each supporter over the whole interval.
  Do not compare these longer counts directly to the individual windows.

## Reference observations

See the [sources and detector builds](../research/club-floor.md). The first
11 movements were refitted from retained numeric observations. Their
timestamps, headings and 88 planted intervals stayed fixed. A planted
foot could move as a unit to resolve a crossed stance. The median move
was 7.89 mm and the largest 247.49 mm. Some corrections are substantial.
For instance, the left upper arm in Windmill changed by 58.78° at one
source sample where the forearm previously crossed the hip and shirt.
The 95th percentile upper-arm residual against the detector rose from
10.04° to 15.32° over the earlier set. This is a tradeoff between
following the observation and retaining room for the limbs.

Seven additional silent references yielded eight cuts with 184 accepted
exposures, 172 with usable depth estimates. Switchback, HeelFlick,
ScissorSweep, LowDrive and DipAndRise are full body. PushRecoil, TuckBack
and BraceDrop supply upper-body rotations. The last two used moving
festival cameras. Two separate crops, reflection checks and background
registration helped separate elbow action from camera rotation.

| Clip | Kept / tracked | Usable depth | Camera roll span | Fitted elbow residual, median / p95 |
| --- | ---: | ---: | ---: | ---: |
| TuckBack | 14 / 17 | 9 | 6.03° | 3.19° / 13.44° |
| BraceDrop | 13 / 14 | 9 | 34.99° | 2.27° / 5.33° |

The residual compares projected angles against the visible bend. A single
view cannot establish a 3D pose, physical force, depth behind another
spectator or the position of hidden feet. The festival observations
reproduced the numerical fits offline. Two crowded references supplied
timing context only. No footage or music from these sources plays in
the private performance.

## Actual use in the crowd

An assignment alone does not establish a visible change. For each dancer
we evaluated the same trajectory with and without the captured vocabulary
and its free-arm fit. We measured pose differences in the dancer's frame
scaled to their height at 30 Hz. A sample needs at least 90 mm at a
wrist or elbow and 50 mm at the head, 45 mm at a foot or 40 mm at the
upper chest. Keep runs of at least six consecutive samples. This
measures rig movement. Occlusion and the chosen view still matter.

| Measure | Earlier 11-clip take | Updated 19-clip take |
| --- | ---: | ---: |
| Distinct listeners above threshold out of 228 | 68 | 209 |
| Assignments above threshold | 261 | 1,822 |
| Distinct clips above threshold | 11 | 19 |
| Simultaneous dancers above threshold, median with opening > 0.55 | 3 | 19 |
| Simultaneous dancers above threshold, peak with opening > 0.55 | 9 | 41 |

The 209 people include 141 who never enter the pit. All 209 used
something from the earlier set and 204 used at least one addition.
203 showed at least three movement families, 145 at least five.
Of 1,923 scheduled uses, 101 fell below the six-frame threshold. Among
the other 1,822 there were 45 featured phrases, 243 passing phrases
and 1,534 in the surrounding rows. A floor-supported wheel kick stayed
with five featured dancers. It needs floor space and a supporting
hand. We did not add a wheel kick to a stationary spectator.

At 3,846 probes (midpoint and a nearby beat) forward, reverse and
fresh shuffled playback produced the same sampled outputs in 7,692
comparisons. A separate screen check isolated the dressed audience
under the pit camera. We saw changes for all 19 clips and six different
families at the same time over nine frames from 242.933 s. That test
omits the stage and post-processing.

## Catches and pressure

The group contains 50 front pairs, 34 different people at the edge
and 32 different visitors. The model sent 71 transfers to the first
row behind the catcher, 71 to the next row and 55 to the third.
42 encounters reached at least the second row and 32 reached the third.
The delay from first touch to a visible reaction ranged from 51.6 to
333.3 ms in the first row and 166.6 to 437.2 ms in the third. Pressure
travels through the contact solver. A later animation cue does not
apply another impulse.

At 120 Hz the front palms had no positive gap over 3,544 loaded
samples. Maximum penetration was 0.1771 mm and the maximum wrist angle
was 82.62°. The 3,572 rear samples had up to 0.501 mm gap, 0.297 mm
penetration and 81.73° bend. The largest rear drift relative to the
marked fabric point was 0.580 mm.

| Evaluator at 60 Hz | Before release, failures / 5,480 | From release through +0.6 s, failures / 14,178 |
| --- | ---: | ---: |
| Previous revision and previous take | 2,819 | 10,212 |
| New take with fitted withdrawals removed | 1,849 | 9,850 |
| New take with fitted withdrawals | 0 | 0 |

With the fitted paths removed, 9,313 withdrawal samples crossed the
wearer's own clothing and 1,527 crossed a neighbour. Some did both.
A separate set of 376 regression cases contained seven earlier failures.
All 376 passed, as did 175 additional evaluations around the seven.

For the two front arms the median elbow bend was 60° at the last
loaded pose, 56° after 30 ms, 71° after 67 ms, 101° after 200 ms
and 115° after 300 ms. The first few frames allow follow-through
before the elbow closes. These are pose measurements on this score.
They are not hard-coded keyframes.

## Revisiting the complete groups

The packed choreography had SHA-256
`b4bf2b50c925b7223753f4c6985f112f4b4b09b2dad761263fea50a04e29effd`
after parsing and reserialising the cues with Node. The schedule and
clothing were fixed for all four tests. The first row includes exact
hold boundaries. The next row fills the spaces between clock samples.
For camera checks we sampled the actual recording times around each
exposure. Four more times per frame span the regular five-tap shutter.
We also evaluated the other 40 times in the two close dancer shots
that can use 15 or 45 taps. The 15-tap grid is a subset of the 45.

| Times | Approach | Loaded interval | Recovery | Allowed contacts | Max depth | Counted crossings |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 240 Hz and landmarks | 82,084 | 19,870 | 128,666 | 13,659 | 0.833 mm | 0 |
| Midpoints | 81,810 | 19,182 | 127,896 | 12,992 | 0.720 mm | 0 |
| Regular shutter, excluding centres | 81,780 | 19,172 | 127,956 | 13,009 | 0.850 mm | 0 |
| Additional close-up times | 31,736 | 6,720 | 15,704 | 4,574 | 0.154 mm | 0 |

The 459,508 regular and midpoint samples include both arms at the back.
Some contact starts between solver samples. On the regular grid 88 of the
allowed contacts were early, by at most 2.832 ms. The corresponding
figures on the three other grids were 98 at 3.473 ms, 78 at 3.889 ms
and 34 at 2.056 ms. This test cannot establish continuous clearance.
It can miss a tangency, a coplanar surface or one mesh inside another.

A separate 60 Hz floor test evaluated 3,523,968 body poses and
34,307,586 nearby pairs. The ankle reach, sole height, standing
spacing, head, chest, wrist-to-head, ankle, planted foot and solo
spacing checks recorded no exceptions. These use points or simplified
bounds. A passing head or spacing check does not imply that two sleeves
remain separate.

## Moving one bystander

A four-person case isolates the effect of a moving neighbour. Repeat
the approach, catch, release and support behind the receiver with
the fourth spectator 2.42 m to one side, 0.54 m to that side or 0.54 m
to the other. The trajectories, contact times, pulse and wardrobe in a
given comparison are otherwise fixed. Use 12 outfit assignments and
three sets of body scales distributed across the assignments.

The 36 runs at 120 Hz gave 43,272 arm samples and no counted
crossings. Nine repeat runs at 240 Hz gave 21,474 samples with none.
Over the first 0.9 s after release at 50 Hz, we compared each close position
with the distant one. The largest elbow displacement per comparison
ranged from 10.73 to 33.08 cm and the largest hand displacement from
11.17 to 48.41 cm. The largest
change in yaw within a comparison ranged from zero to 26°. At
365 ms after release in the first filmed example the left elbow folded
from 94° to 125° with someone to the left. The analogous move on the
right changed that elbow from 110° to 127°. This case uses synthetic
timing and positions and can be examined independently of the song.

## Returning to the beat

An earlier rehearsal with 19 clips had 17 failures on the individual
60 Hz check. The complete group check at 240 Hz found 71 arm
samples in five event, phase and neighbour combinations. Sixty-six involved the next approach near
119.3–119.6 s. Five involved departures around 207.7 s. We retained
the pressure times and fitted the adjacent gestures across the
group boundaries. The fitter can prepare an elbow earlier, hold the
fold longer and rotate the shoulders before rejoining the beat.

The abrupt change between two competing raised-arm curves also
affected a few lead-ins. With the same fitted control samples, we
compared the maximum scaled wrist second difference over each lead-in,
computed from successive positions at 240 Hz and divided by the squared
time step. At two conspicuous switches the peak fell from 1,433.88
to 171.79 and from 1,094.22 to 142.56 m/s². The maximum across all
lead-ins fell from 1,433.88 to 527.32 m/s². These are discrete
continuity diagnostics on the rehearsal and can include path and IK
changes. They do not measure physical accelerations in the reference.

## Outside the catches

A previous 19-clip rehearsal held the assignment windows fixed and
switched just the active gesture adjustment on and off. At 30 Hz the
number of arms crossing the wearer's own clothing fell from 134,893 to
68,430 out of 265,064. Of the changed outcomes 66,494 were improvements
and 31 were newly affected. For other people a staggered 3 Hz check
over 177,519 candidate pairs gave 2,053 before and 1,708 after, with
370 cleared and 25 newly affected. It did not measure every pair at
every time.

Two overlapping endpoint fades could reverse direction before either
one finished. We inspected 41 short spans and 1,595 arm samples.
Letting the fades meet at full weight reduced the largest difference
between one-sided estimates of wrist velocity from 2.582 to 0.00014 m/s
with a one-microsecond step. The timing of the reference did not change.

For the intervals between phrases, a separate 8 Hz fit changed
869,161 of 3,523,968 arm samples on a 30 Hz replay. All 974,282
reserved arm probes and 272,500 reference probes were unchanged.
The 57 selected motion excerpts retained all 305,172 bone matrices.
In a separate sample of 3,485 eligible arms, self crossings fell from
2,300 to 1,782. The same 477 neighbouring crossings remained in 40,350
candidate pairs. No additional crossing was found in either sample.

The complete floor with both fits gave the following counts at 30 Hz
over the 1,822 visible assignments, including protected intervals within
them. Count the whole phrase, including its easing at each end.
Each observation describes one side at one instant.

| Where | Phrases | Arm observations | Self crossings |
| --- | ---: | ---: | ---: |
| Passing through the pit | 243 | 30,130 | 7,065 |
| Surrounding crowd | 1,534 | 226,288 | 60,853 |
| Featured dancer | 45 | 8,660 | 508 |
| All | 1,822 | 265,078 | 68,426 |

The largest group of remaining intersections was the upper arm against
the chest. A free gesture can still cross a hand, thigh, loose shirt
or a neighbour. These measurements include postures with an active
guard and other movement constraints. Keep them separate from the
tests of arms receiving and releasing a person.

## Reimported loops

The 16 full-body solos in their assigned costumes had 313 crossing
samples on a 240 Hz check before the final fit. Stomp and DipAndRise
needed a change. The other 14 exported GLBs were byte-identical.
The wider sweep wrote 16 × 12 independent files and reloaded each
into a new scene. Fifty combinations needed a sleeve adjustment.
Hook in one costume exposed a crossing at 0.547917 s between two
saved keys. The solver now tests the interpolated pose. With two
trouser cuts a wider swing in DipAndRise aimed at the raised knee.
Folding the elbow up to 4.817° farther cleared it. The largest
additional upper-arm opening across all costumes was 16.242°.
No supporting-arm angle changed over 3,192 support samples.

| Reimported file set | Files | Arm samples at 480 Hz | Counted crossings |
| --- | ---: | ---: | ---: |
| Full-body, assigned outfits | 16 | 44,306 | 0 |
| Full-body, all outfits, including the assigned ones | 192 | 531,672 | 0 |
| Upper-body layers on the stationary preview rig, all outfits | 36 | 48,720 | 0 |

The three delivered layers and 16 solos matched their individual
verification outputs byte for byte. These are counts for a dancer in
isolation. They exclude the upper shoulder join and do not predict the
interactions of multiple dancers.

## Combining gestures

The independent layers retain 19 local rotation tracks above the hips.
A 0.36 s transition closes the observation. The base step remains at its
own tempo. We mixed TwoStep, Cross and Switchback with each of the three
upper-body gestures. Directly replacing the upper tracks produced
crossings in three of the nine combinations. The exporter fits sleeves
to the composed movement.

We re-imported all nine GLBs and compared them to the separate loops
and layers at approximately 480 Hz including the endpoints. All hip
and leg key values in the first base cycle matched within 0.000001.
The maximum world foot or toe position difference over the complete
loops was 0.00371 mm or less. The peak local upper joint difference
from the time-adjusted layer was 2.992° or less. The triangle test
found zero counted intersections in 39,610 arm samples. The check uses
each exported combination's costume. It does not certify other outfits
or arbitrary combinations.

In the offline pair viewer both languages kept the selected view.
Selecting a different gesture kept the phase of the step and vice
versa. The run included widths from 320 to 1328 CSS pixels, a joint
overlay and reduced motion. The loop boundary and a seek away and
back were identical at the pixel comparison threshold in all nine cases.

## Scene files

Reimporting the 50 exported scenes gave 187 holds with 7,056 palm
observations. The maximum air gap was 0.498 mm and the maximum
penetration was 0.301 mm under load. The largest joint-position error
against the source was 0.000284 mm across 17,952 checks. Of 300 side
previews the closest sampled edge was 32.1 pixels away. Each group
included at least 1.36 s past its last load or response.

Testing both arms of every catcher and rear supporter against the
people in the corresponding GLB at 240 Hz found zero counted
crossings across 81,940 approach, 20,196 hold and 128,274 recovery
samples. The test accepted 13,630 palm contacts under the same
contact rule, to a depth of 0.812 mm. Each export includes a subset
of the floor. The live check also includes nearby spectators who
are outside that subset.

The private comparison isolates seven encounters, including a change
of reaching side. It uses the original and updated evaluators, the same
recording time and 240 Hz pose samples played at 60 fps. The 2,520
frames span 42 s at a quarter of performance speed. A separate study
shows three distinct listeners per motion at their own recording
times. We selected contiguous excerpts with visible movement and
no counted self crossings on the 80 Hz filming grid. These 57 people
and 3,633 frames at 60 fps show variation. They do not estimate
the prevalence of intersections across the floor.

## Inspecting the result

On the same recorded path the part from 225 s to the end had 28
distinct listeners above threshold in the earlier take and 175 in the
update. At 235 s there were seven and 41 respectively. The latter
used 14 different clips simultaneously. The camera and floor path
were held fixed. The panel labels count moving rigs, including people
behind others. Dots for an obscured person may be hidden.

We decoded the 1,956 frames in each side of the comparison, checked
presentation times at 60 Hz and compared luminance at 384 × 216 per
side against independent renders. The worst frame mean absolute errors
were 0.674 and 0.676 levels on an eight-bit scale. The soundtrack
matched the audio packets of the updated excerpt byte for byte.
The comparison opens the current listener at the same recording time.

In the per-person viewer, we checked 57 dancers and seven release
examples against their film times. The 121 displayed elbow angles
agreed with measurements from the bone positions within 0.499°,
including navigation by a new fragment in an already open page.
We also checked individual selection, posing without the fitted paths,
nearby silhouettes, orbit, skeleton visibility, language changes and
narrow screens offline.

The 40 s loop has 228 people. After loading it in a fresh scene the
ten catches included 47 holds. Among 6,206 palm samples the largest
gap was 0.0111 mm and the largest penetration was 0.618 mm. The
loaded and returning arms gave 29,534 samples with zero counted
crossings. A loop has its own timeline and blend at the seam.

## Band regression

Using the same five model files with and without the floor, we
verified the preferred drummer, three string assignments and the
singer. The two configurations had the same player measurements,
including 3,752 assigned fretting notes, no fallback grips and no
moving crossings reported by the string audit. The largest sampled
distance on the three fretboards was 0.808 mm. We checked edits,
restoration and invalid input on both setups and compared 14 seeks
per setup. The crowd code did not edit the recording or note times.

An existing drum warning was reproducible. Sampling the rendered
stick meshes near score time 52.3583 s found eight intersections
in 324 probes from a dense local grid and exposure taps. They
spanned recording times 52.2261 through 52.2317 s. None fell on
a 60 Hz frame centre. This remains a limitation in the tested drum
performance.

## Checks

Run the [band checks](../handoff.md)
and these additional checks with matching local inputs. Build the studio
with the motion bank and audience enabled before loading the take.

```sh
npm run typecheck
npm test -- tests/band-*.test.ts
npm test
npm run audience:rim:check -- take
npm run --silent audience:sleeves:check -- take --fps 60 --after 0.6
npm run --silent audience:sleeves:check -- take --fps 240 --group
npm run audience:focus -- take
```

The two sleeve runs check the packed, live take. The midpoint, shutter,
ablation and independent wardrobe sweeps above used private verification
scripts. Keep the source observations, media, project paths and review
builds out of the repository.
