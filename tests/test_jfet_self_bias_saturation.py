import os
import subprocess
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from jfet_self_bias_saturation import (
    ValidationError,
    validate_bias_inputs,
    solve_bias_root,
    compute_vdsq,
    check_saturation,
    format_report,
)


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

    def test_rejects_non_finite_non_numeric_and_bool_values(self):
        bad = ["abc", "", float("nan"), float("inf"), float("-inf"), True]
        for value in bad:
            with self.subTest(value=value), self.assertRaises(ValidationError):
                validate_bias_inputs(value, 1, 1, 8, -4)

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


class TestVdsAndReport(unittest.TestCase):
    def test_compute_vdsq(self):
        self.assertAlmostEqual(compute_vdsq(12.0, 2.0, 1.0, 1.0), 8.0)

    def test_saturation_pass_and_fail(self):
        ok, threshold, detail = check_saturation(8.0, -2.0, -4.0)
        self.assertTrue(ok)
        self.assertAlmostEqual(threshold, 2.0)
        ok2, threshold2, detail2 = check_saturation(-1.0, -2.0, -4.0)
        self.assertFalse(ok2)
        self.assertAlmostEqual(threshold2, 2.0)
        self.assertIn("VDSQ", detail2)

    def test_format_report_success_has_units(self):
        report = format_report(12, 1, 1, 8, -4, -2, 2, 8, 2, True, "VDSQ >= VGSQ - VP")
        self.assertIn("Status: SUCCESS", report)
        self.assertIn("IDQ = 2.000 mA", report)
        self.assertIn("VGSQ = -2.000 V", report)
        self.assertIn("VDSQ = 8.000 V", report)

    def test_format_report_warning_not_success(self):
        report = format_report(3, 1, 1, 8, -4, -2, 2, -1, 2, False, "VDSQ < VGSQ - VP")
        self.assertIn("Status: WARNING", report)
        self.assertNotIn("Status: SUCCESS", report)
        self.assertIn("saturation", report.lower())


class TestCli(unittest.TestCase):
    def _run(self, vdd, rd, rs, idss, vp):
        root = os.path.dirname(os.path.dirname(__file__))
        return subprocess.run(
            [sys.executable, "jfet_self_bias_saturation.py",
             "--vdd", str(vdd), "--rd", str(rd), "--rs", str(rs),
             "--idss", str(idss), "--vp", str(vp)],
            cwd=root, capture_output=True, text=True
        )

    def test_cli_success_case(self):
        p = self._run(12, 1, 1, 8, -4)
        self.assertEqual(p.returncode, 0)
        self.assertIn("Status: SUCCESS", p.stdout)
        self.assertIn("IDQ = 2.000 mA", p.stdout)
        self.assertIn("VDSQ = 8.000 V", p.stdout)

    def test_cli_warning_when_saturation_fails(self):
        p = self._run(3, 1, 1, 8, -4)
        self.assertEqual(p.returncode, 0)
        self.assertIn("Status: WARNING", p.stdout)
        self.assertIn("VDSQ = -1.000 V", p.stdout)
        self.assertNotIn("Status: SUCCESS", p.stdout)

    def test_cli_rejects_positive_vp(self):
        p = self._run(12, 1, 1, 8, 4)
        self.assertEqual(p.returncode, 1)
        self.assertIn("VP", p.stderr)


if __name__ == "__main__":
    unittest.main()
