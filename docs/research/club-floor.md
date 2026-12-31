# Hardcore crowd reference notes

These observations informed the [audience motion](../../specs/architecture/band-stage.md).
The review used selected moments of concert footage for visual reference.
The project supplies original anonymous rigs and an authored motion set.
A private build can fit an additional local motion bank. No video, audio,
reference frames, pose tracks, weights or performers' likenesses ship in the repository.

## What to look for on the floor

| Visual reference | Observation | Choice for the animation |
| --- | --- | --- |
| [NJ.com, Hatebreed at Warped Tour](https://www.youtube.com/watch?v=zQA8TMZ_qqU&t=13s) | At 0:13–0:15, people close to the gap turn their torsos and bend their elbows. Others raise fists behind them. At 0:21, individuals peel away sideways. | Keep some feet planted, make the adjacent row brace, then let the following rows step out at different times. |
| [Pit Pros, Turnstile in Philadelphia](https://www.youtube.com/watch?v=tS_PJJCmp5k&t=64s) | At 1:04, the front stays crowded and hands reach forward. | Keep pressure against the stage when space opens farther back. Give the front and sides different arm ranges. |
| [WORST at Superbowl of Hardcore](https://www.youtube.com/watch?v=uUhmit38hV8&t=181s) | At 3:01 a patch of floor is visible in front of the onlookers. At 17:56–18:02 many backs are visible and only some arms go up. | Reserve room for large turns, windmills and stamps. Let quieter observers remain in the room during the loudest section. |
| [Knocked Loose in Atlanta](https://www.youtube.com/watch?v=KR7X1WU65k0&t=264s) | At 4:24, rows are still densely packed toward the rear. | Limit the space available to the crowd, distribute displacement across several rows and delay the return to the middle. |

## Interpretation

[Silverberg, Bierbaum, Sethna and Cohen](https://pubmed.ncbi.nlm.nih.gov/23767754/)
distinguish disordered motion and collective circulation in concert pits.
The [profile of Sunny Singh and hate5six in The New Yorker](https://www.newyorker.com/culture/culture-desk/how-hate5six-captures-the-hardcore-universe)
also describes space opening through a moving crowd. We use different
directions of travel in successive phrases, occasional crossings, a boundary
that moves during a sustained passage and a slower return to the middle.

The camera angle, edits and occlusion limit what can be inferred about
depth, gait, contact forces or the timing of a particular drop. The number
of dancers, clearance distances and reaction delays are animation choices.
The study provides no crowd safety or venue capacity estimates.

## Fitting a solo and comparing it with a crowd

The private study used [the supplied FLHC vs NYHC link](https://www.instagram.com/p/Df2Z9INRu6y/)
for individual footwork, lateral kicks, level changes, arm circles and
reversals. The dancer is much easier to isolate than in a crowd. Separate
cuts prevent the end of one demonstration from becoming a biomechanically
impossible transition to the next. A turn has to be unwrapped before
blending the motion into an entrance or mirroring a support foot.

[MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
provides image and world estimates. We compare a frame and its mirror,
undo the reflection, and reassess bilateral labels across time. Optional
[Apple Vision 3D](https://developer.apple.com/documentation/vision/identifying-3d-human-body-poses-in-images)
and the separate 2D request contribute additional observations. The
camera bases, reliability and body landmarks differ. A head centre
cannot stand in for a pair of observed ears. Hard cuts, an oblique camera
and a foot outside the frame still require review. The model task, Apple
frameworks and recorded material each have their own terms.

[Rempe et al., ECCV 2020](https://geometry.stanford.edu/projects/human-dynamics-eccv-2020/)
motivate checking contact and dynamics when lifting positions from
a single camera. [Kovar, Schreiner and Gleicher, SCA 2002](https://graphics.cs.wisc.edu/Papers/2002/KSG02/)
give a useful account of correcting foot sliding. Our implementation
estimates ankle support intervals, solves one floor point per interval
together with the pelvis path, then solves joint rotations for a fixed
skeleton. Each hand or shoe correction is kept separate from the observed
coordinates. The [fit report](../../scripts/audience/capture/fidelity.mjs)
compares segment directions before the timing and transitions of the show.

A second pass over the NJ.com footage above used multiple pose hypotheses
in the same image. Flexed arms on the boundary contrast with a looser
trailing arm during a crossing. This informed the choice to reduce habitual
elbow flexion in travel and retain a stronger guard in a collision. The
perspective, partial people and duplicate estimates prohibit direct
comparisons of absolute force, 3D arm angles or the number of individuals.

## From an impact to the next step

[Hof et al.](https://doi.org/10.1242/jeb.042572) describe lateral recovery
in perturbed walking. We use the change in normal velocity divided by
the pendulum frequency as a cue for where a foot can arrive. Deduct some
of the translation already present in the path. Delay a change of target
until after the person can respond. A foot in stance remains planted.
[Pijnappels et al.](https://pubmed.ncbi.nlm.nih.gov/19949781/) motivated
looking beyond leg motion to the compensating arm. Their study examines
tripping, so the specific elbow and head timing here remains an animation
choice.

[Jensen et al., CVPR 2026](https://openaccess.thecvf.com/content/CVPR2026/papers/Jensen_Push-and-Step_From_RL-Based_Balance_Recovery_to_Physical_Simulation_of_Dense_CVPR_2026_paper.pdf)
study balance recovery and contact propagation in crowds. Here the solver
transfers impulses between simplified planar bodies, records each side,
and animates the upper body and corrective steps from those records. This
permits random access on the recording timeline. The solver uses no
learned policy or measured motion from this paper. It does not solve a
full articulated force system, model falls or predict crowd safety.

## Withdrawing the arm

[Tolani, Goswami and Badler](https://doi.org/10.1006/gmod.2000.0528)
describe a swivel about the shoulder–wrist line. With fixed segment
lengths and a reachable wrist, that circle gives a choice of elbow position.
Here the palm must also maintain its orientation. Reject a swivel that
leaves the wrist outside the bend limit during loading. The
[obstacle avoidance experiment](https://pubmed.ncbi.nlm.nih.gov/8187861/)
tracked the shoulder, elbow and wrist during pointing. Coordinating the
wrist and elbow can shorten the effective reach. For our animation a
fold, shoulder rotation and lagging wrist can share the return. The
experiment used a pointer and a simple obstacle. The timing, wrist arc
and cost of a near pass in this application are design choices.

## Silent motion references for the ensemble

The private study retained observations and source clocks separately
from the fitted poses. Upload credits below identify the pages. Performer
identity, authorship and distribution rights cannot be inferred from them.

| Page and uploader | Source seconds | Use |
| --- | --- | --- |
| [Hardcore two step](https://tenor.com/view/hardcore-hxc-hardcore-punk-two-step-2step-gif-9595769028890271722), tuwaifuentanga | 0–3.01 | Direction change and return |
| [Foot lift](https://tenor.com/view/hardcore-hxc-hardcore-punk-two-step-2step-gif-7581617270258117067), tuwaifuentanga | 0–1.54 | Heel recovery |
| [Crossing steps](https://tenor.com/view/hardcore-hxc-two-step-2step-two-step-gif-6569946264996690014), tuwaifuentanga | 0.42–2.38 | Alternating feet and arm sweep |
| [Hardcore dance](https://tenor.com/view/hardcore-dance-mosh-skanking-gif-119460993941376634), mlaallday | 0.60–2.20 and 5.10–7.70 | Low travel and a separate dip and rise |
| [Ska skanking](https://giphy.com/gifs/Bill-Skasby-skank-mosh-pit-skanking-aftFbZtCi2ZP3q682d), Bill Skasby | 5.20–6.27 | Wrist and elbow timing. Only the upper body was usable |
| [Rock Werchter](https://giphy.com/gifs/stubru-studio-brussel-moshpit-3o6vY4sx420m2PN68g), Studio Brussel | 1.53–2.40 | Left elbow folding and opening again. Upper body |
| [Groezrock](https://giphy.com/gifs/stubru-studio-brussel-moshpit-xUPGcDVB8q3bMJ9Z5e), Studio Brussel | 5.00–6.20 | Right forearm rising and returning with the other arm. Upper body |

At review, the Bill Skasby, Rock Werchter and Groezrock pages displayed
5,547,251, 6,605,459 and 724,266 views respectively. We used the
same mirrored landmark and fixed-length fitting workflow as for the
earlier numerical observations. We cross-checked the three partial views with
[RTMPose-X](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose),
body7 384 × 288, ONNX SDK build 20230629, at three crops with reflections.
Low confidence and crop disagreement limit what can be inferred. The
stationary shoes in these clips are placeholders. The ensemble keeps
the person's existing footwork. Only full-body clips can drive a solo.

The festival cameras roll with the action. We matched static background
features across frames, estimated the rotation with robust inlier fitting,
then expressed the observed arm directions relative to the trunk. Two
independently placed crop sets helped flag uncertain wrist positions.
We retained 27 of 31 tracked exposures within the two selected intervals.
Projection from a single camera cannot establish contact, joint depth
or impact force. The [local comparison](../verification/arm-recovery.md)
measures how well the fitted elbow angle follows the visible bend.

MediaPipe 0.10.32 (Pose Landmarker Heavy float16 v1), Apple Vision 2D and
3D on macOS 26.5.2, and ONNX Runtime 1.23.2 were used locally. MediaPipe
and MMPose code are Apache-2.0, ONNX Runtime code is MIT, and Vision
uses Apple's terms. Check rights to model files, source images and
recordings separately. No weights, recordings or derived clips ship here.

Two crowded views helped check the time scale of a reaction. In a
[loop labelled Knocked Loose](https://tenor.com/view/knocked-loose-mosh-pit-jumping-punch-crowdsurfing-punching-gif-14672134590504707848)
a projected forearm straightened toward vertical before the palm reached
its highest point. The excursion took roughly 0.25–0.30 s. The return
was partly obscured. The image cannot establish physical contact.
In [Tyler Savitski's One Step Closer view](https://commons.wikimedia.org/wiki/File:Circle-Pit-at-One-Step-Closer-show.gif)
(Chicago, 3 November 2024, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)),
camera registration and feature tracking showed one cap slowing over
about 0.3 s before reversing while nearby heads barely moved laterally.
Neither sequence supported reliable full-body joint recovery. Both inform
the review of staggered reactions. No timing from these studies changes
the score, a physical impulse or a contact time.

See the [contact and capture checks](../verification/crowd-contact.md)
and [earlier performance measurements](../verification/club-floor.md).
