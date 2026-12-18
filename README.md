# วงจร JFET ง่ายนิดเดียว

โปรแกรม Python สำหรับวิเคราะห์ N-channel JFET แบบ DC Self-Bias (Lab 5)  
คำนวณจุดทำงาน `VGSQ, IDQ` จากสมการ Shockley และพล็อตกราฟจุดตัดกับเส้น self-bias

## Requirements
- Python 3 (มี `tkinter`)
- `matplotlib`

ติดตั้ง matplotlib (ถ้ายังไม่มี):
```bash
pip install matplotlib
```

## Run
```bash
python jfet_self_bias.py
```
(บน Windows ถ้า `python` ไม่พร้อมใช้งาน ให้ใช้ `py -3 jfet_self_bias.py`)

## Input (หน่วยคงที่)
- `IDSS` (mA), ต้อง > 0
- `VP` (V), ต้องเป็นค่าลบสำหรับ N-channel JFET
- `RS` (kΩ), ต้อง > 0 (RS = 0 ไม่ใช่วงจร self-bias)

## Output
- `VGSQ` (V), `IDQ` (mA)
- กราฟ Transfer Characteristic (Shockley) + เส้น self-bias (`ID = -VGS/RS`) + จุด Q

## Model notes
- ใช้สมการ Shockley: `ID = IDSS * (1 - VGS/VP)^2`
- Self-bias: `VGS = -ID * RS` (RG ลงกราวด์)
- ช่วงที่โมเดลใช้ได้: `VP <= VGS <= 0` และ `0 <= ID <= IDSS`
- โปรแกรมเลือกเฉพาะรากที่อยู่ในช่วงโมเดล หากไม่มีรากที่ถูกต้องจะแจ้งว่าอยู่นอกช่วงโมเดล และไม่มาร์กจุด Q
- ขอบเขตนี้ไม่รับ `VDD/RD/VDS` จึงไม่ตรวจเงื่อนไข saturation ด้วย `VDS`

## Tests
```bash
python -m unittest discover -s tests -v
```
