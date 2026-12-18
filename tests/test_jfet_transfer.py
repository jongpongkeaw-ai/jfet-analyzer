import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from pathlib import Path
from tempfile import TemporaryDirectory

from jfet_transfer import ValidationError, generate_transfer_data, plot_transfer_curve, shockley_id


class TestShockleyId(unittest.TestCase):
    def test_valid_vgs_returns_shockley_current(self):
        # IDSS=8 mA, VP=-4 V, VGS=-2 V -> 8*(1 - (-2/-4))^2 = 2 mA
        self.assertAlmostEqual(shockley_id(-2.0, 8.0, -4.0), 2.0, places=9)

    def test_vgs_at_or_below_vp_is_cutoff(self):
        self.assertEqual(shockley_id(-4.0, 8.0, -4.0), 0.0)
        self.assertEqual(shockley_id(-5.0, 8.0, -4.0), 0.0)

    def test_rejects_vgs_above_zero(self):
        with self.assertRaises(ValidationError):
            shockley_id(0.1, 8.0, -4.0)

    def test_rejects_invalid_idss_and_vp(self):
        with self.assertRaises(ValidationError):
            shockley_id(-2.0, 0.0, -4.0)
        with self.assertRaises(ValidationError):
            shockley_id(-2.0, 8.0, 0.0)


class TestGenerateTransferData(unittest.TestCase):
    def test_endpoints_use_explicit_units_and_valid_range(self):
        vgs_V, id_mA = generate_transfer_data(8.0, -4.0, steps=5)
        self.assertEqual(len(vgs_V), 5)
        self.assertEqual(len(id_mA), 5)
        self.assertAlmostEqual(vgs_V[0], -4.0)  # VP_V
        self.assertAlmostEqual(vgs_V[-1], 0.0)  # 0 V
        self.assertAlmostEqual(id_mA[0], 0.0)  # cutoff at VP_V
        self.assertAlmostEqual(id_mA[-1], 8.0)  # IDSS_mA at VGS_V = 0 V
        self.assertTrue(all(-4.0 <= v <= 0.0 for v in vgs_V))

    def test_changing_idss_changes_generated_data(self):
        _, id_8 = generate_transfer_data(8.0, -4.0, steps=5)
        _, id_10 = generate_transfer_data(10.0, -4.0, steps=5)
        self.assertAlmostEqual(id_8[-1], 8.0)
        self.assertAlmostEqual(id_10[-1], 10.0)


class TestPlotTransferCurve(unittest.TestCase):
    def test_saves_png_file(self):
        vgs_V, id_mA = generate_transfer_data(8.0, -4.0, steps=5)
        with TemporaryDirectory() as tmp:
            out = Path(tmp) / "transfer_curve.png"
            result = plot_transfer_curve(vgs_V, id_mA, 8.0, -4.0, out)
            self.assertEqual(result, out)
            self.assertTrue(out.exists())
            self.assertGreater(out.stat().st_size, 0)


if __name__ == "__main__":
    unittest.main()
