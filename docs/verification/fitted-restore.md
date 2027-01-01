# Fitted grip transfer on the Raised layout

## Native check on 2027-01-02

Reproduced the [v78 rejection](band-integration.md#fitted-restore-remains-open)
from `9b43ac2` with Rust 1.94.1 in release mode on macOS arm64. The
conservative route used the same 3,097-hit arrangement, fitted profile
and 82 cm floor tom. One of 5,451 control times failed the requested
palm policy. At 57.6 s the right-hand orientation exceeded its limit by
0.000353 rad. Removing the clearance arcs and rebound track did not
resolve it. Removing the grip transfer did.

A transfer could move a violation to a mandatory control while staying
within the phrase's previous worst deficit and failure count. The
[v79 planner](../../specs/architecture/engine-contract.md#restoring-a-prepared-performance)
now checks the exact stored controls during transfer selection. The
conservative worker and serial planner also check the composed controls
before returning the candidate. The installer still validates them.

To isolate that step, retained the native source assignments, equipment,
arm curves and control tracks, then recomputed roll, transfers and
subsequent motion. A negative control supplying the old transfer choices
with the current version and recomputed checksum was rejected. At the
transfer beginning at 57.579937 s, choice 74 replaced 259. The other
67 choices were unchanged. All controls then passed. Ordinary and
worker-memo restoration each reproduced all hit records and the 145
rig poses sampled backwards at 120 Hz from 58.2 to 57.0 s.

The arrangement had no manual hand overrides. A separate authored
tom and snare test covers three overrides and shuffled seeks through
both installation paths. These are native transfer checks. They do
not cover every fitted body or certify a saved browser project.

## Same-build WebAssembly check

Rebuilt the v79 release WASM on macOS arm64 with Node 24.15.0 and
wasm-pack 0.15.0. The module SHA-256 was
`9fbf8d10bff840820a0d4648c6252cbed991ac4ec51394636742bcc9c0488e12`.
Reconstructed the exact v78 test input and profile, verified both
digests, and ran the full planner with `from_json_with_profile`.
The 3,097 hits included the same three unassigned hits. Restoring the
fresh `prepared_json` with `from_prepared_json` in that module returned
the identical serialized plan. Eight rig evaluations, including
57.599, 57.600 and 57.601 seconds and out-of-order seeks, matched
exactly. This covers the internal transfer. The [browser exercise](web-studios-070.md)
used the separate 160-hit sample.
