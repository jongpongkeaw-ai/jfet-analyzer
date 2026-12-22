Problem Statement

&#x20;ต้องการหาจุดทำงาน Q ในเวลาอันสั้นและตรวจสอบจุดที่ไม่ทำงานได้



Functional Requirements 

FR-01: รับ IDSS และ VP เพื่อนำไปสร้างชุดข้อมูล Transfer Curve

FR-02: รับ IDSS และ VP เพื่อหาจุดทำงาน

FR-03: รับ IDSS และ VP เพื่อดูว่าวงจรทำงานหรือไม่



Non-functional Requirements

มีหน่วยชัดเจน และไม่แสดงผลสำเร็จหากป้อนค่าผิด

ค่าที่กรอกต้อนเป็นตัวเลขเท่านั้น



Acceptance Criteria

1\. ปกติ (valid)	IDSS=8 mA,VP= -4 V, RS=1 kΩ	 VGSQ = -2.0000 V, IDQ = 2.0000 mA (เลือกได้ 1 รากที่ถูกต้อง)

2\. VP ไม่ถูกต้อง	IDSS=8 mA, VP=4 V, RS=1 kΩ	     ERROR: VP ต้องเป็นค่าลบ (V) สำหรับ N-channel JFET (ได้รับ 4 V)

3\. RS ไม่ใช่ self-bias	IDSS=8 mA,VP= -4 V, RS=0 kΩ	ERROR: RS = 0 ไม่ใช่วงจร self-bias

4\. นอกรางโมเดล (ไม่มีรากถูกต้อง)   IDSS=1 mA, VP=-4 V, RS=-0.1 kΩ   ERROR: นอกช่วงที่โมเดล Shockley ใช้ได้ (ไม่มีจุดตัดที่ถูกต้องในช่วง VP ≤ VGS ≤ 0)



Out-of-Scope

AC analysis, MOSFET, Web UI และ SPICE



Design reviewed and approved by me 

เหตุผล จะได้คำนวณได้รวดเร็ว

## Data Flow Diagram

```mermaid
flowchart TD
    U0[User] --> IN[Input<br/>IDSS_mA : mA<br/>VP_V : V<br/>RS_kOhm : kΩ]

    IN --> VAL{Validation<br/>numeric only<br/>IDSS_mA > 0<br/>VP_V < 0<br/>RS_kOhm > 0}

    VAL -- invalid --> WARN[Warning<br/>ERROR: input invalid]
    VAL -- valid --> TM[Transfer Model<br/>IDSS_mA + VP_V<br/>→ transfer curve data]
    VAL -- valid --> SBS[Self-Bias Solver<br/>IDSS_mA + VP_V + RS_kOhm<br/>→ Q point]

    SBS -- no valid root / out of model range --> WARN
    SBS -- valid --> Q[Q point<br/>VGSQ_V : V<br/>IDQ_mA : mA]

    TM --> PLOT[Plot<br/>transfer curve + Q]
    Q --> PLOT

    WARN --> U1[User]
    PLOT --> U1
```







###### 



