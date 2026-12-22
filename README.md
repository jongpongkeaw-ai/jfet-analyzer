# ENG29 2121 Lab 06 — FET Bias & Q-Point Analyzer

วิเคราะห์ DC Bias และจุดทำงาน Q-point ของ **N-channel JFET / d-MOSFET / e-MOSFET** ครบทั้ง 9 กรณี (EE01–EE09) แก้สมการอุปกรณ์ร่วมกับสมการวงจรแบบ numerical (scan + bisection) พร้อมตรวจ Operating Region ทุกครั้ง ไม่ใช้ค่าค้างและไม่ประกาศ `MODEL_VALID` หากเงื่อนไขไม่ผ่าน

Web UI เป็นไฟล์เดียวแบบ self-contained (ไม่ต้อง install package หรือรัน server) ใช้ร่วมกับ solver โมดูล Node และชุดทดสอบอัตโนมัติ

## โครงสร้างไฟล์

| ไฟล์ | รายละเอียด |
|---|---|
| `lab06_fet_qpoint_analyzer.html` | Web UI หลัก (HTML + CSS + SVG + inline ES module) เปิดในเบราว์เซอร์ได้ทันที |
| `lab06_fet_analyzer.mjs` | Solver/โมเดล/การตรวจค่า/ชุด preset/ข้อมูลกราฟ ใช้ร่วมกันระหว่าง UI และ tests |
| `lab06_ui.js` | Logic ของ UI: preset, live update, SVG schematic, กราฟ A/B, ขั้นตอนแทนค่า, คำตอบ 5 ข้อ |
| `lab06_template.html` | แม่แบบ HTML/CSS ที่ใช้ประกอบเป็น `lab06_fet_qpoint_analyzer.html` |
| `tests/lab06_solver.test.mjs` | ชุดทดสอบอัตโนมัติ (`node --test`) ครอบคลุม EE01–EE09, Cutoff, VDD ต่ำ, ER-02, ER-01 |
| `jfet_self_bias.py`, `jfet_self_bias_saturation.py`, `jfet_transfer.py` | โปรแกรม Lab 5 (เก็บไว้เดิม; ปรับ encoding การพิมพ์ `Ω` บน Windows console ใน `jfet_self_bias_saturation.py`) |
| `tests/test_jfet_*.py` | ชุดทดสอบ Lab 5 เดิม |

## วิธีเปิด Web UI

- ดับเบิลคลิก `lab06_fet_qpoint_analyzer.html` หรือลากเข้าเบราว์เซอร์ (Chrome / Edge / Firefox) — ไม่ต้องรัน server
- ทางเลือก: `python -m http.server 8000` แล้วเปิด `http://localhost:8000/lab06_fet_qpoint_analyzer.html`
- เลือกกรณี EE01–EE09 จาก dropdown หรือปุ่ม preset ด้านบน แล้วปรับ `VDD, VG, RD, RS, RG, R1, R2, IDSS, VP, VT, K` — ตัวเลข สถานะ กราฟ และ schematic จะอัปเดตทันทีตามอินพุตปัจจุบัน

หน่วยคงที่: **V, kΩ, mA, mA/V²** (เพราะ mA·kΩ = V จึงไม่ต้องแปลงหน่วย)

## แบบจำลองและสมการ

- **JFET / d-MOSFET (Shockley):** `ID = IDSS·(1 − VGS/VP)²`, `IDSS > 0`, `VP < 0` (JFET ต้อง `VGS ≤ 0`; d-MOSFET รองรับ `VGS > 0` ภายในขอบเขตโมเดล `VP ≤ VGS ≤ |VP|`)
- **e-MOSFET (Square-law):** `ID = K·(VGS − VT)²` เมื่อ `VGS > VT`, `K > 0`; ถ้า `VGS ≤ VT` → Cutoff (`ID = 0`)
- **Fixed Bias:** `VGS = VG − ID·RS` (เมื่อ `RS = 0` เส้น bias เป็นแนวตั้งที่ `VGS = VG`)
- **Self-Bias:** `VG = 0`, `VGS = −ID·RS`
- **Voltage Divider:** `VG = VDD·R2/(R1+R2)`, `VGS = VG − ID·RS`
- **Drain-to-Gate Feedback (EE09):** `IG ≈ 0` → `VG ≈ VD = VDD − ID·RD`, `RS = 0`, `RG` ไม่ส่งผลต่อ DC Q-point
- **DC Drain Load Line:** `VDS = VDD − ID·(RD + RS)`, `VS = ID·RS`, `VD = VDD − ID·RD`, `VDS = VD − VS`
- **ตรวจ Operating Region (ER-02):** ต้องผ่าน `VDS ≥ VGS − VP` (JFET/d-MOSFET) หรือ `VDS ≥ VGS − VT` (e-MOSFET) และต้องเป็นรากทางฟิสิกส์เท่านั้น

**สถานะที่แสดง:** `MODEL_VALID` (ผ่านทุกเงื่อนไข), `CUTOFF`, `REGION_INVALID` (เช่น VDD ต่ำ/โหลดสูงจนไม่อยู่ใน Saturation หรือ VDS ติดลบ), `NO_PHYSICAL_ROOT`, `MULTIPLE_ROOTS`, `INPUT_INVALID` (พารามิเตอร์ผิด/ไม่สมเหตุสมผล) — หากไม่ใช่ `MODEL_VALID` ระบบจะแสดง warning และไม่รายงานว่าจุดทำงานถูกต้อง

## ผลตรวจสอบ EE01–EE09 (Default / Preset อ้างอิง)

| Case | วงจร | IDQ (mA) | VGSQ (V) | VDSQ (V) | VG (V) | VS (V) | VD (V) | Status |
|---|---|---:|---:|---:|---:|---:|---:|---|
| EE01 | JFET Fixed (`VDD=16, VGG=−2, RD=2, RS=0, IDSS=8, VP=−4`) | 2.0000 | −2.0000 | 12.0000 | −2.0000 | 0.0000 | 12.0000 | MODEL_VALID |
| EE02 | JFET Self (`VDD=15, RD=2, RS=1, IDSS=8, VP=−4`) | 2.0000 | −2.0000 | 9.0000 | 0.0000 | 2.0000 | 11.0000 | MODEL_VALID |
| EE03 | JFET Divider (`R1=400, R2=100, RD=1, RS=1`) | 4.1270 | −1.1270 | 6.7460 | 3.0000 | 4.1270 | 10.8730 | MODEL_VALID |
| EE04 | d-MOSFET Fixed (`VGS=+1, RD=0.5, RS=0`) | 12.5000 | 1.0000 | 8.7500 | 1.0000 | 0.0000 | 8.7500 | MODEL_VALID |
| EE05 | d-MOSFET Self (`RD=1, RS=0.5`) | 3.0557 | −1.5279 | 10.4164 | 0.0000 | 1.5279 | 11.9443 | MODEL_VALID |
| EE06 | d-MOSFET Divider (`R1=400, R2=100, RD=0.5, RS=0.2`) | 11.2660 | 0.7468 | 7.1138 | 3.0000 | 2.2532 | 9.3670 | MODEL_VALID |
| EE07 | e-MOSFET Fixed (`VT=2, K=1, VG=4, RD=2`) | 4.0000 | 4.0000 | 7.0000 | 4.0000 | 0.0000 | 7.0000 | MODEL_VALID |
| EE08 | e-MOSFET Divider (`VT=2, K=0.5, R1=200, R2=100, RD=2, RS=0.5`) | 2.0000 | 4.0000 | 10.0000 | 5.0000 | 1.0000 | 11.0000 | MODEL_VALID |
| EE09 | e-MOSFET Drain Feedback (`VT=2, K=1, VDD=12, RD=2, RG=10 MΩ`) | 4.0000 | 4.0000 | 4.0000 | 4.0000 | 0.0000 | 4.0000 | MODEL_VALID |

การตรวจกรณีพิเศษ:
- **Cutoff:** EE07 ที่ `VG ≤ VT = 2 V` และ EE08 ที่ `VG < VT` → `CUTOFF`, `IDQ = 0 mA`
- **VDD ต่ำ (ER-02):** EE02 ที่ `VDD = 5 V` → `REGION_INVALID` (ไม่ประกาศ `MODEL_VALID`); ที่ `VDD = 7 V` ยังไม่ผ่าน (`VDS = 1 V < 2 V`) และเริ่มผ่านที่ `VDD = 8 V`
- **รากทางฟิสิกส์:** EE03 ที่ `RS = 0, VG = 3 V` → `NO_PHYSICAL_ROOT` (JFET `VGS > 0`); EE04 ที่ `VG = 5 V > |VP|` → `NO_PHYSICAL_ROOT`
- **ER-01 / Sensitivity:** ปรับ `RS`, `R2`, `VG`, `RD`, `VDD` แล้ว Q-point และกราฟเปลี่ยนตามอินพุตใหม่ทันที; `RG` ใน EE09 ไม่เปลี่ยน Q ตราบใดที่ `IG ≈ 0`

## ทดสอบอัตโนมัติ (Lab 06)

ต้องการ **Node.js 18+** ไม่ต้องติดตั้ง dependency

```bash
node --test tests/lab06_solver.test.mjs
```

ชุดทดสอบ 17 รายการตรวจ:สมการอุปกรณ์และ bias ทุกกรณี EE01–EE09 แบบอิสระ, ค่า node voltage และ load line, การเลือกรากทางฟิสิกส์, Cutoff, VDD ต่ำ/ER-02, `INPUT_INVALID`, ความไวต่ออินพุต/ER-01 และความสอดคล้องของข้อมูลกราฟ

---

# วงจร JFET ง่ายนิดเดียว (Lab 5)

โปรแกรม Python สำหรับวิเคราะห์ N-channel JFET แบบ DC Self-Bias (Lab 5)  
คำนวณจุดทำงาน `VGSQ, IDQ` จากสมการ Shockley และพล็อตกราฟจุดตัดกับเส้น self-bias

## Requirements (Lab 5)
- Python 3 (มี `tkinter`)
- `matplotlib`

ติดตั้ง matplotlib (ถ้ายังไม่มี):
```bash
pip install matplotlib
```

## Run (Lab 5)
```bash
python jfet_self_bias.py
```
(บน Windows ถ้า `python` ไม่พร้อมใช้งาน ให้ใช้ `py -3 jfet_self_bias.py`)

## Input (Lab 5, หน่วยคงที่)
- `IDSS` (mA), ต้อง > 0
- `VP` (V), ต้องเป็นค่าลบสำหรับ N-channel JFET
- `RS` (kΩ), ต้อง > 0 (RS = 0 ไม่ใช่วงจร self-bias)

## Output (Lab 5)
- `VGSQ` (V), `IDQ` (mA)
- กราฟ Transfer Characteristic (Shockley) + เส้น self-bias (`ID = -VGS/RS`) + จุด Q

## Model notes (Lab 5)
- ใช้สมการ Shockley: `ID = IDSS * (1 - VGS/VP)^2`
- Self-bias: `VGS = -ID * RS` (RG ลงกราวด์)
- ช่วงที่โมเดลใช้ได้: `VP <= VGS <= 0` และ `0 <= ID <= IDSS`
- โปรแกรมเลือกเฉพาะรากที่อยู่ในช่วงโมเดล หากไม่มีรากที่ถูกต้องจะแจ้งว่าอยู่นอกช่วงโมเดล และไม่มาร์กจุด Q
- ขอบเขตนี้ไม่รับ `VDD/RD/VDS` จึงไม่ตรวจเงื่อนไข saturation ด้วย `VDS` (ต่างจาก Lab 06)

## Tests (Lab 5)
```bash
python -m unittest discover -s tests -v
```
หมายเหตุ: ชุดทดสอบ Lab 5 ที่ import `matplotlib` จะต้องติดตั้ง `matplotlib` ก่อน จึงจะผ่านได้
