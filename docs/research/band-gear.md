# Electric instruments and stage leads

The [gear module](../../src/band/gear/index.ts) uses metres. It creates original meshes,
finish maps, grille cloth and badges. The references below informed dimensions and
simulation choices. No manufacturer artwork, CAD, sample audio or solver code is included.

## Instrument frame and hardware

- The local origin is the bridge in the string plane. Positive X runs toward
  the nut, positive Y toward the lowest sounding string, and positive Z toward the
  audience at rest. String 1 is the thickest course, following the score adapter.
  [Neck geometry](../../src/band/gear/neck.ts) and [hand targets](../../src/band/motion.ts)
  use the same tapered string separation. An equal-tempered wire at fret *f*
  is at `scale × 2^(-f/12)` measured from the bridge, so fret 12 halves the
  remaining speaking length. Compare against absolute nut distances using
  [StewMac's fret calculator](https://www.stewmac.com/fretcalculator/).
- [Fender's 25.5-inch example](https://eu.fender.com/products/american-professional-ii-stratocaster?variant=49498527858975)
  and [34-inch example](https://www.fender.com/products/standard-precision-bass)
  give nominal scales of 648 and 864 mm. The original models use these rounded lengths.
  At the nut the modeled six-string neck is 42.6 mm wide and the four-string neck
  42.3 mm wide, including the fingerboard margins. Adjacent strings there are
  7.0 and 11.5 mm apart. Those spacings are design choices.
- Two Hipshot dimensional sheets show example bridge pitches of
  [10.6 mm for guitar](https://docs.hipshotproducts.com/4MS08180_-_8_STG_MULTISCALE_GUITAR_BRIDGE_18_DEG_.125.pdf)
  and [19.1 mm for bass](https://docs.hipshotproducts.com/5A500-750_5_STG_A_STYLE_BASS_BRIDGE_750_SPACING_DIMENSIONS.pdf).
  These sheets cover other string counts. We use only the pitch as a guide,
  with 10.6 and 19.0 mm at the saddles.
- Two carved silhouettes, an offset pickguard, split bass pickups, independent
  bridge saddles, string ends and tuners distinguish the original models.
  String gauges taper by course. Wound ends pass to the inner sides of
  their tuning posts. The open segment spans the saddle and nut at rest.
  A stopped string rests on the sounding fret, deflects beneath the pad and
  clears the adjacent crown on its return to the nut. A dead note touches
  the pad without seating the string. Wide bends can carry a neighbouring
  idle string sideways. A visual vibration envelope acts only on the
  speaking segment. This geometric approximation
  does not calculate tension, pitch, intonation compensation or amplifier audio.
- For stage scale, the [Marshall cabinet specification](https://www.marshall.com/us/en/product/1960a-4x12-angled-cabinet?color=black)
  gives a 770 × 755 mm front. The [stacks](../../src/band/gear/amplifier.ts) use
  that guitar cabinet footprint in front view, a narrower bass enclosure and a
  separate head. The [Neutrik 1/4-inch connector specification](https://www.neutrik.com/en/product/NP2X)
  gives a 14.5 mm shell and 4–7 mm cable range. The modeled elbows use
  14.4 mm barrels and 6.9 mm leads. Both pins sit at the strain-relief exits.

## Historical instrument studies

See the [TL62B-75TX body](telecaster.md), [Jazzmaster and vibrato arm](jazzmaster.md)
and [drum families](kit-models.md). The [builders](../../src/band/gear/model-instrument.ts)
generate all string instruments locally, with no embedded product images or
downloaded meshes. Marks identify the studies. Lettering is drawn with paths
and local fonts. The references below are for observation. No manufacturer
approval or rights to redistribute their photos or marks are implied.

### Pegheads and tuners

- For the two Japanese Telecaster views compare the [TL62B-75TX in the
  Dolphin Guitars archive](https://www.dolphin-gt.co.jp/stock/7712/fen_tl62b_7712_h.jpg)
  with the [rear view of the Japanese reissue](https://www.someneckguitars.com/products/fender-custom-62-reissue-telecaster-cij-2008)
  and the [TL62B-TX machines](https://www.rockin.co.jp/shop/archives/134557.html).
  The first example has modified hardware. Use the standard six inline
  tuners from the latter two. The reference shows a narrow blade,
  an extended swell on the treble side, a short reverse curve, a rounded
  end, a rosewood lip, a string retainer and separate script and model text.
- [Premier Guitars](https://www.premierguitars.com.au/products/vintage-fender-jazzmaster-usa-1963)
  and [Andy Baxter](https://www.andybaxterbass.com/products/1962-fender-jazzmaster-sunburst-slab-board)
  show the Jazzmaster's much steeper lower shoulder, broad circular
  tip, head face below the nut and period scrolls. The head shape follows
  the front photo normalized by the spacing between the first and last
  posts. The estimates allow for foreshortening.
- The [vintage machine specification](https://www.amplifiedparts.com/node/2125/ask)
  gives a 15/16 inch pitch. The [machine drawing code](../../src/band/gear/tuning-machines.ts)
  projects that distance onto the sloping line using the 7 mm step
  between strings. Ferrules, post slots, wound turns, shared screws, ribbed
  backs, shafts and individually angled buttons follow the photographs.
  The turns illustrate attachment and do not change tension.

### 4001

The [Equipboard example](https://equipboard.com/items/rickenbacker-4001)
sets the black Jetglo finish, contrasting guard, binding and triangular
markers. The [1976 description](https://vintagebassworld.com/description.php?manufacturer=Rickenbacker&product=4001&year=1976)
informs the paired pickups, raised hand rest, tailpiece, heptagonal controls
and dual outputs. Compare the [front nameplate](https://www.oscarguitars.se/en/archive/5702-1974-rickenbacker-4001-jetglo.html)
with the [1976](https://www.imperialvintageguitars.com/products/1976-rickenbacker-4001-bass-jetglo-finish-w-ohsc)
and [1978](https://www.chicagomusicexchange.com/products/rickenbacker-4001-jetglo-1978-940124)
backs. The open gears have staggered centres and tapered plates.
The clover shafts sit toward the crest, beyond the gear centres.
Six degrees of head pitch is a visual estimate. Hardware, pitch and
inlay configurations changed between years.

The scale uses the rounded 845 mm speaking length from
[John Hall's account](https://www.rickresource.com/rrp/JHanswersbass.html)
and the [historical comparison](https://www.rickenbacker101.com/p/timeline-the-evolution-of-the-4001).
This affects wire, fret, hand and picking coordinates. It does not rewrite
the score or repeat the Rust choice of fingers. The bridge-side pick
position varies less near the raised cover to avoid passing through it.

### Finishes

[Fender's rosewood discussion](https://www.fender.com/articles/instruments/the-return-of-rosewood-player-ii-series)
and [tonewood notes](https://support.fender.com/hc/en-gb/articles/42507705344667-A-Description-of-Tonewoods)
inform the contrast between open pores and a hard coat. The 4001 follows
a [1976 example with a finished board](https://archive.12fret.com/sold/rickenbacker-4001-bass-1976-consignment/).
This is one documented treatment. The optional gloss maple viewer swap is a
custom comparison. It also changes the dots and the lip behind the nut.

The [grain generator](../../src/band/gear/timber.ts) assigns longitudinal
colour, pore relief and roughness, with a separate clear layer on sealed
wood. Reflectance, grain spacing and wear are approximate. The fingerboard
uses optical curvature while the solver retains a common bearing plane.
The GLB keeps the baked colour and roughness maps. The viewer's fine bump
relief, scene lights and animated wire solver do not travel with it.

## Flexible leads

[Müller et al.](https://matthias-research.github.io/pages/publications/posBasedDyn.pdf)
describe position projection for dynamics and contact. The timestep experiments
in [Macklin et al.](https://matthias-research.github.io/pages/publications/smallsteps.pdf)
motivate multiple steps between displayed samples. Our [implementation](../../src/band/gear/cable.ts)
uses a damped Verlet predictor with ordinary position-based constraints. It
does not implement the XPBD compliance model in the latter paper.

Each lead settles for 180 steps. A 48-link chain follows both sockets with
gravity at 9.81 m/s², a soft limit on acute folds, 14 alternating distance
sweeps per 120 Hz substep, floor support, friction and a cabinet-front guard.
The integrated stage also supplies the [drum platform](../../src/band/venue/shapes.ts)
bounds. With a player transform, the initial path turns around the heels or
passes in front of the feet where the rear aisle is narrow. Two static
capsules protect the planted stance. Their radius includes room for
the lateral ankle variation in [the player rig](../../src/band/human.ts).

Only 30 Hz positions are retained. Queries interpolate those positions,
re-pin the live jack at the exact requested time, then round the visible
path with midpoint samples above the floor. Seeking has no solver history.
The approximation covers this player's planted feet. Shoes are proxies,
the amp guard approximates inward yaw with a shallow wedge, and there is no mesh-level, self-collision or
cable-to-cable solve. The numerical constants are visual tuning values.

Run `npm test -- tests/band-gear.test.ts` to check taper and markers, displaced
strings, random-access poses, link strain, ground, plugs and a rotated stance.
In an additional 257.5-second synthetic check at the three stage placements,
the jack moved locally about (−.28, .69, .24) m with amplitudes (67, 35, 24) mm
at angular rates (2, 6, 5) rad/s. Amp pins used the actual plug exits at
the [stage placements](../../src/band/stage.ts) with 0.14 rad of inward
yaw. Across 7,725 stored samples per lead, the largest individual length
error was 1.29%, the largest total length
error was 0.18%, and the closest low particle was 108 mm from a shoe axis
to the nearest millimetre. The stored low particles stayed outside the platform.
These numbers characterize that synthetic input.
Actual performers, blended samples and garments still need visual inspection.
