# Moving cymbal contact and arm timing

Local v38 checks on 2026-12-15 for [#18](https://github.com/postmelee/drum-vrm/issues/18),
[#23](https://github.com/postmelee/drum-vrm/issues/23) and
[draft #65](https://github.com/postmelee/drum-vrm/pull/65). Compare
[v37](stroke-articulation.md) at `22c36d9` with the same
[arrangement](../../public/demos/transparent-girl-1-provenance.json), kit,
preferred shared VRM and relinked mix. See the
[motion study](../research/stick-articulation-and-motion.md) for the
observation motivating separate joint timing. The elbow carry, wrist share
and response windows are engineering choices.

## Song and preparation

On the Apple M4 Pro, one fresh Chromium profile took 49.585 s from demo
selection to Play enabled with the character and WAV already loaded.
The worker returned at 45.013 s. Repeating selection took 0.173 s.
This run met the 60 s goal. The [earlier run](stroke-articulation.md#browser-reference)
took 49.607 s under similar conditions. The difference is too small to
claim a speedup. WASM SHA-256 was
`b72b62c35b527b4e3ad3d036d970529eae87fbe946a62c9eaccfc1ce7fe816f5`.

All 1,720 hit records compared equal, including the original timing, hands,
pieces and routing anchors. The right hand still reaches the left crash at
23.520, 26.115 and 28.709 s. Count-in cues retain paired shaft contact.
Reopening the plan and evaluating all 23,254 samples at 120 Hz in reverse
produced the same primary floats.

## Residual swing at the next stroke

The browser run has 583 cymbal strikes. Shoulder contact covers 209 open hats,
28 closed hats, 10 left and two right crashes. The other 334 use the tip.
There are no ride hits. At 65% response, the rotated target differed from
the resting target with the same pedal lift by more than 1 µm on 409
strikes (189 shoulder and 220 tip). Of these, 373 moved over 0.1 mm.
The open hat at 150.915 s moved 0.942 mm. The largest displacement was a
3.550 mm crash at 92.988 s.

Use the displayed mount transform independently of the hand correction.
Measure actual raw-bone stick, paired shaft and sole markers on nine
shared bodies at all 1,726 cue and hit times per body. All 15,534 marker
checks passed 1 mm. Maximum error was 0.00074 mm overall and 0.00064 mm
on the moving subset. These are numerical marker comparisons. They cannot
certify triangle contact, sleeve clearance or the kick beater.

For a direction check, evaluate attached poses at impact and at the
3,840 Hz samples nearest 4 ms before and after. At each sample subtract
the current rotated contact, including pedal motion, from the tip or
shoulder surface marker. Project onto the rotated support normal.
Every cymbal strike on all nine profiles approached and separated with
the expected sign. Preferred median approach and release speeds were
1.490 and 1.293 m/s at the shoulder, 1.153 and 0.847 m/s at the tip.
The samples do not resolve a contact force or prove continuous clearance.

## Wrist and elbow

At each of 1,307 hand strikes on the browser reference rig, take the
nearest 3,840 Hz sample and the samples 15 ticks on either side. Compare
the two one-sided velocity vectors with a Euclidean distance. Smaller
values mean less abrupt changes within that interval.

| Joint, m/s | v37 median | v38 median | v37 p95 | v38 p95 | v37 max | v38 max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Wrist | 0.990 | 0.821 | 2.862 | 2.778 | 7.359 | 7.135 |
| Elbow | 0.746 | 0.725 | 3.579 | 3.544 | 15.049 | 15.035 |

The largest change remains the left hand at the final crash, 191.803554 s.
In a separate native replay with exact ±4 ms sampling, delayed wrist
translation alone increased peak wrist change from 7.598 to 8.112 m/s.
Using the routed wrist heights to share the rebound brought it to 7.366 m/s.
On the four native test profiles the median wrist change decreased in each
case. Seed-san still peaked at 32.878 m/s. This is a remaining outlier.

## Clearance and remaining work

Replanning four scores on each of four profiles yielded 8,192 hits and
3,778,972 samples at 3,840 Hz. The browser reference separately covered
744,100 samples. Neither run found stick pair, physical tool/equipment or
ordinary upper-core clearance below −1 µm. These checks cover the Rust
pose before visual response and shared attachment.

At 120 Hz across nine attached bodies, inspect all 145 samples with stick
axes closer than 14 mm. Bound the taper with 1 mm capsules using the larger
radius of each span and the rest of the shaft with 6 mm radius. Minimum
estimated gap remained 1.857 mm at both 65% and 100% response. Sampling
between frames and exact count-in contact require separate checks.

* At hand impact, estimated sleeve/torso overlap fell from 677 to 529 of
  1,307 on the preferred body and from 5,601 to 4,925 of 11,763 overall.
  Wrist overlap fell from 349 to 197 and from 3,183 to 2,411 respectively.
  The worst estimates at 168.184 s remain 52.627 and 97.091 mm deep.
* A 45 ms cubic correction introduced two additional wrist angle changes
  above 15° at 61.558 s. The bounded 80 ms quintic returned that count
  to five across the song at both response strengths, matching v37.
  Tool rotation changes over 15° increased from 351 to 352. At 65%,
  second differences over 20 mm rose from 959 to 981 for wrists and
  fell from 769 to 735 for elbows across the nine bodies.
* The browser reports 614 posture samples, up from 604. The broader
  arm/equipment proxy still flags 166 samples and the body/stick proxy
  flags four impacts. Inspect these separately from the three hard checks.
  See [rimshot feasibility](snare-rimshot-feasibility.md) before adding
  dual head and hoop contact. Cross-stick also remains a separate task.

## Local output

The private catalog selection and displayed shared model were verified.
The 12 s comparison uses the same camera and quarter-speed clock on both
sides. Check 150.915, 92.988 and 172.856 s in the decoded images.
The full capture contains 6,116 H.264 frames at 1,920 × 1,080 and 30 fps
with 48 kHz stereo AAC through 203.866 s. Decode the full file and inspect
nine views through the tail. The WAV begins after 90,000 samples including
pre-roll and the 1.375 s offset. For ten 370 ms windows from 8 to 201 s,
the peak correlation over ±2 samples was at zero additional lag and
exceeded 0.995 in each case. Captures and source assets remain private.

Release Rust tests passed 393 cases. All 416 Vitest cases passed in 48
files. WASM, TypeScript, the production web build, Clippy and formatting
checks passed. No release or deployment was made.
