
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
  const ad = plugin.app.vault.adapter;
  try {
    if (await ad.exists(EST_PATH)) {
      const j = JSON.parse(await ad.read(EST_PATH));
      WI.data = (j && typeof j.estimates === 'object' && j.estimates) || {};
    } else WI.data = {};
    WI.broken = false;
  } catch (e) {
    // Never overwrite a file we could not read: estimates go read-only until it is fixed
    console.warn('Student Tracker: could not read grade estimates', e);
    WI.broken = true;
    new Notice('Grade estimates could not be read. Fix or remove "Academics/Grade estimates.json"; estimates are off until then.');
  }
  WI.ver++;
}
async function whatIfInit(plugin) {
  await whatIfLoad(plugin);
  // Follow renames so an estimate stays with its assessment
  plugin.registerEvent(plugin.app.vault.on('rename', (f, old) => {
    if (WI.data[old]) { WI.data[f.path] = WI.data[old]; delete WI.data[old]; whatIfSave(plugin); }
  }));
  // Edited by hand (or synced): reload
  plugin.registerEvent(plugin.app.vault.on('modify', (f) => {
    if (f.path === EST_PATH && !WI.saving) whatIfLoad(plugin).then(() => rerender(plugin));
  }));
}
async function whatIfSave(plugin) {
  if (WI.broken) { new Notice('Grade estimates file is unreadable, so nothing was saved'); return; }
  WI.saving = true;
  try {
    const out = { about: 'Your own estimates for work not yet returned. Not grades: they are never copied into assessment notes, and an estimate is ignored once a real score is recorded.', estimates: WI.data };
    await plugin.app.vault.adapter.write(EST_PATH, JSON.stringify(out, null, 2) + '\n');
  } finally { window.setTimeout(() => { WI.saving = false; }, 300); }
  WI.ver++;
}

const isScored = (t) => !blank(t.fm.raw_score) && Number(t.fm.total_score) > 0;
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
    i.addEventListener('blur', () => window.setTimeout(() => { if (document.activeElement !== i) finish(true, true); }, 0));
    window.setTimeout(() => { if (document.activeElement !== i) { i.focus(); i.select(); } }, 0);
    return;
  }
  // A course with an official grade has nothing left to project
  const crs = plugin.records.courses.find((x) => x.path === first(t.fm.course));
  if (!est && crs && !blank(crs.fm.official_grade)) { if (wait) pc.createSpan({ cls: 'hq-est-idle', text: 'Awaiting' }); return; }
  const open = (e) => { e.stopPropagation(); WI.editing = t.path; rerender(plugin); };
  if (est) {
    const b = pc.createEl('button', { cls: 'hq-est', attr: { title: `Your estimate: ${estText(est)}. Not a recorded score. Click to change; clear it to remove.`, 'aria-label': `Estimate ${fracPct(est.frac)}, not recorded. Change estimate` } });
    b.createSpan({ cls: 'hq-est-v', text: `≈${fracPct(est.frac)}` });
    b.createSpan({ cls: 'hq-est-tag', text: 'est' });
    b.addEventListener('click', open);
    return;
  }
  if (wait) pc.createSpan({ cls: 'hq-est-idle', text: 'Awaiting' });
  const b = pc.createEl('button', { cls: 'hq-est-add', text: 'Estimate', attr: { title: 'Try a score you expect, without recording it' } });
  b.addEventListener('click', open);
}

// ---------- course workspace: projection with estimates, then the target calculator ----------
// The engine's own rule (core.gradeFor): no grade when the cutoffs cannot decide it
function letterFromCutoffs(c, pct100) {
  return fmtGrade(HQCore.gradeFor(pct100, c.fm, grading())) || `no ${gradeWord()} (cutoffs incomplete)`;
}
function estimateFigure(figs, plugin, res, c) {
  const ests = estimatesIn(plugin, c.path);
  if (!ests.length || !blank(c.fm.official_grade)) return;
  const sim = simulate(plugin, res), sf = sim.fields.get(c.path) || {};
  const term = first(c.fm.term), now = res.terms.find((x) => x.path === term), then = sim.terms.find((x) => x.path === term);
  const A = avgName();
  const avg = now && then && then.average !== null ? (now.average === null ? ` · term ${A} ${fmtAvg(then.average)}` : then.average !== now.average ? ` · term ${A} ${fmtAvg(then.average)} (now ${fmtAvg(now.average)})` : ` · term ${A} stays ${fmtAvg(now.average)}`) : '';
  figure(figs, 'With your estimates', sf.live_grade ? `${sf.live_grade}${sf.calc_grade && !isPctGrading() ? ' · ' + sf.calc_grade : ''}` : '–', { cls: 'is-est', sub: `${ests.length} ${ests.length === 1 ? 'estimate' : 'estimates'}, not recorded${avg}`, define: 'The projected grade if your estimates turn out right. Estimates are kept apart from scores and never change the official or calculated grade.' });
}

function targetSection(ws, plugin, res, c, comps) {
  const sec = ws.createDiv({ cls: 'hq-ws-sec hq-target' });
  const cuts = HQCore.cutoffsFor(c.fm, grading());
  // Targets: each grade whose minimum is known, for letter scales; for percentages, the pass mark
  const letters = isPctGrading() ? (isFinite(Number(grading().passMark)) && grading().passMark !== null && grading().passMark !== '' ? [['Pass', Number(grading().passMark)]] : [])
    : grading().scale.slice(0, -1).map((r, i) => [r.label, cuts[i]]).filter(([, at]) => at !== null && at !== undefined);
  if (!blank(c.fm.official_grade)) { head(sec, 'Target grade'); sec.createDiv({ cls: 'hq-quiet', text: `The official grade (${fmtGrade(c.fm.official_grade)}) is recorded, so there is nothing left to target here.` }); return; }
  if (!comps.length) return sec.remove();
  const ests = estimatesIn(plugin, c.path);
  const useEst = ests.length ? store.get('target-est:' + c.path) !== 'false' : false;
  const R2 = useEst ? simulate(plugin, res) : res, F2 = R2.fields, cf = F2.get(c.path) || {};
  const h = head(sec, 'Target grade', { note: 'A projection to plan with. Nothing here is saved to your records' });
  if (!letters.length) { sec.createDiv({ cls: 'hq-quiet', text: isPctGrading() ? 'Set a pass mark in Settings to see what passing needs.' : 'Add this course\'s grade cutoffs (Edit course) to see what each grade needs. No cutoffs are assumed.' }); return; }

  // What is left: unscored items (estimates count as scored when switched on), and components with no items yet
  let wsum = 0, remaining = 0; const left = [];
  for (const g of comps) {
    const w = Number(g.fm.weight) || 0; wsum += w;
    const items = tasksOf(plugin, c.path).filter((t) => first(t.fm.component) === g.path);
    if (!items.length) { if (w > 0) { remaining += w; left.push({ g, w, none: true }); } continue; }
    for (const t of items) {
      if (isScored(t) || (useEst && estimateOf(t))) continue;
      const iw = w / items.length; remaining += iw; left.push({ g, t, w: iw });
    }
  }
  const locked = Number(cf.grade_pct) || 0;
  const avg = Number(cf.live_pct) || 0, hasAvg = !!cf.live_grade;
  // Engine rule: once everything is scored, projected = points earned ÷ total weight, and each item is capped at 100%
  const need = (cut) => (cut / 100 * wsum - locked) / remaining;
  const rows = letters.map(([l, at]) => ({ l, cut: Number(at), r: remaining > 1e-9 ? need(Number(at)) : null }));

  if (remaining <= 1e-9) {
    const p = wsum > 0 ? locked / wsum * 100 : 0;
    const pText = `${Math.round(p * 100) / 100}%`;
    sec.createDiv({ cls: 'hq-quiet', text: `Everything is ${useEst ? 'scored or estimated' : 'scored'}: ${isPctGrading() ? pText : `${pText}, ${letterFromCutoffs(c, p)} by this course's cutoffs`}.` });
    estToggle(sec, plugin, c, ests, useEst);
    return;
  }
  const key = 'target:' + c.path;
  let pick = store.get(key);
  if (!rows.some((x) => x.l === pick)) pick = (rows.find((x) => x.r <= 1) || rows[rows.length - 1]).l;
  const bar = sec.createDiv({ cls: 'hq-seg hq-seg-quiet hq-target-tabs', attr: { role: 'tablist', 'aria-label': 'Target grade' } });
  for (const x of rows) {
    const b = bar.createEl('button', { text: x.l, cls: x.l === pick ? 'is-active' : '', attr: { role: 'tab', 'aria-selected': String(x.l === pick), title: `${x.l}: ${x.cut} and up` } });
    b.addEventListener('click', () => { store.set(key, x.l); rerender(plugin); });
  }
  const x = rows.find((y) => y.l === pick);
  const status = x.r <= 0 ? ['Already secured', 'is-ok'] : x.r > 1 + 1e-9 ? ['Not possible', 'is-no'] : hasAvg && x.r > avg + 1e-9 ? ['Difficult', 'is-hard'] : ['Within reach', 'is-reach'];
  const out = sec.createDiv({ cls: 'hq-target-out' });
  const line = out.createDiv({ cls: 'hq-target-line' });
  line.createSpan({ cls: 'hq-target-status ' + status[1], text: status[0], attr: { title: x.r > 0 && x.r <= 1 + 1e-9 ? '"Within reach" and "Difficult" compare your average so far with what is needed. They are this app\'s labels, not a school rule.' : null } });
  const share = fracPct(remaining);
  line.createSpan({ cls: 'hq-target-say', text:
    x.r <= 0 ? `${x.l} (${x.cut}) holds even if the remaining ${share} of the grade scores zero.`
    : x.r > 1 + 1e-9 ? `${x.l} needs ${x.cut}; even 100% on the remaining ${share} of the grade reaches ${Math.round((locked + remaining) / (wsum || 1) * 10000) / 100}%.`
    : `Average ${fracPct(x.r)} on the remaining ${share} of the grade to reach ${x.l} (${x.cut}).` });
  const why = [];
  if (useEst) why.push(`Counts your ${ests.length} ${ests.length === 1 ? 'estimate' : 'estimates'} as scored.`);
  if (hasAvg) why.push(`Your average on ${useEst ? 'scored and estimated' : 'scored'} work so far is ${fracPct(avg)}.`);
  if (Math.abs(wsum - 1) > 1e-6) why.push(`Weights add up to ${Math.round(wsum * 100000) / 1000}%, so the target is ${x.cut}% of that total.`);
  out.createDiv({ cls: 'hq-target-why', text: why.join(' ') });

  // Per remaining item: the score that average means on each
  if (x.r > 0 && x.r <= 1 + 1e-9 && left.length) {
    const list = out.createDiv({ cls: 'hq-target-items', attr: { role: 'list' } });
    for (const it of left) {
      const r = list.createDiv({ cls: 'hq-target-item', attr: { role: 'listitem' } });
      if (it.none) { r.createSpan({ cls: 'hq-target-name', text: `${compShort(it.g)} (no items yet)` }); r.createSpan({ cls: 'hq-target-need num', text: fracPct(x.r) }); r.createSpan({ cls: 'hq-target-w', text: fracPct(it.w) }); continue; }
      const nm = r.createSpan({ cls: 'hq-target-name' }); noteLink(plugin, nm, titleOf(it.t), it.t.path);
      const tot = Number(it.t.fm.total_score) > 0 ? Number(it.t.fm.total_score) : null;
      r.createSpan({ cls: 'hq-target-need num', text: tot ? `${Math.ceil(x.r * tot * 10) / 10} / ${tot}` : fracPct(x.r) });
      r.createSpan({ cls: 'hq-target-w', text: `${compShort(it.g)} · ${fracPct(it.w)}` });
    }
  }

  // Try an average on the rest, without saving anything
  const tryRow = out.createDiv({ cls: 'hq-target-try' });
  tryRow.createSpan({ text: 'If I average' });
  const ti = tryRow.createEl('input', { cls: 'hq-cell num hq-target-in', type: 'number', attr: { 'data-hq-key': 'target-try:' + c.path, 'aria-label': 'Average on the remaining work, in percent', min: '0', max: '100', step: 'any', placeholder: hasAvg ? String(Math.round(avg * 1000) / 10) : '85' } });
  const tv = store.get('target-try:' + c.path); if (tv) ti.value = tv;
  tryRow.createSpan({ text: '% on the rest:' });
  const res2 = tryRow.createSpan({ cls: 'hq-target-tryout' });
  const show = () => {
    const v = ti.value.trim(); store.set('target-try:' + c.path, v);
    const use = v === '' ? ti.placeholder : v;
    if (use === '' || !isFinite(Number(use))) { res2.setText('type a percent'); res2.addClass('is-empty'); return; }
    res2.toggleClass('is-empty', v === '');
    const a = Math.max(0, Math.min(Number(use), 100)) / 100, p = (locked + a * remaining) / (wsum || 1) * 100;
    res2.setText(isPctGrading() ? `${Math.round(p * 100) / 100}%` : `${Math.round(p * 100) / 100}%, ${letterFromCutoffs(c, p)}`);
  };
  ti.addEventListener('input', show); show();
  estToggle(out, plugin, c, ests, useEst);
}
function estToggle(parent, plugin, c, ests, useEst) {
  if (!ests.length) return;
  const l = parent.createEl('label', { cls: 'hq-target-est' });
  const cb = l.createEl('input', { type: 'checkbox' }); cb.checked = useEst;
  l.appendText(` Count my ${ests.length} ${ests.length === 1 ? 'estimate' : 'estimates'} as scored`);
  cb.addEventListener('change', () => { store.set('target-est:' + c.path, String(cb.checked)); rerender(plugin); });
}
