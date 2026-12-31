# Technical design

**English** · [한국어](README.ko.md)

These documents explain the checked-out source: its requirements, component boundaries,
coordinate and timing contracts, and the reasoning behind them. Proposed extensions are
identified separately from implemented behavior. See the [project README](../README.md)
for the public app and quick start.

| Topic | Read |
| --- | --- |
| Purpose and invariants | [Product requirements](requirements.md) |
| Components and data flow | [Architecture overview](architecture/overview.md) |
| Local performance from Guitar Pro and a recording | [Band Studio](architecture/band-stage.md) |
| Guitar and bass TAB, pick grip and part editing | [String Studio](architecture/band-strings.md) |
| Import a corrected drum performance | [Drum part](architecture/drum-part.md) |
| Concise menus and unified feedback | [Notification design](architecture/notifications.md) |
| Source events, mapping and performer intent | [MIDI interpretation](architecture/midi-interpretation.md) |
| Local save/reopen and source relinking | [Project format](architecture/project-format.md) |
| Timing, assignment and pose interface | [Engine contract](architecture/engine-contract.md) |
| Humanoid, coordinates and drum hardware | [Rig contract](architecture/rig-contract.md) |
| Audio clock and video frames | [Audio/export contract](architecture/audio-export-contract.md) |
| Body, seat, grip and contact fitting | [Calibration](architecture/calibration.md) |
| Instrument bodies, hardware and articulation regions | [Equipment and contact](architecture/equipment-contact.md) |
| Standard rig support and measured limits | [Rig compatibility](architecture/rig-compatibility.md) |
| Technique and future movement expression | [Performance expression](architecture/performance-expression.md) |
| Return height, wrist speed and stick crossings | [Repeated hi-hat and ride strokes](architecture/cymbal-strokes.md) |
| Continuous turns and high reaches | [Shoulder and torso motion](architecture/shoulder-phrasing.md) |
| Arm-to-torso space and crossed strokes | [Sleeve clearance and stick crossings](architecture/sleeve-clearance.md) |
| Deep bends and the collar | [Elbow folds and hair](architecture/elbow-and-hair.md) |
| Runtime stack and adoption tradeoffs | [Dependency design](architecture/dependencies.md) |

The [architecture index](architecture/README.md) groups these contracts and explanations.
Original decisions remain in [docs/decisions](../docs/decisions/), with their IDs and
historical scope. [Research sources](../docs/research/references.md) and
[verification records](../docs/verification/) retain the evidence behind the design.
