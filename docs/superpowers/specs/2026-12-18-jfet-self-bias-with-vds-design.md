# JFET Self-Bias with VDS Check — Short Design (for approval)

## Intent / Why
Extend the new JFET project from transfer-only into DC self-bias analysis for an N-channel JFET with gate grounded (`IG ≈ 0`). The student needs `IDQ, VGSQ, VDSQ` and a clear warning when the saturation-model assumption is invalid, so a mathematically valid root is never reported as false success.

## Goals
- Input: `VDD` (V), `RD` (kΩ), `RS` (kΩ), `IDSS` (mA), `VP` (V, negative)
- Use `VGS = -ID*RS` and Shockley `ID = IDSS*(1 - VGS/VP)^2`
- Solve the quadratic and select the unique physically valid root in `VP <= VGS <= 0` (and `0 <= ID <= IDSS`)
- Compute `IDQ` (mA), `VGSQ` (V), `VDSQ = VDD - IDQ*(RD+RS)` (V)
- Check saturation: `VDSQ >= VGSQ - VP`
- On saturation failure: print all computed values with status `WARNING` and state the reason; do not print `SUCCESS`
- Show an exact CLI run command and actual output

## Non-goals / Anti-goals
- No web app, no GUI change, no plot, no SPICE/ngspice
- Do not modify `jfet_transfer.py` or the existing `jfet_self_bias.py` GUI
- Do not add dependencies; stdlib only (`argparse`, `math`)
- Do not present a saturation-invalid point as a valid operating point

## Constraints / Model Validity
- Units are explicit in names and output: `VDD_V`, `RD_kohm`, `RS_kohm`, `IDSS_mA`, `VP_V`, `VGSQ_V`, `IDQ_mA`, `VDSQ_V`. Since `mA * kΩ = V`, no unit conversion is needed.
- Validation: finite numeric values; `VDD > 0`, `RD > 0`, `RS > 0`, `IDSS > 0`, `VP < 0`.
- Quadratic in `VGS`: `a = IDSS/VP^2`, `b = 1/RS - 2*IDSS/VP`, `c = IDSS`.
- Saturation threshold is `VGSQ - VP` (V); for a valid `VGS` in `[VP, 0]`, this is non-negative.
- If `VDSQ < VGSQ - VP` (or `VDSQ <= 0`), status is `WARNING` and the output says the saturation assumption is invalid; values are still shown for diagnosis.

## Approaches (considered)
1. **New CLI script `jfet_self_bias_saturation.py` with pure functions (chosen)** — matches the request for an exact run command, keeps the existing GUI/transfer code untouched, easy to test with `unittest`.
2. Extend the existing Tkinter GUI — more UI work and no clean CLI output.
3. Merge into `jfet_transfer.py` — couples transfer and bias models unnecessarily.

## Design (approved pending)
- Create `jfet_self_bias_saturation.py`:
  - `validate_bias_inputs(vdd_V, rd_kohm, rs_kohm, idss_mA, vp_V) -> tuple[...]`
  - `solve_bias_root(idss_mA, vp_V, rs_kohm) -> dict` with `vgsq`, `idq`, `roots`
  - `compute_vdsq(vdd_V, idq_mA, rd_kohm, rs_kohm) -> float`
  - `check_saturation(vdsq_V, vgsq_V, vp_V) -> tuple[bool, float, str]`
  - `format_report(...) -> str`
  - `main()` with `argparse`
- Create `tests/test_jfet_self_bias_saturation.py` covering valid root selection, VDSQ calculation, saturation pass, saturation warning, and invalid inputs.
- Example command:
  `py -3 jfet_self_bias_saturation.py --vdd 12 --rd 1 --rs 1 --idss 8 --vp -4`
- Example expectation for that command: `IDQ = 2 mA`, `VGSQ = -2 V`, `VDSQ = 12 - 2*(1+1) = 8 V`, threshold `VGSQ - VP = 2 V`, status `SUCCESS`.
- A low-`VDD` case such as `--vdd 3 --rd 1 --rs 1 --idss 8 --vp -4` gives `VDSQ = -1 V` and must show `WARNING`, not `SUCCESS`.

## What's left to the builder
- Implement test-first, watch failures, then make them pass
- Run full suite and the exact CLI command; report actual output
- Do not add plotting, GUI, web, or extra dependencies
