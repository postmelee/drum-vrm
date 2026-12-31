# Acoustic shell sets for Band Studio

These are independent procedural studies of six commercial instrument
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
  coating, a raised rim and an inset sleeve. The clear batter carries
  a small oval print.
- **Yamaha Recording Custom, Solid Black.** The [2016 specifications](https://usa.yamaha.com/musical-instruments/drums/products/drum-sets/recording-custom-2016/specs.html)
  and [front and side photographs](https://www.thomannmusic.com/yamaha_recording_custom_standard_sob.htm)
  informed the long weighted one-piece lugs, YESS-style receiver, thin
  folded flange, dark interior and four-screw plate. The white kick head
  has a tuning-fork mark and a reinforcement ring based on the
  [Remo Powerstroke P3](https://remo.com/product/powerstroke-p3-smooth-white).
- **DW Collector’s Series, Broken Glass.** The [Maple/Mahogany kit](https://www.dwdrums.com/products/dcktfmmc05aj043-collector-s-maple-mahogany-broken-glass-5-pc-kit/)
  informed the turret lugs and suspended rack fittings. Each simulated
  silver flake has a separate brightness and surface direction. The
  [kick photograph](https://www.sweetwater.com/store/detail/CS22KKCBG--dw-collectors-series-finishply-bass-drum-18-inch-by-22-inch-broken-glass)
  and DW’s [vented head](https://www.dwdrums.com/products/drdhgbk-gloss-black-vented-bass-drum-head/)
  and [coated clear heads](https://www.dwdrums.com/products/drdhcct-coated-clear-tom-drum-head/)
  informed the black resonant film, six vents and white edge on clear batters.
- **Pearl Crystal Beat, Tangerine Glass.** The [series description](https://pearldrum.com/global/products/drum-sets/crystal-beat/crystal-beat),
  [kit photos](https://www.stars-music.com/pearl-crb524fpc-732-4-fa-ts-tangerine-glass_108100.html)
  and [snare photos](https://www.gear4music.com/us/en/Drums-and-Percussion/OFFLINE-Pearl-Crystal-Beat-14x5-Snare-Drum-Tangerine/1RSA)
  informed the transparent shell, interior washers, orange kick hoop,
  four-point rack mount, floating snare frame, script and oval plate.
  Alpha blending approximates clear acrylic. The snare-side film uses an
  alpha mask with an open centre to keep the wires and shell visible.
  The model does not simulate refraction through the acrylic.

The [kit builder](../../src/band/kits/index.ts) keeps the bundled
[Innerscene source](../../public/models/innerscene-provenance.json) intact.
Its existing license and credits remain applicable to the retained parts.
The product names identify the references. The generated details and
lettering are approximations and have no claim of factory accuracy.

## Cymbals and hardware

The pairings are artistic choices for the scene. Cymbal families are sold
separately. The [bronze material](../../src/band/kits/alloy.ts) preserves
the library's profile and projects a seeded field of hammer impressions,
lathe cuts and drawn ink. Normals change the light response while the
packed roughness and metal channels keep pigment distinct from alloy.

| Set | Visual cues |
| --- | --- |
| Ludwig | Fine turning and a golden traditional finish from the [Zildjian A family](https://zildjian.com/products/a-zildjian-sweet-rides). |
| Gretsch | Deeper hammering and dark ink from the [Zildjian K family](https://zildjian.com/products/k-zildjian-dark-thin-crashes) and [ride photograph](https://www.sweetwater.com/store/detail/K0965--zildjian-k-custom-dark-ride-cymbal-20-inch). |
| TAMA | Dark field with bright wide-blade cuts based on [Meinl Classics Custom Dark](https://meinlcymbals.com/en/products/cc22dar-m3619.html). |
| Yamaha | Warm red bronze and red stamps based on the [Paiste 2002 family](https://www.paiste.com/en/products/models/107-power-ride). |
| DW | Hammered raw bell and a lathed bow based on [Sabian HHX Complex](https://sabian.com/product/12212xcn-22-inch-hhx-complex-medium-ride/). |
| Pearl | Dry centre and brilliant outer zone based on [Meinl Byzance Dual](https://meinlcymbals.com/en/products/b20ducr-m3845.html). |

The shared hardware draws on [Yamaha's pedal guide](https://hub.yamaha.com/drums/stage/the-modern-drum-set-part-4-foot-pedals/),
[DW's strap cam](https://www.dwdrums.com/products/dwsp045-replacement-cam-for-nylon-strap/),
[hi-hat hinge](https://www.dwdrums.com/products/dwcp5500td-5000-series-hi-hat-stand-2-leg/)
and [TAMA's cymbal support](https://www.tama.com/eu/products/detail/hc103bw.html).
The layered felt, turned washer, grip strips, beater face, heel bracket and
strap represent a generic assembly. The [contact contract](../../specs/architecture/equipment-contact.md)
describes the moving parts and the limits of the collision checks.

## Shared calibration

[Drumeo's setup photographs](https://www.drumeo.com/beat/set-up-drums/)
show the bottom bell pointing down, with the top bell pointing up on
the clutch. Both bronze plates in the pinned Innerscene GLB have the
same upward curve. The [band adapter](../../src/band/kits/hihat.ts)
turns the lower plate and its lathe lines together before measurement.
It leaves the upper strike surface in place. The 2 mm closed clearance
at the source radius follows the [native display convention](../../specs/architecture/equipment-contact.md)
to accommodate visual rocking. Closing the real pedal brings the rims
into contact. The model does not simulate pressure or elastic deformation.

The replacement path preserves both source membranes and their transforms,
the bronze playing surfaces, hi-hat mechanism metadata and ride profile.
It projects new UVs on those surfaces. The contact mesh of a ported kick
stays complete for beater analysis. The acoustic shells and fittings are
rebuilt around the decoded membrane centres. Each part has separate wrap,
chrome and enamel batches. A seed and periodic fields generate the maps
without a canvas or network request. Serving the models in an arbitrary
viewer may change environment reflections and the fine normal-map detail.

The models adapt each family's design to the common five-piece setup.
Kit fitting owns the final radii, tilt, mount placement, pedal and stands.
The two rack toms remain available even on the Ludwig study. The acoustic
models share the project's supports and cymbal geometry. Source dimensions and
scaled display dimensions can differ from a manufacturer's shell pack.
A playable head and a matching envelope do not establish the path clearance
of every moving stick.

[Regression tests](../../tests/band-kits.test.ts) compare remeasured
head planes, radii, body boxes, profiles, hat motion and generated hardware
against the calibrated library with its high tom raised 10 mm. They also
check model switches and deterministic finishes. The normal and quaternion
comparison uses a dimensionless tolerance of 1e-6. Position and size use
a tolerance of one micrometre.

The [six-kit review](../verification/band-drums.md) records the local
export, playback and calibration checks.
