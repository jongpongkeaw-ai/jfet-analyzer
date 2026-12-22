# JFET Self-Bias with VDS Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a small CLI script that solves N-channel JFET self-bias with `VDD/RD/RS/IDSS/VP`, computes `IDQ/VGSQ/VDSQ`, and reports `WARNING` when saturation assumptions fail.

**Architecture:** Create one new stdlib-only Python file with pure functions for validation, root solving, VDS calculation, saturation check, and report formatting, plus an `argparse` CLI. Do not modify existing transfer or GUI files.

**Tech Stack:** Python 3, stdlib (`argparse`, `math`, `subprocess` for tests), `unittest`.

**Spec:** `docs/superpowers/specs/2026-12-18-jfet-self-bias-with-vds-design.md`

## Global Constraints

- Create only `jfet_self_bias_saturation.py` and `tests/test_jfet_self_bias_saturation.py`; do not modify `jfet_transfer.py` or `jfet_self_bias.py`.
- Units fixed and explicit: `VDD_V` (V), `RD_kohm` (kΩ), `RS_kohm` (kΩ), `IDSS_mA` (mA), `VP_V` (V, negative), `VGSQ_V` (V), `IDQ_mA` (mA), `VDSQ_V` (V).
- Use `mA * kΩ = V` directly; no unit conversion.
- Gate grounded, `IG ≈ 0`, self-bias equation `VGS = -ID*RS`.
- Shockley: `ID = IDSS*(1 - VGS/VP)^2`, valid root only in `VP <= VGS <= 0` and `0 <= ID <= IDSS`.
- Saturation check: `VDSQ >= VGSQ - VP`; if false (or `VDSQ <= 0`), status must be `WARNING`, values still shown, never `SUCCESS`.
- No web app, no GUI change, no plot, no SPICE/ngspice, no extra dependencies.

## Review Focus

- `VP >= 0` must be rejected with a clear negative-VP message → Task 1 `test_rejects_non_negative_vp`.
- Non-positive/non-numeric `VDD/RD/RS/IDSS` must be rejected → Task 1 `test_rejects_non_positive_parameters`.
- Quadratic with two roots must select only the physically valid root (`-2 V`, not `-8 V` for `IDSS=8, VP=-4, RS=1`) → Task 1 `test_selects_physically_valid_root`.
- Saturation failure (`VDD=3`) must print values with `WARNING`, not `SUCCESS` → Task 3 `test_cli_warning_when_saturation_fails`.
- No valid root at solver level must raise a clear out-of-model error, not return a fake Q point → Task 1 `test_no_valid_root_raises`.

---

## File Structure

- Create `jfet_self_bias_saturation.py`: pure logic + CLI, one responsibility.
- Create `tests/test_jfet_self_bias_saturation.py`: unit + CLI subprocess tests.

### Task 1: Validation and root solver

**Files:**
- Create: `jfet_self_bias_saturation.py`
- Test: `tests/test_jfet_self_bias_saturation.py`

**Interfaces:**
- Produces:
  - `class ValidationError(ValueError)`
  - `validate_bias_inputs(vdd_V, rd_kohm, rs_kohm, idss_mA, vp_V) -> tuple[float, float, float, float, float]`
  - `solve_bias_root(idss_mA, vp_V, rs_kohm) -> dict` with keys `vgsq` (V), `idq` (mA), `roots` (list of dicts with `vgs`, `id`, `valid`).

- [ ] **Step 1: Write the failing tests**

```python
import os, sys, unittest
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `py -3 -m unittest tests.test_jfet_self_bias_saturation -v`
Expected: FAIL with module/import error (`jfet_self_bias_saturation` not found).

- [ ] **Step 3: Implement validation and solver in `jfet_self_bias_saturation.py`**

Signatures exactly as in Interfaces. Use finite-number checks; reject `vdd<=0`, `rd<=0`, `rs<=0`, `idss<=0`, `vp>=0`. For the solver use quadratic coefficients `a = idss/vp**2`, `b = 1/rs - 2*idss/vp`, `c = idss`; compute both roots; mark valid when `vp-1e-9 <= vgs <= 1e-9` and `-1e-9 <= id <= idss+1e-9`; return the unique valid root or raise `ValidationError` with the spec message.

- [ ] **Step 4: Run test to verify it passes**

Run: `py -3 -m unittest tests.test_jfet_self_bias_saturation -v`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add jfet_self_bias_saturation.py tests/test_jfet_self_bias_saturation.py
git commit -m "add JFET self-bias validation and root solver"
```

### Task 2: VDS calculation, saturation check, report format

**Files:**
- Modify: `jfet_self_bias_saturation.py`
- Modify: `tests/test_jfet_self_bias_saturation.py`

**Interfaces:**
- Consumes: `solve_bias_root` result from Task 1.
- Produces:
  - `compute_vdsq(vdd_V, idq_mA, rd_kohm, rs_kohm) -> float`
  - `check_saturation(vdsq_V, vgsq_V, vp_V) -> tuple[bool, float, str]`
  - `format_report(vdd_V, rd_kohm, rs_kohm, idss_mA, vp_V, vgsq_V, idq_mA, vdsq_V, threshold_V, ok, detail) -> str`

- [ ] **Step 1: Write the failing tests**

```python
from jfet_self_bias_saturation import compute_vdsq, check_saturation, format_report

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `py -3 -m unittest tests.test_jfet_self_bias_saturation -v`
Expected: FAIL (`compute_vdsq` missing).

- [ ] **Step 3: Implement VDS/report functions**

`compute_vdsq`: return `vdd_V - idq_mA * (rd_kohm + rs_kohm)`; `check_saturation`: threshold is `vgsq_V - vp_V`, ok when `vdsq_V >= threshold_V` and `vdsq_V > 0`, with a detail string naming the failed condition; `format_report`: include input units and all result units, status `SUCCESS` only when ok else `WARNING`, and include the detail/warning text.

- [ ] **Step 4: Run test to verify it passes**

Run: `py -3 -m unittest tests.test_jfet_self_bias_saturation -v`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add jfet_self_bias_saturation.py tests/test_jfet_self_bias_saturation.py
git commit -m "add VDS calculation and saturation warning report"
```

### Task 3: CLI and end-to-end verification

**Files:**
- Modify: `jfet_self_bias_saturation.py`
- Modify: `tests/test_jfet_self_bias_saturation.py`

**Interfaces:**
- Consumes: all functions from Tasks 1–2.
- Produces: `parse_args() -> argparse.Namespace`, `main() -> int`; CLI flags `--vdd`, `--rd`, `--rs`, `--idss`, `--vp`.

- [ ] **Step 1: Write the failing CLI tests**

```python
import subprocess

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `py -3 -m unittest tests.test_jfet_self_bias_saturation -v`
Expected: FAIL (`main`/CLI missing).

- [ ] **Step 3: Implement CLI**

Add `argparse` with required float flags and a `main()` that: validates → solves → computes VDSQ → checks saturation → prints `format_report(...)`; catch `ValidationError`, print `ERROR: ...` to stderr, return `1`; otherwise return `0`. Guard with `if __name__ == "__main__": raise SystemExit(main())`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `py -3 -m unittest tests.test_jfet_self_bias_saturation -v`
Expected: PASS (12 tests).

- [ ] **Step 5: Run full suite**

Run: `py -3 -m unittest discover -s tests -v`
Expected: PASS.

- [ ] **Step 6: Run exact manual command and capture output**

Run: `py -3 jfet_self_bias_saturation.py --vdd 12 --rd 1 --rs 1 --idss 8 --vp -4`
Expected: status `SUCCESS`, `IDQ = 2.000 mA`, `VGSQ = -2.000 V`, `VDSQ = 8.000 V`.

Run warning command: `py -3 jfet_self_bias_saturation.py --vdd 3 --rd 1 --rs 1 --idss 8 --vp -4`
Expected: status `WARNING`, values shown, no `SUCCESS`.

- [ ] **Step 7: Commit**

```bash
git add jfet_self_bias_saturation.py tests/test_jfet_self_bias_saturation.py
git commit -m "add CLI for JFET self-bias with VDS warning"
```

---

## Self-Review Notes

- Spec coverage: inputs/units/root/VDS/saturation/warning/CLI all mapped to tasks; no GUI/web/plot/extra deps.
- Step scan: each step is one action with checkable result; no placeholders.
- Type consistency: `validate_bias_inputs` tuple order matches CLI flags; `solve_bias_root` dict keys feed `compute_vdsq` and `format_report`; `check_saturation` return order `(ok, threshold, detail)` used consistently.
- Review Focus: all five failure modes pinned by named tests above.
- Proportion: plan is task-level, no full program transcript.
