"""N-channel JFET self-bias DC analysis with saturation check (stdlib only).

Units are fixed and explicit: VDD_V (V), RD_kohm (kΩ), RS_kohm (kΩ),
IDSS_mA (mA), VP_V (V, negative), VGSQ_V (V), IDQ_mA (mA), VDSQ_V (V).
Since mA * kΩ = V, no unit conversion is needed.

Gate is grounded and IG ≈ 0, so VGS = -ID * RS.
"""

from __future__ import annotations

import argparse
import math
import sys

_OUT_OF_MODEL = "นอกช่วงที่โมเดล Shockley ใช้ได้ (ไม่มีจุดตัดที่ถูกต้องในช่วง VP ≤ VGS ≤ 0)"


class ValidationError(ValueError):
    """User-facing validation or model error."""


def _check_number(name: str, value: float, unit: str) -> float:
    """Return a finite float. Raises ValidationError for non-finite/non-numeric input."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValidationError(f"{name} ต้องเป็นตัวเลขที่จำกัด ({unit})")
    return float(value)


def validate_bias_inputs(
    vdd_V: float,
    rd_kohm: float,
    rs_kohm: float,
    idss_mA: float,
    vp_V: float,
) -> tuple[float, float, float, float, float]:
    """Validate and return (VDD_V, RD_kohm, RS_kohm, IDSS_mA, VP_V)."""
    vdd = _check_number("VDD", vdd_V, "V")
    rd = _check_number("RD", rd_kohm, "kΩ")
    rs = _check_number("RS", rs_kohm, "kΩ")
    idss = _check_number("IDSS", idss_mA, "mA")
    vp = _check_number("VP", vp_V, "V")

    if vdd <= 0:
        raise ValidationError(f"VDD ต้องมากกว่า 0 V (ได้รับ {vdd:g} V)")
    if rd <= 0:
        raise ValidationError(f"RD ต้องมากกว่า 0 kΩ (ได้รับ {rd:g} kΩ)")
    if rs <= 0:
        raise ValidationError(f"RS ต้องมากกว่า 0 kΩ (ได้รับ {rs:g} kΩ)")
    if idss <= 0:
        raise ValidationError(f"IDSS ต้องมากกว่า 0 mA (ได้รับ {idss:g} mA)")
    if vp >= 0:
        raise ValidationError(
            f"VP ต้องเป็นค่าลบ (V) สำหรับ N-channel JFET (ได้รับ {vp:g} V)"
        )
    return vdd, rd, rs, idss, vp


def solve_bias_root(idss_mA: float, vp_V: float, rs_kohm: float) -> dict:
    """Solve Shockley + VGS=-ID*RS. Return the unique physical root and all roots.

    Inputs: IDSS_mA (mA), VP_V (V, negative), RS_kohm (kΩ).
    Output dict keys: vgsq (V), idq (mA), roots (list of vgs/id/valid).
    Raises ValidationError when no unique root lies in VP ≤ VGS ≤ 0.
    """
    idss = _check_number("IDSS", idss_mA, "mA")
    vp = _check_number("VP", vp_V, "V")
    rs = _check_number("RS", rs_kohm, "kΩ")
    if idss <= 0 or vp >= 0 or rs <= 0:
        raise ValidationError(_OUT_OF_MODEL)

    # ID = IDSS*(1 - VGS/VP)^2 and VGS = -ID*RS
    # => a*VGS^2 + b*VGS + c = 0
    a = idss / vp**2
    b = 1.0 / rs - 2.0 * idss / vp
    c = idss
    disc = b * b - 4.0 * a * c
    if disc < 0.0:
        raise ValidationError(_OUT_OF_MODEL)

    root_disc = math.sqrt(disc)
    raw = [(-b - root_disc) / (2.0 * a), (-b + root_disc) / (2.0 * a)]

    eps = 1e-9
    roots: list[dict] = []
    for vgs in raw:
        id_mA = -vgs / rs
        valid = (vp - eps <= vgs <= eps) and (-eps <= id_mA <= idss + eps)
        roots.append({"vgs": vgs, "id": id_mA, "valid": valid})

    usable = [r for r in roots if r["valid"]]
    if len(usable) != 1:
        raise ValidationError(_OUT_OF_MODEL)

    return {"vgsq": usable[0]["vgs"], "idq": usable[0]["id"], "roots": roots}


def compute_vdsq(vdd_V: float, idq_mA: float, rd_kohm: float, rs_kohm: float) -> float:
    """Return VDSQ_V = VDD_V - IDQ_mA*(RD_kohm + RS_kohm)."""
    return vdd_V - idq_mA * (rd_kohm + rs_kohm)


def check_saturation(vdsq_V: float, vgsq_V: float, vp_V: float) -> tuple[bool, float, str]:
    """Return (ok, threshold_V, detail) for VDSQ >= VGSQ - VP."""
    threshold_V = vgsq_V - vp_V
    if vdsq_V <= 0.0:
        return False, threshold_V, (
            f"VDSQ = {vdsq_V:.3f} V <= 0 V; saturation assumption invalid"
        )
    if vdsq_V < threshold_V:
        return False, threshold_V, (
            f"VDSQ = {vdsq_V:.3f} V < VGSQ - VP = {threshold_V:.3f} V; "
            "saturation assumption invalid"
        )
    return True, threshold_V, (
        f"VDSQ = {vdsq_V:.3f} V >= VGSQ - VP = {threshold_V:.3f} V; "
        "saturation assumption OK"
    )


def format_report(
    vdd_V: float,
    rd_kohm: float,
    rs_kohm: float,
    idss_mA: float,
    vp_V: float,
    vgsq_V: float,
    idq_mA: float,
    vdsq_V: float,
    threshold_V: float,
    ok: bool,
    detail: str,
) -> str:
    """Return a unit-explicit report. Status is SUCCESS only when ok is true."""
    status = "SUCCESS" if ok else "WARNING"
    note = detail if ok else f"WARNING: {detail}"
    return "\n".join(
        [
            "N-channel JFET self-bias (Shockley model)",
            f"Inputs: VDD = {vdd_V:.3f} V, RD = {rd_kohm:.3f} kΩ, "
            f"RS = {rs_kohm:.3f} kΩ, IDSS = {idss_mA:.3f} mA, VP = {vp_V:.3f} V",
            "Model: VGS = -ID*RS; ID = IDSS*(1 - VGS/VP)^2, VP <= VGS <= 0",
            f"IDQ = {idq_mA:.3f} mA",
            f"VGSQ = {vgsq_V:.3f} V",
            f"VDSQ = {vdsq_V:.3f} V",
            f"Saturation limit VGSQ - VP = {threshold_V:.3f} V",
            f"Status: {status}",
            f"Detail: {note}",
        ]
    )


def parse_args() -> argparse.Namespace:
    """Parse CLI flags: --vdd (V), --rd (kΩ), --rs (kΩ), --idss (mA), --vp (V)."""
    parser = argparse.ArgumentParser(
        description="N-channel JFET self-bias with VDS saturation check"
    )
    parser.add_argument("--vdd", type=float, required=True, help="VDD in V")
    parser.add_argument("--rd", type=float, required=True, help="RD in kΩ")
    parser.add_argument("--rs", type=float, required=True, help="RS in kΩ")
    parser.add_argument("--idss", type=float, required=True, help="IDSS in mA")
    parser.add_argument("--vp", type=float, required=True, help="VP in V (negative)")
    return parser.parse_args()


def main() -> int:
    """Validate → solve → VDSQ → saturation check → report. Return exit code."""
    args = parse_args()
    try:
        vdd_V, rd_kohm, rs_kohm, idss_mA, vp_V = validate_bias_inputs(
            args.vdd, args.rd, args.rs, args.idss, args.vp
        )
        solved = solve_bias_root(idss_mA, vp_V, rs_kohm)
        vdsq_V = compute_vdsq(vdd_V, solved["idq"], rd_kohm, rs_kohm)
        ok, threshold_V, detail = check_saturation(vdsq_V, solved["vgsq"], vp_V)
    except ValidationError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    report = format_report(
        vdd_V, rd_kohm, rs_kohm, idss_mA, vp_V,
        solved["vgsq"], solved["idq"], vdsq_V, threshold_V, ok, detail,
    )
    try:
        print(report)
    except UnicodeEncodeError:
        enc = sys.stdout.encoding or "utf-8"
        sys.stdout.buffer.write((report + "\n").encode(enc, errors="replace"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
