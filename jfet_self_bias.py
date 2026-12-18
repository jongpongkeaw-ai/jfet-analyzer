"""N-channel JFET self-bias analyzer (Shockley model).

Units (fixed): IDSS in mA, VP in V (negative), RS in kOhm.
Result: VGSQ in V, IDQ in mA.  Note: mA * kOhm = V.
"""

from __future__ import annotations

import math


class ValidationError(ValueError):
    """User-facing validation/model error."""


def _to_number(name: str, text: object, unit: str) -> float:
    try:
        value = float(str(text).strip())
    except (TypeError, ValueError):
        raise ValidationError(f"{name} ต้องเป็นตัวเลข ({unit})") from None
    if not math.isfinite(value):
        raise ValidationError(f"{name} ต้องเป็นตัวเลข finite ({unit})")
    return value


def parse_inputs(idss_text: object, vp_text: object, rs_text: object) -> tuple[float, float, float]:
    """Parse and validate inputs. Returns (idss_mA, vp_V, rs_kohm)."""
    idss = _to_number("IDSS", idss_text, "mA")
    vp = _to_number("VP", vp_text, "V")
    rs = _to_number("RS", rs_text, "kΩ")

    if idss <= 0:
        raise ValidationError(f"IDSS ต้องมากกว่า 0 mA (ได้รับ {idss:g} mA)")
    if vp >= 0:
        raise ValidationError(
            f"VP ต้องเป็นค่าลบ (V) สำหรับ N-channel JFET (ได้รับ {vp:g} V)"
        )
    if rs < 0:
        raise ValidationError(f"RS ต้องไม่น้อยกว่า 0 kΩ (ได้รับ {rs:g} kΩ)")
    if rs == 0:
        raise ValidationError("RS = 0 ไม่ใช่วงจร self-bias")
    return idss, vp, rs

def _in_model_range(vgs: float, id_mA: float, vp_V: float, idss_mA: float, eps: float = 1e-9) -> bool:
    return (vp_V - eps) <= vgs <= eps and -eps <= id_mA <= (idss_mA + eps)


def solve_self_bias(idss_mA: float, vp_V: float, rs_kohm: float) -> dict:
    """Solve N-channel JFET self-bias operating point.

    Shockley: ID = IDSS * (1 - VGS/VP)^2
    Self-bias: VGS = -ID * RS  (ID in mA, RS in kOhm => VGS in V)

    Substitution gives quadratic in VGS:
        (IDSS/VP^2) * VGS^2 + (2*IDSS/VP + 1/RS) * VGS + IDSS = 0
    """
    if rs_kohm == 0:
        raise ValidationError("RS = 0 ไม่ใช่วงจร self-bias")

    # Shockley: ID = IDSS*(1 - VGS/VP)^2, Self-bias: ID = -VGS/RS
    # => (IDSS/VP^2)*VGS^2 + (1/RS - 2*IDSS/VP)*VGS + IDSS = 0
    a = idss_mA / (vp_V ** 2)
    b = (1.0 / rs_kohm) - (2.0 * idss_mA / vp_V)
    c = idss_mA
    disc = b * b - 4.0 * a * c
    if disc < 0:
        raise ValidationError("นอกช่วงที่โมเดล Shockley ใช้ได้ (ไม่มีจุดตัดที่เป็นจำนวนจริง)")

    sqrt_disc = math.sqrt(disc)
    roots = []
    for sign in (1.0, -1.0):
        vgs = (-b + sign * sqrt_disc) / (2.0 * a)
        id_mA = -vgs / rs_kohm
        valid = _in_model_range(vgs, id_mA, vp_V, idss_mA)
        roots.append({"vgs": vgs, "id": id_mA, "valid": valid})

    valid_roots = [r for r in roots if r["valid"]]
    if len(valid_roots) == 1:
        chosen = valid_roots[0]
        return {"vgsq": chosen["vgs"], "idq": chosen["id"], "roots": roots}
    if len(valid_roots) == 0:
        raise ValidationError(
            "นอกช่วงที่โมเดล Shockley ใช้ได้ (ไม่มีจุดตัดที่ถูกต้องในช่วง VP ≤ VGS ≤ 0)"
        )
    raise ValidationError("พบรากที่อยู่ในช่วงโมเดลมากกว่า 1 ราก (ไม่สามารถเลือกจุดทำงานได้)")

def transfer_curve(idss_mA: float, vp_V: float, n: int = 200) -> tuple[list[float], list[float]]:
    """Generate Shockley transfer curve points for VGS in [VP, 0]."""
    if n < 2:
        n = 2
    vgs_list: list[float] = []
    id_list: list[float] = []
    for i in range(n):
        vgs = vp_V + (0.0 - vp_V) * i / (n - 1)
        id_mA = idss_mA * (1.0 - (vgs / vp_V)) ** 2
        if id_mA < 0 and id_mA > -1e-12:
            id_mA = 0.0
        vgs_list.append(vgs)
        id_list.append(id_mA)
    return vgs_list, id_list


def bias_line(rs_kohm: float, vgs_min: float, vgs_max: float, n: int = 2) -> tuple[list[float], list[float]]:
    """Generate self-bias load line: ID = -VGS/RS (mA when VGS in V, RS in kOhm)."""
    if rs_kohm == 0:
        raise ValidationError("RS = 0 ไม่ใช่วงจร self-bias")
    if n < 2:
        n = 2
    vgs_list: list[float] = []
    id_list: list[float] = []
    for i in range(n):
        vgs = vgs_min + (vgs_max - vgs_min) * i / (n - 1)
        vgs_list.append(vgs)
        id_list.append(-vgs / rs_kohm)
    return vgs_list, id_list

import tkinter as tk
from tkinter import ttk

from matplotlib.backends.backend_tkagg import FigureCanvasTkAgg
from matplotlib.figure import Figure


class App(tk.Tk):
    def __init__(self) -> None:
        super().__init__()
        self.title("วงจร JFET ง่ายนิดเดียว")
        self.geometry("900x700")
        self._build_ui()

    def _build_ui(self) -> None:
        pad = {"padx": 6, "pady": 4}
        frm = ttk.Frame(self)
        frm.pack(fill="x", **pad)

        ttk.Label(frm, text="IDSS (mA):").grid(row=0, column=0, sticky="w")
        self.idss_var = tk.StringVar()
        ttk.Entry(frm, textvariable=self.idss_var, width=12).grid(row=0, column=1, **pad)

        ttk.Label(frm, text="VP (V, ค่าลบ):").grid(row=0, column=2, sticky="w")
        self.vp_var = tk.StringVar()
        ttk.Entry(frm, textvariable=self.vp_var, width=12).grid(row=0, column=3, **pad)

        ttk.Label(frm, text="RS (kΩ):").grid(row=0, column=4, sticky="w")
        self.rs_var = tk.StringVar()
        ttk.Entry(frm, textvariable=self.rs_var, width=12).grid(row=0, column=5, **pad)

        ttk.Button(frm, text="คำนวณ", command=self.on_calculate).grid(row=0, column=6, **pad)

        self.result_var = tk.StringVar(value="กรอกค่าแล้วกดคำนวณ")
        self.result_label = ttk.Label(self, textvariable=self.result_var, foreground="black")
        self.result_label.pack(anchor="w", padx=10, pady=4)

        note = "ใช้สมการ Shockley ช่วง VP ≤ VGS ≤ 0; โปรแกรมนี้ไม่ตรวจ VDS saturation"
        ttk.Label(self, text=note).pack(anchor="w", padx=10, pady=(0, 4))

        self.fig = Figure(figsize=(7.5, 4.8), dpi=100)
        self.ax = self.fig.add_subplot(111)
        self._style_axes()
        self.canvas = FigureCanvasTkAgg(self.fig, master=self)
        self.canvas.get_tk_widget().pack(fill="both", expand=True, padx=10, pady=6)

    def _style_axes(self) -> None:
        self.ax.set_title("N-channel JFET Self-Bias (Transfer Characteristic)")
        self.ax.set_xlabel("VGS (V)")
        self.ax.set_ylabel("ID (mA)")
        self.ax.grid(True, alpha=0.3)

    def _set_error(self, msg: str) -> None:
        self.result_var.set(msg)
        self.result_label.configure(foreground="red")

    def _set_result(self, msg: str) -> None:
        self.result_var.set(msg)
        self.result_label.configure(foreground="black")

    def on_calculate(self) -> None:
        try:
            idss, vp, rs = parse_inputs(self.idss_var.get(), self.vp_var.get(), self.rs_var.get())
        except ValidationError as e:
            self._set_error(str(e))
            self._plot(idss=None, vp=None, rs=None, q=None)
            return

        q = None
        error = None
        try:
            q = solve_self_bias(idss, vp, rs)
        except ValidationError as e:
            error = str(e)

        if error is None and q is not None:
            self._set_result(f"VGSQ = {q['vgsq']:.4f} V,  IDQ = {q['idq']:.4f} mA")
        else:
            self._set_error(error or "เกิดข้อผิดพลาด")

        self._plot(idss=idss, vp=vp, rs=rs, q=q)

    def _plot(self, idss: float | None, vp: float | None, rs: float | None, q: dict | None) -> None:
        self.ax.clear()
        self._style_axes()
        if idss is not None and vp is not None and rs is not None:
            vgs_t, id_t = transfer_curve(idss, vp)
            vgs_b, id_b = bias_line(rs, vp, 0.0)
            self.ax.plot(vgs_t, id_t, label="Shockley transfer curve")
            self.ax.plot(vgs_b, id_b, label="Self-bias line: ID = -VGS/RS")
            if q is not None:
                self.ax.plot(q["vgsq"], q["idq"], "ro", label="Q point")
                self.ax.annotate(
                    f"Q ({q['vgsq']:.3f} V, {q['idq']:.3f} mA)",
                    xy=(q["vgsq"], q["idq"]),
                    xytext=(8, 8),
                    textcoords="offset points",
                )
            self.ax.set_xlim(vp, 0.0)
            y_max = max(max(id_t), max(id_b), idss)
            self.ax.set_ylim(bottom=0.0, top=y_max * 1.1 if y_max > 0 else 1.0)
            self.ax.legend()
        self.canvas.draw_idle()


def main() -> None:
    app = App()
    app.mainloop()


if __name__ == "__main__":
    main()
