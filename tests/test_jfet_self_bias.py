import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from jfet_self_bias import ValidationError, parse_inputs, solve_self_bias


class TestParseInputs(unittest.TestCase):
    def test_accepts_valid_inputs(self):
        self.assertEqual(parse_inputs("8", "-4", "1"), (8.0, -4.0, 1.0))

    def test_rejects_empty_and_non_numeric(self):
        with self.assertRaises(ValidationError) as ctx:
            parse_inputs("", "-4", "1")
        self.assertIn("IDSS", str(ctx.exception))
        with self.assertRaises(ValidationError):
            parse_inputs("8", "abc", "1")

    def test_rejects_idss_non_positive(self):
        with self.assertRaises(ValidationError) as ctx:
            parse_inputs("0", "-4", "1")
        self.assertIn("IDSS", str(ctx.exception))

    def test_rejects_vp_non_negative(self):
        for vp in ("0", "4"):
            with self.assertRaises(ValidationError) as ctx:
                parse_inputs("8", vp, "1")
            msg = str(ctx.exception)
            self.assertIn("VP", msg)
            self.assertIn("ลบ", msg)  # must state VP must be negative

    def test_rejects_rs_negative_and_zero(self):
        with self.assertRaises(ValidationError):
            parse_inputs("8", "-4", "-1")
        with self.assertRaises(ValidationError) as ctx:
            parse_inputs("8", "-4", "0")
        self.assertIn("self-bias", str(ctx.exception))


class TestSolveSelfBias(unittest.TestCase):
    def test_known_example_idss8_vpneg4_rs1(self):
        # IDSS=8mA, VP=-4V, RS=1kΩ => VGS = -ID
        # Shockley: ID = 8*(1 - VGS/(-4))^2 = 8*(1 + VGS/4)^2
        # Substitute ID=-VGS: 8*(1 + VGS/2 + VGS^2/16) = -VGS
        # => 0.5*VGS^2 + 5*VGS + 8 = 0 => VGS^2 + 10*VGS + 16 = 0
        # roots: VGS = -2 (valid), VGS = -8 (invalid, < VP)
        r = solve_self_bias(8.0, -4.0, 1.0)
        self.assertAlmostEqual(r["vgsq"], -2.0, places=6)
        self.assertAlmostEqual(r["idq"], 2.0, places=6)
        self.assertTrue(-4.0 <= r["vgsq"] <= 0.0)
        self.assertTrue(0.0 <= r["idq"] <= 8.0)

    def test_selects_only_in_range_root(self):
        r = solve_self_bias(8.0, -4.0, 1.0)
        valid = [x for x in r["roots"] if x["valid"]]
        self.assertEqual(len(valid), 1)
        self.assertEqual(len(r["roots"]), 2)
        invalid = [x for x in r["roots"] if not x["valid"]]
        self.assertAlmostEqual(invalid[0]["vgs"], -8.0, places=6)

    def test_no_valid_root_raises_out_of_model(self):
        # Contrived defensive case: negative RS produces two real roots but both
        # outside VP<=VGS<=0, so no valid operating point can be selected.
        with self.assertRaises(ValidationError) as ctx:
            solve_self_bias(1.0, -4.0, -0.1)
        self.assertIn("นอกช่วงที่โมเดล Shockley ใช้ได้", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()

from jfet_self_bias import transfer_curve, bias_line


class TestPlotData(unittest.TestCase):
    def test_transfer_curve_endpoints(self):
        vgs, idm = transfer_curve(8.0, -4.0, n=5)
        self.assertEqual(len(vgs), 5)
        self.assertAlmostEqual(vgs[0], -4.0)
        self.assertAlmostEqual(vgs[-1], 0.0)
        self.assertAlmostEqual(idm[0], 0.0, places=6)   # at VP, ID=0
        self.assertAlmostEqual(idm[-1], 8.0, places=6)  # at VGS=0, ID=IDSS

    def test_bias_line(self):
        vgs, idm = bias_line(1.0, -4.0, 0.0)
        # ID = -VGS/RS
        self.assertAlmostEqual(idm[0], 4.0)  # VGS=-4 => ID=4 mA
        self.assertAlmostEqual(idm[-1], 0.0) # VGS=0  => ID=0

class TestModuleStructure(unittest.TestCase):
    def test_exports(self):
        import jfet_self_bias as m
        for name in ["ValidationError", "parse_inputs", "solve_self_bias", "transfer_curve", "bias_line", "App", "main"]:
            self.assertTrue(hasattr(m, name))
