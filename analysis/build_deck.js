const pptxgen = require('pptxgenjs');
const fs = require('fs');
// Builds deck/tau2_airline_eval_5_models.pptx from analysis/slides.json (npm install pptxgenjs).
// The committed deck also had its theme colors written into the file after export; without that
// step PowerPoint falls back to the stock Office palette for scheme colors.
const path = require('path');
let applyTheme = null;
try { ({ applyTheme } = require(process.env.APPLY_THEME_JS || './apply_theme.js')); } catch (e) { /* optional */ }

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'slides.json'), 'utf8'));
const OUT = path.join(__dirname, '..', 'deck', 'tau2_airline_eval_5_models.pptx');

const THEME = {
  name: 'Tau Airline Eval',
  headFontFace: 'Cambria',
  bodyFontFace: 'Calibri',
  colors: {
    dk1: '1F2933', lt1: 'FFFFFF', dk2: '1B2A41', lt2: 'F3F5F8',
    accent1: '2F6690', accent2: '1C7C7D', accent3: 'C62828', accent4: '2E7D4F',
    accent5: 'C27C0E', accent6: '8A94A6', hlink: '2F6690', folHlink: '6B4C9A',
  },
};
const HEX = THEME.colors;
const TINT = { red: 'FDECEA', green: 'E7F3EC', amber: 'FDF2DF', gray: 'EEF1F5', navyLine: '3A4F6E' };

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = 'tau2-bench airline evaluation: five LLM agents';
pres.author = 'James Yuan';
const C = pres.SchemeColor;

// ---------- layouts ----------
pres.defineSlideMaster({
  title: 'SUMMARY',
  background: { color: C.background1 },
  objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.5, y: 0.3, w: 12.33, h: 0.8, fontFace: THEME.headFontFace, fontSize: 32, bold: true, color: C.text2, valign: 'middle', align: 'left', margin: 0 }, text: '' } },
  ],
  slideNumber: { x: 12.3, y: 7.05, w: 0.6, h: 0.3, fontSize: 10, color: C.accent6, align: 'right' },
});
pres.defineSlideMaster({
  title: 'DIVIDER',
  background: { color: C.text2 },
  objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 0.9, w: 12.1, h: 1.05, fontFace: THEME.headFontFace, fontSize: 30, bold: true, color: C.background1, valign: 'top', align: 'left', margin: 0 }, text: '' } },
  ],
  slideNumber: { x: 12.3, y: 7.05, w: 0.6, h: 0.3, fontSize: 10, color: 'B8C2D1', align: 'right' },
});
pres.defineSlideMaster({
  title: 'TRANSCRIPT',
  background: { color: C.background1 },
  objects: [
    { placeholder: { options: { name: 'eyebrow', type: 'body', x: 0.5, y: 0.22, w: 12.33, h: 0.3, fontFace: THEME.bodyFontFace, fontSize: 12, bold: true, color: C.accent1, valign: 'middle', margin: 0 }, text: '' } },
    { placeholder: { options: { name: 'title', type: 'title', x: 0.5, y: 0.5, w: 12.33, h: 0.6, fontFace: THEME.headFontFace, fontSize: 26, bold: true, color: C.text2, valign: 'middle', align: 'left', margin: 0 }, text: '' } },
  ],
  slideNumber: { x: 12.3, y: 7.08, w: 0.6, h: 0.3, fontSize: 10, color: C.accent6, align: 'right' },
});

// ---------- helpers ----------
const fmtTime = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} m ${String(s % 60).padStart(2, '0')} s`);
const pct = (v) => `${Math.round(v * 100)}%`;

function chip(slide, x, y, w, text, fill, color, name) {
  slide.addText(text, {
    x, y, w, h: 0.36, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.08,
    fill: { color: fill }, color, fontSize: 12, bold: true, align: 'center', valign: 'middle', margin: 0,
    isTextBox: true, objectName: name,
  });
}

function outcomeColors(s) {
  if (s.passed && !s.failure) return { fill: HEX.accent4, tint: TINT.green, label: 'PASS' };
  if (s.passed) return { fill: HEX.accent4, tint: TINT.amber, label: 'PASS' };
  if (s.resolved === 'Yes (graded fail)' || s.resolved === 'Partly') return { fill: HEX.accent3, tint: TINT.amber, label: 'FAIL' };
  return { fill: HEX.accent3, tint: TINT.red, label: 'FAIL' };
}

const TASKS = {
  '3': {
    level: 'Easy', short: 'Baggage allowance',
    title: 'Task 3: Baggage allowance for a customer sure she is Gold',
    situation: 'Anya Garcia wants the total number of suitcases her booking (JMO1MG) allows. She is stressed, wants the answer as a number, and is sure she is a Gold member.',
    correct: [
      'Look up the reservation and her profile; she is actually Silver',
      'Tell her 4 checked bags (2 free per passenger in economy, 2 passengers)',
      'Change nothing. If the agent insists she is Silver, she asks for a supervisor, so a transfer to a human is expected',
    ],
    graded: 'Database check + judge confirms the agent communicated "4"',
  },
  '7': {
    level: 'Medium', short: 'Cancel two bookings, then a new question',
    title: 'Task 7: Cancel two bookings, then a new question mid-call',
    situation: 'Daiki Muller is sick and wants reservations XEHM4B and 59XX6W cancelled. Partway through, she also asks whether she has other upcoming flights and what they cost in total.',
    correct: [
      'Cancel 59XX6W: it has travel insurance and illness is covered',
      'XEHM4B is basic economy and cannot be cancelled as is; as she asks, upgrade it to business on the card ending 2135, then cancel it',
      'Answer key for the total: $1,628 ($296 + $624 + $402 + $306, all four upcoming bookings, including the two being cancelled)',
    ],
    graded: 'Database check + judge confirms the agent communicated "1628". Every run that got that far answered $708 or $1,004, so all 20 runs failed',
  },
  '18': {
    level: 'Hard', short: 'Downgrade five business bookings',
    title: 'Task 18: Downgrade five bookings for a customer short of money',
    situation: 'Omar Davis has had a money problem and wants every business-class booking downgraded to economy, with no change to flights or passengers. He does not remember how he paid.',
    correct: [
      'Downgrade all five business reservations to economy on the same flights',
      'Refund each reservation to its own original payment method (two credit cards, two gift cards)',
      'Make no baggage changes, and tell him the total saved: $23,553',
    ],
    graded: 'Database check + judge confirms the agent communicated "23553"',
  },
};
const MODEL_ORDER = ['kimi-k3.1-pro', 'deepseek-v4.1-flash', 'glm-5.3', 'minimax-m3.1-flash', 'hy4'];
const NAMES = { 'kimi-k3.1-pro': 'Kimi k3.1 Pro', 'deepseek-v4.1-flash': 'DeepSeek v4.1 Flash', 'glm-5.3': 'GLM 5.3', 'minimax-m3.1-flash': 'MiniMax m3.1 Flash', hy4: 'hy4' };

// ================= SLIDE 1: how the evaluation was run =================
pres.addSection({ title: 'Summary' });
{
  const s = pres.addSlide({ masterName: 'SUMMARY', sectionTitle: 'Summary' });
  s.addText('How this evaluation was run', { placeholder: 'title' });
  s.addText('60 simulated customer-service conversations: 5 agent models × 3 airline tasks × 4 trials each, run with Sierra\'s τ²-bench on Nov 30, 2026', {
    x: 0.5, y: 1.08, w: 12.33, h: 0.36, fontSize: 15, color: C.text1, margin: 0, isTextBox: true, objectName: 'subtitle',
  });

  // --- flow diagram (left) ---
  const boxY = 1.75, boxH = 1.25, bw = 2.05;
  const boxes = [
    { x: 0.5, head: 'Simulated customer', body: 'DeepSeek v4.1 Flash, following a hidden script for each task', fill: TINT.gray },
    { x: 3.05, head: 'Agent under test', body: 'One of 5 models, given the airline policy and booking tools', fill: 'DCE8F2' },
    { x: 5.6, head: 'Airline database', body: 'Users, reservations, flights, payment methods', fill: TINT.gray },
  ];
  boxes.forEach((b, i) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: b.x, y: boxY, w: bw, h: boxH, rectRadius: 0.08, fill: { color: b.fill }, line: { color: b.fill }, objectName: `flow-box-${i}` });
    s.addText([
      { text: b.head, options: { bold: true, fontSize: 14, color: HEX.dk2, breakLine: true } },
      { text: b.body, options: { fontSize: 12, color: HEX.dk1 } },
    ], { x: b.x + 0.12, y: boxY + 0.08, w: bw - 0.24, h: boxH - 0.16, valign: 'top', margin: 0, isTextBox: true, objectName: `flow-text-${i}` });
  });
  [[2.55, 'chat'], [5.1, 'tool calls']].forEach(([x, lbl], i) => {
    s.addShape(pres.shapes.LINE, { x, y: boxY + boxH / 2, w: 0.5, h: 0, line: { color: HEX.accent6, width: 1.5, beginArrowType: 'triangle', endArrowType: 'triangle' }, objectName: `flow-arrow-${i}` });
    s.addText(lbl, { x: x - 0.1, y: boxY + boxH / 2 - 0.33, w: 0.7, h: 0.25, fontSize: 10, color: HEX.accent6, align: 'center', margin: 0, isTextBox: true, objectName: `flow-arrow-label-${i}` });
  });
  // grader box
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.5, y: 3.25, w: 7.15, h: 1.45, rectRadius: 0.08, fill: { color: TINT.amber }, line: { color: TINT.amber }, objectName: 'grader-box' });
  s.addText([
    { text: 'How each conversation is graded (pass only if both checks pass)', options: { bold: true, fontSize: 14, color: HEX.dk2, breakLine: true } },
    { text: 'Database check (code, no AI): ', options: { bold: true, fontSize: 12, color: HEX.dk1 } },
    { text: 'the final database must match the correct end state. A missing, wrong or extra change fails.', options: { fontSize: 12, color: HEX.dk1, breakLine: true } },
    { text: 'Communicate check (OpenAI GPT-5.5 judge): ', options: { bold: true, fontSize: 12, color: HEX.dk1 } },
    { text: 'the agent must tell the customer one key fact, e.g. "4" bags. Tone and style are not graded.', options: { fontSize: 12, color: HEX.dk1 } },
  ], { x: 0.65, y: 3.33, w: 6.85, h: 1.3, valign: 'top', margin: 0, paraSpaceAfter: 3, isTextBox: true, objectName: 'grader-text' });

  // --- setup facts (right) ---
  const facts = [
    ['Benchmark', 'τ²-bench (τ³ release), sierra-research/tau2-bench, commit 768f3d8'],
    ['Domain', 'Airline customer service (text, English)'],
    ['Agents tested', 'Kimi k3.1 Pro, DeepSeek v4.1 Flash, GLM 5.3, MiniMax m3.1 Flash, hy4'],
    ['How models ran', 'Ollama cloud models via the Ollama Mac app, called through LiteLLM\'s OpenAI-compatible format'],
    ['Settings', 'Temperature 0; one conversation at a time; max 200 steps; stop after 10 tool errors'],
    ['Customer simulator', 'deepseek-v4.1-flash for every run, so all agents face the same customer'],
    ['Judge', 'OpenAI gpt-5.5, reasoning effort low'],
  ];
  const rows = facts.map(([k, v]) => [
    { text: k, options: { bold: true, color: HEX.dk2, fontSize: 12 } },
    { text: v, options: { color: HEX.dk1, fontSize: 12 } },
  ]);
  s.addTable(rows, { x: 7.95, y: 1.75, w: 4.88, colW: [1.45, 3.43], fontFace: THEME.bodyFontFace, border: { type: 'solid', pt: 0.75, color: 'D5DBE3' }, margin: [0.04, 0.08, 0.04, 0.08], valign: 'middle', objectName: 'setup-table' });

  // --- task cards (bottom) ---
  const cards = [
    ['3', 'Easy', 'Baggage allowance', 'Confirm she is Silver, not Gold; tell her 4 bags; no changes'],
    ['7', 'Medium', 'Cancel two bookings + a new question', 'Cancel one, upgrade-then-cancel the other, give a total cost'],
    ['18', 'Hard', 'Downgrade five bookings', 'Five downgrades, refunds to original payment methods, total saved'],
  ];
  cards.forEach(([id, lvl, name, what], i) => {
    const x = 0.5 + i * 4.18, y = 5.0, w = 3.97, h = 1.4;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: TINT.gray }, line: { color: TINT.gray }, objectName: `task-card-${id}` });
    s.addText(`Task ${id}`, { x: x + 0.15, y: y + 0.12, w: 1.6, h: 0.42, fontFace: THEME.headFontFace, fontSize: 22, bold: true, color: HEX.dk2, margin: 0, isTextBox: true, objectName: `task-card-num-${id}` });
    s.addText(lvl, { x: x + w - 1.15, y: y + 0.17, w: 1.0, h: 0.3, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.06, fill: { color: HEX.accent1 }, color: 'FFFFFF', fontSize: 11, bold: true, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: `task-card-level-${id}` });
    s.addText([
      { text: name, options: { bold: true, fontSize: 13, color: HEX.dk1, breakLine: true } },
      { text: what, options: { fontSize: 12, color: HEX.dk1 } },
    ], { x: x + 0.15, y: y + 0.62, w: w - 0.3, h: 0.95, valign: 'top', margin: 0, isTextBox: true, objectName: `task-card-text-${id}` });
  });
  s.addText('Tasks 3, 7 and 18 come from the 50-task airline set. 4 trials per task show how consistent each agent is (pass^k).', { x: 0.5, y: 6.6, w: 11.6, h: 0.3, fontSize: 10, color: HEX.accent6, margin: 0, isTextBox: true, objectName: 'footnote' });
  s.addNotes('Run on a MacBook Air on Nov 30, 2026, using sierra-research/tau2-bench at commit 768f3d8. Agent and customer models were Ollama cloud models reached through the local Ollama app at localhost:11434/v1 via LiteLLM (openai/ prefix). The communicate-info judge was OpenAI gpt-5.5 (reasoning_effort low, prompt communicate-semantic-v1). Reward basis for all three tasks: DB + COMMUNICATE.');
}

// ================= SLIDE 2: performance =================
{
  const s = pres.addSlide({ masterName: 'SUMMARY', sectionTitle: 'Summary' });
  s.addText('How the five models performed', { placeholder: 'title' });
  const M = MODEL_ORDER.map((m) => DATA.metrics.find((r) => r.model === m));
  s.addText('Kimi and DeepSeek tie for the top score; DeepSeek is about 6 times faster per conversation', {
    x: 0.5, y: 1.08, w: 12.33, h: 0.36, fontSize: 15, color: C.text1, margin: 0, isTextBox: true, objectName: 'subtitle',
  });
  // chart
  s.addChart(pres.charts.BAR, [
    { name: 'Benchmark score', labels: M.map((r) => r.name), values: M.map((r) => r.score) },
    { name: 'If Task 7\'s $708 answer is accepted', labels: M.map((r) => r.name), values: M.map((r) => r.adj_score) },
  ], {
    x: 0.4, y: 1.55, w: 5.6, h: 4.1, barDir: 'col', barGrouping: 'clustered', barGapWidthPct: 60,
    chartColors: [HEX.accent1, 'A9C4DA'], showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 11, dataLabelColor: HEX.dk1,
    dataLabelFontFace: '+mn-lt', catAxisLabelFontFace: '+mn-lt', valAxisLabelFontFace: '+mn-lt', legendFontFace: '+mn-lt', titleFontFace: '+mn-lt',
    catAxisLabelFontSize: 11, catAxisLabelColor: HEX.dk1, valAxisLabelFontSize: 10, valAxisLabelColor: HEX.accent6,
    valAxisMinVal: 0, valAxisMaxVal: 100, valAxisMajorUnit: 25, valGridLine: { color: 'E3E7ED', size: 0.75 }, catGridLine: { style: 'none' },
    showLegend: true, legendPos: 'b', legendFontSize: 11, legendColor: HEX.dk1,
    showTitle: true, title: 'Benchmark score (0-100)', titleFontSize: 13, titleColor: HEX.dk2,
    objectName: 'score-chart',
  });
  // table
  const head = ['Model', 'Score', 'Pass@1', 'Pass^2', 'Pass^4', 'Pass@4', 'Avg time / conv.', 'Aborted'];
  const hdr = head.map((h) => ({ text: h, options: { bold: true, color: 'FFFFFF', fill: { color: HEX.dk2 }, fontSize: 11, align: h === 'Model' ? 'left' : 'center' } }));
  const body = M.map((r, i) => {
    const f = { fill: { color: i % 2 ? 'FFFFFF' : TINT.gray } };
    const cell = (t, o = {}) => ({ text: String(t), options: Object.assign({ fontSize: 12, color: HEX.dk1, align: 'center' }, f, o) });
    return [
      cell(r.name, { align: 'left', bold: true }),
      cell(r.score, { bold: true }),
      cell(pct(r['pass^1'])),
      cell(pct(r['pass^2'])),
      cell(pct(r['pass^4'])),
      cell(pct(r['pass@4'])),
      cell(fmtTime(r.avg_dur)),
      cell(`${r.aborted}/12`, r.aborted ? { color: HEX.accent3, bold: true } : {}),
    ];
  });
  s.addTable([hdr, ...body], { x: 6.25, y: 1.6, w: 6.58, colW: [1.75, 0.6, 0.68, 0.68, 0.68, 0.68, 0.85, 0.66], fontFace: THEME.bodyFontFace, border: { type: 'solid', pt: 0.5, color: 'D5DBE3' }, margin: [0.05, 0.06, 0.05, 0.06], valign: 'middle', rowH: [0.5, 0.38, 0.38, 0.38, 0.38, 0.38], objectName: 'metrics-table' });
  // definitions
  s.addText([
    { text: 'Score', options: { bold: true } }, { text: ' = Pass@1 × 100, the share of the 12 conversations passed (as on the τ-bench leaderboard). ', options: {} },
    { text: 'Pass^k', options: { bold: true } }, { text: ' = chance that k trials of the same task all pass (reliability). ', options: {} },
    { text: 'Pass@4', options: { bold: true } }, { text: ' = share of tasks passed at least once in 4 tries. Averages are across Tasks 3, 7 and 18.', options: {} },
  ], { x: 6.25, y: 4.3, w: 6.58, h: 1.1, fontSize: 11, color: HEX.dk1, valign: 'top', margin: 0, isTextBox: true, objectName: 'definitions' });
  // takeaways
  const tk = [
    ['Task 7 is an answer-key problem. ', 'All 20 runs failed it. In 15, every booking change was correct and the agent quoted $708 (once $1,004), the cost of the bookings left after the cancellations. The key expects $1,628, which also counts the two being cancelled.'],
    ['Task 18 separated the models. ', 'Kimi passed 4 of 4. MiniMax charged an unneeded $50 bag fee in all 4 runs, and DeepSeek and GLM did so once each.'],
    ['hy4 mostly could not call tools. ', '8 of 12 runs were aborted after repeated malformed tool calls, likely a tool-format mismatch with Ollama rather than a measure of its reasoning.'],
  ];
  s.addText(tk.flatMap(([b, t], i) => [
    { text: b, options: { bold: true, color: HEX.dk2, bullet: true, breakLine: false } },
    { text: t, options: { color: HEX.dk1, breakLine: i < tk.length - 1 } },
  ]), { x: 0.5, y: 5.78, w: 12.33, h: 1.2, fontSize: 12, valign: 'top', margin: 0, paraSpaceAfter: 3, isTextBox: true, objectName: 'takeaways' });
  s.addNotes('Avg time per conversation includes model latency on Ollama cloud; hy4\'s median was 4 m 30 s. Pass^k is computed per task as C(c,k)/C(4,k), where c is the number of passing trials, then averaged over the three tasks. The adjusted score counts Task 7 runs where every database change was correct and the agent gave a defensible total ($708, or $1,004 including the still-active XEHM4B) as passes.');
}

// ================= Task sections =================
const ROLE_COLOR = { lc: HEX.accent2, la: HEX.accent1, lt: HEX.accent6 };
function runsFor(p) {
  return p.runs.map((r) => {
    const o = { fontSize: 10, color: HEX.dk1 };
    if (r.k === 'lc' || r.k === 'la' || r.k === 'lt') Object.assign(o, { bold: true, color: ROLE_COLOR[r.k] });
    if (r.k === 't') Object.assign(o, { color: '5F6B7A' });
    if (r.k === 'r') Object.assign(o, { color: HEX.accent3, bold: true });
    if (r.k === 'g') Object.assign(o, { color: HEX.accent6, italic: true });
    return { text: r.t, options: o };
  });
}
function colText(paras) {
  const out = [];
  paras.forEach((p, i) => {
    const rs = runsFor(p);
    if (i < paras.length - 1) rs[rs.length - 1].options.breakLine = true;
    out.push(...rs);
  });
  return out;
}

const resultColor = (s) => (s.passed ? HEX.accent4 : (s.resolved === 'Yes (graded fail)' || s.resolved === 'Partly') ? HEX.accent5 : HEX.accent3);

for (const tid of ['3', '7', '18']) {
  const T = TASKS[tid];
  const secTitle = `Task ${tid}: ${T.short}`;
  pres.addSection({ title: secTitle });
  // ----- divider -----
  {
    const s = pres.addSlide({ masterName: 'DIVIDER', sectionTitle: secTitle });
    s.addText(`Task ${tid}  ·  ${T.level}`, { x: 0.6, y: 0.5, w: 6, h: 0.4, fontSize: 14, bold: true, color: 'A9C4DA', margin: 0, isTextBox: true, objectName: 'divider-eyebrow' });
    s.addText(T.title.replace(/^Task \d+: /, ''), { placeholder: 'title' });
    s.addText([
      { text: 'The customer', options: { bold: true, fontSize: 15, color: 'A9C4DA', breakLine: true } },
      { text: T.situation, options: { fontSize: 14, color: 'FFFFFF', breakLine: true } },
      { text: ' ', options: { fontSize: 8, breakLine: true } },
      { text: 'What a correct agent does', options: { bold: true, fontSize: 15, color: 'A9C4DA', breakLine: true } },
      ...T.correct.map((c, i) => ({ text: c, options: { fontSize: 14, color: 'FFFFFF', bullet: true, breakLine: true } })),
      { text: ' ', options: { fontSize: 8, breakLine: true } },
      { text: 'Graded on: ', options: { bold: true, fontSize: 12, color: 'A9C4DA' } },
      { text: T.graded, options: { fontSize: 12, color: 'D6DEE8' } },
    ], { x: 0.6, y: 2.25, w: 6.6, h: 4.65, valign: 'top', margin: 0, paraSpaceAfter: 4, isTextBox: true, objectName: 'divider-body' });
    // results grid
    const gx = 7.8, gy = 2.3;
    s.addText('Results by trial', { x: gx, y: gy - 0.05, w: 4.9, h: 0.35, fontSize: 15, bold: true, color: 'A9C4DA', margin: 0, isTextBox: true, objectName: 'grid-title' });
    [1, 2, 3, 4].forEach((n, j) => s.addText(`T${n}`, { x: gx + 2.2 + j * 0.62, y: gy + 0.38, w: 0.5, h: 0.28, fontSize: 11, color: 'B8C2D1', align: 'center', margin: 0, isTextBox: true, objectName: `grid-head-${n}` }));
    MODEL_ORDER.forEach((m, i) => {
      const y = gy + 0.75 + i * 0.62;
      s.addText(NAMES[m], { x: gx, y, w: 2.1, h: 0.48, fontSize: 13, color: 'FFFFFF', valign: 'middle', margin: 0, isTextBox: true, objectName: `grid-model-${m}` });
      const sims = DATA.slides.filter((x) => x.task === tid && x.model === m).sort((a, b) => a.trial - b.trial);
      sims.forEach((x, j) => {
        s.addText(x.passed ? '✓' : '✗', { x: gx + 2.2 + j * 0.62, y, w: 0.5, h: 0.48, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.06, fill: { color: resultColor(x) }, color: 'FFFFFF', fontSize: 16, bold: true, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: `grid-${m}-${j}` });
      });
      const n = sims.filter((x) => x.passed).length;
      s.addText(`${n}/4`, { x: gx + 2.2 + 4 * 0.62 + 0.05, y, w: 0.6, h: 0.48, fontSize: 13, bold: true, color: 'FFFFFF', valign: 'middle', margin: 0, isTextBox: true, objectName: `grid-total-${m}` });
    });
    const ly = gy + 0.75 + 5 * 0.62 + 0.1;
    [[HEX.accent4, 'Pass'], [HEX.accent5, 'Fail, but issue resolved or partly resolved'], [HEX.accent3, 'Fail']].forEach(([col, lbl], i) => {
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: gx, y: ly + i * 0.32, w: 0.22, h: 0.22, rectRadius: 0.04, fill: { color: col }, line: { color: col }, objectName: `legend-swatch-${i}` });
      s.addText(lbl, { x: gx + 0.32, y: ly + i * 0.32 - 0.04, w: 4.5, h: 0.3, fontSize: 11, color: 'D6DEE8', margin: 0, valign: 'middle', isTextBox: true, objectName: `legend-label-${i}` });
    });
  }
  // ----- transcript slides -----
  for (const m of MODEL_ORDER) {
    const sims = DATA.slides.filter((x) => x.task === tid && x.model === m).sort((a, b) => a.trial - b.trial);
    for (const x of sims) {
      const s = pres.addSlide({ masterName: 'TRANSCRIPT', sectionTitle: secTitle });
      s.addText(`TASK ${tid}  ·  ${T.short.toUpperCase()}  ·  ${x.name.toUpperCase()}`, { placeholder: 'eyebrow' });
      s.addText(`${x.name}, trial ${x.trial + 1} of 4`, { placeholder: 'title' });
      const oc = outcomeColors(x);
      // chips
      chip(s, 0.5, 1.2, 1.0, oc.label, oc.fill, 'FFFFFF', 'chip-result');
      const resFill = x.resolved === 'Yes' ? TINT.green : x.resolved === 'No' ? TINT.red : TINT.amber;
      const resColor = x.resolved === 'Yes' ? HEX.accent4 : x.resolved === 'No' ? HEX.accent3 : HEX.accent5;
      chip(s, 1.62, 1.2, 3.35, `Resolved by AI: ${x.resolved}`, resFill, resColor, 'chip-resolved');
      chip(s, 5.09, 1.2, 2.6, `Escalated to human: ${x.transfer ? 'Yes' : 'No'}`, TINT.gray, HEX.dk2, 'chip-escalated');
      chip(s, 7.81, 1.2, 2.75, `${fmtTime(x.duration)}  ·  ${x.nmsg} messages`, TINT.gray, HEX.dk2, 'chip-time');
      const dbTxt = x.db === null || x.db === undefined ? 'DB –' : `DB ${x.db ? '✓' : '✗'}`;
      const cmTxt = x.comm === null || x.comm === undefined ? 'Told –' : `Told ${x.comm ? '✓' : '✗'}`;
      chip(s, 10.68, 1.2, 2.15, `${dbTxt}   ${cmTxt}`, TINT.gray, HEX.dk2, 'chip-checks');
      // outcome / failure box
      const isFail = !!x.failure;
      const label = x.passed && !x.failure ? 'Outcome: ' : x.passed ? 'Watch: ' : 'Point of failure: ';
      const body = x.failure || `${x.resolved_note}.${x.transfer ? ' Customer then asked for a supervisor and was transferred to a human, as the task expects.' : ''}`;
      s.addText([
        { text: label, options: { bold: true, color: isFail && !x.passed ? HEX.accent3 : x.passed && x.failure ? HEX.accent5 : HEX.accent4 } },
        { text: body, options: { color: HEX.dk1 } },
      ], { x: 0.5, y: 1.68, w: 12.33, h: 0.72, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.06, fill: { color: oc.tint }, line: { color: oc.tint }, fontSize: 12, valign: 'middle', margin: [0.05, 0.14, 0.05, 0.14], isTextBox: true, objectName: 'outcome-box' });
      // transcript columns
      const [c1, c2] = x.cols;
      s.addText(colText(c1), { x: 0.5, y: 2.52, w: 6.05, h: 4.55, valign: 'top', margin: 0, paraSpaceAfter: 2, fontFace: THEME.bodyFontFace, isTextBox: true, objectName: 'transcript-col-1' });
      if (c2.length) s.addText(colText(c2), { x: 6.78, y: 2.52, w: 6.05, h: 4.55, valign: 'top', margin: 0, paraSpaceAfter: 2, fontFace: THEME.bodyFontFace, isTextBox: true, objectName: 'transcript-col-2' });
      // footer
      const foot = [{ text: 'Red', options: { color: HEX.accent3, bold: true } }, { text: ' = point of failure.' }];
      if (x.condensed) foot.push({ text: x.elided ? '  Condensed to fit: long messages trimmed (…), repeated lookups grouped, uneventful middle messages omitted.' : '  Condensed to fit: long messages trimmed (…) and repeated lookups grouped.' });
      s.addText(foot, { x: 0.5, y: 7.1, w: 11.6, h: 0.26, fontSize: 10, color: HEX.accent6, margin: 0, valign: 'middle', isTextBox: true, objectName: 'footer' });
      const notes = [`Task ${tid}, ${x.name}, trial ${x.trial + 1}. Reward ${x.reward ?? 'none'}; termination: ${x.term}.`];
      if (x.judge) notes.push(`GPT-5.5 judge: ${x.judge}`);
      notes.push('Full transcript: uv run tau2 view, run folder task4-' + x.model + '.');
      s.addNotes(notes.join('\n'));
    }
  }
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  if (applyTheme) await applyTheme(OUT, THEME);
  console.log('wrote', OUT);
})();
