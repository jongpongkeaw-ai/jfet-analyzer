/**
 * Lab 06 - FET Bias & Q-Point Analyzer (N-channel DC, EE01-EE09)
 * Shared engine for the Web UI and the automated Node test suite.
 *
 * Fixed units: V (voltage), kOhm (resistance), mA (current), mA/V^2 (K).
 * Since mA * kOhm = V, no unit conversion is required.
 *
 * Device models:
 *   JFET / d-MOSFET (Shockley): ID = IDSS * (1 - VGS/VP)^2, IDSS > 0, VP < 0
 *   e-MOSFET (Square-law):      ID = K * (VGS - VT)^2 for VGS > VT, K > 0
 *
 * Numerical solver: bracket scan + bisection of F(VGS) = I_device(VGS) - I_bias(VGS),
 * followed by physical/model/operating-region filtering of all candidate roots.
 */

export const EPS = 1e-9;

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

function fmtNum(x, digits = 4) {
  return Number.isFinite(x) ? Number(x.toFixed(digits)).toString() : String(x);
}

function round(x, digits = 6) {
  const p = 10 ** digits;
  return Math.round(x * p) / p;
}

export function num(name, value, unit) {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(n)) throw new ValidationError(`${name} ต้องเป็นตัวเลขที่จำกัด (${unit})`);
  return n;
}

export function shockleyId(vgs, idss, vp) {
  if (vgs <= vp + EPS) return 0; // cutoff / pinch-off
  return idss * (1 - vgs / vp) ** 2;
}

export function emosId(vgs, vt, k) {
  if (vgs <= vt + EPS) return 0; // cutoff
  return k * (vgs - vt) ** 2;
}

export function deviceCurrent(vgs, device) {
  if (device.type === 'jfet' || device.type === 'dmos') return shockleyId(vgs, device.idss, device.vp);
  if (device.type === 'emos') return emosId(vgs, device.vt, device.k);
  throw new ValidationError('ชนิด FET ไม่รองรับ');
}

export function validateDevice(device) {
  const type = device?.type;
  if (!['jfet', 'dmos', 'emos'].includes(type)) {
    throw new ValidationError('ต้องเลือกชนิด FET เป็น JFET, d-MOSFET หรือ e-MOSFET');
  }
  if (type === 'jfet' || type === 'dmos') {
    const idss = num('IDSS', device.idss, 'mA');
    const vp = num('VP', device.vp, 'V');
    if (idss <= 0) throw new ValidationError(`IDSS ต้องมากกว่า 0 mA (ได้รับ ${fmtNum(idss)} mA)`);
    if (vp >= 0) throw new ValidationError(`VP ต้องเป็นค่าลบ (V) สำหรับ N-channel JFET/d-MOSFET (ได้รับ ${fmtNum(vp)} V)`);
    return { type, idss, vp };
  }
  const vt = num('VT', device.vt, 'V');
  const k = num('K', device.k, 'mA/V^2');
  if (k <= 0) throw new ValidationError(`K ต้องมากกว่า 0 mA/V^2 (ได้รับ ${fmtNum(k)} mA/V^2)`);
  return { type, vt, k };
}

export function validateCircuit(circuit) {
  const mode = circuit?.mode;
  if (!['fixed', 'self', 'divider', 'feedback'].includes(mode)) {
    throw new ValidationError('รูปแบบวงจรไบอัสไม่รองรับ');
  }
  const vdd = num('VDD', circuit.vdd, 'V');
  const rd = num('RD', circuit.rd, 'kOhm');
  const rs = num('RS', circuit.rs ?? 0, 'kOhm');
  const rg = num('RG', circuit.rg ?? 1000, 'kOhm');
  if (vdd <= 0) throw new ValidationError(`VDD ต้องมากกว่า 0 V (ได้รับ ${fmtNum(vdd)} V)`);
  if (rd < 0) throw new ValidationError(`RD ต้องไม่น้อยกว่า 0 kOhm (ได้รับ ${fmtNum(rd)} kOhm)`);
  if (rs < 0) throw new ValidationError(`RS ต้องไม่น้อยกว่า 0 kOhm (ได้รับ ${fmtNum(rs)} kOhm)`);
  if (rg < 0) throw new ValidationError(`RG ต้องไม่น้อยกว่า 0 kOhm (ได้รับ ${fmtNum(rg)} kOhm)`);
  if (mode === 'self' && rs <= 0) throw new ValidationError('Self-Bias ต้องมี RS > 0 kΩ');
  if (mode === 'feedback' && rd <= 0) throw new ValidationError('Drain-to-Gate Feedback ต้องมี RD > 0 kΩ');
  if (mode === 'feedback' && rs !== 0) throw new ValidationError('EE09 Drain-to-Gate Feedback กำหนดให้ Source อ้างกราวด์ (RS = 0 kΩ)');

  const out = { mode, vdd, rd, rs, rg };
  if (mode === 'fixed') {
    out.vg = num('VG', circuit.vg, 'V');
  } else if (mode === 'divider') {
    out.r1 = num('R1', circuit.r1, 'kOhm');
    out.r2 = num('R2', circuit.r2, 'kOhm');
    if (out.r1 <= 0 || out.r2 <= 0) throw new ValidationError('Voltage-Divider ต้องมี R1 > 0 และ R2 > 0 kΩ');
    out.vg = vdd * out.r2 / (out.r1 + out.r2);
  } else if (mode === 'self') {
    out.vg = 0;
  } else if (mode === 'feedback') {
    out.vg = NaN; // V_G = V_D, determined by ID
  }
  return out;
}

/** Bias relation expressed as ID(VGS), or null when VGS is fixed by an ideal voltage source. */
export function biasCurrentFromVgs(vgs, circuit) {
  const { mode, vdd, rd, rs, vg } = circuit;
  if (mode === 'fixed') {
    return rs > 0 ? (vg - vgs) / rs : null;
  }
  if (mode === 'self') return -vgs / rs;
  if (mode === 'divider') return rs > 0 ? (vg - vgs) / rs : null;
  if (mode === 'feedback') return (vdd - vgs) / rd;
  throw new ValidationError('รูปแบบวงจรไบอัสไม่รองรับ');
}

/** VGS when ID = 0 (open-circuit gate voltage), used for cutoff detection and scan limit. */
export function biasOpenCircuitVgs(circuit) {
  if (circuit.mode === 'fixed') return circuit.vg;
  if (circuit.mode === 'self') return 0;
  if (circuit.mode === 'divider') return circuit.vg;
  if (circuit.mode === 'feedback') return circuit.vdd;
  throw new ValidationError('รูปแบบวงจรไบอัสไม่รองรับ');
}

function scanBrackets(f, min, max, steps = 3200) {
  const brackets = [];
  let prevX = min;
  let prevY = f(prevX);
  if (Math.abs(prevY) < 1e-12) brackets.push([min, min]);
  for (let i = 1; i <= steps; i++) {
    const x = min + (max - min) * i / steps;
    const y = f(x);
    if (Number.isFinite(prevY) && Number.isFinite(y) && prevY * y < 0) brackets.push([prevX, x]);
    if (Math.abs(y) < 1e-12) brackets.push([x, x]);
    prevX = x;
    prevY = y;
  }
  return brackets;
}

function bisect(f, a, b, tol = 1e-11, maxIter = 200) {
  let fa = f(a);
  let fb = f(b);
  if (Math.abs(fa) < tol) return a;
  if (Math.abs(fb) < tol) return b;
  if (fa * fb > 0) return null;
  for (let i = 0; i < maxIter; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (Math.abs(fm) < tol || b - a < tol) return m;
    if (fa * fm < 0) { b = m; fb = fm; } else { a = m; fa = fm; }
  }
  return (a + b) / 2;
}

function uniqSorted(values, tol = 1e-6) {
  const out = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    if (!out.length || Math.abs(v - out[out.length - 1]) > tol) out.push(v);
  }
  return out;
}

function modelBounds(device, circuit) {
  const vgs0 = biasOpenCircuitVgs(circuit);
  if (device.type === 'jfet') return { min: device.vp, max: 0, cutoff: device.vp };
  if (device.type === 'dmos') {
    // Shockley model applied symmetrically: VP <= VGS <= |VP|
    return { min: device.vp, max: -device.vp, cutoff: device.vp, positiveCeiling: -device.vp };
  }
  return {
    min: Math.min(0, device.vt - 0.5),
    max: Math.max(device.vt + 5, vgs0, circuit.vdd + device.vt),
    cutoff: device.vt,
  };
}

function evaluateRoot(root, device, circuit) {
  const vgs = root.vgs;
  const id = Math.max(0, root.id);
  const vs = id * circuit.rs;
  const vd = circuit.vdd - id * circuit.rd;
  const vds = vd - vs;
  const vg = circuit.mode === 'feedback' ? vd : circuit.vg;
  const vgsCheck = vg - vs;
  const vdsSatLimit = device.type === 'emos' ? vgs - device.vt : vgs - device.vp;
  const margin = vds - vdsSatLimit;

  let valid = true;
  let regionOk = true;
  let regionMessage = 'ผ่านเงื่อนไขโมเดลและ Operating Region';
  const reasons = [];

  if (![vgs, id, vs, vd, vds, vg, vgsCheck].every(Number.isFinite)) {
    valid = false; regionOk = false;
    regionMessage = 'คำตอบไม่เป็นจำนวนจริง (Input Invalid)';
    reasons.push(regionMessage);
  } else {
    if (Math.abs(vgsCheck - vgs) > 1e-5) {
      valid = false; regionOk = false;
      reasons.push(`VGS ไม่สอดคล้องกับ VG-VS (${fmtNum(vgsCheck)} V ≠ ${fmtNum(vgs)} V)`);
    }
    if (device.type === 'jfet' || device.type === 'dmos') {
      if (vgs < device.vp - 1e-6) {
        valid = false; regionOk = false;
        reasons.push(`VGS = ${fmtNum(vgs)} V < VP = ${fmtNum(device.vp)} V -> นอกช่วง Shockley`);
      }
      if (device.type === 'jfet' && vgs > 1e-6) {
        valid = false; regionOk = false;
        reasons.push('JFET N-channel ต้องไม่ไบอัส VGS > 0 V (gate junction forward bias)');
      }
      if (device.type === 'dmos' && vgs > -device.vp + 1e-6) {
        valid = false; regionOk = false;
        reasons.push(`d-MOSFET VGS = ${fmtNum(vgs)} V เกินขอบเขตโมเดล Shockley ที่รับรอง (|VP| = ${fmtNum(-device.vp)} V)`);
      }
      if (vds < -1e-6 || vds + 1e-6 < vdsSatLimit) {
        regionOk = false;
        reasons.push(`ไม่ผ่าน Saturation: VDS = ${fmtNum(vds)} V < VGS-VP = ${fmtNum(vdsSatLimit)} V`);
      }
    } else {
      if (vgs <= device.vt + EPS) {
        regionOk = false;
        reasons.push(`Cutoff: VGS = ${fmtNum(vgs)} V <= VT = ${fmtNum(device.vt)} V`);
      }
      if (vds < -1e-6 || vds + 1e-6 < vdsSatLimit) {
        regionOk = false;
        reasons.push(`ไม่ผ่าน Saturation: VDS = ${fmtNum(vds)} V < VGS-VT = ${fmtNum(vdsSatLimit)} V`);
      }
    }
    if (regionOk) {
      regionMessage = device.type === 'emos'
        ? `ผ่าน Saturation: VDS ${fmtNum(vds)} V ≥ VGS-VT ${fmtNum(vdsSatLimit)} V`
        : `ผ่าน Saturation: VDS ${fmtNum(vds)} V ≥ VGS-VP ${fmtNum(vdsSatLimit)} V`;
    } else {
      regionMessage = reasons.join('; ');
    }
  }

  return {
    ...root,
    idq: id,
    vgsq: vgs,
    vg: round(vg),
    vs: round(vs),
    vd: round(vd),
    vds: round(vds),
    vdsq: round(vds),
    vdsSatLimit: round(vdsSatLimit),
    margin: round(margin),
    valid,
    regionOk,
    regionMessage,
    reasons,
  };
}

function makeCutoffResult(device, circuit, bounds) {
  const vg = biasOpenCircuitVgs(circuit);
  const vgs = vg;
  const id = 0;
  const vs = 0;
  const vd = circuit.vdd;
  const vds = circuit.vdd;
  const root = { vgs, id, idBias: 0, residual: 0, source: 'cutoff' };
  const evaluated = evaluateRoot(root, device, circuit);
  evaluated.valid = true;
  evaluated.regionOk = false;
  const cutoffText = device.type === 'emos'
    ? `VGS = ${fmtNum(vgs)} V ≤ VT = ${fmtNum(device.vt)} V → e-MOSFET อยู่ในภาวะ Cutoff (IDQ = 0 mA)`
    : `VGS = ${fmtNum(vgs)} V ≤ VP = ${fmtNum(device.vp)} V → อุปกรณ์ปิดสนิท (IDQ = 0 mA)`;
  evaluated.regionMessage = cutoffText;
  const warnings = [cutoffText, 'Cutoff ไม่ใช่จุดทำงานแบบนำกระแส จึงไม่ประกาศ MODEL_VALID'];
  return {
    status: 'CUTOFF',
    valid: false,
    device,
    circuit,
    bounds,
    selected: evaluated,
    roots: [evaluated],
    warnings,
    note: `CUTOFF | IDQ = 0 mA, VGSQ = ${fmtNum(vgs)} V, VDSQ = ${fmtNum(vds)} V | ${cutoffText}`,
    summary: { IDQ_mA: 0, VGSQ_V: round(vgs), VDSQ_V: round(vds), VG_V: round(vg), VS_V: 0, VD_V: round(vd) },
    units: { voltage: 'V', resistance: 'kOhm', current: 'mA', k: 'mA/V^2' },
  };
}

export function solveOperatingPoint(deviceInput, circuitInput) {
  const device = validateDevice(deviceInput);
  const circuit = validateCircuit(circuitInput);
  const bounds = modelBounds(device, circuit);
  const vgs0 = biasOpenCircuitVgs(circuit);

  const isVertical = biasCurrentFromVgs(vgs0, circuit) === null || circuit.mode === 'fixed' || (circuit.mode === 'divider' && circuit.rs === 0);
  // For fixed bias with RS > 0 the bias line is sloped, not vertical.
  const vertical = circuit.mode === 'fixed'
    ? circuit.rs === 0
    : (circuit.mode === 'divider' && circuit.rs === 0);

  // Cutoff check: at ID = 0, if VGS0 <= cutoff threshold, device stays OFF.
  if (vgs0 <= bounds.cutoff + EPS) {
    return makeCutoffResult(device, circuit, bounds);
  }

  // Fixed VGS (ideal gate supply with RS=0, or divider with RS=0)
  let rootList;
  if (vertical) {
    const vgs = vgs0;
    const id = deviceCurrent(vgs, device);
    rootList = [{ vgs, id, idBias: null, residual: 0, source: 'fixed' }];
  } else {
    const f = (vgs) => deviceCurrent(vgs, device) - biasCurrentFromVgs(vgs, circuit);
    const hi = Math.min(bounds.max, vgs0);
    const brackets = scanBrackets(f, bounds.min, hi, 3200);
    rootList = uniqSorted(brackets.map(([a, b]) => (a === b ? a : bisect(f, a, b))).filter((x) => x !== null))
      .map((vgs) => ({
        vgs,
        id: deviceCurrent(vgs, device),
        idBias: biasCurrentFromVgs(vgs, circuit),
        residual: deviceCurrent(vgs, device) - biasCurrentFromVgs(vgs, circuit),
        source: 'bisection',
      }));
  }

  const evaluated = rootList.map((r) => evaluateRoot(r, device, circuit));
  const physical = evaluated.filter((r) => r.valid);
  const warnings = [];
  let status;
  let selected = null;

  if (physical.length === 0) {
    status = 'NO_PHYSICAL_ROOT';
    if (circuit.mode === 'fixed' && vgs0 > bounds.cutoff) {
      const r = evaluated[0];
      if (r) warnings.push(...r.reasons);
    } else if (device.type === 'jfet') {
      warnings.push(`ไม่มี Physical Root ในช่วง ${fmtNum(device.vp)} V ≤ VGS ≤ 0 V ของ JFET (ลด VG หรือเพิ่ม RS)`);
    } else if (device.type === 'dmos') {
      warnings.push(`ไม่มี Physical Root ในช่วงโมเดล ${fmtNum(device.vp)} V ≤ VGS ≤ ${fmtNum(-device.vp)} V ของ d-MOSFET`);
    } else {
      warnings.push('ไม่มี Physical Root ที่สอดคล้องกับสมการอุปกรณ์และวงจรไบอัส');
    }
  } else if (physical.length > 1) {
    status = 'MULTIPLE_ROOTS';
    warnings.push('พบมากกว่าหนึ่งรากทางฟิสิกส์ ต้องตรวจช่วงโมเดล/พารามิเตอร์');
    selected = physical[0];
  } else {
    selected = physical[0];
    status = selected.regionOk ? 'MODEL_VALID' : 'REGION_INVALID';
    if (!selected.regionOk) {
      for (const r of selected.reasons) warnings.push(r);
      warnings.push(`VDD = ${fmtNum(circuit.vdd)} V ต่ำหรือโหลดสูงจนแบบจำลอง ${device.type === 'emos' ? 'Square-law' : 'Shockley'} (Saturation) ไม่รับรอง Q-point นี้`);
    }
  }

  void isVertical;
  const summary = selected ? {
    IDQ_mA: round(selected.idq),
    VGSQ_V: round(selected.vgsq),
    VDSQ_V: round(selected.vds),
    VG_V: round(selected.vg),
    VS_V: round(selected.vs),
    VD_V: round(selected.vd),
  } : null;

  const note = selected
    ? `${status} | IDQ = ${fmtNum(selected.idq, 5)} mA, VGSQ = ${fmtNum(selected.vgsq, 5)} V, VDSQ = ${fmtNum(selected.vds, 5)} V | ${selected.regionMessage}`
    : `${status} | ${warnings.join(' ')}`;

  return {
    status,
    valid: status === 'MODEL_VALID',
    device,
    circuit,
    bounds,
    biasLine: vertical
      ? { type: 'vertical', x: vgs0 }
      : { type: 'linear', slope: -1 / (circuit.mode === 'feedback' ? circuit.rd : circuit.rs), intercept: vgs0 / (circuit.mode === 'feedback' ? circuit.rd : circuit.rs) },
    selected,
    roots: evaluated,
    warnings,
    note,
    summary,
    units: { voltage: 'V', resistance: 'kOhm', current: 'mA', k: 'mA/V^2' },
  };
}

export function generateTransferCurve(device, circuit, n = 240) {
  const b = modelBounds(device, circuit);
  const xs = [];
  const ys = [];
  for (let i = 0; i < n; i++) {
    const vgs = b.min + (b.max - b.min) * i / (n - 1);
    xs.push(vgs);
    ys.push(deviceCurrent(vgs, device));
  }
  return { vgs: xs, id: ys, min: b.min, max: b.max, cutoff: b.cutoff };
}

export function generateBiasLine(device, circuit, vgsMin, vgsMax, n = 140) {
  const vertical = circuit.mode === 'fixed'
    ? circuit.rs === 0
    : (circuit.mode === 'divider' && circuit.rs === 0);
  const vgs0 = biasOpenCircuitVgs(circuit);
  if (vertical) {
    const yMax = Math.max(circuit.vdd / Math.max(circuit.rd, 1e-9), device.idss ?? 5, 1);
    return {
      vertical: true,
      x: vgs0,
      vgs: Array(n).fill(vgs0),
      id: Array.from({ length: n }, (_, i) => yMax * 1.2 * i / (n - 1)),
    };
  }
  const xs = [];
  const ys = [];
  for (let i = 0; i < n; i++) {
    const vgs = vgsMin + (vgsMax - vgsMin) * i / (n - 1);
    xs.push(vgs);
    ys.push(biasCurrentFromVgs(vgs, circuit));
  }
  return { vertical: false, vgs: xs, id: ys };
}

export function generateLoadLine(circuit, n = 140) {
  const rTotal = circuit.rd + circuit.rs;
  const idMax = rTotal > 0 ? circuit.vdd / rTotal : 0;
  const vds = [];
  const id = [];
  for (let i = 0; i < n; i++) {
    const v = circuit.vdd * i / (n - 1);
    vds.push(v);
    id.push(rTotal > 0 ? (circuit.vdd - v) / rTotal : 0);
  }
  return { vds, id, vdsMax: circuit.vdd, idMax };
}

export function referenceCases() {
  return {
    EE01: {
      label: 'EE01 JFET Fixed Bias',
      device: { type: 'jfet', idss: 8, vp: -4 },
      circuit: { mode: 'fixed', vdd: 16, rd: 2, rs: 0, rg: 1000, vg: -2 },
      note: 'ค่าตั้งต้น: VGG = −2 V (อยู่ในช่วง VP ≤ VGS ≤ 0) เทียบเกณฑ์ EE02',
    },
    EE02: {
      label: 'EE02 JFET Self-Bias',
      device: { type: 'jfet', idss: 8, vp: -4 },
      circuit: { mode: 'self', vdd: 15, rd: 2, rs: 1, rg: 1000 },
      note: 'ตัวอย่างอ้างอิงใบงาน (VDD=15, RD=2, RS=1, IDSS=8, VP=−4)',
    },
    EE03: {
      label: 'EE03 JFET Voltage Divider',
      device: { type: 'jfet', idss: 8, vp: -4 },
      circuit: { mode: 'divider', vdd: 15, rd: 1, rs: 1, rg: 1000, r1: 400, r2: 100 },
      note: 'ตัวอย่างอ้างอิงใบงาน (VG = 3 V แต่ VGSQ ≠ VG)',
    },
    EE04: {
      label: 'EE04 d-MOSFET Fixed Bias',
      device: { type: 'dmos', idss: 8, vp: -4 },
      circuit: { mode: 'fixed', vdd: 15, rd: 0.5, rs: 0, rg: 1000, vg: 1 },
      note: 'ตัวอย่างอ้างอิงใบงาน: VGS = +1 V (ด-MOSFET นำกระแสได้เมื่อ VGS บวก)',
    },
    EE05: {
      label: 'EE05 d-MOSFET Self-Bias',
      device: { type: 'dmos', idss: 8, vp: -4 },
      circuit: { mode: 'self', vdd: 15, rd: 1, rs: 0.5, rg: 1000 },
      note: 'ค่าตั้งต้น: ใช้ IDSS/VP จาก EE04 และ RS = 0.5 kΩ',
    },
    EE06: {
      label: 'EE06 d-MOSFET Voltage Divider',
      device: { type: 'dmos', idss: 8, vp: -4 },
      circuit: { mode: 'divider', vdd: 15, rd: 0.5, rs: 0.2, rg: 1000, r1: 400, r2: 100 },
      note: 'ตัวอย่างอ้างอิงใบงาน',
    },
    EE07: {
      label: 'EE07 e-MOSFET Fixed Bias',
      device: { type: 'emos', vt: 2, k: 1 },
      circuit: { mode: 'fixed', vdd: 15, rd: 2, rs: 0, rg: 1000, vg: 4 },
      note: 'ตัวอย่างอ้างอิงใบงาน (ลด VG ต่ำกว่า VT = 2 V เพื่อดู Cutoff)',
    },
    EE08: {
      label: 'EE08 e-MOSFET Voltage Divider',
      device: { type: 'emos', vt: 2, k: 0.5 },
      circuit: { mode: 'divider', vdd: 15, rd: 2, rs: 0.5, rg: 1000, r1: 200, r2: 100 },
      note: 'ตัวอย่างอ้างอิงใบงาน',
    },
    EE09: {
      label: 'EE09 e-MOSFET Drain Feedback',
      device: { type: 'emos', vt: 2, k: 1 },
      circuit: { mode: 'feedback', vdd: 12, rd: 2, rs: 0, rg: 10000 },
      note: 'ตัวอย่างอ้างอิงใบงาน (Gate ต่อ Drain ผ่าน RG, I_G≈0)',
    },
  };
}

export function analyzeCase(input) {
  const result = solveOperatingPoint(input.device, input.circuit);
  const curve = generateTransferCurve(result.device, result.circuit);
  const bias = generateBiasLine(result.device, result.circuit, curve.min, curve.max);
  const load = generateLoadLine(result.circuit);
  return { ...result, curve, bias, load };
}

export function formatResultText(result) {
  const lines = [result.status, result.note];
  if (result.selected) {
    const s = result.selected;
    lines.push(`IDQ = ${fmtNum(s.idq, 5)} mA`, `VGSQ = ${fmtNum(s.vgsq, 5)} V`, `VDSQ = ${fmtNum(s.vds, 5)} V`);
    lines.push(`VG = ${fmtNum(s.vg, 5)} V, VS = ${fmtNum(s.vs, 5)} V, VD = ${fmtNum(s.vd, 5)} V`);
  }
  for (const w of result.warnings) lines.push(`- ${w}`);
  return lines.join('\n');
}
