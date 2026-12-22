import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCase, referenceCases, solveOperatingPoint,
  deviceCurrent, biasCurrentFromVgs, ValidationError,
} from '../lab06_fet_analyzer.mjs';

const TOL = 0.03;

function approx(actual, expected, tol = TOL, msg = '') {
  assert.ok(Number.isFinite(actual), `actual not finite: ${actual} ${msg}`);
  assert.ok(Math.abs(actual - expected) <= tol, `${msg}: expected ${expected} ± ${tol}, got ${actual}`);
}

/** Independently verify all coupled equations and node voltages at the reported Q. */
function verifyEquations(result, label) {
  const d = result.device;
  const c = result.circuit;
  const s = result.selected;
  assert.ok(s, `${label}: missing Q`);
  const id = s.idq, vgs = s.vgsq, vds = s.vds;

  // Device equation
  const idDev = d.type === 'emos'
    ? d.k * (vgs - d.vt) ** 2
    : d.idss * (1 - vgs / d.vp) ** 2;
  approx(id, idDev, 1e-4, `${label}: device equation`);

  // Bias relation
  if (c.mode === 'fixed' || (c.mode === 'divider' && c.rs === 0)) {
    approx(vgs, c.vg - id * c.rs, 1e-4, `${label}: fixed bias relation`);
  } else if (c.mode === 'self') {
    approx(vgs, -id * c.rs, 1e-4, `${label}: self bias relation`);
  } else if (c.mode === 'divider') {
    approx(vgs, c.vg - id * c.rs, 1e-4, `${label}: divider bias relation`);
    approx(c.vg, c.vdd * c.r2 / (c.r1 + c.r2), 1e-6, `${label}: divider VG`);
  } else if (c.mode === 'feedback') {
    approx(vgs, c.vdd - id * c.rd, 1e-4, `${label}: drain-gate feedback relation`);
    approx(s.vg, s.vd, 1e-4, `${label}: VG ≈ VD (IG≈0)`);
  }

  // Node voltages and drain load line
  approx(s.vs, id * c.rs, 1e-4, `${label}: VS`);
  approx(s.vd, c.vdd - id * c.rd, 1e-4, `${label}: VD`);
  approx(vds, c.vdd - id * (c.rd + c.rs), 1e-4, `${label}: VDS / drain load line`);
  approx(vds, s.vd - s.vs, 1e-4, `${label}: VDS = VD - VS`);

  // Region inequality
  const limit = d.type === 'emos' ? vgs - d.vt : vgs - d.vp;
  approx(s.vdsSatLimit, limit, 1e-4, `${label}: VDS(sat) limit`);
  if (result.status === 'MODEL_VALID') {
    assert.ok(vds + 1e-6 >= limit, `${label}: saturation must hold for MODEL_VALID`);
    assert.ok(result.valid, `${label}: valid flag must be true`);
  }
}

const CASES = referenceCases();

test('EE01 JFET Fixed Bias (default)', () => {
  const r = analyzeCase(CASES.EE01);
  assert.equal(r.status, 'MODEL_VALID');
  approx(r.selected.idq, 2.0, 1e-4, 'IDQ');
  approx(r.selected.vgsq, -2.0, 1e-4, 'VGSQ');
  approx(r.selected.vds, 12.0, 1e-4, 'VDSQ');
  verifyEquations(r, 'EE01');
});

test('EE02 JFET Self-Bias (reference)', () => {
  const r = analyzeCase(CASES.EE02);
  assert.equal(r.status, 'MODEL_VALID');
  approx(r.selected.idq, 2.0, 1e-4, 'IDQ');
  approx(r.selected.vgsq, -2.0, 1e-4, 'VGSQ');
  approx(r.selected.vd, 11.0, 1e-4, 'VD');
  approx(r.selected.vs, 2.0, 1e-4, 'VS');
  approx(r.selected.vds, 9.0, 1e-4, 'VDSQ');
  verifyEquations(r, 'EE02');
});

test('EE03 JFET Voltage-Divider (reference, physical root selection)', () => {
  const r = analyzeCase(CASES.EE03);
  assert.equal(r.status, 'MODEL_VALID');
  approx(r.selected.vg, 3.0, 1e-6, 'VG');
  // VG=3, VGS=3-ID, ID=8*(1-(3-ID)/(-4))^2 => ID^2-16ID+49=0 => ID=4.127 (root 11.873 invalid)
  approx(r.selected.idq, 4.12701665, 1e-4, 'IDQ');
  approx(r.selected.vgsq, -1.12701665, 1e-4, 'VGSQ');
  approx(r.selected.vds, 6.745967, 1e-4, 'VDSQ');
  assert.notEqual(r.selected.vgsq, r.selected.vg);
  verifyEquations(r, 'EE03');
});

test('EE04 d-MOSFET Fixed Bias (positive VGS allowed)', () => {
  const r = analyzeCase(CASES.EE04);
  assert.equal(r.status, 'MODEL_VALID');
  approx(r.selected.vgsq, 1.0, 1e-5, 'VGSQ');
  approx(r.selected.idq, 12.5, 1e-4, 'IDQ'); // 8*(1+1/4)^2
  approx(r.selected.vds, 8.75, 1e-4, 'VDSQ');
  verifyEquations(r, 'EE04');
});

test('EE05 d-MOSFET Self-Bias (default)', () => {
  const r = analyzeCase(CASES.EE05);
  assert.equal(r.status, 'MODEL_VALID');
  // VGS=-0.5*ID, ID=8*(1+VGS/4)^2 => 0.125 ID^2 - 3 ID + 8 = 0 => ID = 3.055728
  approx(r.selected.idq, 3.05572809, 1e-4, 'IDQ');
  approx(r.selected.vgsq, -1.52786405, 1e-4, 'VGSQ');
  approx(r.selected.vds, 10.4164, 1e-3, 'VDSQ');
  verifyEquations(r, 'EE05');
});

test('EE06 d-MOSFET Voltage-Divider (reference)', () => {
  const r = analyzeCase(CASES.EE06);
  assert.equal(r.status, 'MODEL_VALID');
  approx(r.selected.vg, 3.0, 1e-6, 'VG');
  // VGS=3-0.2*ID, ID=8*(1+VGS/4)^2 => ID^2 - 120ID + 1225 = 0 => ID = 11.266 (108.734 invalid)
  approx(r.selected.idq, 11.26604, 1e-3, 'IDQ');
  approx(r.selected.vgsq, 0.746792, 1e-3, 'VGSQ');
  approx(r.selected.vds, 7.1138, 1e-3, 'VDSQ');
  assert.ok(r.selected.vgsq > 0, 'd-MOSFET divider can operate at positive VGS');
  verifyEquations(r, 'EE06');
});

test('EE07 e-MOSFET Fixed Bias (reference)', () => {
  const r = analyzeCase(CASES.EE07);
  assert.equal(r.status, 'MODEL_VALID');
  approx(r.selected.vgsq, 4.0, 1e-5, 'VGSQ');
  approx(r.selected.idq, 4.0, 1e-4, 'IDQ');
  approx(r.selected.vds, 7.0, 1e-4, 'VDSQ');
  verifyEquations(r, 'EE07');
});

test('EE08 e-MOSFET Voltage-Divider (reference)', () => {
  const r = analyzeCase(CASES.EE08);
  assert.equal(r.status, 'MODEL_VALID');
  approx(r.selected.vg, 5.0, 1e-6, 'VG');
  // VGS=5-0.5ID, ID=0.5(VGS-2)^2 => x=VGS-2 => x^2+4x-12=0 => x=2
  approx(r.selected.idq, 2.0, 1e-4, 'IDQ');
  approx(r.selected.vgsq, 4.0, 1e-4, 'VGSQ');
  approx(r.selected.vds, 10.0, 1e-4, 'VDSQ');
  verifyEquations(r, 'EE08');
});

test('EE09 e-MOSFET Drain-to-Gate Feedback (reference)', () => {
  const r = analyzeCase(CASES.EE09);
  assert.equal(r.status, 'MODEL_VALID');
  // VGS=VD=12-2ID, ID=(VGS-2)^2 => 4ID^2-41ID+100=0 => ID=4 (ID=6.25 invalid)
  approx(r.selected.idq, 4.0, 1e-4, 'IDQ');
  approx(r.selected.vgsq, 4.0, 1e-4, 'VGSQ');
  approx(r.selected.vd, 4.0, 1e-4, 'VD');
  approx(r.selected.vds, 4.0, 1e-4, 'VDSQ');
  verifyEquations(r, 'EE09');
  // RG does not affect Q while IG ~ 0 (ER-01/EE09)
  const rBigRG = analyzeCase({ device: CASES.EE09.device, circuit: { ...CASES.EE09.circuit, rg: 1000000 } });
  approx(rBigRG.selected.idq, r.selected.idq, 1e-6, 'RG independence');
});

test('ER-02: EE02 with low VDD is flagged REGION_INVALID, never MODEL_VALID', () => {
  const r = analyzeCase({ device: CASES.EE02.device, circuit: { ...CASES.EE02.circuit, vdd: 5 } });
  assert.equal(r.status, 'REGION_INVALID');
  assert.equal(r.valid, false);
  assert.ok(r.warnings.some((w) => /VDD/i.test(w)), 'warning must mention VDD/model limits');
  assert.ok(r.warnings.some((w) => /Saturation|VDS/i.test(w)), 'warning must explain region failure');
  // Also test a marginally low VDD just below saturation limit VGS-VP = 2 V
  const r7 = analyzeCase({ device: CASES.EE02.device, circuit: { ...CASES.EE02.circuit, vdd: 7 } });
  assert.equal(r7.status, 'REGION_INVALID'); // ID=2, RS=1, RD=2 => VDS=1 < 2
  const r8 = analyzeCase({ device: CASES.EE02.device, circuit: { ...CASES.EE02.circuit, vdd: 8 } });
  assert.equal(r8.status, 'MODEL_VALID'); // VDS=2 == VGS-VP=2 (boundary)
});

test('Cutoff: e-MOSFET VG <= VT reports CUTOFF with ID = 0', () => {
  for (const vg of [1.5, 2.0]) {
    const r = analyzeCase({
      device: CASES.EE07.device,
      circuit: { ...CASES.EE07.circuit, vg },
    });
    assert.equal(r.status, 'CUTOFF');
    assert.equal(r.valid, false);
    approx(r.selected.idq, 0, 1e-9, `IDQ at VG=${vg}`);
    approx(r.selected.vds, 15, 1e-9, `VDS at VG=${vg}`);
    assert.ok(r.warnings.some((w) => /Cutoff/i.test(w)));
  }
});

test('Cutoff: e-MOSFET divider with VG below VT reports CUTOFF', () => {
  const r = analyzeCase({
    device: CASES.EE08.device,
    circuit: { ...CASES.EE08.circuit, r1: 900, r2: 100 }, // VG = 1.5 V < VT = 2 V
  });
  assert.equal(r.status, 'CUTOFF');
  approx(r.selected.idq, 0, 1e-9, 'IDQ');
});

test('No physical root: JFET divider with RS = 0 and VG > 0', () => {
  const r = analyzeCase({
    device: CASES.EE03.device,
    circuit: { ...CASES.EE03.circuit, rs: 0 }, // VG = 3 V > 0 for N-channel JFET
  });
  assert.equal(r.status, 'NO_PHYSICAL_ROOT');
  assert.equal(r.valid, false);
  assert.ok(r.warnings.some((w) => /VGS > 0|JFET/i.test(w)));
});

test('Model limit: d-MOSFET VGS above |VP| is not accepted', () => {
  const r = analyzeCase({
    device: CASES.EE04.device,
    circuit: { ...CASES.EE04.circuit, vg: 5 }, // |VP| = 4 V
  });
  assert.equal(r.status, 'NO_PHYSICAL_ROOT');
  assert.ok(r.warnings.some((w) => /VGS|Shockley/i.test(w)));
});

test('ER-01 / Sensitivity: changing current inputs moves Q (no stale results)', () => {
  // EE02: increasing RS moves bias line and Q
  const base = analyzeCase(CASES.EE02);
  const moreRs = analyzeCase({ device: CASES.EE02.device, circuit: { ...CASES.EE02.circuit, rs: 2 } });
  assert.ok(moreRs.selected.idq < base.selected.idq, 'IDQ should decrease with larger RS');
  assert.ok(moreRs.selected.vgsq < base.selected.vgsq, 'VGSQ should become more negative');
  approx(moreRs.selected.idq, 1.21922359, 1e-4, 'EE02 RS=2 IDQ');

  // EE03: changing R2 changes VG and Q
  const moreR2 = analyzeCase({ device: CASES.EE03.device, circuit: { ...CASES.EE03.circuit, r2: 200 } });
  assert.ok(moreR2.selected.vg > base.selected.vg || moreR2.selected.vg > 3);
  assert.notEqual(moreR2.selected.idq, analyzeCase(CASES.EE03).selected.idq);

  // EE01 fixed bias with RS > 0 also depends on RS
  const f1 = analyzeCase({ device: CASES.EE01.device, circuit: { ...CASES.EE01.circuit, rs: 0.5 } });
  assert.equal(f1.status, 'MODEL_VALID');
  assert.ok(f1.selected.idq < 2.0);
  verifyEquations(f1, 'EE01 with RS=0.5');
});

test('Input validation rejects invalid/unphysical parameters', () => {
  assert.throws(() => solveOperatingPoint({ type: 'jfet', idss: 8, vp: 4 }, CASES.EE02.circuit), ValidationError);
  assert.throws(() => solveOperatingPoint({ type: 'jfet', idss: 0, vp: -4 }, CASES.EE02.circuit), ValidationError);
  assert.throws(() => solveOperatingPoint({ type: 'emos', vt: 2, k: 0 }, CASES.EE07.circuit), ValidationError);
  assert.throws(() => analyzeCase({ device: CASES.EE02.device, circuit: { ...CASES.EE02.circuit, vdd: NaN } }), ValidationError);
  assert.throws(() => analyzeCase({ device: CASES.EE02.device, circuit: { ...CASES.EE02.circuit, rs: -1 } }), ValidationError);
  assert.throws(() => analyzeCase({ device: CASES.EE02.device, circuit: { ...CASES.EE02.circuit, mode: 'self', rs: 0 } }), ValidationError);
  assert.throws(() => analyzeCase({ device: CASES.EE08.device, circuit: { ...CASES.EE08.circuit, r1: 0 } }), ValidationError);
  assert.throws(() => analyzeCase({ device: CASES.EE09.device, circuit: { ...CASES.EE09.circuit, rs: 1 } }), ValidationError);
});

test('Graph data: transfer curve, bias line and drain load line are consistent with Q', () => {
  for (const key of Object.keys(CASES)) {
    const r = analyzeCase(CASES[key]);
    assert.ok(r.curve.vgs.length >= 100, `${key}: transfer samples`);
    assert.ok(r.load.vds.length >= 100, `${key}: load samples`);
    assert.equal(r.load.vds[0], 0, `${key}: load line origin`);
    approx(r.load.vds.at(-1), r.circuit.vdd, 1e-9, `${key}: load line VDD intercept`);
    approx(r.load.id[0], r.circuit.vdd / (r.circuit.rd + r.circuit.rs), 1e-9, `${key}: load line ID intercept`);
    approx(r.load.id.at(-1), 0, 1e-9, `${key}: load line zero-current intercept`);

    // Q must lie on the drain load line and on both device & bias equations
    const idFromLoad = (r.circuit.vdd - r.selected.vds) / (r.circuit.rd + r.circuit.rs);
    approx(r.selected.idq, idFromLoad, 1e-4, `${key}: Q on load line`);
    approx(r.selected.idq, deviceCurrent(r.selected.vgsq, r.device), 1e-4, `${key}: Q on transfer`);
    const idBias = biasCurrentFromVgs(r.selected.vgsq, r.circuit);
    if (idBias !== null) approx(r.selected.idq, idBias, 1e-4, `${key}: Q on bias line`);
  }
});
