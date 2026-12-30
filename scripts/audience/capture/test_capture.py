"""Synthetic landmark regression checks. No weights, video, or private rig inputs."""

import unittest
import numpy as np

from fusion import fuse
from support import influence, ranges, release_edges
from retarget import validate, retarget, corrections

CLIP = {"name": "Fixture", "move": "Windmill", "start": 0, "end": 0.75, "beats": 4}


def observations():
    # Head, ears, shoulders, elbows, wrists, hips, knees and ankles. Facing
    # the viewer. Preserve a small kneebend and some asymmetric arm movement.
    def frame(i):
        xyz = [[0, 0.65, 0.11], [0.071, 0.65, 0.033], [-0.071, 0.65, 0.033]]
        for x, y, z in [
            (0.19, 0.485, 0),
            (0.25, 0.2, 0.09),
            (0.22, 0.027, 0.28),
            (0.112, 0, 0),
            (0.14, -0.414, 0.11),
            (0.17, -0.83, 0.01),
        ]:
            xyz.extend([[x, y, z], [-x, y, z]])
        xyz[7][1] += 0.095 * np.sin(i * 0.24)
        pose = [[x, y, z, 0.5 + x * 0.36, 0.5 - y * 0.36, 0.99, 0.99] for x, y, z in xyz]
        return {"size": [500, 500], "sample": [pose, None], "t": i / 40}

    return [frame(i) for i in range(31)]


class CaptureTest(unittest.TestCase):
    def test_short_pivot_keeps_both_anchors(self):
        for gap in range(1, 10):
            foot = np.array([True] * 4 + [False] * gap + [True] * 5)
            weights = np.zeros((len(foot), 2))
            for index, (a, b) in enumerate(ranges(foot)):
                j, w = influence(foot, a, b)
                weights[j, index] = w
            np.testing.assert_array_equal(weights[:4], [[1, 0]] * 4)
            np.testing.assert_array_equal(weights[-5:], [[0, 1]] * 5)
            self.assertTrue(np.all(weights.sum(axis=1) <= 1.0000001))
            if gap <= 3:
                np.testing.assert_allclose(weights.sum(axis=1), 1.0)
            mask = release_edges(np.column_stack([foot, np.ones_like(foot)]))
            self.assertEqual((~mask[:, 0]).sum(), max(3, gap))
            self.assertTrue(mask[:, 1].all())

    def test_manifest(self):
        validate([CLIP])
        for invalid in [
            {"beats": 4.7},
            {"move": "other"},
            {"name": "../test"},
            {"facing": [[0.2, 0], [0.1, 4]]},
            {"hand": [2, 0.1, 0.4, 0.21, 0.2]},
            {"extension": [[1, 0.1, 0.84]]},
        ]:
            with self.assertRaises(ValueError):
                validate([{**CLIP, **invalid}])
        with self.assertRaises(ValueError):
            validate([CLIP, {**CLIP, "name": "fixture"}])

    def test_estimation(self):
        rows = observations()
        rows[10]["sample"] = [None, None]
        clip, stats, diagnostics = retarget(rows, CLIP)
        self.assertEqual(stats["usable_depth"], 30)
        self.assertEqual(np.asarray(clip["frames"]).shape, (24, 38))
        self.assertTrue(np.isfinite(clip["frames"]).all())
        self.assertEqual(np.asarray(diagnostics["points"]).shape, (24, 15, 3))
        self.assertLess(np.ptp(np.asarray(diagnostics["points"])[:, 8], axis=0).max(), 0.002)
        self.assertGreater(np.ptp(np.array(clip["frames"])[:, 12:18], axis=0).max(), 2)
        self.assertLess(np.ptp(np.array(clip["frames"])[:, 18:24], axis=0).max(), 1)

    def test_gap_preserves_measurements(self):
        data = fuse(observations(), CLIP)
        orig = data.world.copy()
        corrections(data, {"gaps": [{"joint": 14, "keys": [[0.3, 0.2, -0.2, 0], [0.4, 0.35, 0, 0.1]]}]})
        self.assertGreater(np.abs(orig - data.world).max(), 0.15)
        np.testing.assert_array_equal(orig[:, :14], data.world[:, :14])
        np.testing.assert_array_equal(orig[[0, -1]], data.world[[0, -1]])
        with self.assertRaises(ValueError):
            corrections(data, {"gaps": [{"joint": 9, "keys": [[0, 0, 0, 0], [0.2, 0, 0, 0]]}]})

    def test_missing_coverage(self):
        rows = observations()
        with self.assertRaisesRegex(ValueError, "continuous"):
            fuse(rows[:9] + rows[21:], CLIP)
        for row in rows[:24]:
            row["sample"] = [None, None]
        with self.assertRaisesRegex(ValueError, "coverage"):
            fuse(rows, CLIP)


if __name__ == "__main__":
    unittest.main()
