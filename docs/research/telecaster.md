# Fender Japan TL62B-75TX

The [body](../../src/band/gear/telecaster.ts) and [metalwork](../../src/band/gear/tele-metal.ts)
are procedural meshes for a six-string player. The principal visual reference is
[Equipboard’s TL62B-75TX](https://equipboard.com/items/62-reissue-telecaster-tl62b-75tx).
That page identifies Candy Apple Red as the finish on the guitar associated with
Shutoku Mukai. The [archived 2004–05 example](https://topshelfinstruments.com.au/products/fender-japan-62-reissue-telecaster-tl62b-75tx-bound-candy-apple-red-2004-05)
also shows the double binding on the alder body. The [2002 example](https://www.coololdguitars.shop/products/2002-fender-japan-tl62b-75tx-62-reissue-telecaster-candy-apple-red)
also documents the bolt-on neck and raised-edge bridge with spiral saddles.

## Dimensions and appearance

- The [2004 Japan catalogue, page 6](https://guitar-catalog.com/guitar-and-amp/fenderjapan/2004/pdf/06.pdf)
  and [catalogue comparison](https://guitarbass.silverwolf.jp/catalog/fenderjapan/tl62b-75tx/)
  identify a 21-fret rosewood board, two Texas Special pickups, a three-way switch
  and three bridge sections. The model uses the [shared 648 mm scale](band-gear.md)
  and puts the 12th fret at 324 mm. The contact solver uses its existing
  planar fret crowns and tapered string spacing.
- [Fender's pickup set](https://jp.fender.com/en/products/custom-shop-texas-special-tele-pickup-set)
  informs the covered neck pickup and the six visible poles of the bridge unit.
  Each bridge pole lies under the corresponding string at the slanted coil.
  The [chrome control plate](https://intl.fender.com/products/telecaster-control-plates?variant=45940713488606)
  uses the nominal 6.27 by 1.26 inch footprint, rounded to 159.3 by 32 mm.
  The two knobs have faceted diamond knurling, dark set screws and raised rims.
- To translate the front view into model space, use the nut-to-saddle span as
  a 648 mm ruler and the bridge centre as the origin. The two waist points
  lie about 105 mm toward the nut. The ashtray measures 87.55 by 75.4 mm.
  The slanted bridge pickup and covered neck pickup are centred 43.8 and
  157.4 mm along the scale. The visual heel begins at 178.5 mm.
- The shell spans about 389.2 by 291.6 mm in this fit. The reference photo
  gives projected proportions, subject to camera angle and perspective.
  Actual bodies may be wider. The model assumes 44.45 mm thickness.
  The contours, colours, control placements and optical response are visual
  approximations without measurements of a particular serial number.
- The grey ivory guard uses eight cross-head screws, a dark centre ply
  and a semicircular recess that fits the rounded end of the control plate.
  The upper shoulder stays exposed above the shorter wing of the guard.
- The shell carries both binding strips and a seeded metallic finish.
  A narrow occlusion band follows the guard, bridge and controls on the face.
  The back has its own UV region, six ferrules and a four-screw neck plate.
  The hardware and the lacquer use the stage lights and environment.

## Motion interface

The paired barrels have helical ridges and separate helical intonation springs.
The strings leave the saddles at the shared bridge origin, then curve down
to the six through holes. The visual model holds the bridge line fixed across
all six strings. It omits intonation offsets and the hidden portion of each
string inside the wood. The moving segment comes from the [shared string mesh](../../src/band/gear/neck.ts).

The cable starts at the strain relief of a straight plug oriented along
the outward normal of the lower-bout flat. Both strap anchors lie at
the narrow points of the buttons. The switch and potentiometers are
visual details. Nothing in this model changes the sound or the score.
No source photo, CAD drawing or sampled sound is embedded.
