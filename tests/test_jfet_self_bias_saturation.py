import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from jfet_self_bias_saturation import ValidationError, validate_bias_inputs, solve_bias_root


class TestValidationAndRoot(unittest.TestCase):
    def test_accepts_valid_inputs(self):
        self.assertEqual(validate_bias_inputs(12, 1, 1, 8, -4), (12.0, 1.0, 1.0, 8.0, -4.0))

    def test_rejects_non_negative_vp(self):
        with self.assertRaises(ValidationError) as ctx:
            validate_bias_inputs(12, 1, 1, 8, 4)
        self.assertIn("VP", str(ctx.exception))
        self.assertIn("ลบ", str(ctx.exception))

    def test_rejects_non_positive_parameters(self):
        bad = [(0, 1, 1, 8, -4), (12, 0, 1, 8, -4), (12, 1, 0, 8, -4), (12, 1, 1, 0, -4)]
        for values in bad:
            with self.subTest(values=values), self.assertRaises(ValidationError):
                validate_bias_inputs(*values)

    def test_selects_physically_valid_root(self):
        r = solve_bias_root(8.0, -4.0, 1.0)
        self.assertAlmostEqual(r["vgsq"], -2.0, places=6)
        self.assertAlmostEqual(r["idq"], 2.0, places=6)
        self.assertEqual(len(r["roots"]), 2)
        self.assertEqual(sum(1 for x in r["roots"] if x["valid"]), 1)
        self.assertAlmostEqual([x for x in r["roots"] if not x["valid"]][0]["vgs"], -8.0, places=6)

    def test_no_valid_root_raises(self):
        with self.assertRaises(ValidationError) as ctx:
            solve_bias_root(1.0, -4.0, -0.1)
        self.assertIn("นอกช่วงที่โมเดล Shockley ใช้ได้", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
