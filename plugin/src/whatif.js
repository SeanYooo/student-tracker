
// =====================================================================
// Grade estimates and the target calculator (what-if).
// Estimates live in their own file, keyed by task path. They are never
// written into task notes, never read by the engine's stored fields, and
// stop counting the moment a real score is recorded. A simulation runs the
// unchanged core formulas on a copy of the records with the estimates in.
// =====================================================================
const EST_PATH = 'Academics/Grade estimates.json';
const WI = { data: {}, broken: false, saving: false, ver: 0, simRes: null, simVer: -1, sim: null, editing: null };

async function whatIfLoad(plugin) {
  const f = plugin.app.vault.getAbstractFileByPath(EST_PATH);
  try {
    if (f instanceof TFile) {
      const j = JSON.parse(await plugin.app.vault.read(f));
      WI.data = (j && typeof j.estimates === 'object' && j.estimates) || {};
    } else WI.data = {};
    WI.broken = false;
  } catch (e) {
    // Never overwrite a file we could not read: estimates go read-only until it is fixed
    console.warn('Launo: could not read grade estimates', e);
    WI.broken = true;
    new Notice('Grade estimates could not be read. Fix or remove "Academics/Grade estimates.json"; estimates are off until then.');
  }
  WI.ver++;
}
function whatIfInit(plugin) {
  // Follow renames so an estimate stays with its assessment
  plugin.registerEvent(plugin.app.vault.on('rename', (f, old) => {
    if (WI.data[old]) { WI.data[f.path] = WI.data[old]; delete WI.data[old]; whatIfSave(plugin); }
  }));
  // Edited by hand (or synced): reload
  for (const ev of ['create', 'modify', 'delete']) plugin.registerEvent(plugin.app.vault.on(ev, (f) => {
    if (plugin.records && f.path === EST_PATH && !WI.saving) whatIfLoad(plugin).then(() => rerender(plugin));
  }));
}
async function whatIfSave(plugin) {
  if (WI.broken) { new Notice('Grade estimates file is unreadable, so nothing was saved'); return; }
  WI.saving = true;
  try {
    const out = { about: 'Your own estimates for work not yet returned. Not grades: they are never copied into assessment notes, and an estimate is ignored once a real score is recorded.', estimates: WI.data };
    const V = plugin.app.vault, f = V.getAbstractFileByPath(EST_PATH), text = JSON.stringify(out, null, 2) + '\n';
    if (f instanceof TFile) await V.process(f, () => text);
    else { if (!V.getAbstractFileByPath('Academics')) await V.createFolder('Academics'); await V.create(EST_PATH, text); }
  } finally { window.setTimeout(() => { WI.saving = false; }, 300); }
  WI.ver++;
}

const isScored = (t) => HQCore.isScored(t.fm);
// The estimate that applies to a task, or null (none, unreadable, or a real score exists)
function estimateOf(t) {
  const e = WI.data[t.path];
  if (!e || isScored(t)) return null;
  const total = Number(e.total) > 0 ? Number(e.total) : Number(t.fm.total_score) > 0 ? Number(t.fm.total_score) : null;
  const raw = Number(e.raw);
  if (!(total > 0) || !isFinite(raw) || raw < 0) return null;
  return { raw, total, frac: Math.min(raw / total, 1) };
}
const estText = (e) => `${Math.round(e.raw * 100) / 100}/${Math.round(e.total * 100) / 100}`;
const fracPct = (x) => `${Math.round(x * 1000) / 10}%`;
// An average still needed is rounded up: 96.43 shown as 96.4 would fall just short
const needPct = (x) => `${Math.ceil(x * 1000 - 1e-6) / 10}%`;
// The score that means on one item, never short of it: the sliver only undoes computer rounding, as in gradeFor
const needScore = (r, tot) => Math.ceil(r * tot * 10 - 1e-9) / 10;

// "18", "18/20" or "90%". Returns {raw,total}, null to remove, or throws with a message.
function parseEstimate(s, t) {
  const v = String(s || '').trim().replace(/,/g, '');
  if (!v) return null;
  const tot = Number(t.fm.total_score) > 0 ? Number(t.fm.total_score) : null;
  let m = /^(\d+(?:\.\d+)?)\s*%$/.exec(v);
  if (m) { const p = Number(m[1]); return tot ? { raw: Math.round(p / 100 * tot * 100) / 100, total: tot } : { raw: p, total: 100 }; }
  m = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(v);
  if (m) { if (!(Number(m[2]) > 0)) throw new Error('"Out of" must be greater than zero'); return { raw: Number(m[1]), total: Number(m[2]) }; }
  m = /^(\d+(?:\.\d+)?)$/.exec(v);
  if (m) { if (!tot) throw new Error('Add what it is out of, like 18/20, or a percent, like 90%'); return { raw: Number(m[1]), total: tot }; }
  throw new Error('Type a score like 18, 18/20 or 90%');
}
async function setEstimate(plugin, t, val) {
  if (val) WI.data[t.path] = { raw: val.raw, total: val.total, updated: todayStr() };
  else delete WI.data[t.path];
  await whatIfSave(plugin);
  rerender(plugin);
}

// The core formulas, unchanged, on a copy of the records with estimates filled in
function simulate(plugin, res) {
  if (WI.simRes === res && WI.simVer === WI.ver && WI.sim) return WI.sim;
  const R = plugin.records;
  const tasks = R.tasks.map((t) => { const e = estimateOf(t); return e ? { path: t.path, file: t.file, fm: Object.assign({}, t.fm, { raw_score: e.raw, total_score: e.total }) } : t; });
  const sim = HQCore.computeAll(Object.assign({}, R, { tasks }), new Date(), { grading: CFG.grading, fmtMoney });
  WI.simRes = res; WI.simVer = WI.ver; WI.sim = sim;
  return sim;
}
const estimatesIn = (plugin, coursePath) => tasksOf(plugin, coursePath).filter((t) => estimateOf(t));
function estimatesInTerm(plugin, termPath) {
  return plugin.records.tasks.filter((t) => { if (!estimateOf(t)) return false; const c = plugin.records.courses.find((x) => x.path === first(t.fm.course)); return c && first(c.fm.term) === termPath; });
}

// ---------- assessment row: the % column holds the score, the estimate, or a way to add one ----------
function estimateCell(plugin, row, pc, t, est, wait) {
  if (WI.editing === t.path) {
    const i = pc.createEl('input', { cls: 'hq-cell hq-est-input num', type: 'text', attr: { 'data-hq-key': 'est:' + t.path, 'aria-label': `Estimate for ${t.fm.title || ''}: 18, 18/20 or 90%. Empty removes it.`, placeholder: Number(t.fm.total_score) > 0 ? `of ${t.fm.total_score}` : '18/20', inputmode: 'decimal' } });
    i.value = est ? estText(est) : ''; i.dataset.hqOrig = i.value;
    const errId = 'hq-est-err-' + Math.random().toString(36).slice(2);
    let done = false;
    // Enter: an invalid value stays open with the reason beside it. Leaving the field never pulls focus back.
    const finish = async (save, leaving) => {
      if (done) return;
      if (save && i.value !== i.dataset.hqOrig) {
        let v;
        try { v = parseEstimate(i.value, t); }
        catch (e) {
          if (leaving) { done = true; WI.editing = null; new Notice(`Estimate not saved: ${e.message}`); rerender(plugin); return; }
          i.setAttr('aria-invalid', 'true'); i.setAttr('aria-describedby', errId);
          let m = pc.querySelector('.hq-est-err'); if (!m) m = pc.createDiv({ cls: 'hq-est-err', attr: { id: errId, role: 'alert' } });
          m.setText(e.message); i.select(); return;
        }
        done = true; WI.editing = null; await setEstimate(plugin, t, v); return;
      }
      done = true; WI.editing = null; rerender(plugin);
    };
    i.addEventListener('input', () => { i.dataset.hqDirty = '1'; });
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true, false); } if (e.key === 'Escape') { e.preventDefault(); finish(false, true); } });
    i.addEventListener('blur', () => window.setTimeout(() => { if ((i.ownerDocument || activeDocument).activeElement !== i) finish(true, true); }, 0));
    window.setTimeout(() => { if ((i.ownerDocument || activeDocument).activeElement !== i) { i.focus(); i.select(); } }, 0);
    return;
  }
  // A course with an official grade has nothing left to project
  const crs = plugin.records.courses.find((x) => x.path === first(t.fm.course));
  if (!est && crs && !blank(crs.fm.official_grade)) { if (wait) pc.createSpan({ cls: 'hq-est-idle', text: 'Awaiting' }); return; }
  const open = (e) => { e.stopPropagation(); WI.editing = t.path; rerender(plugin); };
  if (est) {
    const b = pc.createEl('button', { cls: 'hq-est', attr: { 'data-hq-key': 'est:' + t.path, title: `Your estimate: ${estText(est)}. Not a recorded score. Click to change; clear it to remove.`, 'aria-label': `Estimate ${fracPct(est.frac)}, not recorded. Change estimate` } });
    b.createSpan({ cls: 'hq-est-v', text: `≈${fracPct(est.frac)}` });
    b.createSpan({ cls: 'hq-est-tag', text: 'est' });
    b.addEventListener('click', open);
    return;
  }
  if (wait) pc.createSpan({ cls: 'hq-est-idle', text: 'Awaiting' });
  const b = pc.createEl('button', { cls: 'hq-est-add', text: 'Estimate', attr: { 'data-hq-key': 'est:' + t.path, title: 'Try a score you expect, without recording it' } });
  b.addEventListener('click', open);
}

// ---------- course workspace: projection with estimates, then the target calculator ----------
// The engine's own rule (core.gradeFor): no grade when the minimums cannot decide it
function letterFromCutoffs(c, pct100) {
  return fmtGrade(HQCore.gradeFor(pct100, c.fm, grading())) || `no ${gradeWord()} (minimums incomplete)`;
}
function estimateFigure(figs, plugin, res, c) {
  const ests = estimatesIn(plugin, c.path);
  if (!ests.length || !blank(c.fm.official_grade)) return;
  const sim = simulate(plugin, res), sf = sim.fields.get(c.path) || {};
  const term = first(c.fm.term), now = res.terms.find((x) => x.path === term), then = sim.terms.find((x) => x.path === term);
  const A = avgName();
  const avg = now && then && then.average !== null ? (now.average === null ? `, term ${A} ${fmtAvg(then.average)}` : then.average !== now.average ? `, term ${A} ${fmtAvg(then.average)} (now ${fmtAvg(now.average)})` : `, term ${A} stays ${fmtAvg(now.average)}`) : '';
  figs.createDiv({ cls: 'hq-gr-est', text: `With your ${plural(ests.length, 'estimate')}: ${sf.live_grade || '–'}${sf.live_grade && sf.calc_grade && !isPctGrading() ? ', ' + fmtGrade(sf.calc_grade) : ''}${avg}. Not recorded.` });
}

// What each grade still needs, or null when there is nothing to work it out from.
// rows: [{ l: grade, cut: percent it starts at, r: average needed on what is left (null when nothing is left) }]
function targetMath(plugin, res, c, comps) {
  if (!comps.length || !blank(c.fm.official_grade)) return null;
  const cuts = HQCore.cutoffsFor(c.fm, grading()), mark = grading().passMark;
  // Targets: each grade whose minimum is known, for letter scales; for percentages, the pass mark
  const letters = isPctGrading() ? (isFinite(Number(mark)) && mark !== null && mark !== '' ? [['Pass', Number(mark)]] : [])
    : grading().scale.slice(0, -1).map((r, i) => [r.label, cuts[i]]).filter(([, at]) => at !== null && at !== undefined);
  const ests = estimatesIn(plugin, c.path);
  const useEst = ests.length ? store.get('target-est:' + c.path) !== 'false' : false;
  const cf = (useEst ? simulate(plugin, res) : res).fields.get(c.path) || {};
  // What is left: unscored items (estimates count as scored when switched on), items still to be added, and parts with none yet
  let wsum = 0; const left = [], shape = [];
  for (const g of comps) {
    const w = Number(g.fm.weight) || 0; wsum += w; if (!(w > 0)) continue;
    const items = tasksOf(plugin, c.path).filter((t) => first(t.fm.component) === g.path), scores = [];
    for (const t of items) { const e = isScored(t) ? null : useEst && estimateOf(t); if (isScored(t)) scores.push(Number(t.fm.raw_score) / Number(t.fm.total_score)); else if (e) scores.push(e.frac); }
    const m = HQCore.componentMath(scores, items.length, g.fm), open = Math.max(m.slots, 1) - scores.length;
    shape.push({ w, scores, slots: m.slots, open, fm: g.fm });
    if (!m.slots) { left.push({ g, w, none: true }); continue; }
    for (const t of items) if (!isScored(t) && !(useEst && estimateOf(t))) left.push({ g, t, w: w / m.counted });
    if (m.slots > items.length) left.push({ g, w: w * Math.min(1, (m.slots - items.length) / m.counted), more: m.slots - items.length });
  }
  // The course total if everything left averages x (0 to 1): the engine's own formula, with x filled in
  const totalAt = (x) => shape.reduce((a, s) => a + s.w * HQCore.componentMath(s.scores.concat(Array(s.open).fill(x)), s.slots, s.fm).earned, 0);
  const locked = totalAt(0), remaining = Math.max(0, totalAt(1) - locked), done = !left.length || remaining <= 1e-9, drops = shape.some((s) => Number(s.fm.drop_lowest) > 0);
  // Without dropped scores the total rises evenly with x. With them, find x by halving.
  const needed = (goal) => {
    if (!drops || goal <= locked || goal > locked + remaining) return (goal - locked) / remaining;
    let lo = 0, hi = 1; for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (totalAt(mid) >= goal) hi = mid; else lo = mid; }
    return hi;
  };
  const rows = letters.map(([l, at]) => ({ l, cut: Number(at), r: done ? null : needed(Number(at) / 100 * wsum) }));
  const key = 'target:' + c.path, saved = store.get(key), avg = Number(cf.live_pct) || 0;
  // Until you choose, aim for the grade above the projected one, if it can still be reached
  const reach = rows.filter((x) => x.r !== null && x.r <= 1 + 1e-9), up = reach.filter((x) => x.cut > avg * 100);
  const pick = rows.find((x) => x.l === saved) || (cf.live_grade && up[up.length - 1]) || reach[0] || rows[rows.length - 1] || null;
  return { rows, pick, key, ests, useEst, wsum, totalAt, drops, remaining, left, locked, done, avg, hasAvg: !!cf.live_grade, best: wsum > 0 ? (locked + remaining) / wsum : 0 };
}
// One line that answers "what do I need?", with the full tool folded behind it
function targetSection(ws, plugin, res, c, comps, T) {
  if (!T) return;
  const { rows, pick: x, ests, useEst, wsum, remaining, left, locked, avg, hasAvg } = T;
  const p2 = (v) => `${Math.round(v * 10000) / 100}%`;
  const sec = ws.createDiv({ cls: 'hq-target' });
  if (!(wsum > 0)) { sec.createDiv({ cls: 'hq-target-say', text: 'Add weights to see what each grade needs.' }); return; }
  if (!rows.length) { sec.createDiv({ cls: 'hq-target-say', text: isPctGrading() ? 'Set a pass mark in Settings to see what passing needs.' : 'Add this course’s grade minimums in Edit course to see what each grade needs.' }); return; }
  if (T.done) {
    // Both sides are rounded, so only a real difference counts. Scores above their total can lift the course grade past the points in the bar; the grade is the one to quote
    const over = avg > (wsum > 0 ? locked / wsum : 0) + 1e-4, p = over ? avg * 100 : wsum > 0 ? locked / wsum * 100 : 0;
    sec.createDiv({ cls: 'hq-target-say', text: `Everything is ${useEst ? 'scored or estimated' : 'scored'}: ${isPctGrading() ? p2(p / 100) : `${p2(p / 100)}, ${letterFromCutoffs(c, p)} by this course’s minimums`}.${over ? ' A score above its total adds to the grade, but not to the bar.' : ''}` });
    estToggle(sec, plugin, c, ests, useEst); return;
  }
  const line = sec.createDiv({ cls: 'hq-target-line' });
  if (rows.length > 1) {
    const s = line.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Grade to aim for', 'data-hq-key': T.key } });
    for (const y of rows) s.createEl('option', { value: y.l, text: `Aim for ${y.l}` });
    s.value = x.l; s.addEventListener('change', () => { store.set(T.key, s.value); rerender(plugin); });
  }
  const say = line.createDiv({ cls: 'hq-target-say' }), best = `The best you can still reach is ${p2(T.best)}.`;
  const b = (t) => say.createEl('b', { text: t }), goal = isPctGrading() ? 'pass' : `reach ${x.l}`;
  if (x.r <= 0) { b(isPctGrading() ? 'Already a pass.' : `${x.l} is already yours`); say.appendText(isPctGrading() ? '' : ', even if the rest scores zero.'); }
  else if (x.r > 1 + 1e-9) { b(isPctGrading() ? 'Passing is out of reach.' : `${x.l} is out of reach.`); say.appendText(` It starts at ${x.cut}%. ${best}`); }
  else { say.appendText('Average '); b(needPct(x.r)); say.appendText(` on what is left to ${goal}.${hasAvg && x.r > avg + 1e-9 ? ` Your average so far is ${fracPct(avg)}.` : ''} ${best}`); }
  if (useEst) say.appendText(` This counts your ${plural(ests.length, 'estimate')}.`);

  const more = sec.createEl('details', { cls: 'hq-target-more' }); more.createEl('summary', { text: 'What that means for each item' });
  const why = [];
  if (hasAvg) why.push(`Your average on ${useEst ? 'scored and estimated' : 'scored'} work so far is ${fracPct(avg)}. ${fracPct(remaining)} of the grade is still open.`);
  if (T.drops) why.push('Dropped scores are already taken into account.');
  if (Math.abs(wsum - 1) > 1e-6) why.push(`Weights add up to ${Math.round(wsum * 100000) / 1000}%, so the target is ${x.cut}% of that total.`);
  if (why.length) more.createDiv({ cls: 'hq-quiet', text: why.join(' ') });
  // Per remaining item: the score that average means on each
  if (x.r > 0 && x.r <= 1 + 1e-9 && left.length) {
    const list = more.createDiv({ cls: 'hq-target-items', attr: { role: 'list' } });
    for (const it of left) {
      const r = list.createDiv({ cls: 'hq-target-item', attr: { role: 'listitem' } }), nm = r.createSpan({ cls: 'hq-target-name' });
      if (it.none) nm.setText(`${compShort(it.g)} (nothing added yet)`); else if (it.more) nm.setText(`${compShort(it.g)}, ${it.more} more to come`); else noteLink(plugin, nm, titleOf(it.t), it.t.path);
      r.createSpan({ cls: 'hq-target-w', text: `${it.none || it.more ? '' : compShort(it.g) + ', '}${fracPct(it.w)}` });
      const tot = it.t && Number(it.t.fm.total_score) > 0 ? Number(it.t.fm.total_score) : null;
      r.createSpan({ cls: 'hq-target-need', text: tot ? `${needScore(x.r, tot)} / ${tot}` : needPct(x.r) });
    }
  }
  // Try an average on the rest, without saving anything
  const tryRow = more.createEl('label', { cls: 'hq-target-try' });
  tryRow.createSpan({ text: 'If I average' });
  const ti = tryRow.createEl('input', { cls: 'hq-cell num hq-target-in', type: 'number', attr: { 'data-hq-key': 'target-try:' + c.path, 'aria-label': 'Average on the remaining work, in percent', min: '0', max: '100', step: 'any', placeholder: hasAvg ? String(Math.round(avg * 1000) / 10) : '85' } });
  const tv = store.get('target-try:' + c.path); if (tv) ti.value = tv;
  tryRow.createSpan({ text: '% on the rest, I get' });
  const out = tryRow.createEl('b');
  const show = () => {
    const v = ti.value.trim(); store.set('target-try:' + c.path, v);
    const use = v === '' ? ti.placeholder : v;
    if (use === '' || !isFinite(Number(use))) { out.setText('type a percent'); return; }
    const a = Math.max(0, Math.min(Number(use), 100)) / 100, p = T.totalAt(a) / (wsum || 1) * 100;
    out.setText(isPctGrading() ? p2(p / 100) : `${p2(p / 100)}, ${letterFromCutoffs(c, p)}`);
  };
  ti.addEventListener('input', show); show();
  estToggle(more, plugin, c, ests, useEst);
  more.createDiv({ cls: 'hq-quiet', text: 'This is for planning. Nothing here is saved to your records.' });
}
function estToggle(parent, plugin, c, ests, useEst) {
  if (!ests.length) return;
  const l = parent.createEl('label', { cls: 'hq-target-est' });
  const cb = l.createEl('input', { type: 'checkbox' }); cb.checked = useEst;
  l.appendText(` Count my ${ests.length} ${ests.length === 1 ? 'estimate' : 'estimates'} as scored`);
  cb.addEventListener('change', () => { store.set('target-est:' + c.path, String(cb.checked)); rerender(plugin); });
}
