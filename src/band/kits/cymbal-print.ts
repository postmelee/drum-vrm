import { screenPrint } from './glyphs';
import type { KitId } from './index';

// Independently drawn screen-print studies in a 768-unit square. Generate a
// coverage mask once, without requiring DOM fonts for offline kit export.
export function cymbalPrint(id: KitId, size: number) {
  const { ink, path, arc, label } = screenPrint(size);
  if (id === 'yamaha') {
    label('PAISTE', 593, 213, 38, 7);
    for (const x of [310, 411])
      path(8, x, 117, x + 2, 109, x + 10, 104, x + 21, 104, x + 27, 109, x + 27, 118, x, 153, x + 28, 153);
    for (const x of [345, 378])
      path(
        8,
        x,
        116,
        x + 3,
        107,
        x + 8,
        104,
        x + 19,
        104,
        x + 25,
        108,
        x + 26,
        118,
        x + 26,
        142,
        x + 21,
        152,
        x + 6,
        152,
        x,
        144,
        x,
        116,
      );
    path(2, 290, 165, 476, 165);
    path(2, 290, 92, 476, 92);
  } else if (id === 'tama' || id === 'pearl') {
    if (id === 'tama') label('CLASSICS', 111, 173, 22, 3.4);
    else label('BYZANCE', 184, 180, 21, 3.5);
    if (id === 'tama') label('CUSTOM', 143, 117, 17, 2.1);
    const y = id === 'tama' ? 589 : 535;
    for (const x of [352, 416]) arc(x, y, 29, 13, 0, Math.PI * 2);
    path(12, 371, y - 30, 371, y + 17);
    path(12, 397, y - 30, 397, y + 17);
    label('MEINL', y + 45, 129, 24, 5);
  } else if (id === 'dw') {
    for (const x of [292, 357]) {
      for (const h of [x, x + 40]) path(15, h + 13, 97, h, 159);
      path(12, x + 8, 127, x + 45, 127);
    }
    path(14, 436, 97, 469, 159);
    path(15, 484, 97, 417, 159);
    label('SABIAN', 583, 184, 30, 5.5);
    for (let r = 67; r <= 99; r += 8) arc(384, 560, r, 4, 1.03, 2.11);
  } else {
    if (id === 'gretsch') {
      path(26, 338, 76, 338, 202);
      path(10, 319, 66, 358, 66);
      path(10, 319, 211, 358, 211);
      path(15, 342, 144, 435, 69);
      path(10, 409, 66, 452, 66);
      path(26, 377, 126, 435, 201);
      path(10, 412, 211, 458, 211);
    } else {
      path(9, 330, 207, 403, 72);
      path(17, 402, 76, 409, 192);
      path(8, 299, 177, 316, 166, 369, 155, 428, 149, 442, 140);
      path(5, 335, 202, 321, 217, 325, 218, 341, 207);
    }
    // Brush strokes across the near bow.
    path(9, 247, 599, 268, 588, 329, 582, 264, 642, 315, 633, 380, 658, 432, 662, 456, 656);
    path(5, 260, 608, 306, 606);
    path(
      7,
      329,
      607,
      324,
      628,
      337,
      623,
      365,
      571,
      356,
      578,
      342,
      623,
      356,
      622,
      376,
      606,
      366,
      604,
      359,
      617,
      367,
      623,
      397,
      569,
      380,
      622,
      393,
      616,
    );
    path(
      7,
      406,
      606,
      381,
      651,
      372,
      645,
      403,
      617,
      420,
      609,
      414,
      627,
      431,
      616,
      449,
      608,
      436,
      608,
      430,
      626,
      451,
      608,
      445,
      625,
      469,
      609,
      461,
      628,
      487,
      610,
      479,
      628,
      506,
      617,
    );
    for (const x of [331, 410, 424]) path(8, x, 596, x + 1, 595);
  }
  return ink;
}
