# Band Studio integration checks

This local integration starts with the committed band stage at `5c86c55`,
the instrument work through `03d14a3` and the optional audience through
`45f4964`. The merge at `6ffa677` and the accompanying catalog change
leave the public entry point and Rust engine unchanged. The checks below
cover the [offline studio](../../specs/architecture/band-stage.md#instruments).
They exclude work in progress in other sessions.

## Checks on macOS with Node 24.15.0 and Chrome

- TypeScript and the documentation checks passed. The final run of
  `npm test -- --maxWorkers=1 tests/band-*.test.ts` passed all 129 tests
  in 15 files with the standard time limits. Earlier concurrent runs hit
  wall-clock limits in kit and audience tests. No thresholds were changed.
- The CLI returned three string models and six kits without reading a take.
  An empty kit, a bass in a guitar slot and an incomplete list each failed
  before replacing a previously built HTML file.
- Two builds used the same prepared project and engine. The first opened
  with TL62B, Jazzmaster, 4001 and Ludwig. The populated floor opened with
  reversed guitar order, 4001 and Pearl. The offline viewer loaded all nine
  models. The studio offered only compatible choices and the original models.
- In offline Chrome, a camera edit and a direction change were followed by
  switching both guitars and the kit, then changing language. All 64 shots,
  the pit view and the playhead at 1.250 s survived both reloads. Render
  mode overriding only the kit to DW retained the embedded string choices.
  No page errors or HTTP requests were observed.

Checks sampled frames including the end of the take. They do not establish
new full-length motion clearance, re-encode a film or verify production
deployment. Private inputs and captures remain outside version control.
