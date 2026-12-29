// =====================================================================
// The whole degree: overall average, units finished, honors and terms.
// Shown on Progress (Academics.md) and worked out by HQCore.degreeProgress each
// time; nothing here is written into notes.
// =====================================================================
function degreeState(plugin, res) {
  if (plugin.degreeOf === res && plugin.degreeWas) return plugin.degreeWas;
  const R = plugin.records;
  plugin.degreeOf = res;
  return (plugin.degreeWas = HQCore.degreeProgress({ courses: R.courses, terms: sortedTerms(plugin).map((t) => t.rec), derived: res.fields, grading: grading(), degree: CFG.degree, retakes: CFG.retakes }));
}
const num1 = (n) => String(Math.round(Number(n) * 100) / 100);

function degreeSection(plugin, res, el) {
  const D = degreeState(plugin, res), sec = el.createEl('section', { cls: 'hq-group hq-degree' }), A = avgName(), edit = () => new DegreeModal(plugin).open();
  if (!D.recorded && !D.completed && !D.required) {
    const q = sec.createDiv({ cls: 'hq-quiet' }); q.appendText('Your overall average builds up here as terms finish. ');
    q.createEl('button', { cls: 'hq-link-btn', text: `Add the ${unitWord()}s you already have` }).addEventListener('click', edit); return;
  }
  const h = head(sec, 'Your degree'); h.createEl('button', { cls: 'hq-h-link', text: 'Edit' }).addEventListener('click', edit);
  const ans = answerBox(sec), p = ans.createDiv({ cls: 'hq-big', text: D.average === null ? '–' : fmtAvg(D.average) }); p.createSpan({ cls: 'hq-big-unit', text: ` overall ${A}` });
  const doing = D.projected ? D.projected.units : 0;
  if (D.required) {
    const w = (x) => `${Math.min(100, Math.max(0, x / D.required * 100)).toFixed(2)}%`, part = Math.min(doing, D.remaining);
    const bar = ans.createDiv({ cls: 'hq-deg-bar', attr: { role: 'img', 'aria-label': `${num1(D.completed)} of ${units(D.required)} finished${part ? `, ${num1(part)} in progress` : ''}` } });
    bar.createSpan({ cls: 'is-done' }).style.width = w(D.completed); if (part) bar.createSpan({ cls: 'is-now' }).style.width = w(part);
  }
  const line = [`${num1(D.completed)}${D.required ? ` of ${num1(D.required)}` : ''} ${unitWord()}${D.completed === 1 && !D.required ? '' : 's'} finished`, doing ? `${num1(doing)} in progress` : null, D.required && D.remaining === 0 ? 'all done' : null].filter(Boolean).join(', ') + '.';
  ans.createDiv({ cls: 'hq-quiet', text: line + (D.projected && D.average !== null ? ` ${fmtAvg(D.projected.average)} if this term’s grades stay as they are.` : D.projected ? ` ${A} so far this term: ${fmtAvg(D.projected.average)}.` : '') });
  if (D.partial) { const q = sec.createDiv({ cls: 'hq-quiet' }); q.appendText(`This ${A} covers only courses added here. `); q.createEl('button', { cls: 'hq-link-btn', text: 'Add your earlier average' }).addEventListener('click', edit); }
  else if (!D.required) { const q = sec.createDiv({ cls: 'hq-quiet' }); q.createEl('button', { cls: 'hq-link-btn', text: `Add the ${unitWord()}s your degree requires` }).addEventListener('click', edit); q.appendText(' to see how much is left.'); }
  if (D.missing.length) {
    const q = sec.createDiv({ cls: 'hq-quiet hq-deg-miss' }); q.appendText('Left out: ');
    D.missing.slice(0, 6).forEach((m, i) => { if (i) q.appendText(', '); const a = q.createEl('a', { href: '#', text: m.name }); a.addEventListener('click', (e) => { e.preventDefault(); openCourse(plugin, m.path); }); q.appendText(m.why === 'units' ? ` (no ${unitWord()}s)` : m.why === 'grade' ? ' (no final grade)' : ` (${m.grade} is not on your scale)`); });
    if (D.missing.length > 6) q.appendText(` and ${D.missing.length - 6} more`); q.appendText('.');
  }
  if (D.honors.length) {
    const box = sec.createDiv({ cls: 'hq-deg-honors' });
    const pct = isPctGrading() ? '%' : '', say = { met: () => 'Reached', missed: () => 'Not reached', out: () => 'Out of reach', safe: () => 'Yours, whatever comes', reach: (x) => `Average ${((grading().higherIsBetter === false ? Math.floor(x.need * 100 + 1e-6) : Math.ceil(x.need * 100 - 1e-6)) / 100).toFixed(2)}${pct} ${grading().higherIsBetter === false ? 'or lower' : 'or higher'} on the ${unitWord()}s left` };
    for (const x of D.honors) { const r = box.createDiv({ cls: 'hq-kv-row' + (x.state === 'out' || x.state === 'missed' ? ' is-out' : '') }); r.createSpan({ cls: 'hq-kv-k', text: x.name }); r.createSpan({ cls: 'hq-kv-m', text: `${x.threshold}${pct}` }); r.createSpan({ cls: 'hq-kv-v', text: say[x.state](x) }); }
    sec.createDiv({ cls: 'hq-cap', text: 'By average alone, if every unit left is graded. Your school may have other rules, such as residency or no failing grades.'.replace('unit', unitWord()) + (D.assumesRetake ? ' Assumes you retake what you did not pass.' : '') });
  }
  if (D.trend.length > 1) {
    const det = sec.createEl('details', { cls: 'hq-disclose' }); det.createEl('summary', { text: `${A} by term` });
    const t = det.createDiv({ cls: 'hq-scroll' }).createEl('table', { cls: 'hq-table hq-table-compact' }), hr = t.createEl('thead').createEl('tr'), b = t.createEl('tbody');
    for (const x of ['Term', A, 'Overall after it', unitWord() === 'unit' ? 'Units' : 'Credits']) hr.createEl('th', { text: x });
    for (const x of D.trend) { const rec = x.path && sortedTerms(plugin).find((y) => y.path === x.path), tr = b.createEl('tr'); for (const c of [rec ? rec.code : 'Before tracking', fmtAvg(x.average), fmtAvg(x.soFar), num1(x.units)]) tr.createEl('td', { text: c }); }
  }
  sec.createDiv({ cls: 'hq-cap', text: `Unofficial. Your registrar’s record is the one that counts.${D.retakes && CFG.retakes !== 'all' ? ` Retakes: only the ${CFG.retakes} attempt counts.` : ''}${D.noPassMark ? ' No pass mark is set, so every finished course counts as passed.' : ''}` });
}

// What a transcript says about the time before this tracker
class DegreeModal extends Modal {
  constructor(plugin, after) { super(plugin.app); this.plugin = plugin; this.after = after; const d = CFG.degree || {}, s = (k) => (d[k] === undefined ? '' : String(d[k])); this.v = { required: s('required'), priorUnits: s('priorUnits'), priorAverage: s('priorAverage'), priorAvgUnits: s('priorAvgUnits'), retakes: CFG.retakes }; }
  onOpen() {
    modalBase(this, 'Your degree'); const c = this.contentEl, v = this.v, u = unitWord(), U = u === 'unit' ? 'Units' : 'Credits', A = avgName();
    const f = (name, key, desc) => new Setting(c).setName(name).setDesc(desc).addText((t) => { t.inputEl.type = 'number'; t.inputEl.min = '0'; t.inputEl.step = 'any'; t.setValue(v[key]).onChange((s) => (v[key] = s)); });
    f(`${U} to graduate`, 'required', 'From your curriculum or student handbook');
    f(`${U} finished before this tracker`, 'priorUnits', `With transfer ${u}s, without courses you added here`);
    f(`Your ${A} for those`, 'priorAverage', 'From your transcript');
    f(`${U} counted in that ${A}`, 'priorAvgUnits', `Only if some do not count, such as transfer ${u}s`);
    new Setting(c).setName('Retaken courses').setDesc(`Which attempts count in the overall ${A}`).addDropdown((d) => { d.addOption('all', 'Every attempt'); d.addOption('latest', 'Only the latest'); d.addOption('best', 'Only the best'); d.setValue(v.retakes).onChange((s) => (v.retakes = s)); });
    formFoot(this, c, 'Save');
  }
  onClose() { this.contentEl.empty(); }
  save() { return guardedSave(this); }
  async _save() {
    const v = this.v, d = {}, g = grading(), n = {};
    for (const k of ['required', 'priorUnits', 'priorAverage', 'priorAvgUnits']) { if (String(v[k]).trim() === '') continue; n[k] = numOrNull(v[k]); if (!(n[k] >= 0)) { this.msg.setText('Use plain numbers of zero or more.'); return; } d[k] = n[k]; }
    const pts = isPctGrading() ? [0, 100] : g.scale.map((r) => Number(r.points)), lo = Math.min(...pts), hi = Math.max(...pts);
    if (d.priorAverage !== undefined && (d.priorAverage < lo || d.priorAverage > hi)) { this.msg.setText(`On your scale, a ${avgName()} is between ${lo} and ${hi}.`); return; }
    if (d.priorAverage !== undefined && !(d.priorUnits > 0)) { this.msg.setText(`Add how many ${unitWord()}s that ${avgName()} covers.`); return; }
    if (d.priorAvgUnits !== undefined && d.priorAvgUnits > (d.priorUnits || 0)) { this.msg.setText(`More ${unitWord()}s are counted than were finished.`); return; }
    CFG.degree = d; CFG.retakes = v.retakes; await this.plugin.saveSettings(); this.close(); if (this.after) this.after();
  }
}

// Every final grade of a term in one form, instead of one course at a time
class FinalGradesModal extends Modal {
  constructor(plugin, term) {
    super(plugin.app); this.plugin = plugin; this.term = term;
    this.rows = coursesIn(plugin, term.path).filter((c) => c.fm.status !== 'Withdrawn').map((c) => ({ c, was: blank(c.fm.official_grade) ? '' : String(c.fm.official_grade).trim(), v: blank(c.fm.official_grade) ? '' : String(c.fm.official_grade).trim() }));
    this.finish = statusOf(plugin, term) === 'Active' && !!HQCore.parseDate(term.rec.fm.end) && HQCore.parseDate(term.rec.fm.end) < HQCore.parseDate(todayStr());
  }
  onOpen() {
    modalBase(this, 'Final grades'); const c = this.contentEl, F = this.plugin.result.fields, g = grading();
    c.createDiv({ cls: 'hq-form-hint', text: `${this.term.code}. Type what your school recorded; leave the rest for later.` });
    const marks = [...new Set((g.marks || []).map((m) => m.label).concat(['INC', 'P'], g.dropped || []))].filter((m) => !g.scale.some((r) => r.label === m));
    this.rows.forEach((r, i) => {
      const f = F.get(r.c.path) || {}, code = r.c.fm.course_code || baseName(r.c.path), s = new Setting(c).setName(code).setDesc(f.calc_grade ? `From your scores: ${fmtGrade(f.calc_grade)}` : f.live_grade ? `From your scores: ${f.live_grade}` : 'No scores here');
      if (isPctGrading()) s.addText((x) => { x.inputEl.setAttr('aria-label', `Final grade for ${code}`); x.setPlaceholder('e.g. 91').setValue(r.v).onChange((v) => (r.v = v.trim())); if (!i) window.setTimeout(() => x.inputEl.focus(), 30); });
      else s.addDropdown((d) => { d.addOption('', 'Not yet'); for (const l of [...new Set(g.scale.map((x) => x.label).filter(Boolean).concat(marks, r.v ? [r.v] : []))]) d.addOption(l, l); d.setValue(r.v).onChange((v) => (r.v = v)); if (d.selectEl) { d.selectEl.setAttr('aria-label', `Final grade for ${code}`); if (!i) window.setTimeout(() => d.selectEl.focus(), 30); } });
    });
    if (statusOf(this.plugin, this.term) === 'Active') new Setting(c).setName('This term is over').setDesc('Marks it completed. Every record stays.').addToggle((t) => t.setValue(this.finish).onChange((b) => (this.finish = b)));
    formFoot(this, c, 'Save grades');
  }
  onClose() { this.contentEl.empty(); }
  save() { return guardedSave(this); }
  async _save() {
    const P = this.plugin, changed = this.rows.filter((r) => r.v !== r.was), odd = changed.find((r) => { if (!r.v) return false; const x = HQCore.gradeValue(r.v, grading()); return !x.counts && !x.dropped && !knownMark(r.v); });
    if (odd) { this.msg.setText(`"${odd.v}" is not a grade on your scale.`); return; }
    const high = changed.find((r) => r.v && pctOdd(r.v)); if (high && this.sureOf !== high.v) { this.sureOf = high.v; this.msg.setText(`${high.v}% is outside 0 to 100. Fix it, or save again to keep it.`); return; }
    for (const r of changed) await setFm(P, r.c.path, { official_grade: r.v || null });
    const ended = this.finish && statusOf(P, this.term) === 'Active'; if (ended) await setFm(P, this.term.path, { status: 'Completed' });
    this.close(); toast(changed.length ? `Saved ${plural(changed.length, 'final grade')}` : 'Saved', changed.length ? async () => { for (const r of changed) await setFm(P, r.c.path, { official_grade: r.was || null }); if (ended) await setFm(P, this.term.path, { status: 'Active' }); } : null);
  }
}
