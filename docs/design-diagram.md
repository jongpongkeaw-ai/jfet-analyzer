# JFET Analyzer — Data Flow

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
