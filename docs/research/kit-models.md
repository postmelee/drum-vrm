# Acoustic shell sets for Band Studio

These are independent procedural studies of three commercial instrument
families. The shell treatments, castings, lettering and finish maps were
authored for this project. Manufacturer pages are visual and specification
references. The project includes no scans, product photography, downloadable
brand artwork, instrument samples or manufacturer CAD files.

## Reference choices

- **Ludwig Classic Maple, Black Oyster Pearl.** The [Ludwig catalog,
  Fab Four and Power configurations](https://www.ludwig-drums.com/application/files/8014/6531/8340/AV8142_2009.pdf#page=10)
  shows the wrap, miniature and full-size lug options and front head.
  The [series description](https://www.ludwig-drums.com/en-us/ludwig/products/drumkits/classic-maple)
  describes the maple construction. The model uses striated pearl,
  separate rounded lug housings with three raised ribs, folded flanges,
  brass keystone badges and a warm white resonant head.
- **Gretsch USA Custom, Satin Burnt Orange.** The
  [USA Custom options and Heritage Built section](https://gretschdrums.com/drums/usa-custom)
  show satin finishes, the round plate, the option of long rods and
  double-ended lugs, 4 mm cast hoops, five tension points per side on
  10- and 12-inch toms and offset front lettering. The model follows
  those cues with restrained satin reflections, amber grain, central
  lugs and a silver interior.
- **TAMA Starclassic Walnut/Birch, Lacquer Ocean Blue Ripple.** TAMA's
  [kit](https://www.tama.com/usa/products/drum_kits/starclassic_performer_wb_drumkit.html)
  and [snare catalog](https://www.tama.com/eu/products/snare_drums/starclassic_performer_wb_snare.html)
  document the finish, mounting system, shell types and snare hardware.
  The model uses a reflective blue wrap, tapered housings, cast hoop
  shoulders, partial rack suspension arcs and a 20-wire snare. The
  ported black front head is a staging choice. The opening uses a masked
  coating, a raised rim and an inset sleeve.

The [kit builder](../../src/band/kits/index.ts) keeps the bundled
[Innerscene source](../../public/models/innerscene-provenance.json) intact.
Its existing license and credits remain applicable to the retained parts.
The product names identify the references. The generated details and
lettering are approximations and have no claim of factory accuracy.

## Shared calibration

The replacement path preserves both source membranes and their transforms,
the bronze playing surfaces, hi-hat mechanism metadata and ride profile.
It projects new UVs on those surfaces. The contact mesh of a ported kick
stays complete for beater analysis. The acoustic shells and fittings are
rebuilt around the decoded membrane centres. Each part has separate wrap,
chrome and enamel batches. A seed and periodic fields generate the maps
without a canvas or network request. Serving the models in an arbitrary
viewer may change environment reflections and the fine bronze bump detail.

The models adapt each family's design to the common five-piece setup.
Kit fitting owns the final radii, tilt, mount placement, pedal and stands.
The two rack toms remain available even on the Ludwig study. The acoustic
models share the project's supports and cymbals. Source dimensions and
scaled display dimensions can differ from a manufacturer's shell pack.
A playable head and a matching envelope do not establish the path clearance
of every moving stick.

[Regression tests](../../tests/band-kits.test.ts) compare remeasured
head planes, radii, body boxes, profiles, hat motion and generated hardware
against the calibrated library with its high tom raised 10 mm. They also
check model switches and deterministic finishes. The normal and quaternion
comparison uses a dimensionless tolerance of 1e-6. Position and size use
a tolerance of one micrometre.
