# Drum parts for a local ensemble

**English** · [한국어](drum-part.ko.md) · [Architecture overview](overview.md)

[Band Studio](band-stage.md) · [Solo projects](project-format.md) · [Architecture](README.md)

## Workflow

1. Prepare the [take](../../docs/band.md) with the
   intended recording, Guitar Pro score and drummer. Use the same multitrack
   MIDI in both studios. `band:prepare` keeps it at
   `.local/band.noindex/take/score.mid`. With no `--midi`, open this generated
   file in Drum Studio. Re-prepare takes that predate MIDI retention.
2. In Drum Studio, finish preparing the drums, check the mapping and accept
   edits. With a shared VRM you may use **Character → Adjust stick paths**
   before saving. Save the full project to keep working on it. **Files / Audio →
   Export drum part** writes a smaller performance document.
3. Open the private HTML and choose **Drum part → Open part or project…**.
   Select the part or a saved project. The band pauses at its current
   recording position. Verify a few changes with the snare or pedal camera.
   **Restore original** returns to the prepared take. **Use embedded part**
   returns to the optional starting part.
4. To make the same selection available offline for later sessions and CLI
   renders, rebuild the HTML. Either document extension works.

```sh
npm run band:studio -- take --drum-part "practice.drumpart.json"
npm run band:audit -- take
npm run band:render -- take --pipe --label Rehearsal
```

Add `--audience` to the studio command for the club. Omitting `--drum-part`
builds the original lineup. A live file choice affects this tab and its video
export. It leaves the saved HTML and command-line renders unchanged.

## Version 1

[Drum Studio](../../src/drum-part.ts) writes UTF-8 JSON with `format` equal to
`drum-vrm-part` and `schemaVersion` equal to 1. The size limit is 32 MiB.
The part contains score data and body measurements. Keep it private.

| Field | Meaning |
| --- | --- |
| `engineModuleSha256`, `midiSha256`, `midiBytes` | Exact engine build, original SMF digest and byte count |
| `plan`, `selection` | Schema-2 plan with the physical kit, source timing, mapping, count-in, hi-hat policy, track/channel selection, omissions and assigned hands |
| `motionMode`, `profile`, `calibration` | Shared or fitted driver, rig dimensions, seat and palm orientation |
| `motionSha256` | Digest of the installed Rust motion, checked again after rebuilding the plan with the same engine |
| `stickFit` | Optional shared-VRM path adjustment. Stores `vrmSha256` and `pathsSha256` |
| `hitResponse`, `gestures`, `fixedCymbals` | Strike response, performer gestures and cymbal assemblies without a movable mount |
| `strokeEdits`, `correction`, `ending` | Optional snare choices, accents, hand and pedal moves, grouped corrections and accepted ending moves with validation anchors |

The [engine client](../../src/engine.ts) fingerprints only the active evaluator
matching the current plan. A preflight cannot be exported. Worker transfers
and memo data stay internal. The part excludes file paths, raw media, model
files and solo camera settings. The motion digest checks reproducibility.
It does not authenticate the author or cover separate presentation edits.

## Import and playback

- The [worker](../../src/band/part-conversion.worker.ts) and [offline builder](../../scripts/band-part.mjs)
  use the same [converter](../../src/band/part-conversion.ts). A saved
  `drum-vrm-project` goes through its own schema reader. Project references
  are never fetched. The reader extracts the performance. A project has no
  original motion digest, so conversion records the rebuilt one.
- Reject different MIDI contents, engines and nonpercussion tracks. Re-read
  the SMF with the saved selection and [compare](../../src/performance-source.ts)
  its source events, tempo, controls, interpretation and note edits.
  Rebuild at the saved kit anchors with the supplied profile. Validate the
  corrections against the accepted plan. A different result for a part
  stops import. The renderer checks the private transfer again in Rust.
- A shared part without a stick adjustment can drive another stage VRM.
  A fitted part needs the exact same VRM and calibrated profile. Use shared
  motion for FBX. Match the model and reduced-motion setting for comparisons.
  Transferring a shared motion to another body can change the displayed pose.
- The [drummer](../../src/band/drummer.ts) replaces only the drum evaluator.
  It reapplies the [same presentation edits](../../src/drum-part.ts) and
  measured cymbal pivots. The selected stage kit keeps its visual finish.
  An import adds no turns of its own. Check posture and contact warnings.
- When the user adjusted the paths, reproduce the [same turns](band-stage.md)
  from the saved layout, rig and exact evaluator. [Compare](../../src/stick-fit.ts)
  the unresolved count and ordered hand, pivot, tip constraint, angle,
  times and axis components rounded to 1e-9. Band Studio rejects a mismatch.
  Drum Studio can reopen the project without the adjustment and warns the
  user. Editing the performance, changing the response, switching VRMs or
  recalibrating can invalidate a fit. Adjust again before saving. To use
  another model, undo this adjustment and export with Shared skeleton.
- The recording, time map, TAB players, singing role, camera cut IDs and
  user edits remain with the band. The recording map is evaluated once.
  Solo WAV anchors validate ending corrections only. The recording duration
  bounds the visible ending. Adding, shifting or omitting a displayed stroke
  does not remix the recording.
- Cancel during preparation to keep the current performance. A failed
  installation restores it. One last successful import can be reused by
  matching file contents. When only presentation edits change, the worker
  can also reuse the last accepted Rust motion after source validation and
  exact plan, rig and layout comparison. It checks edits and any supplied
  motion digest again. A gear or language reload carries a temporary
  file reference in this tab's history and consumes it on startup.
  The URL and saved cut list contain no part file. Reopen the file for
  another session or use the build option above.

See [the independent exercise](../../tests/band-drum-part.test.ts) and
[local measurements](../../docs/verification/band-drum-part.md).
