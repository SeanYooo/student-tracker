// =====================================================================
// Record management: terms, courses, grade components, assessments,
// transaction history, CSV export.
//
// Bundled after plugin.js by build.sh, so it shares its scope (RENDER, ACTIONS,
// DB, helpers). Every write goes to an existing record's input properties or
// creates a new record in the usual folder; calculated fields stay with core.js.
// Deletions go through Obsidian's trash (fileManager.trashFile), never unlink.
// =====================================================================

const TERM_STATUS = ['Planned', 'Active', 'Completed', 'Archived'];
const COURSE_STATUS = ['In progress', 'Completed', 'Withdrawn'];

const blank = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
const baseName = (p) => p.split('/').pop().replace(/\.md$/, '');
const lk = (path, label) => `[[${path.replace(/\.md$/, '')}|${label}]]`;
const first = (v) => (Array.isArray(v) ? v[0] : v) || null;
const numOrNull = (s) => { const t = String(s === null || s === undefined ? '' : s).trim(); if (t === '') return null; const n = Number(t); return isNaN(n) ? null : n; };
const pctText = (w) => (blank(w) ? '' : String(Math.round(Number(w) * 100000) / 1000));
function fileOf(plugin, path) { const f = plugin.app.vault.getAbstractFileByPath(path); return f instanceof TFile ? f : null; }
async function setFm(plugin, path, patch) {
  const f = fileOf(plugin, path); if (!f) throw new Error('that note is no longer there'); if (!Object.keys(patch).length) return;
  await plugin.app.fileManager.processFrontMatter(f, (fm) => { for (const [k, v] of Object.entries(patch)) fm[k] = v === '' || v === undefined ? null : v; });
}
// What an edit form changed, against the note as it was when the form opened. The rest is not written, so a score or
// grade that synced in meanwhile is not put back to what it was.
// Values that only mean something together go together, or a new score could meet another device's total.
const TOGETHER = [['raw_score', 'total_score'], ['course', 'component'], ['type', 'account', 'to_account', 'category', 'savings_goal'], ['frequency', 'first_due'], ['start', 'end']];
async function saveForm(plugin, rec, patch) {
  const was = rec.raw || {}, diff = new Set(Object.keys(patch).filter((k) => JSON.stringify(normal(was[k])) !== JSON.stringify(normal(patch[k]))));
  for (const g of TOGETHER) if (g.some((k) => diff.has(k))) for (const k of g) if (k in patch) diff.add(k);
  const out = Object.fromEntries([...diff].map((k) => [k, patch[k]])); await setFm(plugin, rec.path, out);
  rec.raw = Object.assign({}, was, out); // the form may stay open if a later step fails, and be saved again
}
function rerender(plugin) { for (const v of plugin.views) v.render(); }
// Obsidian 1.15.1 and later answers false when the system trash refuses a note; older versions answer nothing
async function trash(plugin, paths) {
  let n = 0;
  for (const p of paths) { const f = fileOf(plugin, p); if (!f) continue; if ((await plugin.app.fileManager.trashFile(f)) === false) throw new Error(`“${baseName(p)}” could not be moved to the trash.${n ? ` ${plural(n, 'note')} already moved.` : ''}`); n++; }
  return n;
}
async function appendBody(plugin, file, body) { await plugin.app.vault.append(file, body); }
// Small choices this device remembers for this vault, such as the course you last viewed.
// v0.1 kept them for every vault together; those are still read until a new choice is saved.
const store = {
  vault: '',
  get: (k) => { try { const v = window.localStorage.getItem(`hq-${store.vault}:${k}`); return v === null ? window.localStorage.getItem('hq-' + k) : v || null; } catch (e) { return null; } },
  set: (k, v) => { try { window.localStorage.setItem(`hq-${store.vault}:${k}`, v === null ? '' : v); } catch (e) { /* private mode */ } },
};

// ---------- terms ----------
// A term note carries its own name, school year and period. Terms are ordered by school year,
// then by the period's place in Settings, then by start date.
function termInfo(plugin, rec) {
  const fm = rec.fm;
  const y = Number(fm.year) || Number((/(\d{4})/.exec(String(fm.school_year || '')) || [])[1]) || (HQCore.parseDate(String(fm.start || '')) || { getFullYear: () => 0 }).getFullYear();
  const idx = CFG.termPeriods.indexOf(fm.period);
  return { rec, path: rec.path, code: fm.term || baseName(rec.path), year: fm.school_year || (y ? schoolYearText(y) : 'Other'), start: y, idx: idx < 0 ? 99 : idx, startDate: String(fm.start || ''), period: fm.period || '', status: fm.status || null };
}
function sortedTerms(plugin) {
  return (plugin.records.terms || []).map((r) => termInfo(plugin, r))
    .sort((a, b) => a.start - b.start || a.idx - b.idx || a.startDate.localeCompare(b.startDate) || a.code.localeCompare(b.code));
}
// The active term: the one marked status Active (latest if several), else the latest term.
function activeTermRec(plugin) {
  const ts = sortedTerms(plugin);
  const act = ts.filter((t) => t.status === 'Active');
  if (act.length) return act[act.length - 1];
  // Between terms: the one planned next, not the last one of the year
  const over = ts.reduce((n, t, i) => (['Completed', 'Archived'].includes(t.status) ? i : n), -1), next = over < 0 ? null : ts.slice(over + 1).find((t) => t.status === 'Planned');
  return next || ts[ts.length - 1] || null;
}
function activeTerm(plugin, res) {
  const a = plugin.records && activeTermRec(plugin);
  return (a && res.terms.find((t) => t.path === a.path)) || res.terms[0];
}
function statusOf(plugin, t) { const a = activeTermRec(plugin); return t.status || (a && a.path === t.path ? 'Active' : 'Completed'); }
function viewedTermPath(plugin) {
  const v = store.get('view-term');
  if (v && plugin.records.terms.some((t) => t.path === v)) return v;
  const a = activeTermRec(plugin); return a ? a.path : null;
}
const courseTerm = (c) => first(c.fm.term);
function coursesIn(plugin, termPath) {
  const a = activeTermRec(plugin);
  return plugin.records.courses.filter((c) => courseTerm(c) === termPath || (!courseTerm(c) && a && termPath === a.path))
    .sort((x, y) => String(x.fm.course_code || '').localeCompare(String(y.fm.course_code || '')));
}
function inActiveTerm(plugin, c) { const a = activeTermRec(plugin); return !a || courseTerm(c) === a.path || !courseTerm(c); }
// Work that belongs on today's lists: its course is in the active term and not withdrawn.
function taskInActiveTerm(plugin, t) {
  const cp = first(t.fm.course); if (!cp) return true;
  const c = plugin.records.courses.find((r) => r.path === cp);
  return !c || (inActiveTerm(plugin, c) && c.fm.status !== 'Withdrawn');
}
const compsOf = (plugin, cp) => plugin.records.components.filter((g) => first(g.fm.course) === cp)
  .sort((a, b) => (Number(b.fm.weight) || 0) - (Number(a.fm.weight) || 0) || String(a.fm.component).localeCompare(String(b.fm.component)));
const tasksOf = (plugin, cp) => plugin.records.tasks.filter((t) => first(t.fm.course) === cp);
const compShort = (g) => String(g.fm.component || baseName(g.path)).replace(/^.*·\s*/, '');
function openCourse(plugin, path) {
  const c = plugin.records.courses.find((r) => r.path === path);
  if (c && courseTerm(c)) store.set('view-term', courseTerm(c));
  store.set('view-course', path);
  const leaf = plugin.app.workspace.getActiveViewOfType(MarkdownView);
  if (leaf && leaf.file && pageOf(leaf.file.path) === 'Academics/Courses.md') rerender(plugin); else plugin.open('Academics/Courses.md');
}


// =====================================================================
// Term modal: new term / every period of a school year / edit
// =====================================================================
class TermModal extends Modal {
  constructor(plugin, rec) {
    super(plugin.app); this.plugin = plugin; this.rec = rec || null;
    const ts = sortedTerms(plugin), last = ts[ts.length - 1];
    if (rec) { const t = termInfo(plugin, rec); this.v = { status: statusOf(plugin, t), start_date: rec.fm.start || '', end_date: rec.fm.end || '', notes: rec.fm.notes || '' }; }
    else {
      // Suggest the period after the latest one on record
      const now = CFG.yearSpans ? schoolYearNow() : new Date().getFullYear(); let start = now, idx = 0;
      if (last && last.start) { start = last.start; idx = last.idx + 1; if (last.idx === 99 || idx >= CFG.termPeriods.length) { idx = 0; start = last.start + 1; } }
      this.v = { start, key: String(idx), active: termOver(plugin), start_date: '', end_date: '' };
    }
    // Each row remembers the text it came from, so only what is changed here is written
    this.v.breaks = [].concat((rec && rec.fm.breaks) || []).flatMap(offParts).flatMap((src) => HQCore.breaksOf(src).map((b) => ({ from: b.from, to: b.to === b.from ? '' : b.to, src, was: breakLine(b) })));
    this.had = [...this.v.breaks];
  }
  onOpen() { modalBase(this, this.rec ? `Term ${this.rec.fm.term}` : 'New term'); this.draw(true); }
  draw(first) {
    const c = this.contentEl; c.empty(); const v = this.v;
    if (this.rec) {
      const t = termInfo(this.plugin, this.rec);
      c.createDiv({ cls: 'hq-form-hint', text: [t.period, t.year].filter(Boolean).join(' · ') });
      new Setting(c).setName('Status').setDesc('Home and Courses follow the term marked Active. Archived terms keep every record and grade.').addDropdown((d) => { TERM_STATUS.forEach((s) => d.addOption(s, s)); d.setValue(v.status).onChange((s) => (v.status = s)); });
    } else {
      if (this.hint) c.createDiv({ cls: 'hq-form-hint', text: this.hint });
      new Setting(c).setName('School year').setDesc(CFG.yearSpans ? `The year it starts, e.g. ${schoolYearNow()}` : 'The year').addText((x) => { x.inputEl.type = 'number'; x.setValue(String(v.start)).onChange((s) => { v.start = s; this.preview(); }); if (first) window.setTimeout(() => x.inputEl.focus(), 30); });
      new Setting(c).setName('Period').addDropdown((d) => { CFG.termPeriods.forEach((p, i) => d.addOption(String(i), p)); if (CFG.termPeriods.length > 1) d.addOption('year', 'Every period in that school year'); d.setValue(v.key).onChange((s) => { v.key = s; this.preview(); }); });
      new Setting(c).setName('Make this my current term').setDesc('Home and new tasks follow the current term. The one before it is marked completed.').addToggle((t) => t.setValue(v.active).onChange((b) => (v.active = b)));
      this.pv = c.createDiv({ cls: 'hq-form-hint hq-preview' }); this.preview();
    }
    new Setting(c).setName('Classes start').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.start_date).onChange((s) => (v.start_date = s)); });
    new Setting(c).setName('Classes end').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.end_date).onChange((s) => (v.end_date = s)); });
    const b = new Setting(c).setName('Breaks and holidays').setDesc('Days without classes, such as a semester break. They get no reminders. For one day, leave the second date empty.');
    b.addButton((x) => { x.setButtonText(v.breaks.length ? 'Add another' : 'Add a break').onClick(() => { v.breaks.push({ from: '', to: '' }); this.draw(); const all = this.contentEl.querySelectorAll('.hq-break input'); if (all.length > 1) all[all.length - 2].focus(); }); if (x.buttonEl) { x.buttonEl.addClass('hq-textbtn'); x.buttonEl.addClass('hq-break-add'); } });
    v.breaks.forEach((r, i) => {
      const row = c.createDiv({ cls: 'hq-break' });
      for (const [k, l] of [['from', 'First day off'], ['to', 'Last day off']]) { if (k === 'to') row.createSpan({ cls: 'hq-quiet', text: 'to' }); const x = row.createEl('input', { type: 'date', attr: { 'aria-label': `${l}, break ${i + 1}` } }); x.value = r[k]; x.addEventListener('input', () => { r[k] = x.value; }); }
      iconBtn(row, 'x', `Remove break ${i + 1}`, () => { v.breaks.splice(i, 1); this.draw(); const l = this.contentEl.querySelectorAll('.hq-break button'), next = l[Math.min(i, l.length - 1)] || this.contentEl.querySelector('.hq-break-add'); if (next) next.focus(); });
    });
    const courses = this.rec ? coursesIn(this.plugin, this.rec.path).length : 0;
    formFoot(this, c, this.rec ? 'Save term' : 'Create', this.rec && !courses ? { del: () => this.remove(), delLabel: 'Delete empty term' } : {});
  }
  codes() {
    const y = Number(this.v.start); if (!(y > 1900 && y < 2200)) return [];
    const idxs = this.v.key === 'year' ? CFG.termPeriods.map((_, i) => i) : [Number(this.v.key) || 0];
    return idxs.map((i) => ({ name: termNameFor(y, i), idx: i }));
  }
  preview() {
    if (!this.pv) return; const cs = this.codes().map((x) => x.name);
    const dup = cs.filter((x) => this.plugin.records.terms.some((t) => t.fm.term === x));
    this.pv.setText(!cs.length ? 'Enter the year as four digits.' : dup.length ? `${dup.join(', ')} already exists.` : `Creates ${cs.join(', ')}.`);
  }
  save(again) { return guardedSave(this, again); }
  async _save() {
    const P = this.plugin, v = this.v;
    if (v.start_date && v.end_date && v.end_date <= v.start_date) { refuse(this, 'Classes must end after they start.', 'Classes end'); return; }
    const breaks = [];
    for (const [i, r] of v.breaks.entries()) {
      const field = (k) => `${k === 'from' ? 'First' : 'Last'} day off, break ${i + 1}`;
      if (!r.from && !r.to) continue; if (!r.from) { refuse(this, 'Enter the first day of this break.', field('from')); return; }
      if (r.to && r.to < r.from) { refuse(this, 'A break must end after it starts.', field('to')); return; }
      if ((v.end_date && r.from > v.end_date) || (v.start_date && (r.to || r.from) < v.start_date)) { refuse(this, 'This break is outside the term.', field('from')); return; }
      breaks.push({ line: breakLine({ from: r.from, to: r.to || r.from }), row: r });
    }
    // Rows left as they were are not written, and neither is a holiday that reached the note meanwhile
    const kept = new Set(breaks.filter((b) => b.line === b.row.was).map((b) => b.row)), add = breaks.filter((b) => !kept.has(b.row)).map((b) => b.line), drop = this.had.filter((r) => !kept.has(r)).map((r) => r.src);
    const saveBreaks = async (path) => {
      if (!add.length && !drop.length) return; const f = fileOf(P, path); if (!f) throw new Error('that note is no longer there');
      await P.app.fileManager.processFrontMatter(f, (fm) => { const now = dropParts([].concat(fm.breaks || []), drop); for (const a of add) if (!now.includes(a)) now.push(a); fm.breaks = now.length ? now.sort() : null; });
    };
    if (this.rec) {
      if (v.status === 'Active') await demoteActive(P, this.rec.path);
      await saveForm(P, this.rec, { status: v.status, start: v.start_date || null, end: v.end_date || null }); await saveBreaks(this.rec.path);
      new Notice(`Saved ${this.rec.fm.term}`); this.close(); return;
    }
    const cs = this.codes();
    if (!cs.length) { this.msg.setText('Enter the school year as four digits.'); return; }
    const dup = cs.filter((x) => P.records.terms.some((t) => t.fm.term === x.name)).map((x) => x.name);
    if (dup.length) { this.msg.setText(`${dup.join(', ')} already exists. Pick it from the term list instead.`); return; }
    let firstPath = null;
    for (const [i, x] of cs.entries()) {
      const f = await createTerm(P, Number(v.start), x.idx, v.active && i === 0, { start: i === 0 ? v.start_date || null : null, end: i === 0 ? v.end_date || null : null });
      if (!firstPath) { firstPath = f.path; await saveBreaks(f.path); }
    }
    store.set('view-term', firstPath); store.set('view-course', null);
    new Notice(`Created ${cs.map((x) => x.name).join(', ')}`); this.close();
    if (this.then) await this.then();
    window.setTimeout(() => rerender(P), 900);
  }
  remove() {
    const P = this.plugin, rec = this.rec;
    new ConfirmModal(P, { title: `Delete ${rec.fm.term}?`, body: 'This term has no courses. Its note moves to the trash.', confirm: 'Delete term', danger: true, run: async () => { await trash(P, [rec.path]); store.set('view-term', null); new Notice(`Deleted ${rec.fm.term}`); } }).open();
    this.close();
  }
}
// No current term, or its last day has passed: the next one made is probably the current one
function termOver(plugin) { const a = activeTermRec(plugin), end = a && HQCore.parseDate(a.rec.fm.end); return !a || !!(end && end < HQCore.parseDate(todayStr())) || a.status === 'Completed' || a.status === 'Archived'; }
async function demoteActive(plugin, keepPath) {
  for (const t of plugin.records.terms) if (t.path !== keepPath && t.fm.status === 'Active') await setFm(plugin, t.path, { status: 'Completed' });
  // A term with no status that is currently the implicit active one gets an explicit status too
  const a = activeTermRec(plugin);
  if (a && a.path !== keepPath && !a.status) await setFm(plugin, a.path, { status: 'Completed' });
}
async function setActiveTerm(plugin, path) { await demoteActive(plugin, path); await setFm(plugin, path, { status: 'Active' }); }

// =====================================================================
// Course modal: add (with grade components) / edit
// =====================================================================
class CourseModal extends Modal {
  constructor(plugin, o = {}) {
    super(plugin.app); this.plugin = plugin; this.rec = o.rec || null; this.focus = o.focus || null;
    const f = this.rec ? this.rec.fm : {}, lines = [].concat(blank(f.class_times) ? [] : f.class_times).map(String);
    // Class times as rows: one row can cover several days. A line that cannot be read is kept as it is.
    const times = []; this.oddTimes = lines.filter((x) => HQCore.parseMeetings(x).problems.length);
    for (const m of HQCore.parseMeetings(lines.filter((x) => !this.oddTimes.includes(x))).meetings) {
      const start = HQCore.clockText(m.start), end = HQCore.clockText(m.end), row = times.find((r) => r.start === start && r.end === end && r.room === m.room);
      if (row) row.days.push(m.day); else times.push({ days: [m.day], start, end, room: m.room });
    }
    const cut = HQCore.parseCutoffs(f.cutoffs, grading()), fits = grading().scale.slice(0, -1).map((r) => r.label);
    // Minimums left from another scale have no box here, so they would block every save
    this.oddCuts = isPctGrading() ? [] : Object.keys(cut).filter((k) => !fits.includes(k)); for (const k of this.oddCuts) delete cut[k];
    this.v = {
      course_code: f.course_code || '', course_title: f.course_title || '', units: blank(f.units) ? '' : String(f.units),
      term: this.rec ? courseTerm(this.rec) : o.term || viewedTermPath(plugin), status: f.status || 'In progress', official_grade: blank(f.official_grade) ? '' : String(f.official_grade),
      section: f.section || '', room: f.room || '', schedule: f.schedule || '', instructor: f.instructor || '', contact: f.contact || '', consultation: f.consultation || '', meeting_space: f.meeting_space || '', syllabus: f.syllabus || '',
      cut, retake: f.retake === true,
      times, remind: f.class_reminders !== false, term_start: '', term_end: '', absence_limit: blank(f.absence_limit) ? '' : String(f.absence_limit),
      comps: [{ name: '', weight: '' }], copyFrom: '', line: '',
    };
  }
  onOpen() { modalBase(this, this.rec ? `Edit ${this.rec.fm.course_code}` : 'Add course'); this.modalEl.addClass('hq-modal-wide'); this.draw(); }
  draw() {
    const c = this.contentEl, sc = [this.modalEl.scrollTop, c.scrollTop]; c.empty(); const v = this.v, P = this.plugin;
    const firstDraw = !this.drawn; this.drawn = true;
    window.setTimeout(() => { this.modalEl.scrollTop = sc[0]; c.scrollTop = sc[1]; }, 0);
    const text = (parent, name, key, o = {}) => new Setting(parent).setName(name).setDesc(o.desc || '').addText((x) => { if (o.type) x.inputEl.type = o.type; x.setPlaceholder(o.ph || '').setValue(v[key]).onChange((s) => (v[key] = s)); if (o.focus && firstDraw) window.setTimeout(() => x.inputEl.focus(), 30); });
    text(c, 'Course code', 'course_code', { ph: 'e.g. CS 101', focus: !this.rec });
    text(c, 'Course title', 'course_title', { ph: 'e.g. Introduction to Programming' });
    text(c, unitWord() === 'unit' ? 'Units' : 'Credits', 'units', { type: 'number', ph: 'e.g. 3', desc: `Needed for your ${avgName()}. Type 0 if the course has none.` });
    new Setting(c).setName('Term').addDropdown((d) => { for (const t of sortedTerms(P).reverse()) d.addOption(t.path, String(t.code).includes(t.period) ? t.code : `${t.code}, ${t.period}`); d.setValue(v.term || '').onChange((s) => { v.term = s; v.term_start = v.term_end = ''; this.draw(); }); });
    new Setting(c).setName('Status').addDropdown((d) => { COURSE_STATUS.forEach((s) => d.addOption(s, s)); d.setValue(v.status).onChange((s) => (v.status = s)); });

    this.drawTimes(c, firstDraw);
    const det = c.createEl('details', { cls: 'hq-form-sec' }); if (this.rec && !this.focus) det.open = true;
    det.createEl('summary', { text: 'Class details' });
    text(det, 'Section', 'section'); text(det, 'Room', 'room'); if (v.schedule) text(det, 'Schedule note', 'schedule', { desc: 'Shown when no class times are set' });
    text(det, 'Instructor', 'instructor'); text(det, 'Contact', 'contact'); text(det, 'Consultation', 'consultation');
    text(det, 'Meeting space', 'meeting_space', { ph: 'Link' }); text(det, 'Syllabus', 'syllabus', { ph: 'Link' });

    const g = c.createEl('details', { cls: 'hq-form-sec' }); g.open = !!this.rec;
    const gs = grading();
    g.createEl('summary', { text: isPctGrading() ? 'Official grade' : 'Grade minimums and official grade' });
    if (!isPctGrading()) {
      const defs = HQCore.cutoffsFor({}, gs);
      g.createDiv({ cls: 'hq-form-hint', text: `The lowest percentage for each grade, from the syllabus. ${defs[0] === null ? 'Boxes you leave blank stay unknown, and no grade is shown where that matters.' : 'Blank boxes use your usual minimums where they fit.'}` });
      if (this.oddCuts.length) g.createDiv({ cls: 'hq-form-hint', text: `Minimums for ${this.oddCuts.join(', ')} are not used on your scale. Saving removes them.` });
      const cut = g.createDiv({ cls: 'hq-cutoffs' });
      gs.scale.slice(0, -1).forEach((r, i) => {
        const w = cut.createEl('label', { cls: 'hq-cut' }); w.createSpan({ text: r.label });
        const inp = w.createEl('input', { type: 'number', attr: { step: 'any', 'aria-label': `Lowest percentage for ${r.label}`, placeholder: defs[i] === null ? '' : String(defs[i]) } });
        inp.value = v.cut[r.label] === undefined ? '' : String(v.cut[r.label]);
        if (this.focus === 'cutoffs' && firstDraw && !inp.value && defs[i] === null && !cut.dataset.hqAsk) { cut.dataset.hqAsk = '1'; window.setTimeout(() => { inp.scrollIntoView({ block: 'center' }); inp.focus(); }, 30); }
        inp.addEventListener('input', () => { if (inp.value.trim() === '') delete v.cut[r.label]; else v.cut[r.label] = Number(inp.value); });
      });
    }
    new Setting(g).setName('Official grade').setDesc('The final grade your school records. It replaces the calculated one.').addText((x) => x.setPlaceholder(isPctGrading() ? 'e.g. 91' : gs.scale.slice(0, 3).map((r) => r.label).join(', ') + '…').setValue(v.official_grade).onChange((s) => (v.official_grade = s.trim())));

    // Offered only when it can matter: another course has this code, or it was already marked
    const again = v.retake || P.records.courses.some((r) => !(this.rec && r.path === this.rec.path) && courseKey(r.fm.course_code) && courseKey(r.fm.course_code) === courseKey(v.course_code));
    if (again) new Setting(g).setName('This is a retake').setDesc(`You took ${v.course_code || 'this course'} before. Settings decides which attempts count in your overall ${avgName()}.`).addToggle((t) => t.setValue(v.retake).onChange((b) => { v.retake = b; }));

    if (!this.rec) this.drawComponents(c);
    else c.createDiv({ cls: 'hq-form-hint', text: 'Change the parts of the grade and their weights on the course itself, with Edit weights.' });
    formFoot(this, c, this.rec ? 'Save course' : 'Add course', this.rec ? { del: () => deleteCourse(P, this.rec, () => this.close()), delLabel: 'Delete course' } : {});
  }
  // Class times and the absence limit
  drawTimes(c, firstDraw) {
    const v = this.v, sec = c.createEl('details', { cls: 'hq-form-sec' }); sec.open = this.timesOpen === undefined ? !!(this.focus ? this.focus !== 'cutoffs' : !this.rec || v.times.length) : this.timesOpen;
    sec.addEventListener('toggle', () => { this.timesOpen = sec.open; });
    sec.createEl('summary', { text: 'Class times and absences' });
    if (this.focus === 'times' && !v.times.length) v.times.push({ days: [], start: '', end: '', room: '' });
    const order = (CFG.weekStart || 0) === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
    v.times.forEach((t, i) => {
      const r = sec.createDiv({ cls: 'hq-time-row' }), days = r.createDiv({ cls: 'hq-days', attr: { role: 'group', 'aria-label': 'Days' } });
      for (const d of order) {
        const b = days.createEl('button', { text: dayName(d, 'short').slice(0, 2), attr: { type: 'button', 'aria-label': dayName(d, 'long'), 'aria-pressed': String(t.days.includes(d)) } });
        b.addEventListener('click', () => { t.days = t.days.includes(d) ? t.days.filter((x) => x !== d) : [...t.days, d]; b.setAttr('aria-pressed', String(t.days.includes(d))); });
      }
      const line = r.createDiv({ cls: 'hq-time-line' });
      const time = (k, label) => { const x = line.createEl('input', { type: 'time', attr: { 'aria-label': label } }); x.value = t[k]; x.addEventListener('input', () => { t[k] = x.value; }); };
      time('start', 'Starts'); line.createSpan({ text: 'to' }); time('end', 'Ends');
      const room = line.createEl('input', { type: 'text', attr: { placeholder: 'Room', 'aria-label': 'Room' } }); room.value = t.room; room.addEventListener('input', () => { t.room = room.value; });
      iconBtn(line, 'x', 'Remove this class time', () => { v.times.splice(i, 1); this.timesOpen = true; this.draw(); });
    });
    for (const x of this.oddTimes) sec.createDiv({ cls: 'hq-form-hint', text: `Not understood, kept as it is: ${HQCore.parseMeetings(x).problems[0]}` });
    if (!v.times.length) sec.createDiv({ cls: 'hq-form-hint', text: 'Classes repeat on your Calendar until the term ends' + (remindLead() ? `, with a reminder ${remindLead()} minutes before each one.` : '.') });
    const add = sec.createEl('button', { cls: 'hq-link-btn', text: v.times.length ? 'Add another time' : 'Add a class time' });
    add.addEventListener('click', () => { v.times.push({ days: [], start: '', end: '', room: '' }); this.timesOpen = true; this.draw(); window.setTimeout(() => { const d = this.contentEl.querySelectorAll('.hq-days'), b = d.length && d[d.length - 1].querySelector('button'); if (b) b.focus(); }, 0); });
    if (v.times.length) {
      // Dates are asked for here only when the term has none: they say when the weekly classes start and stop
      const t = this.plugin.records.terms.find((x) => x.path === v.term);
      if (t && !(t.fm.start && t.fm.end)) {
        const s = new Setting(sec).setClass('hq-term-dates').setName('First and last day of classes').setDesc(`Optional, for the whole term. Without them, classes show every week and can’t go to Google or Apple Calendar.`);
        for (const [k, prop, label] of [['term_start', 'start', 'First day of classes'], ['term_end', 'end', 'Last day of classes']]) { s.addText((x) => { x.inputEl.type = 'date'; x.inputEl.setAttr('aria-label', label); x.setValue(v[k] || String(t.fm[prop] || '')).onChange((d) => (v[k] = d)); }); }
      }
      new Setting(sec).setName('Class reminders').setDesc(remindLead() ? `${remindLead()} minutes before each class.` : 'Reminders are off for every course on this device. Turn them on with Reminders and sync, beside your week.').addToggle((x) => x.setValue(v.remind).onChange((b) => (v.remind = b)));
    }
    new Setting(sec).setName('Absence limit').setDesc('The most absences your school allows for this course. Leave blank if you do not track it.').addText((x) => { x.inputEl.type = 'number'; x.inputEl.min = '0'; x.setPlaceholder('e.g. 6').setValue(v.absence_limit).onChange((s) => (v.absence_limit = s)); if (this.focus === 'limit' && firstDraw) window.setTimeout(() => { sec.scrollIntoView(); x.inputEl.focus(); }, 30); });
    if (this.focus === 'times' && firstDraw) window.setTimeout(() => sec.scrollIntoView(), 30);
  }
  // The rows as the strings saved in class_times, or a message about what is wrong
  timeLines() {
    const out = [], mins = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    for (const t of this.v.times) {
      const start = mins(t.start), end = mins(t.end), room = t.room.trim().replace(/\s+/g, ' ');
      if (!t.days.length && start === null && end === null && !room) continue;
      if (!t.days.length) return { error: 'Pick at least one day for each class time.' };
      if (start === null || end === null) return { error: 'Enter when each class starts and ends.' };
      if (end <= start) return { error: 'A class has to end after it starts.' };
      for (const day of t.days) out.push({ day, start, end, room });
    }
    out.sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7) || a.start - b.start);
    return { lines: [...new Set(out.map(HQCore.formatMeeting)), ...this.oddTimes] };
  }
  drawComponents(c) {
    const v = this.v, P = this.plugin;
    const sec = c.createEl('details', { cls: 'hq-form-sec' }); sec.open = true;
    sec.createEl('summary', { text: 'What makes up the grade' });
    const others = P.records.courses.filter((r) => compsOf(P, r.path).length);
    if (others.length) new Setting(sec).setName('Start from').setDesc('Copy the parts of another course').addDropdown((d) => {
      d.addOption('', 'Blank');
      for (const r of others.sort((a, b) => String(a.fm.course_code).localeCompare(String(b.fm.course_code)))) d.addOption(r.path, `${r.fm.course_code} · ${(termInfo(P, P.records.terms.find((t) => t.path === courseTerm(r)) || { fm: {}, path: '' }).code) || ''}`);
      d.setValue(v.copyFrom).onChange((s) => { v.copyFrom = s; if (s) v.comps = compsOf(P, s).map((g) => ({ name: compShort(g), weight: pctText(g.fm.weight) })); this.draw(); });
    });
    // The quickest way in: one line, as syllabi write it
    const paste = new Setting(sec).setName('Type or paste them').setDesc('For example: Quizzes 20, Midterm 30, Finals 50').addText((x) => { x.inputEl.addClass('hq-wide-in'); x.setValue(v.line).onChange((s) => (v.line = s));
      const fill = () => { const w = HQCore.parseWeights(v.line); if (!v.line.trim()) return; if (w.problems.length) { paste.setDesc(w.problems[0]); return; } v.comps = w.parts.map((p) => ({ name: p.name, weight: String(p.weight) })); v.line = ''; this.draw(); };
      x.inputEl.addEventListener('change', fill); pasteLines(x.inputEl); });
    const box = sec.createDiv({ cls: 'hq-comp-rows' });
    const head = box.createDiv({ cls: 'hq-comp-row is-head' }); head.createSpan({ text: 'Part' }); head.createSpan({ text: 'Weight %' }); head.createSpan();
    const total = sec.createDiv({ cls: 'hq-form-hint' });
    const sumUp = () => { const s = v.comps.reduce((a, x) => a + (Number(x.weight) || 0), 0); total.setText('Items in the same part count equally. ' + (v.comps.some((x) => x.name.trim()) ? `Weights add up to ${Math.round(s * 1000) / 1000}%` + (Math.abs(s - 100) > 0.001 ? ', not 100%. That is fine while the syllabus is incomplete.' : '.') : 'You can also add these later.')); };
    v.comps.forEach((row, idx) => {
      const r = box.createDiv({ cls: 'hq-comp-row' });
      const n = r.createEl('input', { type: 'text', attr: { placeholder: 'e.g. Quizzes', 'aria-label': 'Part of the grade' } }); n.value = row.name;
      n.addEventListener('input', () => { row.name = n.value; sumUp(); });
      const w = r.createEl('input', { type: 'number', attr: { step: 'any', placeholder: '20', 'aria-label': 'Weight percent' } }); w.value = row.weight;
      w.addEventListener('input', () => { row.weight = w.value; sumUp(); });
      w.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && idx === v.comps.length - 1) { e.preventDefault(); e.stopPropagation(); v.comps.push({ name: '', weight: '' }); this.draw(); window.setTimeout(() => { const ins = this.contentEl.querySelectorAll('.hq-comp-row input[type=text]'); ins[ins.length - 1].focus(); }, 0); } });
      iconBtn(r, 'x', 'Remove this part', () => { v.comps.splice(idx, 1); if (!v.comps.length) v.comps.push({ name: '', weight: '' }); this.draw(); });
    });
    const add = sec.createEl('button', { cls: 'hq-link-btn', text: 'Add another part' });
    add.addEventListener('click', () => { v.comps.push({ name: '', weight: '' }); this.draw(); window.setTimeout(() => { const ins = this.contentEl.querySelectorAll('.hq-comp-row input[type=text]'); if (ins.length) ins[ins.length - 1].focus(); }, 0); });
    sumUp();
  }
  save(again) { return guardedSave(this, again); }
  async _save() {
    const P = this.plugin, v = this.v, R = P.records;
    const code = v.course_code.trim().replace(/\s+/g, ' ');
    if (!code) { refuse(this, 'Enter the course code.', 'Course code'); return; }
    if (v.units !== '' && !(Number(v.units) >= 0)) { this.msg.setText(`${unitWord() === 'unit' ? 'Units' : 'Credits'} must be a number.`); return; }
    if (!v.term) { refuse(this, 'Pick a term. Create one first if the list is empty.', 'Term'); return; }
    const termRec = R.terms.find((t) => t.path === v.term);
    const clash = R.courses.find((r) => !(this.rec && r.path === this.rec.path) && courseTerm(r) === v.term && String(r.fm.course_code).toUpperCase() === code.toUpperCase());
    if (clash) { this.msg.setText(`${code} is already in ${termRec.fm.term}.`); return; }
    // A grading line still in its field counts too: it is read, or named as the thing to fix, never dropped
    const line = this.rec ? null : HQCore.parseWeights(v.line); if (line && line.problems.length) { refuse(this, line.problems[0], 'Type or paste them'); return; }
    const comps = this.rec ? [] : line.parts.length ? line.parts.map((p) => ({ name: p.name, weight: String(p.weight) })) : v.comps.filter((x) => x.name.trim()); // the same as leaving the field
    for (const x of comps) if (x.weight !== '' && !(Number(x.weight) >= 0)) { this.msg.setText(`Weight for ${x.name} must be a number.`); return; }
    const names = comps.map((x) => x.name.trim().toUpperCase());
    if (new Set(names).size !== names.length) { this.msg.setText('Two parts have the same name.'); return; }
    const times = this.timeLines(); if (times.error) { this.msg.setText(times.error); return; }
    const day1 = v.term_start || String(termRec.fm.start || ''), dayN = v.term_end || String(termRec.fm.end || '');
    if ((v.term_start || v.term_end) && day1 && dayN && dayN <= day1) { refuse(this, 'Classes must end after they start.', 'Last day of classes'); return; }
    if (v.absence_limit !== '' && !(Number(v.absence_limit) >= 0)) { this.msg.setText('The absence limit must be a number.'); return; }
    const order = (k) => { const i = grading().scale.findIndex((r) => r.label === k); return i < 0 ? 999 : i; };
    const cutText = Object.keys(v.cut).filter((k) => isFinite(v.cut[k])).sort((a, b) => order(a) - order(b)).map((k) => `${k} ${v.cut[k]}`).join(', ');
    // Minimums that contradict each other would give a wrong grade without a word, so they are not saved
    const cutBad = HQCore.cutoffProblems(cutText, grading()); if (cutBad.length) { this.msg.setText(cutBad[0]); return; }
    const og = v.official_grade, val = HQCore.gradeValue(og, grading());
    if (og && pctOdd(og) && this.sureOf !== og) { this.sureOf = og; this.msg.setText(`${og}% is outside 0 to 100. Fix it, or save again to keep it.`); return; }
    if (og && !val.counts && !val.dropped && !knownMark(og) && this.sureOf !== og) { this.sureOf = og; this.msg.setText(`"${og}" is not on your grading scale, so it will not count in your ${avgName()}. Fix it, or save again to keep it.`); return; }
    const fields = [
      ['course_code', code], ['course_title', v.course_title.trim() || null], ['term', lk(termRec.path, termRec.fm.term)], ['units', numOrNull(v.units)], ['status', v.status], ['official_grade', v.official_grade || null], ['cutoffs', cutText || null],
      ['section', v.section.trim() || null], ['room', v.room.trim() || null], ['instructor', v.instructor.trim() || null], ['contact', v.contact.trim() || null], ['consultation', v.consultation.trim() || null],
      ['schedule', v.schedule.trim() || null], ['syllabus', v.syllabus.trim() || null], ['meeting_space', v.meeting_space.trim() || null],
    ];
    // Only written when used, so courses without them keep the properties they have
    if (v.retake || (this.rec && 'retake' in this.rec.fm)) fields.push(['retake', v.retake || null]);
    if (times.lines.length || (this.rec && 'class_times' in this.rec.fm)) fields.push(['class_times', times.lines.length ? times.lines : null]);
    if (!v.remind || (this.rec && 'class_reminders' in this.rec.fm)) fields.push(['class_reminders', v.remind ? null : false]);
    // Only the dates typed here are written; one that was already on the term is left to the term
    const dates = {}; for (const [k, prop] of [['term_start', 'start'], ['term_end', 'end']]) if (times.lines.length && v[k] && v[k] !== String(termRec.fm[prop] || '')) dates[prop] = v[k];
    const saveDates = async () => { if (Object.keys(dates).length) await setFm(P, termRec.path, dates); }, plain = (l) => JSON.stringify(HQCore.parseMeetings(l).meetings), lead = activeTermRec(P);
    // Said only when it is so: the times are new, and these classes do show on the Calendar
    const newTimes = times.lines.length > 0 && plain(times.lines) !== plain(this.rec && this.rec.fm.class_times) && !['Withdrawn', 'Completed'].includes(v.status) && !!((lead && lead.path === v.term) || (day1 && dayN)) && !(dayN && dayN < todayStr());
    if (v.absence_limit !== '' || (this.rec && 'absence_limit' in this.rec.fm)) fields.push(['absence_limit', numOrNull(v.absence_limit)]);
    if (this.rec) {
      const old = this.rec, oldCode = old.fm.course_code;
      (P.cutsEdited = P.cutsEdited || new Set()).add(old.path); // clearing cutoffs here may take the grade away on purpose
      await saveForm(P, old, Object.fromEntries(fields)); await saveDates();
      let path = old.path;
      if (code !== oldCode) path = await renameCourse(P, old, code);
      if (newTimes) sayScheduled(P, `Saved ${code}`, v.remind); else new Notice(`Saved ${code}`);
      this.close(); store.set('view-course', path); return;
    }
    // New course file: the code, or "code (term)" if another term already uses that name
    const name = fileOf(P, `${DB.courses}/${fileSafe(code)}.md`) ? `${code} (${termRec.fm.term})` : code;
    const f = await P.createRecord(DB.courses, name, fields);
    await appendBody(P, f, COURSE_BODY); await saveDates();
    for (const x of comps) await createComponent(P, f.path, code, x.name.trim(), x.weight === '' ? null : Number(x.weight) / 100);
    store.set('view-term', termRec.path); store.set('view-course', f.path);
    const said = `Added ${code}${comps.length ? ` with ${plural(comps.length, 'part')}` : ''}`; if (newTimes) sayScheduled(P, said, v.remind); else new Notice(said);
    this.close();
  }
}
// On a percentage scale, 915 is far more likely to be 91.5 than extra credit
const pctOdd = (g) => isPctGrading() && isFinite(Number(g)) && (Number(g) < 0 || Number(g) > 100);
const courseKey = (code) => String(code || '').toUpperCase().replace(/[\s-]+/g, '');
// INC, P, W and the marks listed in Settings: not a number, but not a mistake
const knownMark = (g) => !!(HQCore.markFor(g, grading()) || HQCore.COMMON_MARKS[String(g).trim().toUpperCase()]);
async function createComponent(P, coursePath, code, name, weight) {
  const label = `${code} · ${name}`;
  const f = await P.createRecord(DB.components, label, [['component', label], ['course', lk(coursePath, code)], ['weight', weight === null || isNaN(weight) ? null : Math.round(weight * 1e6) / 1e6]]);
  await appendBody(P, f, '\n## Tasks in this component\n\n![[Tasks.base#This component]]\n');
  return f;
}
// Renaming a course code renames its note when the note is named after the code,
// then rewrites the link labels on its components and assessments.
async function renameCourse(P, rec, code) {
  let path = rec.path;
  // Listed first: Obsidian may stop to ask about links, and until they are rewritten nothing points here
  const comps = P.records.components.filter((x) => first(x.fm.course) === rec.path), tasks = P.records.tasks.filter((x) => first(x.fm.course) === rec.path);
  const file = fileOf(P, rec.path);
  const bn = baseName(rec.path);
  if (file && (bn === rec.fm.course_code || bn.startsWith(rec.fm.course_code + ' ('))) {
    let np = normalizePath(`${DB.courses}/${fileSafe(bn.replace(rec.fm.course_code, code))}.md`);
    if (!fileOf(P, np)) { await P.app.fileManager.renameFile(file, np); path = np; if (P.cutsEdited) P.cutsEdited.add(np); }
  }
  for (const g of comps) await setFm(P, g.path, { course: lk(path, code), component: `${code} · ${compShort(g)}` });
  for (const t of tasks) await setFm(P, t.path, { course: lk(path, code) });
  return path;
}
async function renameComponent(P, g, name) {
  name = name.trim().replace(/\s+/g, ' ');
  if (!name || name === compShort(g)) return;
  const course = P.records.courses.find((c) => c.path === first(g.fm.course));
  const code = course ? course.fm.course_code : '';
  if (compsOf(P, first(g.fm.course)).some((x) => x !== g && compShort(x).toUpperCase() === name.toUpperCase())) { new Notice(`${code} already has a part called ${name}.`); rerender(P); return; }
  const label = code ? `${code} · ${name}` : name;
  let path = g.path; const file = fileOf(P, g.path), tasks = P.records.tasks.filter((x) => first(x.fm.component) === g.path);
  const np = normalizePath(`${DB.components}/${fileSafe(label)}.md`);
  if (file && !fileOf(P, np)) { await P.app.fileManager.renameFile(file, np); path = np; }
  await setFm(P, path, { component: label });
  for (const t of tasks) await setFm(P, t.path, { component: lk(path, label) });
}
function deleteCourse(P, rec, after) {
  const comps = P.records.components.filter((g) => first(g.fm.course) === rec.path);
  const tasks = tasksOf(P, rec.path);
  new ConfirmModal(P, {
    title: `Delete ${rec.fm.course_code}?`, danger: true, confirm: `Delete course${comps.length + tasks.length ? ` and ${comps.length + tasks.length} linked notes` : ''}`,
    body: [`This moves the course note, its ${plural(comps.length, 'part')} and ${plural(tasks.length, 'score')} to the trash. Its grade drops out of the term ${avgName()}.`, 'If the term is over, keep the course and archive the term instead.'],
    list: tasks.map((t) => t.fm.title || baseName(t.path)),
    note: 'Recoverable from the trash',
    run: async () => { const n = await trash(P, [...tasks.map((t) => t.path), ...comps.map((g) => g.path), rec.path]); store.set('view-course', null); new Notice(`Moved ${n} notes to the trash`); if (after) after(); },
  }).open();
}


// =====================================================================
// CSV export (portability): one file per database in System/Exports
// =====================================================================
const CSV_NAMES = { tasks: 'Academic tasks', courses: 'Courses', components: 'Grade components', terms: 'Terms', transactions: 'Transactions', accounts: 'Accounts', categories: 'Categories', goals: 'Savings goals', bills: 'Bills' };
async function exportCSV(plugin, keys, opt = {}) {
  const R = plugin.collect(), mc = plugin.app.metadataCache;
  const dir = 'System/Exports';
  if (!plugin.app.vault.getAbstractFileByPath(dir)) await plugin.app.vault.createFolder(dir);
  const esc = (v) => { if (v === null || v === undefined) return ''; if (Array.isArray(v)) v = v.map((x) => linkLabel(x) || x).join('; '); else if (typeof v === 'string' && /^\[\[/.test(v)) v = linkLabel(v); const s = String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  // A link keeps the name its note had when it was written, so the name it has now is looked up
  const names = new Map(); for (const [k, key] of Object.entries({ courses: 'course_code', components: 'component', terms: 'term', accounts: 'account', categories: 'category', goals: 'goal' })) for (const r of R[k]) if (r.fm[key]) names.set(r.path, String(r.fm[key]));
  const linkKeys = ['course', 'component', 'term', 'account', 'to_account', 'category', 'savings_goal', 'pay_from', 'budget_category'];
  const cell = (r, c) => { if (c === 'file') return baseName(r.path); const v = r.fm[c]; if (!linkKeys.includes(c) || !/\[\[/.test(String([].concat(v || [])[0] || ''))) return v; return [].concat(v).map((x) => { const t = linkTarget(x), d = t && mc.getFirstLinkpathDest(t, r.path); return (d && names.get(d.path)) || linkLabel(x) || x; }); };
  const made = [];
  for (const k of keys) {
    const rows = R[k].filter((r) => !opt.only || opt.only.has(r.path)).map((r) => ({ path: r.path, fm: (mc.getFileCache(r.file) || {}).frontmatter || {} }));
    const cols = ['file']; for (const r of rows) for (const c of Object.keys(r.fm)) if (!cols.includes(c) && c !== 'position') cols.push(c);
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(cell(r, c))).join(','))].join('\n') + '\n';
    // Two filtered exports on one day are two different lists, so the second gets its own name
    let p = normalizePath(`${dir}/${CSV_NAMES[k]} ${todayStr()}${opt.suffix || ''}.csv`), i = 2;
    while (opt.only && plugin.app.vault.getAbstractFileByPath(p)) p = normalizePath(`${dir}/${CSV_NAMES[k]} ${todayStr()}${opt.suffix || ''} (${i++}).csv`);
    const ex = plugin.app.vault.getAbstractFileByPath(p);
    if (ex instanceof TFile) await plugin.app.vault.process(ex, () => csv); else await plugin.app.vault.create(p, csv);
    made.push(p);
  }
  new Notice(`Exported ${made.length === 1 ? made[0] : made.length + ' CSV files to ' + dir}`);
  return made;
}

// ---------- wiring: header actions and commands ----------
// A course needs a term: without one, ask for that first and then carry on
function addCourse(p) {
  if (p.records.terms.length) { new CourseModal(p, { term: viewedTermPath(p) }).open(); return; }
  const m = new TermModal(p); m.hint = 'A course belongs to a term, so create the current one first.';
  m.then = async () => {
    for (let i = 0; i < 30 && !p.collect().terms.length; i++) await new Promise((r) => window.setTimeout(r, 100));
    await p.recompute(); new CourseModal(p, { term: viewedTermPath(p) }).open();
  };
  m.open();
}
ACTIONS.course = ['Add course', 'plus', addCourse];
ACTIONS.semester = ['New term', 'calendar-plus', (p) => new TermModal(p).open()];
ACTIONS.assessment = ['Add graded work', 'plus', (p) => new AssessmentModal(p, { course: store.get('view-course') }).open()];
function registerManage(plugin) {
  plugin.addCommand({ id: 'add-course', name: 'Add course', callback: () => addCourse(plugin) });
  plugin.addCommand({ id: 'new-term', name: 'New term', callback: () => new TermModal(plugin).open() });
  plugin.addCommand({ id: 'add-assessment', name: 'Add graded work', callback: () => new AssessmentModal(plugin, { course: store.get('view-course') }).open() });
  plugin.addCommand({ id: 'open-courses', name: 'Open Courses', callback: () => plugin.open('Academics/Courses.md') });
  plugin.addCommand({ id: 'export-csv', name: 'Export all data as CSV', callback: () => exportCSV(plugin, Object.keys(CSV_NAMES)) });
}
