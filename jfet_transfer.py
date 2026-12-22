"""JFET transfer characteristic only (ID in mA, VGS/VP in V)."""

import argparse
import math
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # save PNG without opening a window
import matplotlib.pyplot as plt


class ValidationError(ValueError):
    """Raised when a parameter or VGS value is outside the accepted model."""


def _check_number(name: str, value: float, unit: str) -> None:
    if not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValidationError(f"{name} ต้องเป็นตัวเลขที่จำกัด ({unit})")


def validate_transfer_parameters(idss_mA: float, vp_V: float) -> tuple[float, float]:
    """Validate IDSS_mA and VP_V. Returns (idss_mA, vp_V)."""
    _check_number("IDSS_mA", idss_mA, "mA")
    _check_number("VP_V", vp_V, "V")
    if idss_mA <= 0:
        raise ValidationError("IDSS_mA ต้องมากกว่า 0 mA")
    if vp_V >= 0:
        raise ValidationError("VP_V ต้องเป็นค่าลบสำหรับ N-channel JFET")
    return idss_mA, vp_V


def shockley_id(vgs_V: float, idss_mA: float, vp_V: float) -> float:
    """Return ID_mA. VGS_V <= VP_V is cutoff; VGS_V > 0 V is invalid."""
    idss_mA, vp_V = validate_transfer_parameters(idss_mA, vp_V)
    _check_number("VGS_V", vgs_V, "V")
    if vgs_V > 0:
        raise ValidationError("VGS_V ต้องไม่มากกว่า 0 V สำหรับ N-channel JFET")
    if vgs_V <= vp_V:
        return 0.0
    return idss_mA * (1.0 - vgs_V / vp_V) ** 2


def generate_transfer_data(
    idss_mA: float, vp_V: float, steps: int = 101
) -> tuple[list[float], list[float]]:
    """Generate (vgs_V[], id_mA[]) from VP_V to 0 V using a loop."""
    idss_mA, vp_V = validate_transfer_parameters(idss_mA, vp_V)
    if steps < 2:
        raise ValidationError("steps ต้องมีอย่างน้อย 2 จุด")

    vgs_V: list[float] = []
    id_mA: list[float] = []
    for i in range(steps):
        vgs = vp_V + (0.0 - vp_V) * i / (steps - 1)
        vgs_V.append(vgs)
        id_mA.append(shockley_id(vgs, idss_mA, vp_V))
    return vgs_V, id_mA


def plot_transfer_curve(
    vgs_V: list[float],
    id_mA: list[float],
    idss_mA: float,
    vp_V: float,
    output_path: str | Path,
) -> Path:
    """Save ID_mA vs VGS_V plot with unit labels. Returns the output Path."""
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)

    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.plot(vgs_V, id_mA, color="tab:blue", label="Shockley transfer")
    ax.set_title("N-channel JFET Transfer Characteristic")
    ax.set_xlabel("VGS (V)")
    ax.set_ylabel("ID (mA)")
    ax.set_xlim(vp_V, 0.0)
    ax.set_ylim(bottom=0.0)
    ax.grid(True, alpha=0.3)
    ax.legend(title=f"IDSS={idss_mA:g} mA, VP={vp_V:g} V")
    fig.tight_layout()
    fig.savefig(out, dpi=150)
    plt.close(fig)
    return out


def parse_args() -> argparse.Namespace:
    """Parse CLI values. Inputs: IDSS_mA, VP_V, steps, output path."""
    parser = argparse.ArgumentParser(description="Plot N-channel JFET transfer curve only")
    parser.add_argument("--idss", type=float, required=True, help="IDSS in mA")
    parser.add_argument("--vp", type=float, required=True, help="VP in V (negative)")
    parser.add_argument("--steps", type=int, default=101, help="number of VGS points")
    parser.add_argument(
        "--output",
        default="outputs/transfer_curve.png",
        help="PNG output path (default: outputs/transfer_curve.png)",
    )
    return parser.parse_args()


def main() -> int:
    """Run transfer-only flow. Returns process exit code (0 success, 1 error)."""
    args = parse_args()
    try:
        vgs_V, id_mA = generate_transfer_data(args.idss, args.vp, args.steps)
        out = plot_transfer_curve(vgs_V, id_mA, args.idss, args.vp, args.output)
    except ValidationError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    print(f"IDSS_mA = {args.idss:g} mA")
    print(f"VP_V = {args.vp:g} V")
    print(f"VGS_V range = {vgs_V[0]:.3f} V .. {vgs_V[-1]:.3f} V")
    print(f"ID_mA range = {id_mA[0]:.3f} mA .. {id_mA[-1]:.3f} mA")
    print(f"Saved plot: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
