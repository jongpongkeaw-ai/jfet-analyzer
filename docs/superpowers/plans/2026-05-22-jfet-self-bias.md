# JFET Self-Bias Analyzer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a single-file Tkinter GUI that computes the N-channel JFET DC self-bias operating point (`VGSQ, IDQ`) from `IDSS, VP, RS` and plots the transfer curve, bias line, and Q point.

**Architecture:** One Python file `jfet_self_bias.py` with three layers: pure validation/calculation functions (no GUI), small plotting-data helpers, and a Tkinter `App` class that wires inputs to calculation and embeds a matplotlib figure. Pure functions are tested with `unittest` so the math is verifiable without launching the GUI.

**Tech Stack:** Python 3, `tkinter` (stdlib), `matplotlib` (`FigureCanvasTkAgg`), `unittest` (stdlib). Environment note: on this machine `python` is currently a Windows Store stub (not installed) — install Python 3 with tkinter and `pip install matplotlib` before running/tests.

**Spec:** `docs/superpowers/specs/2026-05-22-jfet-self-bias-design.md` (approved by user)

## Global Constraints

- Scope: N-channel JFET self-bias only (RG to ground), Shockley model only. No `VDD/RD/VDS/VS/VD`, no saturation-by-VDS check, no P-channel, no other bias modes, no file export.
- Fixed units (no unit picker/parser): `IDSS` in mA, `VP` in V (must be negative), `RS` in kΩ. Results: `VGSQ` in V, `IDQ` in mA.
- Unit consistency: use mA, kΩ, V directly (`mA * kΩ = V`) — do not convert to amps/ohms inside the formula.
- Model-valid region: `VP <= VGS <= 0` and `0 <= ID <= IDSS`. Only a root inside this region is a valid Q point.
- Invalid input must produce a clear error naming the field/value/expected unit; no fake Q result.
- No-valid-root case: show error “นอกช่วงที่โมเดล Shockley ใช้ได้ (ไม่มีจุดตัดที่ถูกต้องในช่วง VP ≤ VGS ≤ 0)”, plot transfer + bias line, do NOT mark Q.
- GUI is a single window; plot is embedded (not a separate save). Keep it one runnable file: `python jfet_self_bias.py`.

## Review Focus

- `VP >= 0` (e.g. `4` or `0`): reject with message stating VP must be negative V for N-channel; do not silently negate.
- `RS == 0`: reject as “RS = 0 ไม่ใช่วงจร self-bias” (also avoids divide-by-zero in bias line).
- No valid root (roots exist mathematically but outside `VP <= VGS <= 0` / `0 <= ID <= IDSS`): report out-of-model-range error and do not mark Q.
- Non-numeric / empty field: reject naming the specific field and expected unit (not a traceback).
- Correct root selection when quadratic yields two roots: only the root inside model range is returned (the other is rejected).

---

## File Structure

- Create: `jfet_self_bias.py` — all runtime code.
  - `ValidationError(ValueError)`: user-facing input/model errors.
  - `parse_inputs(idss_text, vp_text, rs_text) -> (idss_mA, vp_V, rs_kohm)`: validates and converts.
  - `solve_self_bias(idss_mA, vp_V, rs_kohm) -> dict`: returns `vgsq`, `idq`, and roots info; raises `ValidationError` when no valid root.
  - `transfer_curve(idss_mA, vp_V, n=200) -> (vgs_list, id_list)`: Shockley curve data for `VP..0`.
  - `bias_line(rs_kohm, vgs_min, vgs_max) -> (vgs_list, id_list)`: `ID = -VGS/RS`.
  - `App(tk.Tk)`: GUI wiring + embedded matplotlib plot.
  - `main()`: launches app.
- Create: `tests/test_jfet_self_bias.py` — `unittest` tests for parse/solve/edge cases (imports the pure functions).

Mapping: Task 1 = validation. Task 2 = solver/math + model-range selection. Task 3 = plot-data helpers. Task 4 = GUI + manual smoke run. Task 5 = docs/README note + final verification.

### Task 1: Input validation

**Files:**
- Create: `jfet_self_bias.py`
- Create: `tests/test_jfet_self_bias.py`

**Interfaces:**
- Produces: `class ValidationError(ValueError)` and `parse_inputs(idss_text, vp_text, rs_text) -> tuple[float, float, float]` returning `(idss_mA, vp_V, rs_kohm)`.

- [ ] **Step 1: Write the failing tests**

```python
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from jfet_self_bias import ValidationError, parse_inputs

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_jfet_self_bias -v`
Expected: FAIL with import/module error (`jfet_self_bias` / `parse_inputs` not defined).

- [ ] **Step 3: Implement validation in `jfet_self_bias.py`**

```python
class ValidationError(ValueError):
    pass

def parse_inputs(idss_text, vp_text, rs_text):
    def _num(name, text, unit):
        try:
            return float(str(text).strip())
        except (TypeError, ValueError):
            raise ValidationError(f"{name} ต้องเป็นตัวเลข ({unit})")
    idss = _num("IDSS", idss_text, "mA")
    vp = _num("VP", vp_text, "V")
    rs = _num("RS", rs_text, "kΩ")
    if idss <= 0:
        raise ValidationError("IDSS ต้องมากกว่า 0 mA")
    if vp >= 0:
        raise ValidationError("VP ต้องเป็นค่าลบ (V) สำหรับ N-channel JFET")
    if rs < 0:
        raise ValidationError("RS ต้องไม่น้อยกว่า 0 kΩ")
    if rs == 0:
        raise ValidationError("RS = 0 ไม่ใช่วงจร self-bias")
    return idss, vp, rs
```

(Keep messages clear; exact Thai wording may match the spirit above.)

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m unittest tests.test_jfet_self_bias -v`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add jfet_self_bias.py tests/test_jfet_self_bias.py
git commit -m "add input validation for JFET self-bias inputs"
```

(Note: repo currently has no git commits and git may not be installed; if `git` unavailable, skip commit steps but keep files.)

### Task 2: Self-bias solver (Shockley + root selection)

**Files:**
- Modify: `jfet_self_bias.py`
- Modify: `tests/test_jfet_self_bias.py`

**Interfaces:**
- Consumes: validated `(idss_mA, vp_V, rs_kohm)` (floats, `vp_V < 0`, `rs_kohm > 0`).
- Produces: `solve_self_bias(idss_mA, vp_V, rs_kohm) -> dict` with keys `vgsq` (V, float), `idq` (mA, float), `roots` (list of candidate dicts). Raises `ValidationError` with the out-of-model-range message when no valid root.

- [ ] **Step 1: Write the failing tests**

```python
from jfet_self_bias import solve_self_bias

class TestSolveSelfBias(unittest.TestCase):
    def test_known_example_idss8_vpneg4_rs1(self):
        # IDSS=8mA, VP=-4V, RS=1kΩ => VGS = -ID
        # 8*(1 + VGS/4)^2 = -VGS  => VGS^2 + 16VGS + 16 = 0
        # roots: -1.0718 (valid), -14.9282 (invalid)
        r = solve_self_bias(8.0, -4.0, 1.0)
        self.assertAlmostEqual(r["vgsq"], -1.0718, places=3)
        self.assertAlmostEqual(r["idq"], 1.0718, places=3)
        self.assertTrue(-4.0 <= r["vgsq"] <= 0.0)
        self.assertTrue(0.0 <= r["idq"] <= 8.0)

    def test_selects_only_in_range_root(self):
        r = solve_self_bias(8.0, -4.0, 1.0)
        # exactly one valid root returned as Q
        valid = [x for x in r["roots"] if x["valid"]]
        self.assertEqual(len(valid), 1)
        self.assertEqual(len(r["roots"]), 2)

    def test_no_valid_root_raises_out_of_model(self):
        # choose values that push operating point outside VP..0
        # example: very large RS forces VGS extremely negative for given IDSS/VP
        with self.assertRaises(ValidationError) as ctx:
            solve_self_bias(8.0, -4.0, 100.0)
        self.assertIn("นอกช่วงที่โมเดล Shockley ใช้ได้", str(ctx.exception))
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_jfet_self_bias -v`
Expected: FAIL (`solve_self_bias` not defined).

- [ ] **Step 3: Implement solver**

Implement `solve_self_bias(idss_mA, vp_V, rs_kohm)`:
- Compute coefficients by substituting `VGS = -ID*RS` (with ID in mA, RS in kΩ, VGS in V) into `ID = IDSS*(1 - VGS/VP)^2`.
- Equivalent quadratic in `VGS`: `a*VGS^2 + b*VGS + c = 0` where `a = IDSS/(VP**2)`, `b = (2*IDSS/VP + 1/RS)`, `c = IDSS` (derive carefully; confirm against the known example in tests).
- Use quadratic formula; for each root compute `id = -vgs/RS` (or via Shockley) and mark valid when `vp_V <= vgs <= 0` and `0 <= id <= idss_mA` (allow tiny float epsilon like 1e-9).
- If exactly one valid root: return it as `vgsq/idq`. If none: raise `ValidationError` with the spec message. (If more than one valid — unlikely for this physical setup — raise a clear error rather than guessing.)

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m unittest tests.test_jfet_self_bias -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add jfet_self_bias.py tests/test_jfet_self_bias.py
git commit -m "add self-bias solver with model-range root selection"
```

### Task 3: Plot-data helpers

**Files:**
- Modify: `jfet_self_bias.py`
- Modify: `tests/test_jfet_self_bias.py`

**Interfaces:**
- Consumes: validated numbers / solver result.
- Produces: `transfer_curve(idss_mA, vp_V, n=200) -> (vgs_list, id_list)` and `bias_line(rs_kohm, vgs_min, vgs_max, n=2) -> (vgs_list, id_list)` returning plain Python lists (matplotlib-friendly, no numpy required).

- [ ] **Step 1: Write the failing tests**

```python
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_jfet_self_bias -v`
Expected: FAIL (functions missing).

- [ ] **Step 3: Implement helpers**

- `transfer_curve`: linspace-like loop over `n` points from `vp_V` to `0.0`; `id = idss_mA * (1 - v/vp_V)**2`; clamp tiny negative float noise to 0.
- `bias_line`: two (or n) points from `vgs_min` to `vgs_max`; `id = -v/rs_kohm`.

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m unittest tests.test_jfet_self_bias -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add jfet_self_bias.py tests/test_jfet_self_bias.py
git commit -m "add transfer curve and bias line data helpers"
```

### Task 4: Tkinter GUI with embedded matplotlib

**Files:**
- Modify: `jfet_self_bias.py`

**Interfaces:**
- Consumes: `parse_inputs`, `solve_self_bias`, `transfer_curve`, `bias_line`, `ValidationError`.
- Produces: `class App` and `main()`; running `python jfet_self_bias.py` opens the window.

- [ ] **Step 1: Write the failing test (smoke-import / structure)**

Add to `tests/test_jfet_self_bias.py`:

```python
class TestModuleStructure(unittest.TestCase):
    def test_exports(self):
        import jfet_self_bias as m
        for name in ["ValidationError", "parse_inputs", "solve_self_bias", "transfer_curve", "bias_line", "App", "main"]:
            self.assertTrue(hasattr(m, name))
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m unittest tests.test_jfet_self_bias -v`
Expected: FAIL because `App`/`main` missing.

- [ ] **Step 3: Implement GUI**

Build `App` (subclass `tk.Tk` or wraps root):
- Title: `วงจร JFET ง่ายนิดเดียว`
- Input row labels+entries: `IDSS (mA)`, `VP (V, ค่าลบ)`, `RS (kΩ)`; button `คำนวณ`
- Result label (default neutral) showing `VGSQ = ... V, IDQ = ... mA` or error text (red on error)
- Note label: `ใช้สมการ Shockley ช่วง VP ≤ VGS ≤ 0; โปรแกรมนี้ไม่ตรวจ VDS saturation`
- Embedded matplotlib `Figure`/`Axes` via `FigureCanvasTkAgg` with labels `VGS (V)`, `ID (mA)`, grid, legend
- `on_calculate()` handler:
  - clear previous result/error color
  - try `parse_inputs` then `solve_self_bias`
  - on success: show formatted values (`.4g` or 4 decimals), redraw plot with transfer curve, bias line, Q marker (`plot` marker + `annotate` with VGSQ/IDQ), legend
  - on `ValidationError` from parse: show error, clear/keep axes tidy (no Q)
  - on `ValidationError` from solver (no valid root): show the out-of-model message, STILL plot transfer curve + bias line (so user sees no valid intersection), no Q marker
- `main()` creates `App` and runs `mainloop()`. Guard with `if __name__ == "__main__": main()`.

Implementation notes: import matplotlib lazily inside GUI path or at top; handle missing matplotlib with a friendly message. Keep plotting code small and deterministic.

- [ ] **Step 4: Run automated tests**

Run: `python -m unittest tests.test_jfet_self_bias -v`
Expected: PASS (all tests including structure test).

- [ ] **Step 5: Manual smoke run (requires real Python + tkinter + matplotlib installed)**

Run: `python jfet_self_bias.py`
Verify manually:
- Enter `IDSS=8, VP=-4, RS=1` → shows `VGSQ ≈ -1.0718 V, IDQ ≈ 1.0718 mA`; graph shows curve + line + Q.
- Enter `VP=4` → shows VP-negative error, no crash.
- Enter `RS=0` → shows self-bias error.
- Enter a no-valid-root case (e.g. `IDSS=8, VP=-4, RS=100`) → shows out-of-model message, graph shows lines but no Q.
- Empty/non-numeric field → clear field-specific error.

If Python/matplotlib not installed on this machine, record this as an environment blocker in the final handoff (do not claim GUI was run).

- [ ] **Step 6: Commit**

```bash
git add jfet_self_bias.py tests/test_jfet_self_bias.py
git commit -m "add Tkinter GUI with embedded JFET self-bias plot"
```

### Task 5: Usage note and final verification

**Files:**
- Create: `README.md` (only if missing; keep minimal)

**Interfaces:**
- Consumes: working `jfet_self_bias.py`.

- [ ] **Step 1: Write README content (minimal)**

Create `README.md` with: project name, 1-line purpose, requirements (`python`, `matplotlib`), run command (`python jfet_self_bias.py`), input units (`IDSS mA, VP V negative, RS kΩ`), model note (Shockley range, no VDS check), and test command (`python -m unittest -v`).

- [ ] **Step 2: Run full test suite**

Run: `python -m unittest discover -s tests -v`
Expected: PASS.

- [ ] **Step 3: Confirm spec coverage (self-check)**

Check against spec: fixed units shown in UI labels; VP-negative enforced; RS=0 rejected; quadratic root selection inside `VP<=VGS<=0`; no-valid-root shows message + plots lines without Q; graph has transfer+bias+Q+legend; no VDD/RD/VDS features added.

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "add README with run and model notes"
```

---

## Self-Review Notes (performed while writing plan)

- Spec coverage: input validation+units (Task 1), Shockley+self-bias+root selection+model range (Task 2), transfer/bias plot data (Task 3), GUI/graph/Q/no-Q-on-invalid (Task 4), usage note (Task 5). No VDD/RD/VDS added.
- Step scan: each step is one action; code steps give signatures and key formulas/values; no "TBD/handle edge cases" placeholders.
- Type consistency: `parse_inputs` returns `(idss_mA, vp_V, rs_kohm)` used consistently; `solve_self_bias` returns dict with `vgsq/idq/roots` used by GUI; plot helpers return `(vgs_list, id_list)`.
- Review Focus covered by tests: VP>=0, RS==0, no-valid-root, non-numeric/empty, correct root selection.
- Known environment blocker: Python not installed on this machine (Windows Store stub only). Plan uses `python -m unittest` commands; execution must install Python+matplotlib first.
- Proportion: plan is larger than spec but mostly small test/command blocks; implementation bodies limited to signatures and the one quadratic/value-sensitive logic note.
