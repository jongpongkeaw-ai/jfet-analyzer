/* -------------------- UI -------------------- */
const $ = (id) => document.getElementById(id);
const fields = ['vdd','vg','rd','rs','rg','r1','r2','idss','vp','vt','k','deviceType','mode','caseId'];
const presetSel = $('preset');

function initPresets() {
  const cases = referenceCases();
  presetSel.innerHTML = '';
  $('quickPresets').innerHTML = '';
  for (const [key, c] of Object.entries(cases)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = c.label;
    presetSel.appendChild(opt);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.case = key;
    btn.textContent = key;
    btn.title = c.label;
    btn.addEventListener('click', () => { presetSel.value = key; loadPreset(key); });
    $('quickPresets').appendChild(btn);
  }
  presetSel.value = 'EE02';
  $('presetNote').textContent = cases.EE02.note;
}

function getFormInput() {
  const type = $('deviceType').value;
  const mode = $('mode').value;
  const device = { type };
  if (type === 'jfet' || type === 'dmos') {
    device.idss = parseFloat($('idss').value);
    device.vp = parseFloat($('vp').value);
  } else {
    device.vt = parseFloat($('vt').value);
    device.k = parseFloat($('k').value);
  }
  const circuit = {
    mode,
    vdd: parseFloat($('vdd').value),
    rd: parseFloat($('rd').value),
    rs: parseFloat($('rs').value),
    rg: parseFloat($('rg').value),
    vg: parseFloat($('vg').value),
    r1: parseFloat($('r1').value),
    r2: parseFloat($('r2').value),
  };
  return { device, circuit, caseId: $('caseId').value };
}

function setForm(input, caseId) {
  $('deviceType').value = input.device.type;
  $('mode').value = input.circuit.mode;
  if (caseId) $('caseId').value = caseId;
  $('vdd').value = input.circuit.vdd ?? '';
  $('vg').value = input.circuit.vg ?? 0;
  $('rd').value = input.circuit.rd ?? 0;
  $('rs').value = input.circuit.rs ?? 0;
  $('rg').value = input.circuit.rg ?? 1000;
  $('r1').value = input.circuit.r1 ?? 100;
  $('r2').value = input.circuit.r2 ?? 100;
  $('idss').value = input.device.idss ?? 8;
  $('vp').value = input.device.vp ?? -4;
  $('vt').value = input.device.vt ?? 2;
  $('k').value = input.device.k ?? 1;
  syncVisibility();
}

function syncVisibility() {
  const type = $('deviceType').value;
  const mode = $('mode').value;
  $('jfetParams').style.display = (type === 'emos') ? 'none' : '';
  $('emosParams').style.display = (type === 'emos') ? '' : 'none';
  $('vg').disabled = !(mode === 'fixed');
  $('r1').disabled = !(mode === 'divider');
  $('r2').disabled = !(mode === 'divider');
  $('rs').disabled = (mode === 'feedback');
  if (mode === 'feedback') $('rs').value = 0;
  // suggest case id
  syncCaseId();
}

function syncCaseId() {
  const type = $('deviceType').value;
  const mode = $('mode').value;
  const map = {
    'jfet|fixed':'EE01','jfet|self':'EE02','jfet|divider':'EE03',
    'dmos|fixed':'EE04','dmos|self':'EE05','dmos|divider':'EE06',
    'emos|fixed':'EE07','emos|divider':'EE08','emos|feedback':'EE09'
  };
  const id = map[type+'|'+mode];
  if (id) $('caseId').value = id;
}

function loadPreset(key) {
  const cases = referenceCases();
  const c = cases[key];
  if (!c) return;
  setForm({device:c.device, circuit:c.circuit}, key);
  presetSel.value = key;
  $('presetNote').textContent = c.note || '';
  for (const b of $('quickPresets').querySelectorAll('button')) b.classList.toggle('active', b.dataset.case === key);
  render();
}

function statusClass(status) {
  if (status === 'MODEL_VALID') return 'ok';
  if (status === 'CUTOFF' || status === 'REGION_INVALID' || status === 'NO_PHYSICAL_ROOT') return 'warn';
  return 'bad';
}

function fmt(x, d=4) {
  if (!Number.isFinite(x)) return '-';
  const p = Math.pow(10,d); return (Math.round(x*p)/p).toString();
}

function render() {
  const input = getFormInput();
  let result;
  try {
    result = analyzeCase(input);
  } catch (e) {
    $('statusBox').className = 'status bad';
    $('statusBox').textContent = 'INPUT_INVALID: ' + (e.message || String(e));
    $('resultKv').innerHTML = '';
    $('warnings').innerHTML = '';
    $('steps').innerHTML = '';
    drawEmptyPlots(e.message || String(e));
    renderSchematicFallback(input);
    renderSummaryTable(input, null, e);
    return;
  }
  window.__lastResult = result;

  const box = $('statusBox');
  box.className = 'status ' + statusClass(result.status);
  box.innerHTML = `<b>${result.status}</b> <span class="pill">${$('caseId').value}</span><br>${escapeHtml(result.note)}`;

  const s = result.selected;
  const kv = [
    ['ชนิดอุปกรณ์', labelDevice(result.device)],
    ['วงจร Bias', labelMode(result.circuit.mode)],
    ['IDQ', s ? fmt(s.idq,6)+' mA' : '-'],
    ['VGSQ', s ? fmt(s.vgsq,6)+' V' : '-'],
    ['VDSQ', s ? fmt(s.vds,6)+' V' : '-'],
    ['VG', s ? fmt(s.vg,6)+' V' : (result.circuit.mode==='divider'?fmt(result.circuit.vg,6)+' V':'-')],
    ['VS', s ? fmt(s.vs,6)+' V' : '-'],
    ['VD', s ? fmt(s.vd,6)+' V' : '-'],
    ['Model/Region', s ? s.regionMessage : (result.warnings[0]||'-')],
  ];
  $('resultKv').innerHTML = kv.map(([k,v]) => `<div class="k">${escapeHtml(k)}</div><div class="v">${escapeHtml(String(v))}</div>`).join('');

  $('warnings').innerHTML = result.warnings.length ? `<ul class="warnlist">${result.warnings.map(w=>`<li>${escapeHtml(w)}</li>`).join('')}</ul>` : '<p class="small" style="margin-top:8px;color:#2f6a57">ไม่มี warning เพิ่มเติม</p>';

  $('steps').innerHTML = buildSteps(result);
  $('learning').innerHTML = buildLearning();
  drawTransferPlot(result);
  drawLoadPlot(result);
  renderSchematic(result);
  renderSummaryTable(input, result, null);
}
function labelDevice(d){
  if(d.type==='jfet') return `JFET (IDSS=${fmt(d.idss)} mA, VP=${fmt(d.vp)} V)`;
  if(d.type==='dmos') return `d-MOSFET (IDSS=${fmt(d.idss)} mA, VP=${fmt(d.vp)} V)`;
  return `e-MOSFET (VT=${fmt(d.vt)} V, K=${fmt(d.k)} mA/V²)`;
}
function labelMode(m){
  return ({fixed:'Fixed Bias',self:'Self-Bias',divider:'Voltage-Divider Bias',feedback:'Drain-to-Gate Feedback (RG)'})[m]||m;
}
function escapeHtml(s){return String(s).replace(/[&<>"]/g,c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));}

function buildSteps(result){
  const d=result.device, c=result.circuit, s=result.selected;
  const lines=[];
  if(d.type==='jfet' || d.type==='dmos'){
    lines.push(`<div class="eq">โมเดล Shockley: I_D = I_DSS (1 - V_{GS}/V_P)^2 = ${fmt(d.idss)}(1 - V_{GS}/(${fmt(d.vp)}))^2</div>`);
    lines.push(`<div class="small">ช่วงใช้งานโมเดล: JFET ต้อง V_GS <= 0; d-MOSFET อาจมี V_GS บวกได้ แต่ยังต้องตรวจ V_DS >= V_GS - V_P.</div>`);
  } else {
    lines.push(`<div class="eq">โมเดล Square-law (e-MOSFET): I_D = K (V_{GS}-V_T)^2 = ${fmt(d.k)}(V_{GS}-${fmt(d.vt)})^2, เงื่อนไขนำกระแส V_{GS} > V_T</div>`);
  }
  if(c.mode==='fixed') lines.push(`<div class="eq">Fixed Bias: V_S = I_D*R_S = I_D*${fmt(c.rs)} , V_GS = V_G - V_S = ${fmt(c.vg)} - I_D*${fmt(c.rs)}</div>`);
  if(c.mode==='self') lines.push(`<div class="eq">Self-Bias: V_G = 0, V_S = I_D*R_S, V_GS = V_G - V_S = -I_D*R_S = -I_D*${fmt(c.rs)}</div>`);
  if(c.mode==='divider') lines.push(`<div class="eq">Voltage Divider: V_G = V_DD*R2/(R1+R2) = ${fmt(c.vdd)}*${fmt(c.r2)}/(${fmt(c.r1)}+${fmt(c.r2)}) = ${fmt(c.vg)} V</div><div class="eq">V_{GS} = V_G - I_D*R_S = ${fmt(c.vg)} - I_D*${fmt(c.rs)}</div>`);
  if(c.mode==='feedback') lines.push(`<div class="eq">Drain-to-Gate Feedback (I_G≈0, R_S=0): V_GS ≈ V_D = V_DD - I_D*R_D = ${fmt(c.vdd)} - I_D*${fmt(c.rd)}</div>`);
  lines.push(`<div class="eq">Load line: V_{DS} = V_DD - I_D*(R_D + R_S) = ${fmt(c.vdd)} - I_D*(${fmt(c.rd)} + ${fmt(c.rs)})</div>`);
  if(s){
    lines.push(`<div class="eq">แทนค่าที่จุดตัด: I_DQ=${fmt(s.idq,6)} mA, V_GSQ=${fmt(s.vgsq,6)} V</div>`);
    lines.push(`<div class="eq">V_S=I_DQ*R_S=${fmt(s.idq,6)}*${fmt(c.rs)}=${fmt(s.vs,6)} V, V_D=V_DD-I_DQ*R_D=${fmt(c.vdd)}-${fmt(s.idq,6)}*${fmt(c.rd)}=${fmt(s.vd,6)} V, V_DS=V_D-V_S=${fmt(s.vds,6)} V</div>`);
    if(d.type==='emos') lines.push(`<div class="eq">ตรวจ Saturation: V_DS >= V_GS - V_T ? ${fmt(s.vds,6)} >= ${fmt(s.vgsq-d.vt,6)} => ${s.regionOk ? 'ผ่าน' : 'ไม่ผ่าน/ต้องเตือน'}</div>`);
    else lines.push(`<div class="eq">ตรวจ Saturation: V_DS >= V_GS - V_P ? ${fmt(s.vds,6)} >= ${fmt(s.vgsq-d.vp,6)} => ${s.regionOk ? 'ผ่าน' : 'ไม่ผ่าน/ต้องเตือน'}</div>`);
  } else {
    lines.push(`<div class="small">ไม่พบรากทางฟิสิกส์ที่เลือกได้: ${escapeHtml(result.warnings.join(' | '))}</div>`);
  }
  lines.push(`<p class="small">หมายเหตุ: ระบบแก้จุดตัดด้วย numerical root finding (scan + bisection) จากสมการอุปกรณ์ร่วมกับสมการ bias แล้วคัดเฉพาะรากที่สอดคล้องกับโมเดล/ทิศทางทางไฟฟ้า.</p>`);
  return lines.join('');
}

function buildLearning(){
  return `
  <ol>
    <li><b>จุดตัด Transfer Characteristic กับ Bias Line ให้ผลอะไร?</b> ให้จุดทำงาน DC (Q-point) คือค่า <code>V_GSQ</code> และ <code>I_DQ</code> ที่สอดคล้องทั้งคุณสมบัติอุปกรณ์และข้อจำกัดของวงจรไบอัสพร้อมกัน.</li>
    <li><b>ทำไม e-MOSFET ต้องพิจารณา V<sub>T</sub> และ Gate Bias ต่างจาก JFET?</b> เพราะ e-MOSFET ต้องมี <code>V_GS > V_T</code> จึงจะเหนี่ยวนำช่องทางและนำกระแส (ถ้าไม่ถึงจะ cutoff) ส่วน JFET เป็น depletion device ที่มีช่องทางเดิมและมักทำงานกับ <code>V_GS <= 0</code> (N-channel) โดย <code>V_P</code> เป็นจุด pinch-off.</li>
    <li><b>การเปลี่ยน R<sub>S</sub> ส่งผลต่อเส้น Bias และ Q อย่างไร?</b> สำหรับ Self/Divider เมื่อเพิ่ม R<sub>S</sub> ความชันเชิงลบของความสัมพันธ์ <code>V_GS = V_G - I_D*R_S</code> ทำให้จุดตัดเลื่อนไปทาง <code>I_D</code> ลดลง (โดยทั่วไป) และทำให้ Q เสถียรขึ้นจาก negative feedback; ถ้าลด R<sub>S</sub> กระแส Q มักเพิ่มขึ้น.</li>
    <li><b>Feedback Bias และ Self-Bias ต่างกันอย่างไรในการกำหนด V<sub>GS</sub>?</b> Self-Bias ใช้แรงดันตกคร่อม <code>R_S</code> ทำให้ <code>V_GS = -I_D R_S</code> (Gate ที่กราวด์) ส่วน Drain-to-Gate Feedback ใช้แรงดัน drain ป้อนกลับผ่าน <code>R_G</code> (I_G≈0) ทำให้ <code>V_GS ≈ V_D = V_DD - I_D R_D</code>.</li>
    <li><b>ทำไมผล Q จากสมการเดียวอาจไม่ใช่ Q ที่ใช้งานได้จริง?</b> เพราะต้องผ่านเงื่อนไข operating region ด้วย (เช่น <code>V_DS >= V_GS-V_P</code> หรือ <code>V_DS >= V_GS-V_T</code>), ต้องเป็นรากทางฟิสิกส์ (ไม่ใช่รากนอกช่วง), และไม่อยู่ใน cutoff หรือได้ VDS เป็นลบจากการเลือก VDD/โหลดที่ไม่เหมาะสม.</li>
  </ol>`;
}
function drawEmptyPlots(msg){
  $('plotTransfer').innerHTML = svgMessage(msg);
  $('plotLoad').innerHTML = svgMessage(msg);
  $('legendA').textContent = '';
  $('legendB').textContent = '';
}
function svgMessage(msg){
  return `<rect x="0" y="0" width="760" height="460" fill="#fff"/><text x="380" y="230" text-anchor="middle" fill="#a33" font-size="18">${escapeHtml(msg)}</text>`;
}

function makePlot(svgId, cfg){
  const W=760,H=460,m={l:70,r:25,t:35,b:55};
  const iw=W-m.l-m.r, ih=H-m.t-m.b;
  const {xmin,xmax,ymin,ymax,xLabel,yLabel,title,series,annotations} = cfg;
  const x = v => m.l + (v-xmin)/(xmax-xmin||1)*iw;
  const y = v => m.t + ih - (v-ymin)/(ymax-ymin||1)*ih;
  const xticks = ticks(xmin,xmax,6);
  const yticks = ticks(ymin,ymax,6);
  let out = `<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`;
  out += `<text x="${m.l}" y="22" font-size="16" font-weight="700" fill="#17344b">${escapeHtml(title||'')}</text>`;
  // grid
  out += `<g stroke="#e4edf2" stroke-width="1">`;
  for(const t of yticks){ out += `<line x1="${m.l}" y1="${y(t)}" x2="${W-m.r}" y2="${y(t)}"/>`; }
  for(const t of xticks){ out += `<line x1="${x(t)}" y1="${m.t}" x2="${x(t)}" y2="${m.t+ih}"/>`; }
  out += `</g>`;
  // axes
  out += `<g stroke="#6f8795" stroke-width="1.5"><line x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${m.t+ih}"/><line x1="${m.l}" y1="${m.t+ih}" x2="${W-m.r}" y2="${m.t+ih}"/></g>`;
  // ticks labels
  out += `<g fill="#4f6878" font-size="12">`;
  for(const t of xticks){ out += `<text x="${x(t)}" y="${H-18}" text-anchor="middle">${fmtTick(t)}</text>`; }
  for(const t of yticks){ out += `<text x="${m.l-8}" y="${y(t)+4}" text-anchor="end">${fmtTick(t)}</text>`; }
  out += `</g>`;
  out += `<text x="${m.l+iw/2}" y="${H-4}" text-anchor="middle" font-size="13" fill="#17344b">${escapeHtml(xLabel)}</text>`;
  out += `<text transform="translate(18 ${m.t+ih/2}) rotate(-90)" text-anchor="middle" font-size="13" fill="#17344b">${escapeHtml(yLabel)}</text>`;
  // series
  for(const s of series){
    const pts = s.points.map(p=>`${x(p[0]).toFixed(2)},${y(p[1]).toFixed(2)}`).join(' ');
    if(s.type==='polyline') out += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="${s.width||2.5}" stroke-dasharray="${s.dash||''}"/>`;
    if(s.type==='points'){
      for(const p of s.points){ out += `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="${s.r||4}" fill="${s.color}" stroke="#fff" stroke-width="1.5"/>`; }
    }
  }
  for(const a of (annotations||[])){
    if(a.type==='vline') out += `<line x1="${x(a.x)}" y1="${m.t}" x2="${x(a.x)}" y2="${m.t+ih}" stroke="${a.color}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    if(a.type==='hline') out += `<line x1="${m.l}" y1="${y(a.y)}" x2="${W-m.r}" y2="${y(a.y)}" stroke="${a.color}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    if(a.type==='label') out += `<text x="${x(a.x)}" y="${y(a.y)}" font-size="12" fill="${a.color||'#17344b'}" dx="6" dy="-6">${escapeHtml(a.text)}</text>`;
  }
  $(svgId).innerHTML = out;
}

function ticks(min,max,count){
  if(!Number.isFinite(min)||!Number.isFinite(max)||min===max){min=0;max=1;}
  if(max<min){[min,max]=[max,min];}
  const span=max-min; const step = nice(span/(count||5));
  const start = Math.ceil(min/step)*step;
  const out=[];
  for(let v=start; v<=max+step*0.5; v+=step){ out.push(Math.abs(v)<1e-12?0:+v.toFixed(10)); }
  if(out.length<2) return [min,max];
  return out;
}
function nice(x){
  const pow=Math.pow(10, Math.floor(Math.log10(Math.abs(x)||1)));
  const f=(Math.abs(x)||1)/pow;
  let nf=1; if(f<=1) nf=1; else if(f<=2) nf=2; else if(f<=5) nf=5; else nf=10;
  return nf*pow;
}
function fmtTick(v){
  const a=Math.abs(v);
  if(a>=100) return v.toFixed(0);
  if(a>=10) return v.toFixed(1).replace(/\.0$/,'');
  if(a>=1) return v.toFixed(2).replace(/0+$/,'').replace(/\.$/,'');
  return v.toFixed(3).replace(/0+$/,'').replace(/\.$/,'');
}

function drawTransferPlot(result){
  const d=result.device, c=result.circuit, s=result.selected;
  const curve=result.curve;
  const bias=result.bias;
  const xs=curve.vgs, ys=curve.id;
  const biasPts = bias.id.map((y, i) => [bias.vgs[i], y]).filter((p) => Number.isFinite(p[1]) && p[1] >= 0);
  const xCandidates = [...xs, ...biasPts.map((p) => p[0]), ...(s ? [s.vgsq] : [])];
  const yCandidates = [...ys, ...biasPts.map((p) => p[1]), ...(s ? [s.idq] : [])];
  const xMin = Math.min(...xCandidates);
  const xMax = Math.max(...xCandidates);
  const yMax = Math.max(...yCandidates, 1) * 1.15;
  const series=[
    {type:'polyline', color:'#0b7a70', width:2.8, points: xs.map((x,i)=>[x,ys[i]])},
  ];
  if(bias.vertical){
    series.push({type:'polyline', color:'#c96a2b', width:2.4, points: biasPts.filter((p) => p[1] <= yMax)});
  } else {
    // Draw only the physical portion of the bias line (ID >= 0)
    const bpts = biasPts.filter((p) => p[1] <= yMax);
    series.push({type:'polyline', color:'#c96a2b', width:2.4, points:bpts});
  }
  if(s){ series.push({type:'points', color:'#17344b', r:5, points:[[s.vgsq, s.idq]]}); }
  makePlot('plotTransfer',{
    title:'Transfer Characteristic + Bias Relation',
    xLabel:'VGS (V)', yLabel:'ID (mA)',
    xmin:xMin, xmax:xMax, ymin:0, ymax:yMax,
    series,
    annotations: s ? [
      {type:'vline',x:s.vgsq,color:'#9aaeb8'},
      {type:'hline',y:s.idq,color:'#9aaeb8'},
      {type:'label',x:s.vgsq,y:s.idq,color:'#17344b',text:`Q (${fmt(s.vgsq,3)} V, ${fmt(s.idq,3)} mA)`}
    ] : []
  });
  $('legendA').innerHTML = `<span style="color:#0b7a70;font-weight:700">■</span> Transfer curve (${d.type==='emos'?'Square-law':'Shockley'}) &nbsp; <span style="color:#c96a2b;font-weight:700">■</span> Bias line/relation (${labelMode(c.mode)}) &nbsp; <span style="color:#17344b;font-weight:700">●</span> Q-point`;
}

function drawLoadPlot(result){
  const c=result.circuit, s=result.selected;
  const load=result.load;
  const yMax=Math.max(load.idMax, s?s.idq:0, 1)*1.2;
  const xMax=Math.max(c.vdd, s?s.vds:0, 1)*1.05;
  const series=[
    {type:'polyline', color:'#3f6ea6', width:2.8, points: load.vds.map((x,i)=>[x,load.id[i]])}
  ];
  if(s){ series.push({type:'points', color:'#17344b', r:5, points:[[s.vds, s.idq]]}); }
  makePlot('plotLoad',{
    title:'DC Drain Load Line',
    xLabel:'VDS (V)', yLabel:'ID (mA)',
    xmin:0, xmax:xMax, ymin:0, ymax:yMax,
    series,
    annotations: s ? [
      {type:'vline',x:s.vds,color:'#9aaeb8'},
      {type:'hline',y:s.idq,color:'#9aaeb8'},
      {type:'label',x:s.vds,y:s.idq,color:'#17344b',text:`Q (${fmt(s.vds,3)} V, ${fmt(s.idq,3)} mA)`}
    ] : []
  });
  $('legendB').innerHTML = `<span style="color:#3f6ea6;font-weight:700">■</span> DC load line: VDS = VDD - ID(RD+RS) &nbsp; <span style="color:#17344b;font-weight:700">●</span> Q-point จากผลคำนวณจริง`;
}
function renderSchematic(result){
  const d=result.device, c=result.circuit, s=result.selected;
  const W=760,H=420;
  const isMos = d.type !== 'jfet';
  const mode = c.mode;
  // coordinates
  const xG=170, xD=430, yTop=60, yBot=360;
  const yG=210, yD=155, yS=265;
  const parts=[];
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`);
  parts.push(`<text x="20" y="28" font-size="16" font-weight="700" fill="#17344b">${escapeHtml(labelDevice(d))} — ${escapeHtml(labelMode(mode))}</text>`);
  // VDD rail
  parts.push(line(100,yTop,640,yTop)); parts.push(text(320,yTop-8,'VDD = '+fmt(c.vdd)+' V','middle'));
  // Ground rail
  parts.push(line(100,yBot,640,yBot)); parts.push(text(320,yBot+22,'GND (0 V)','middle'));
  // RD
  parts.push(line(xD,yTop,xD,yTop+10));
  parts.push(resistor(xD,yTop+10,xD,yD-12,'RD='+fmt(c.rd)+' kΩ','right'));
  parts.push(line(xD,yD-12,xD,yD));
  // Drain node to device
  parts.push(line(xD,yD,430,yD));
  // Device symbol
  parts.push(deviceSymbol(430,210,d));
  // Source to RS to ground
  parts.push(line(430,yS,430,yS+10));
  if(mode==='feedback'){
    parts.push(line(430,yS+10,430,yBot)); parts.push(text(445,yS+45,'RS=0','start'));
  } else {
    parts.push(resistor(430,yS+10,430,yBot-10,'RS='+fmt(c.rs)+' kΩ','right'));
    parts.push(line(430,yBot-10,430,yBot));
  }
  // Gate wiring by mode
  parts.push(line(xG,yG,390,yG)); // gate lead
  if(mode==='fixed'){
    // VG source to gate, source side to ground
    parts.push(line(xG,yG,xG,yG-40));
    parts.push(dcSource(xG,yG-40,xG,yBot-80,'VGG='+fmt(c.vg)+' V', c.vg));
    parts.push(line(xG,yBot-80,xG,yBot));
    parts.push(text(xG+15,yG-55,'Fixed gate bias','start'));
  } else if(mode==='self'){
    parts.push(line(xG,yG,xG,yG+25));
    parts.push(resistor(xG,yG+25,xG,yBot-10,'RG='+fmt(c.rg)+' kΩ','left'));
    parts.push(line(xG,yBot-10,xG,yBot));
    parts.push(text(xG-65,yG-10,'V_G≈0 (via RG)','start'));
  } else if(mode==='divider'){
    // R1 from VDD to gate node
    parts.push(line(xG,yTop,xG,yTop+10));
    parts.push(resistor(xG,yTop+10,xG,yG-25,'R1='+fmt(c.r1)+' kΩ','left'));
    parts.push(line(xG,yG-25,xG,yG));
    // R2 from gate node to ground
    parts.push(line(xG,yG,xG,yG+25));
    parts.push(resistor(xG,yG+25,xG,yBot-10,'R2='+fmt(c.r2)+' kΩ','left'));
    parts.push(line(xG,yBot-10,xG,yBot));
    parts.push(text(40,yG-10,'V_G=VDD*R2/(R1+R2)','start'));
  } else if(mode==='feedback'){
    // RG from drain node to gate node
    parts.push(node(xD,yD));
    parts.push(line(xD,yD,xD,yD-70));
    parts.push(line(xD,yD-70,xG,yD-70));
    parts.push(resistor(xG,yD-70,xG,yG-20,'RG='+fmt(c.rg)+' kΩ','left'));
    parts.push(line(xG,yG-20,xG,yG));
    parts.push(text(40,yD-78,'Drain-to-Gate feedback','start'));
  }
  // Nodes and labels
  parts.push(node(xD,yD)); parts.push(node(430,yS)); parts.push(node(xG,yG));
  parts.push(text(xD+10,yD-10,'D','start','#103658')); parts.push(text(445,yG+5,'G','start','#103658')); parts.push(text(445,yS+20,'S','start','#103658'));
  if(s){
    parts.push(text(560,yD,`VD=${fmt(s.vd)} V`,'start'));
    parts.push(text(560,yG,`VG=${fmt(s.vg)} V`,'start'));
    parts.push(text(560,yS+10,`VS=${fmt(s.vs)} V`,'start'));
    parts.push(text(560,yS+40,`VDS=${fmt(s.vds)} V, ID=${fmt(s.idq)} mA`,'start','#0b5f52'));
  }
  // output labels
  parts.push(text(560,95,`VGS=${s?fmt(s.vgsq)+' V':'-'}`,'start'));
  parts.push(text(560,120,`ID=${s?fmt(s.idq)+' mA':'-'}`,'start'));
  $('schematic').innerHTML = parts.join('');
  $('schematicNote').innerHTML = mode==='feedback'
    ? 'EE09: Drain ต่อกลับไป Gate ผ่าน RG (I_G≈0) ทำให้ V_GS≈V_D, Source ลงกราวด์ (RS=0).'
    : (mode==='self' ? 'Self-bias: Gate ลงกราวด์ผ่าน RG (DC current ≈ 0) และ Source มี RS สร้าง V_GS เป็นลบ.' : (mode==='divider' ? 'Voltage divider: R1/R2 ตั้ง VG แล้ว RS สร้าง VS เพื่อกำหนด V_GS = V_G - I_D*R_S.' : 'Fixed bias: ตั้ง VG โดยตรง (เทียบกราวด์) และ VS จาก RS (ถ้ามี).'));
}

function renderSchematicFallback(input){
  const fake={device:validateDeviceSafe(input.device),circuit:validateCircuitSafe(input.circuit),selected:null};
  if(fake.device && fake.circuit) renderSchematic(fake); else $('schematic').innerHTML=svgMessage('Schematic unavailable');
}
function validateDeviceSafe(d){ try{ return validateDevice(d);}catch(e){return null;} }
function validateCircuitSafe(c){ try{ return validateCircuit(c);}catch(e){return null;} }

function line(x1,y1,x2,y2,col='#456'){return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="2" fill="none"/>`;}
function text(x,y,t,anchor='start',fill='#365',size=13){return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${escapeHtml(t)}</text>`;}
function node(x,y){return `<circle cx="${x}" cy="${y}" r="3.5" fill="#17344b"/>`;}
function resistor(x1,y1,x2,y2,label,side){
  const vert = Math.abs(x2-x1) < Math.abs(y2-y1);
  let p='';
  if(vert){
    const mid=(y1+y2)/2, len=y2-y1, s=Math.sign(len)||1;
    const top=mid-28*s, bot=mid+28*s;
    p += line(x1,y1,x1,top);
    p += `<polyline points="${x1},${top} ${x1-8},${top+6*s} ${x1+8},${top+14*s} ${x1-8},${top+22*s} ${x1+8},${top+30*s} ${x1-8},${top+38*s} ${x1+8},${top+46*s} ${x1},${bot}" fill="none" stroke="#456" stroke-width="2"/>`;
    p += line(x1,bot,x2,y2);
    const lx = side==='left'? x1-14 : x1+14;
    const an = side==='left'?'end':'start';
    p += text(lx,mid+4,label,an);
  } else {
    const mid=(x1+x2)/2; p+=line(x1,y1,mid-28,y1); p+=line(mid+28,y1,x2,y2);
    p += `<polyline points="${mid-28},${y1} ${mid-22},${y1-8} ${mid-14},${y1+8} ${mid-6},${y1-8} ${mid+2},${y1+8} ${mid+10},${y1-8} ${mid+18},${y1+8} ${mid+28},${y1}" fill="none" stroke="#456" stroke-width="2"/>`;
    p += text(mid,y1-12,label,'middle');
  }
  return p;
}
function dcSource(x1,y1,x2,y2,labelText,voltage){
  // Polarity at the top terminal follows the sign of the voltage relative to GND.
  const mid=(y1+y2)/2;
  const topSign = (voltage < 0) ? '−' : '+';
  const botSign = (voltage < 0) ? '+' : '−';
  let p='';
  p+=line(x1,y1,x1,mid-18);
  p+=`<circle cx="${x1}" cy="${mid}" r="18" fill="#fff" stroke="#456" stroke-width="2"/>`;
  p+=text(x1,mid-4,topSign,'middle','#456',14);
  p+=text(x1,mid+12,botSign,'middle','#456',14);
  p+=line(x1,mid+18,x2,y2);
  p+=text(x1+24,mid+4,labelText,'start');
  return p;
}
function deviceSymbol(x,y,device){
  const isMos = device.type!=='jfet';
  let p='';
  // vertical channel
  p+=line(x,y-40,x,y+40);
  // drain/source leads
  p+=line(x,y-40,x,y-55); // up to drain
  p+=line(x,y+40,x,y+55); // down to source
  // gate plate/lead
  if(isMos){
    p+=line(x-12,y-28,x-12,y+28); // gate plate
    p+=line(x-40,y,x-12,y);
    // enhancement dashed channel? represent enhancement with broken channel segments
    if(device.type==='emos'){
      // draw gaps to hint enhancement
      p+=`<line x1="${x-2}" y1="${y-35}" x2="${x-2}" y2="${y-15}" stroke="#456" stroke-width="2"/>`;
      p+=`<line x1="${x-2}" y1="${y-10}" x2="${x-2}" y2="${y+10}" stroke="#456" stroke-width="2"/>`;
      p+=`<line x1="${x-2}" y1="${y+15}" x2="${x-2}" y2="${y+35}" stroke="#456" stroke-width="2"/>`;
      p+=line(x-2,y-28,x-2,y+28,'#fff'); // mask
      p+=`<line x1="${x-2}" y1="${y-35}" x2="${x-2}" y2="${y-18}" stroke="#456" stroke-width="2"/>`;
      p+=`<line x1="${x-2}" y1="${y-8}" x2="${x-2}" y2="${y+8}" stroke="#456" stroke-width="2"/>`;
      p+=`<line x1="${x-2}" y1="${y+18}" x2="${x-2}" y2="${y+35}" stroke="#456" stroke-width="2"/>`;
    } else {
      // depletion: solid channel line
      p+=line(x-2,y-35,x-2,y+35);
    }
    // body arrow (N-channel pointing in)
    p+=`<polygon points="${x-2},${y} ${x-18},${y-5} ${x-18},${y+5}" fill="#456"/>`;
    p+=text(x+18,y+55, device.type==='emos'?'E-MOSFET':'D-MOSFET','start','#17344b',12);
  } else {
    // JFET: gate arrow to channel (N-channel)
    p+=line(x-40,y,x,y);
    p+=`<polygon points="${x},${y} ${x-14},${y-5} ${x-14},${y+5}" fill="#456"/>`;
    p+=text(x+18,y+55,'JFET','start','#17344b',12);
  }
  return p;
}


function renderSummaryTable(input, result, err){
  const rows=[];
  const d = err ? input.device : result.device;
  const c = err ? input.circuit : result.circuit;
  rows.push(['Case', $('caseId').value, 'EE01-EE09']);
  rows.push(['Device type', d.type, 'N-channel DC model']);
  rows.push(['Bias mode', c.mode, labelMode(c.mode)]);
  rows.push(['VDD', c.vdd, 'V']);
  rows.push(['RD', c.rd, 'kOhm']);
  rows.push(['RS', c.rs, 'kOhm']);
  rows.push(['RG', c.rg ?? '-', 'kOhm (IG ~ 0)']);
  if(c.mode==='fixed') rows.push(['VG (input)', c.vg, 'V']);
  if(c.mode==='divider'){ rows.push(['R1', c.r1,'kOhm']); rows.push(['R2', c.r2,'kOhm']); rows.push(['VG (divider)', result?result.circuit.vg:c.vg,'V']); }
  if(d.type==='jfet' || d.type==='dmos'){ rows.push(['IDSS', d.idss,'mA']); rows.push(['VP', d.vp,'V']); }
  else { rows.push(['VT', d.vt,'V']); rows.push(['K', d.k,'mA/V^2']); }

  if(err){
    rows.push(['Status','INPUT/ERROR', err.message || String(err)]);
  } else {
    const s=result.selected;
    rows.push(['Status', result.status, result.valid?'MODEL_VALID (passed checks)':'NOT VALID / WARNING']);
    rows.push(['IDQ', s?fmt(s.idq,6):'-','mA']);
    rows.push(['VGSQ', s?fmt(s.vgsq,6):'-','V']);
    rows.push(['VDSQ', s?fmt(s.vds,6):'-','V']);
    rows.push(['VG', s?fmt(s.vg,6):'-','V']);
    rows.push(['VS', s?fmt(s.vs,6):'-','V']);
    rows.push(['VD', s?fmt(s.vd,6):'-','V']);
    rows.push(['Region check', s?s.regionMessage:(result.warnings[0]||'-'), '']);
  }
  $('summaryTable').innerHTML = rows.map(r=>`<tr><td>${escapeHtml(String(r[0]))}</td><td>${escapeHtml(String(r[1]))}</td><td>${escapeHtml(String(r[2]))}</td></tr>`).join('');
}

$('btnLoad').addEventListener('click', ()=> loadPreset(presetSel.value));
$('btnCalc').addEventListener('click', render);
$('btnReset').addEventListener('click', ()=> loadPreset($('caseId').value || presetSel.value));
$('btnExample').addEventListener('click', ()=>{
  const mode=$('mode').value;
  if(mode==='fixed') $('vg').value = String(parseFloat($('vg').value) + 0.2);
  else if(mode==='feedback') $('rd').value = String(Math.max(0.2, parseFloat($('rd').value) * 0.9));
  else $('rs').value = String(Math.max(0.05, parseFloat($('rs').value) * 1.2));
  render();
});
presetSel.addEventListener('change', ()=>{ $('presetNote').textContent = referenceCases()[presetSel.value]?.note || ''; });
for(const id of ['deviceType','mode']) $(id).addEventListener('change', ()=>{ syncVisibility(); });
for(const id of ['vdd','vg','rd','rs','rg','r1','r2','idss','vp','vt','k','deviceType','mode','caseId']) {
  $(id).addEventListener('input', ()=>{ syncVisibility(); render(); });
  $(id).addEventListener('change', ()=>{ syncVisibility(); render(); });
}
initPresets();
loadPreset('EE02');
