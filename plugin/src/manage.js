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
  const f = fileOf(plugin, path); if (!f) return;
  await plugin.app.fileManager.processFrontMatter(f, (fm) => { for (const [k, v] of Object.entries(patch)) fm[k] = v === '' || v === undefined ? null : v; });
}
function rerender(plugin) { for (const v of plugin.views) v.render(); }
async function trash(plugin, paths) {
  let n = 0;
  for (const p of paths) { const f = fileOf(plugin, p); if (f) { await plugin.app.fileManager.trashFile(f); n++; } }
  return n;
}
async function appendBody(plugin, file, body) { await plugin.app.vault.append(file, body); }
const store = {
  get: (k) => { try { return window.localStorage.getItem('hq-' + k); } catch (e) { return null; } },
  set: (k, v) => { try { if (v === null) window.localStorage.removeItem('hq-' + k); else window.localStorage.setItem('hq-' + k, v); } catch (e) { /* private mode */ } },
};

// ---------- terms ----------
// A term note carries its own name, school year and period. Terms are ordered by school year,
// then by the period's place in Settings, then by start date.
function termInfo(plugin, rec) {
  const fm = rec.fm;
  const y = Number(fm.year) || Number((/(\d{4})/.exec(String(fm.school_year || '')) || [])[1]) || (fm.start ? HQCore.parseDate(String(fm.start)).getFullYear() : 0);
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
  return (act.length ? act[act.length - 1] : ts[ts.length - 1]) || null;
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

// ---------- small UI pieces ----------
function iconBtn(parent, icon, label, cb, cls) {
  const b = parent.createEl('button', { cls: 'hq-icon-btn' + (cls ? ' ' + cls : ''), attr: { 'aria-label': label, title: label } });
  setIcon(b, icon); b.addEventListener('click', (e) => { e.stopPropagation(); cb(e); });
  return b;
}
// An inline editable cell. Commits on change, blur or Enter, once per distinct value.
// data-hq-key lets HQBlock.render restore focus (and unsaved text) after a recalculation.
function cell(parent, o) {
  const i = parent.createEl('input', { cls: 'hq-cell' + (o.cls ? ' ' + o.cls : ''), type: o.type || 'text', attr: { 'data-hq-key': o.key, 'aria-label': o.label, placeholder: o.placeholder || '', 'data-hq-col': o.col || null, inputmode: o.type === 'number' ? 'decimal' : null } });
  if (o.type === 'number') i.step = 'any';
  i.value = o.value === null || o.value === undefined ? '' : String(o.value);
  i.dataset.hqOrig = i.value;
  const commit = () => { if (!o.commit || i.value === i.dataset.hqOrig) return; i.dataset.hqOrig = i.value; i.dataset.hqDirty = ''; i.addClass('is-saving'); Promise.resolve(o.commit(i.value)).catch((e) => { console.error(e); new Notice('Could not save: ' + e.message); }); };
  i.addEventListener('input', () => { i.dataset.hqDirty = '1'; });
  i.addEventListener('change', commit);
  i.addEventListener('blur', commit);
  i.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { i.value = i.dataset.hqOrig; i.dataset.hqDirty = ''; i.blur(); }
    if (e.key !== 'Enter') return;
    e.preventDefault(); commit();
    if (o.col) { // Enter moves down the column, like a spreadsheet
      const all = Array.from((i.closest('.hq-block') || document).querySelectorAll(`input[data-hq-col="${o.col}"]`));
      const nx = all[all.indexOf(i) + (e.shiftKey ? -1 : 1)];
      if (nx) { nx.focus(); nx.select(); } else i.blur();
    } else if (o.onEnter) o.onEnter(); else i.blur();
  });
  return i;
}
function chip(parent, text, tone) { return parent.createSpan({ cls: 'hq-chip ' + (tone || ''), text }); }
function statusTone(s) { return s === 'Active' || s === 'In progress' ? 'acad' : s === 'Planned' ? 'event' : s === 'Withdrawn' ? 'warn' : ''; }

class ConfirmModal extends Modal {
  constructor(plugin, o) { super(plugin.app); this.o = o; }
  onOpen() {
    const { o } = this; this.titleEl.setText(o.title); this.modalEl.addClass('hq-modal');
    for (const l of [].concat(o.body || [])) this.contentEl.createEl('p', { cls: 'hq-confirm-p', text: l });
    if (o.list && o.list.length) { const ul = this.contentEl.createEl('ul', { cls: 'hq-confirm-list' }); o.list.slice(0, 12).forEach((x) => ul.createEl('li', { text: x })); if (o.list.length > 12) ul.createEl('li', { cls: 'hq-faint', text: `and ${o.list.length - 12} more` }); }
    const foot = this.contentEl.createDiv({ cls: 'hq-form-foot' });
    foot.createSpan({ cls: 'hq-faint', text: o.note || '' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const ok = foot.createEl('button', { text: o.confirm || 'Confirm', cls: o.danger ? 'mod-warning' : 'mod-cta' });
    ok.addEventListener('click', async () => { ok.disabled = true; try { await o.run(); } finally { this.close(); } });
  }
  onClose() { this.contentEl.empty(); }
}
function formFoot(modal, c, saveLabel, opt = {}) {
  modal.msg = c.createDiv({ cls: 'hq-form-msg', attr: { role: 'alert' } });
  const foot = c.createDiv({ cls: 'hq-form-foot' });
  if (opt.del) { const d = foot.createEl('button', { text: opt.delLabel || 'Delete', cls: 'hq-danger-link' }); d.addEventListener('click', opt.del); }
  foot.createSpan({ cls: 'hq-faint', text: '⌘↵ to save' });
  if (opt.again) foot.createEl('button', { text: 'Save and add another' }).addEventListener('click', () => modal.save(true));
  foot.createEl('button', { text: saveLabel, cls: 'mod-cta' }).addEventListener('click', () => modal.save(false));
}
function modalBase(modal, title) {
  modal.titleEl.setText(title); modal.modalEl.addClass('hq-modal');
  modal.scope.register(['Mod'], 'Enter', (e) => { e.preventDefault(); modal.save(false); return false; });
}
async function guardedSave(modal, again) { if (modal.saving) return; modal.saving = true; try { await modal._save(again); } catch (e) { console.error(e); if (modal.msg) modal.msg.setText('Could not save: ' + e.message); } finally { modal.saving = false; } }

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
      let start = new Date().getFullYear(), idx = 0;
      if (last && last.start) { start = last.start; idx = last.idx + 1; if (last.idx === 99 || idx >= CFG.termPeriods.length) { idx = 0; start = last.start + 1; } }
      this.v = { start, key: String(idx), active: false, start_date: '', end_date: '' };
    }
  }
  onOpen() { modalBase(this, this.rec ? `Term ${this.rec.fm.term}` : 'New term'); this.draw(); }
  draw() {
    const c = this.contentEl; c.empty(); const v = this.v;
    if (this.rec) {
      const t = termInfo(this.plugin, this.rec);
      c.createDiv({ cls: 'hq-form-hint', text: [t.period, t.year].filter(Boolean).join(' · ') });
      new Setting(c).setName('Status').setDesc('Home and Overview follow the active term. Archived terms keep every record and grade.').addDropdown((d) => { TERM_STATUS.forEach((s) => d.addOption(s, s)); d.setValue(v.status).onChange((s) => (v.status = s)); });
    } else {
      new Setting(c).setName('School year').setDesc(CFG.yearSpans ? `The year it starts, e.g. ${new Date().getFullYear()} for ${schoolYearText(new Date().getFullYear())}` : 'The year').addText((x) => { x.inputEl.type = 'number'; x.setValue(String(v.start)).onChange((s) => { v.start = s; this.preview(); }); window.setTimeout(() => x.inputEl.focus(), 30); });
      new Setting(c).setName('Period').addDropdown((d) => { CFG.termPeriods.forEach((p, i) => d.addOption(String(i), p)); if (CFG.termPeriods.length > 1) d.addOption('year', 'Every period in that school year'); d.setValue(v.key).onChange((s) => { v.key = s; this.preview(); }); });
      new Setting(c).setName('Make it the active term').setDesc('Home, Overview and new tasks follow the active term. The current one becomes Completed.').addToggle((t) => t.setValue(v.active).onChange((b) => (v.active = b)));
      this.pv = c.createDiv({ cls: 'hq-form-hint hq-preview' }); this.preview();
    }
    new Setting(c).setName('Classes start').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.start_date).onChange((s) => (v.start_date = s)); });
    new Setting(c).setName('Classes end').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.end_date).onChange((s) => (v.end_date = s)); });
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
    if (this.rec) {
      if (v.status === 'Active') await demoteActive(P, this.rec.path);
      await setFm(P, this.rec.path, { status: v.status, start: v.start_date || null, end: v.end_date || null });
      new Notice(`Saved ${this.rec.fm.term}`); this.close(); return;
    }
    const cs = this.codes();
    if (!cs.length) { this.msg.setText('Enter the school year as four digits.'); return; }
    const dup = cs.filter((x) => P.records.terms.some((t) => t.fm.term === x.name)).map((x) => x.name);
    if (dup.length) { this.msg.setText(`${dup.join(', ')} already exists. Pick it from the term list instead.`); return; }
    let firstPath = null;
    for (const [i, x] of cs.entries()) {
      const f = await createTerm(P, Number(v.start), x.idx, v.active && i === 0, { start: i === 0 ? v.start_date || null : null, end: i === 0 ? v.end_date || null : null });
      if (!firstPath) firstPath = f.path;
    }
    store.set('view-term', firstPath); store.set('view-course', null);
    new Notice(`Created ${cs.map((x) => x.name).join(', ')}`); this.close();
    window.setTimeout(() => rerender(P), 900);
  }
  remove() {
    const P = this.plugin, rec = this.rec;
    new ConfirmModal(P, { title: `Delete ${rec.fm.term}?`, body: 'This term has no courses. Its note moves to the trash.', confirm: 'Delete term', danger: true, run: async () => { await trash(P, [rec.path]); store.set('view-term', null); new Notice(`Deleted ${rec.fm.term}`); } }).open();
    this.close();
  }
}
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
    super(plugin.app); this.plugin = plugin; this.rec = o.rec || null;
    const f = this.rec ? this.rec.fm : {};
    this.v = {
      course_code: f.course_code || '', course_title: f.course_title || '', units: blank(f.units) ? '' : String(f.units),
      term: this.rec ? courseTerm(this.rec) : o.term || viewedTermPath(plugin), status: f.status || 'In progress', official_grade: blank(f.official_grade) ? '' : String(f.official_grade),
      section: f.section || '', room: f.room || '', schedule: f.schedule || '', instructor: f.instructor || '', contact: f.contact || '', consultation: f.consultation || '', meeting_space: f.meeting_space || '', syllabus: f.syllabus || '',
      cut: HQCore.parseCutoffs(f.cutoffs),
      comps: [{ name: '', weight: '' }], copyFrom: '',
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
    text(c, 'Units or credits', 'units', { type: 'number', ph: '3' });
    new Setting(c).setName('Term').addDropdown((d) => { for (const t of sortedTerms(P).reverse()) d.addOption(t.path, `${t.code} · ${t.period}`); d.setValue(v.term || '').onChange((s) => (v.term = s)); });
    new Setting(c).setName('Status').addDropdown((d) => { COURSE_STATUS.forEach((s) => d.addOption(s, s)); d.setValue(v.status).onChange((s) => (v.status = s)); });

    const det = c.createEl('details', { cls: 'hq-form-sec' }); if (this.rec) det.open = true;
    det.createEl('summary', { text: 'Class details' });
    text(det, 'Section', 'section'); text(det, 'Room', 'room'); text(det, 'Schedule', 'schedule', { ph: 'e.g. Tue/Thu 9:30–11:00' });
    text(det, 'Instructor', 'instructor'); text(det, 'Contact', 'contact'); text(det, 'Consultation', 'consultation');
    text(det, 'Meeting space', 'meeting_space', { ph: 'Link' }); text(det, 'Syllabus', 'syllabus', { ph: 'Link' });

    const g = c.createEl('details', { cls: 'hq-form-sec' }); g.open = true;
    const gs = grading();
    g.createEl('summary', { text: isPctGrading() ? 'Official grade' : 'Grade cutoffs and official grade' });
    if (!isPctGrading()) {
      const defs = HQCore.cutoffsFor({}, gs);
      g.createDiv({ cls: 'hq-form-hint', text: `Minimum percentage for each grade, from the syllabus. Blank boxes use the defaults from Settings${defs[0] === null ? ', which are not set' : ''}. No grade is calculated where the cutoffs cannot decide it.` });
      const cut = g.createDiv({ cls: 'hq-cutoffs' });
      gs.scale.slice(0, -1).forEach((r, i) => {
        const w = cut.createEl('label', { cls: 'hq-cut' }); w.createSpan({ text: r.label });
        const inp = w.createEl('input', { type: 'number', attr: { step: 'any', 'aria-label': `${r.label} cutoff`, placeholder: defs[i] === null ? '' : String(defs[i]) } });
        inp.value = v.cut[r.label] === undefined ? '' : String(v.cut[r.label]);
        inp.addEventListener('input', () => { if (inp.value.trim() === '') delete v.cut[r.label]; else v.cut[r.label] = Number(inp.value); });
      });
    }
    new Setting(g).setName('Official grade').setDesc('The final grade your school records. It replaces the calculated one.').addText((x) => x.setPlaceholder(isPctGrading() ? 'e.g. 91' : gs.scale.slice(0, 3).map((r) => r.label).join(', ') + '…').setValue(v.official_grade).onChange((s) => (v.official_grade = s.trim())));

    if (!this.rec) this.drawComponents(c);
    else c.createDiv({ cls: 'hq-form-hint', text: 'Grade components and assessments are edited in the course\'s grading table.' });
    formFoot(this, c, this.rec ? 'Save course' : 'Add course', this.rec ? { del: () => deleteCourse(P, this.rec, () => this.close()), delLabel: 'Delete course' } : {});
  }
  drawComponents(c) {
    const v = this.v, P = this.plugin;
    const sec = c.createEl('details', { cls: 'hq-form-sec' }); sec.open = true;
    sec.createEl('summary', { text: 'Grade components' });
    const others = P.records.courses.filter((r) => compsOf(P, r.path).length);
    if (others.length) new Setting(sec).setName('Start from').setDesc('Copy the component names and weights of another course').addDropdown((d) => {
      d.addOption('', 'Blank');
      for (const r of others.sort((a, b) => String(a.fm.course_code).localeCompare(String(b.fm.course_code)))) d.addOption(r.path, `${r.fm.course_code} · ${(termInfo(P, P.records.terms.find((t) => t.path === courseTerm(r)) || { fm: {}, path: '' }).code) || ''}`);
      d.setValue(v.copyFrom).onChange((s) => { v.copyFrom = s; if (s) v.comps = compsOf(P, s).map((g) => ({ name: compShort(g), weight: pctText(g.fm.weight) })); this.draw(); });
    });
    const box = sec.createDiv({ cls: 'hq-comp-rows' });
    const head = box.createDiv({ cls: 'hq-comp-row is-head' }); head.createSpan({ text: 'Component' }); head.createSpan({ text: 'Weight %' }); head.createSpan();
    const total = sec.createDiv({ cls: 'hq-form-hint' });
    const sumUp = () => { const s = v.comps.reduce((a, x) => a + (Number(x.weight) || 0), 0); total.setText(v.comps.some((x) => x.name.trim()) ? `Weights add up to ${Math.round(s * 1000) / 1000}%` + (Math.abs(s - 100) > 0.001 ? ', not 100%. That is fine while the syllabus is incomplete.' : '.') : 'Add the components from the syllabus, e.g. Quizzes 20, Midterms 25, Finals 30. You can also add them later.'); };
    v.comps.forEach((row, idx) => {
      const r = box.createDiv({ cls: 'hq-comp-row' });
      const n = r.createEl('input', { type: 'text', attr: { placeholder: 'e.g. Quizzes', 'aria-label': 'Component name' } }); n.value = row.name;
      n.addEventListener('input', () => { row.name = n.value; sumUp(); });
      const w = r.createEl('input', { type: 'number', attr: { step: 'any', placeholder: '20', 'aria-label': 'Weight percent' } }); w.value = row.weight;
      w.addEventListener('input', () => { row.weight = w.value; sumUp(); });
      w.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && idx === v.comps.length - 1) { e.preventDefault(); e.stopPropagation(); v.comps.push({ name: '', weight: '' }); this.draw(); window.setTimeout(() => { const ins = this.contentEl.querySelectorAll('.hq-comp-row input[type=text]'); ins[ins.length - 1].focus(); }, 0); } });
      iconBtn(r, 'x', 'Remove component', () => { v.comps.splice(idx, 1); if (!v.comps.length) v.comps.push({ name: '', weight: '' }); this.draw(); });
    });
    const add = sec.createEl('button', { cls: 'hq-link-btn', text: 'Add component' });
    add.addEventListener('click', () => { v.comps.push({ name: '', weight: '' }); this.draw(); });
    sumUp();
  }
  save(again) { return guardedSave(this, again); }
  async _save() {
    const P = this.plugin, v = this.v, R = P.records;
    const code = v.course_code.trim().replace(/\s+/g, ' ');
    if (!code) { this.msg.setText('Enter the course code.'); return; }
    if (v.units !== '' && !(Number(v.units) >= 0)) { this.msg.setText('Units must be a number.'); return; }
    if (!v.term) { this.msg.setText('Pick a term. Create one first if the list is empty.'); return; }
    const termRec = R.terms.find((t) => t.path === v.term);
    const clash = R.courses.find((r) => r !== this.rec && courseTerm(r) === v.term && String(r.fm.course_code).toUpperCase() === code.toUpperCase());
    if (clash) { this.msg.setText(`${code} is already in ${termRec.fm.term}.`); return; }
    const comps = this.rec ? [] : v.comps.filter((x) => x.name.trim());
    for (const x of comps) if (x.weight !== '' && !(Number(x.weight) >= 0)) { this.msg.setText(`Weight for ${x.name} must be a number.`); return; }
    const names = comps.map((x) => x.name.trim().toUpperCase());
    if (new Set(names).size !== names.length) { this.msg.setText('Two components have the same name.'); return; }
    const order = (k) => { const i = grading().scale.findIndex((r) => r.label === k); return i < 0 ? 999 : i; };
    const cutText = Object.keys(v.cut).filter((k) => isFinite(v.cut[k])).sort((a, b) => order(a) - order(b)).map((k) => `${k} ${v.cut[k]}`).join(', ');
    const fields = [
      ['course_code', code], ['course_title', v.course_title.trim() || null], ['term', lk(termRec.path, termRec.fm.term)], ['units', numOrNull(v.units)], ['status', v.status], ['official_grade', v.official_grade || null], ['cutoffs', cutText || null],
      ['section', v.section.trim() || null], ['room', v.room.trim() || null], ['instructor', v.instructor.trim() || null], ['contact', v.contact.trim() || null], ['consultation', v.consultation.trim() || null],
      ['schedule', v.schedule.trim() || null], ['syllabus', v.syllabus.trim() || null], ['meeting_space', v.meeting_space.trim() || null],
    ];
    if (this.rec) {
      const old = this.rec, oldCode = old.fm.course_code;
      await setFm(P, old.path, Object.fromEntries(fields));
      let path = old.path;
      if (code !== oldCode) path = await renameCourse(P, old, code);
      new Notice(`Saved ${code}`); this.close(); store.set('view-course', path); return;
    }
    // New course file: the code, or "code (term)" if another term already uses that name
    const name = fileOf(P, `${DB.courses}/${fileSafe(code)}.md`) ? `${code} (${termRec.fm.term})` : code;
    const f = await P.createRecord(DB.courses, name, fields);
    await appendBody(P, f, '\n## Grade components\n\n![[Grade Components.base#This course]]\n\n## Tasks\n\n![[Tasks.base#This course]]\n\n## Notes\n');
    for (const x of comps) await createComponent(P, f.path, code, x.name.trim(), x.weight === '' ? null : Number(x.weight) / 100);
    store.set('view-term', termRec.path); store.set('view-course', f.path);
    new Notice(`Added ${code}${comps.length ? ` with ${comps.length} components` : ''}`); this.close();
  }
}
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
  const file = fileOf(P, rec.path);
  const bn = baseName(rec.path);
  if (file && (bn === rec.fm.course_code || bn.startsWith(rec.fm.course_code + ' ('))) {
    let np = normalizePath(`${DB.courses}/${fileSafe(bn.replace(rec.fm.course_code, code))}.md`);
    if (!fileOf(P, np)) { await P.app.fileManager.renameFile(file, np); path = np; }
  }
  for (const g of P.records.components.filter((x) => first(x.fm.course) === rec.path)) await setFm(P, g.path, { course: lk(path, code), component: `${code} · ${compShort(g)}` });
  for (const t of P.records.tasks.filter((x) => first(x.fm.course) === rec.path)) await setFm(P, t.path, { course: lk(path, code) });
  return path;
}
async function renameComponent(P, g, name) {
  name = name.trim().replace(/\s+/g, ' ');
  if (!name || name === compShort(g)) return;
  const course = P.records.courses.find((c) => c.path === first(g.fm.course));
  const code = course ? course.fm.course_code : '';
  if (compsOf(P, first(g.fm.course)).some((x) => x !== g && compShort(x).toUpperCase() === name.toUpperCase())) { new Notice(`${code} already has a component called ${name}.`); rerender(P); return; }
  const label = code ? `${code} · ${name}` : name;
  let path = g.path; const file = fileOf(P, g.path);
  const np = normalizePath(`${DB.components}/${fileSafe(label)}.md`);
  if (file && !fileOf(P, np)) { await P.app.fileManager.renameFile(file, np); path = np; }
  await setFm(P, path, { component: label });
  for (const t of P.records.tasks.filter((x) => first(x.fm.component) === g.path)) await setFm(P, t.path, { component: lk(path, label) });
}
function deleteCourse(P, rec, after) {
  const comps = P.records.components.filter((g) => first(g.fm.course) === rec.path);
  const tasks = tasksOf(P, rec.path);
  new ConfirmModal(P, {
    title: `Delete ${rec.fm.course_code}?`, danger: true, confirm: `Delete course${comps.length + tasks.length ? ` and ${comps.length + tasks.length} linked notes` : ''}`,
    body: [`This moves the course note, its ${comps.length} grade components and ${tasks.length} assessments to the trash. Its grade drops out of the term ${avgName()}.`, 'If the term is over, keep the course and archive the term instead.'],
    list: tasks.map((t) => t.fm.title || baseName(t.path)),
    note: 'Recoverable from the trash',
    run: async () => { const n = await trash(P, [...tasks.map((t) => t.path), ...comps.map((g) => g.path), rec.path]); store.set('view-course', null); new Notice(`Moved ${n} notes to the trash`); if (after) after(); },
  }).open();
}

// =====================================================================
// Assessment modal (an assessment is a task note): add / edit
// =====================================================================
class AssessmentModal extends Modal {
  constructor(plugin, o = {}) {
    super(plugin.app); this.plugin = plugin; this.rec = o.rec || null;
    const f = this.rec ? this.rec.fm : {};
    this.v = { title: f.title || '', course: this.rec ? first(f.course) : o.course || null, component: this.rec ? first(f.component) : o.component || null, date: f.date || '', submission: f.submission || '', raw: blank(f.raw_score) ? '' : String(f.raw_score), total: blank(f.total_score) ? '' : String(f.total_score), done: f.done === true, remarks: f.remarks || '' };
  }
  onOpen() { modalBase(this, this.rec ? 'Edit assessment' : 'Add assessment'); this.draw(); }
  draw() {
    const c = this.contentEl; c.empty(); const v = this.v, P = this.plugin;
    const firstDraw = !this.drawn; this.drawn = true;
    new Setting(c).setName('Name').addText((x) => { x.setPlaceholder('Quiz 3').setValue(v.title).onChange((s) => (v.title = s)); if (firstDraw || this.refocus) { this.refocus = false; window.setTimeout(() => x.inputEl.focus(), 30); } });
    new Setting(c).setName('Course').addDropdown((d) => {
      d.addOption('', '—');
      const list = P.records.courses.filter((r) => inActiveTerm(P, r) || r.path === v.course);
      for (const [r, l] of options(list, 'course_code')) d.addOption(r.path, l);
      d.setValue(v.course || '').onChange((s) => { v.course = s || null; v.component = null; this.draw(); });
    });
    new Setting(c).setName('Grade component').setDesc(v.course ? 'Only work in a component counts toward the grade' : 'Pick a course first').addDropdown((d) => { d.addOption('', 'None (not graded)'); for (const g of v.course ? compsOf(P, v.course) : []) d.addOption(g.path, `${compShort(g)}${blank(g.fm.weight) ? '' : ' · ' + pctText(g.fm.weight) + '%'}`); d.setValue(v.component || '').onChange((s) => (v.component = s || null)); });
    new Setting(c).setName('Date').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    new Setting(c).setName('Score').setDesc('Leave blank until it is graded. A blank score never counts as zero.').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.setPlaceholder('–').setValue(v.raw).onChange((s) => (v.raw = s)); });
    new Setting(c).setName('Out of').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.setPlaceholder('e.g. 20').setValue(v.total).onChange((s) => (v.total = s)); });
    if (CFG.submissionTypes.length || v.submission) new Setting(c).setName('Submission').addDropdown((d) => { d.addOption('', '—'); for (const s of new Set(CFG.submissionTypes.concat([v.submission]).filter(Boolean))) d.addOption(s, s); d.setValue(v.submission).onChange((s) => (v.submission = s)); });
    new Setting(c).setName('Done').addToggle((t) => t.setValue(v.done).onChange((b) => (v.done = b)));
    new Setting(c).setName('Remarks').addTextArea((x) => { x.setValue(v.remarks).onChange((s) => (v.remarks = s)); x.inputEl.rows = 2; });
    formFoot(this, c, this.rec ? 'Save' : 'Add assessment', this.rec ? { del: () => { this.close(); deleteAssessments(P, [this.rec]); } } : { again: true });
  }
  save(again) { return guardedSave(this, again); }
  async _save(again) {
    const P = this.plugin, v = this.v, R = P.records;
    if (!v.title.trim()) { this.msg.setText('Give the assessment a name.'); return; }
    if (!v.course) { this.msg.setText('Pick a course.'); return; }
    const raw = numOrNull(v.raw), tot = numOrNull(v.total);
    if (v.raw !== '' && raw === null) { this.msg.setText('The score must be a number.'); return; }
    if (v.total !== '' && !(tot > 0)) { this.msg.setText('"Out of" must be a number greater than zero.'); return; }
    if (raw !== null && tot === null) { this.msg.setText('Enter what the score is out of, too.'); return; }
    const course = R.courses.find((r) => r.path === v.course), comp = R.components.find((r) => r.path === v.component);
    const patch = { title: v.title.trim(), date: v.date || null, course: lk(course.path, course.fm.course_code), component: comp ? lk(comp.path, comp.fm.component) : null, submission: v.submission || null, done: v.done, raw_score: raw, total_score: tot, remarks: v.remarks.trim() || null };
    if (this.rec) { await setFm(P, this.rec.path, patch); new Notice('Saved'); this.close(); return; }
    await P.createRecord(DB.tasks, `${v.date ? v.date + ' ' : ''}${patch.title}`, [['title', patch.title], ['date', patch.date], ['course', patch.course], ['component', patch.component], ['submission', patch.submission], ['done', patch.done], ['raw_score', raw], ['total_score', tot], ['allDay', true], ['remarks', patch.remarks]]);
    new Notice(`Added ${patch.title}`);
    if (again) { Object.assign(v, { title: '', date: '', raw: '', done: false, remarks: '' }); this.refocus = true; this.draw(); } else this.close();
  }
}
function deleteAssessments(P, recs) {
  new ConfirmModal(P, {
    title: recs.length === 1 ? `Delete "${recs[0].fm.title || baseName(recs[0].path)}"?` : `Delete ${recs.length} assessments?`, danger: true, confirm: 'Delete',
    body: 'The note moves to the trash. Grades recalculate without it.', list: recs.length > 1 ? recs.map((t) => t.fm.title || baseName(t.path)) : [], note: 'Recoverable from the trash',
    run: async () => { const n = await trash(P, recs.map((r) => r.path)); new Notice(`Moved ${n} ${n === 1 ? 'note' : 'notes'} to the trash`); },
  }).open();
}

// Paste rows from a spreadsheet: one assessment per line.
class PasteModal extends Modal {
  constructor(plugin, course, comp) { super(plugin.app); this.plugin = plugin; this.course = course; this.comp = comp; this.text = ''; }
  onOpen() { modalBase(this, `Paste assessments into ${this.comp ? compShort(this.comp) : this.course.fm.course_code}`); this.draw(); }
  parse() {
    const out = [], bad = [];
    for (const line of this.text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = (line.includes('\t') ? line.split('\t') : line.split(/\s*[|;]\s*|,\s*/)).map((s) => s.trim());
      const [name, d, raw, tot] = parts;
      let date = null;
      if (d) { date = parsePastedDate(d); if (!date) { bad.push(line); continue; } }
      const r = numOrNull(raw), t = numOrNull(tot);
      if (!name || (raw && r === null) || (tot && !(t > 0)) || (r !== null && t === null)) { bad.push(line); continue; }
      out.push({ name, date, raw: r, total: t });
    }
    return { out, bad };
  }
  draw() {
    const c = this.contentEl; c.empty();
    c.createDiv({ cls: 'hq-form-hint', text: `One per line: name, date, score, out of. Copy cells from a spreadsheet, or separate with commas. Dates read as ${CFG.datePaste === 'DMY' ? 'day/month/year' : 'month/day/year'} or year-month-day.` });
    const ta = c.createEl('textarea', { cls: 'hq-paste', attr: { rows: '8', placeholder: 'Quiz 1\t2030-08-20\t18\t20\nQuiz 2\t2030-08-27\t\t20', 'aria-label': 'Rows to paste' } });
    ta.value = this.text; window.setTimeout(() => ta.focus(), 30);
    const pv = c.createDiv({ cls: 'hq-form-hint hq-preview' });
    const upd = () => { this.text = ta.value; const { out, bad } = this.parse(); pv.setText(!out.length && !bad.length ? 'Nothing pasted yet.' : `${out.length} ready${bad.length ? ` · ${bad.length} line${bad.length > 1 ? 's' : ''} not understood: ${bad.slice(0, 2).join(' / ')}` : ''}`); };
    ta.addEventListener('input', upd); upd();
    formFoot(this, c, 'Add all');
  }
  save() { return guardedSave(this); }
  async _save() {
    const P = this.plugin, { out, bad } = this.parse();
    if (!out.length) { this.msg.setText('No rows to add.'); return; }
    if (bad.length) { this.msg.setText('Fix or remove the lines that were not understood first.'); return; }
    for (const r of out) await P.createRecord(DB.tasks, `${r.date ? r.date + ' ' : ''}${r.name}`, [['title', r.name], ['date', r.date], ['course', lk(this.course.path, this.course.fm.course_code)], ['component', this.comp ? lk(this.comp.path, this.comp.fm.component) : null], ['submission', null], ['done', r.raw !== null], ['raw_score', r.raw], ['total_score', r.total], ['allDay', true]]);
    new Notice(`Added ${out.length} assessments`); this.close();
  }
}

// =====================================================================
// Courses page: term bar, course picker, course workspace
// =====================================================================
RENDER['acad-manager'] = function (el, plugin, res) {
  const R = plugin.records, F = res.fields;
  const terms = sortedTerms(plugin);
  if (!terms.length) {
    emptyState(el, 'No terms yet. Create the current term, then add its courses.', ['New term', () => new TermModal(plugin).open()]); return;
  }
  const active = activeTermRec(plugin);
  const viewPath = viewedTermPath(plugin);
  const view = terms.find((t) => t.path === viewPath) || active;
  const vt = res.terms.find((t) => t.path === view.path);
  const vStatus = statusOf(plugin, view);

  // ---- term bar ----
  const bar = el.createDiv({ cls: 'hq-sem-bar' });
  const pick = bar.createDiv({ cls: 'hq-sem-pick' });
  const sel = pick.createEl('select', { cls: 'dropdown hq-sem-select', attr: { 'aria-label': 'Term shown', 'data-hq-key': 'sem-select' } });
  const years = [...new Set(terms.map((t) => t.year))].reverse();
  for (const y of years) {
    const og = sel.createEl('optgroup', { attr: { label: String(y) } });
    for (const t of terms.filter((x) => x.year === y).reverse()) { const s = statusOf(plugin, t); og.createEl('option', { value: t.path, text: `${t.code}${s === 'Active' ? '' : ' · ' + s}` }); }
  }
  sel.value = view.path;
  sel.addEventListener('change', () => { store.set('view-term', sel.value); store.set('view-course', null); rerender(plugin); });
  chip(pick, vStatus, statusTone(vStatus));
  const acts = bar.createDiv({ cls: 'hq-actions' });
  if (view.path !== (active && active.path)) actionButton(acts, 'Make active', 'check-circle', async () => { await setActiveTerm(plugin, view.path); new Notice(`${view.code} is now the active term`); });
  if (vStatus === 'Completed') actionButton(acts, 'Archive', 'archive', async () => { await setFm(plugin, view.path, { status: 'Archived' }); new Notice(`Archived ${view.code}. Its records and grades are kept.`); });
  if (vStatus === 'Archived') actionButton(acts, 'Unarchive', 'archive-restore', async () => { await setFm(plugin, view.path, { status: 'Completed' }); });
  actionButton(acts, 'Edit term', 'settings-2', () => new TermModal(plugin, view.rec).open());
  actionButton(acts, 'New term', 'calendar-plus', () => new TermModal(plugin).open());

  // ---- standing for the term shown, in one line (Academics has the full figures) ----
  const graded = res.terms.filter((t) => t.graded_units > 0);
  const cum = graded.length > 1 ? (() => { const u = graded.reduce((a, t) => a + t.graded_units, 0), q = graded.reduce((a, t) => a + t.total_points, 0); return `Overall ${avgName()} ${fmtAvg(q / u)} over ${graded.length} terms`; })() : null;
  let withEst = null;
  if (vt && estimatesInTerm(plugin, vt.path).length) { const st = simulate(plugin, res).terms.find((x) => x.path === vt.path); if (st && st.average !== null) withEst = [`${fmtAvg(st.average)} with your estimates`, 'hq-est-text']; }
  if (vt) lede(el, [vt.average !== null ? [`Term ${avgName()} ${fmtAvg(vt.average)}`, 'hq-strong'] : 'No graded units yet', withEst, vt.average !== null && honorsOn() ? vt.honors || null : null, `${vt.graded_units} of ${vt.total_units} units graded`, cum], 'hq-sem-lede');

  // ---- courses in the term: a tab row, not a card grid ----
  const courses = coursesIn(plugin, view.path);
  if (!courses.length) {
    emptyState(el, `No courses in ${view.code} yet. Add each one with its grade components from the syllabus.`, ['Add course', () => new CourseModal(plugin, { term: view.path }).open()]);
    return;
  }
  let selPath = store.get('view-course');
  if (!courses.some((c) => c.path === selPath)) selPath = courses[0].path;
  const grid = el.createDiv({ cls: 'hq-ctabs', attr: { role: 'tablist', 'aria-label': 'Courses' } });
  for (const c of courses) {
    const f = F.get(c.path) || {};
    const sel = c.path === selPath;
    const b = grid.createEl('button', { cls: 'hq-ctab' + (sel ? ' is-selected' : '') + (c.fm.status === 'Withdrawn' ? ' is-withdrawn' : ''), attr: { role: 'tab', 'aria-selected': String(sel), title: (c.fm.course_title || '') + (f.live_grade ? ` · projected ${f.live_grade}` : '') } });
    courseDot(b, c.fm.course_code || baseName(c.path));
    b.createSpan({ cls: 'hq-ctab-grade' + (isFail(f.final_grade) ? ' hq-bad' : ''), text: fmtGrade(f.final_grade) || '–' });
    if (tasksOf(plugin, c.path).some(awaitingScore)) b.createSpan({ cls: 'hq-ctab-flag', attr: { title: 'Has work awaiting a score', 'aria-label': 'Has work awaiting a score' } });
    b.addEventListener('click', () => { store.set('view-course', c.path); rerender(plugin); });
  }
  const course = courses.find((c) => c.path === selPath);
  courseWorkspace(el, plugin, res, course);
};

function courseWorkspace(el, plugin, res, c) {
  const R = plugin.records, F = res.fields, f = F.get(c.path) || {};
  const today = HQCore.parseDate(todayStr());
  const ws = el.createEl('section', { cls: 'hq-ws2' });
  const head2 = ws.createDiv({ cls: 'hq-ws2-head' });
  const tt = head2.createDiv({ cls: 'hq-ws2-titles' });
  const h = tt.createEl('h2', { cls: 'hq-ws2-title' }); h.appendText(c.fm.course_code || baseName(c.path));
  if (c.fm.course_title) h.createSpan({ cls: 'hq-ws2-name', text: c.fm.course_title });
  const meta = [blank(c.fm.units) ? 'No units' : `${c.fm.units} ${Number(c.fm.units) === 1 ? 'unit' : 'units'}`, c.fm.section && `Section ${c.fm.section}`, c.fm.room, c.fm.schedule, c.fm.instructor].filter(Boolean);
  const m = tt.createDiv({ cls: 'hq-ws2-meta', text: meta.join(' · ') });
  if (c.fm.status && c.fm.status !== 'In progress') m.createSpan({ cls: 'hq-grade-tag', text: c.fm.status });
  const acts = head2.createDiv({ cls: 'hq-actions' });
  actionButton(acts, 'Edit course', 'pencil', () => new CourseModal(plugin, { rec: c }).open());
  iconBtn(acts, 'file-text', 'Open course note', () => plugin.app.workspace.openLinkText(c.path, '', false), 'hq-action');
  actionButton(acts, 'Add assessment', 'plus', () => new AssessmentModal(plugin, { course: c.path }).open(), true);

  // ---- grade: projected, locked in, letter, and what the rest needs (kept distinct) ----
  const comps = compsOf(plugin, c.path);
  const has = !!f.live_grade;
  const locked = Number(f.grade_pct) || 0;
  let remaining = 0, wsum = 0;
  for (const g of comps) { const cf = F.get(g.path) || {}, w = Number(g.fm.weight) || 0; wsum += w; remaining += cf.task_count ? w * Math.max(0, cf.task_count - cf.graded_count) / cf.task_count : w; }
  const figs = ws.createDiv({ cls: 'hq-figs hq-ws2-figs' });
  const graded = has ? (f.weighted_so_far || '').split(' of ')[1] : null;
  figure(figs, 'Projected', has ? f.live_grade : '–', { lead: true, sub: has ? `from the ${graded} of the grade scored so far` : 'Nothing scored yet', define: 'Average of scored work, weighted by component, scaled to 100%. A projection: it assumes the rest goes the same way.' });
  figure(figs, 'Locked in', comps.length ? pct(locked) : '–', { sub: 'kept even if the rest scores zero', define: 'Points already earned out of 100. Unscored items, and components with no items yet, add nothing until they are scored.' });
  const cuts = HQCore.cutoffsFor(c.fm, grading());
  figure(figs, !blank(c.fm.official_grade) ? 'Official grade' : `Calculated ${gradeWord()}`, fmtGrade(f.final_grade) || '–', { cls: 'is-words', tone: isFail(f.final_grade) ? 'bad' : null, sub: !blank(c.fm.official_grade) ? 'Recorded by your school' : isPctGrading() ? null : cuts[0] === null ? 'Add grade cutoffs in Edit course' : grading().scale.slice(0, 3).map((r, i) => (cuts[i] === null || cuts[i] === undefined ? null : `${r.label} ${cuts[i]}`)).filter(Boolean).join(' · ') });
  // With estimates (kept apart), then what each letter needs: both projections, never saved
  estimateFigure(figs, plugin, res, c);
  targetSection(ws, plugin, res, c, comps);

  // ---- grading table: components (structured, editable) ----
  const gsec = ws.createDiv({ cls: 'hq-ws-sec' });
  head(gsec, 'Grading');
  const wrap = gsec.createDiv({ cls: 'hq-cgrid-wrap' });
  const tbl = wrap.createDiv({ cls: 'hq-cgrid', attr: { role: 'table' } });
  const row = (cls) => tbl.createDiv({ cls: 'hq-cgrid-row' + (cls ? ' ' + cls : ''), attr: { role: 'row' } });
  const td = (r, cls, text, attr) => r.createDiv({ cls: 'hq-cgrid-cell' + (cls ? ' ' + cls : ''), text, attr: Object.assign({ role: 'cell' }, attr || {}) });
  const hr = row('is-head');
  [['Component', '', ''], ['Weight', 'num', 'Share of the final grade'], ['Scored', 'num', 'Scored items / all items'], ['Average', 'num', 'Average score of scored items'], ['Projected', 'num', 'Average × weight: what this component adds to the projected grade'], ['Locked in', 'num', 'Points already earned: unscored items add nothing yet'], ['', 'act', '']].forEach(([t, k, tip]) => td(hr, k, t, { role: 'columnheader', title: tip || null }));
  for (const g of comps) {
    const cf = F.get(g.path) || {};
    const tr = row();
    cell(td(tr, 'is-name'), { key: 'cname:' + g.path, value: compShort(g), label: 'Component name', commit: (s2) => renameComponent(plugin, g, s2) });
    const wbox = td(tr, 'num hq-cell-unit');
    cell(wbox, { key: 'cweight:' + g.path, value: pctText(g.fm.weight), type: 'number', label: `Weight of ${compShort(g)} in percent`, col: 'cweight', cls: 'num', commit: (s2) => { const n = numOrNull(s2); if (s2.trim() !== '' && (n === null || n < 0)) { new Notice('Weight must be a number of percent, e.g. 25'); rerender(plugin); return; } return setFm(plugin, g.path, { weight: n === null ? null : Math.round((n / 100) * 1e6) / 1e6 }); } });
    wbox.createSpan({ cls: 'hq-unit', text: '%' });
    td(tr, 'num', `${cf.graded_count || 0}/${cf.task_count || 0}`);
    td(tr, 'num', cf.avg_score || '–');
    td(tr, 'num', cf.graded_count ? cf.weighted_pts : '–');
    td(tr, 'num', cf.task_count ? cf.actual_pts : '–');
    iconBtn(td(tr, 'act'), 'trash-2', `Delete ${compShort(g)}`, () => deleteComponent(plugin, g));
  }
  const ar = row('hq-cgrid-add');
  const nIn = cell(td(ar, 'is-name'), { key: 'newcomp-name:' + c.path, value: '', label: 'New component name', placeholder: 'Add a component…', commit: null });
  const wb = td(ar, 'num hq-cell-unit');
  const wIn = cell(wb, { key: 'newcomp-w:' + c.path, value: '', type: 'number', label: 'New component weight', placeholder: '%', cls: 'num', commit: null });
  wb.createSpan({ cls: 'hq-unit', text: '%' });
  td(ar, 'hq-cgrid-span');
  const doAdd = async () => {
    const name = nIn.value.trim().replace(/\s+/g, ' '); if (!name) { nIn.focus(); return; }
    if (comps.some((x) => compShort(x).toUpperCase() === name.toUpperCase())) { new Notice(`${c.fm.course_code} already has ${name}`); return; }
    const w = numOrNull(wIn.value);
    nIn.value = ''; wIn.value = ''; nIn.dataset.hqOrig = ''; wIn.dataset.hqOrig = ''; nIn.focus();
    await createComponent(plugin, c.path, c.fm.course_code, name, w === null ? null : w / 100);
  };
  iconBtn(td(ar, 'act'), 'plus', 'Add component', doAdd);
  for (const i of [nIn, wIn]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); doAdd(); } }, { capture: true });
  const ft = row('is-foot');
  td(ft, '', 'Total');
  const off = comps.length && Math.abs(wsum - 1) > 1e-6;
  td(ft, 'num' + (off ? ' hq-warn-text' : ''), comps.length ? `${Math.round(wsum * 100000) / 1000}%` : '–', off ? { title: 'Weights do not add up to 100%' } : {});
  td(ft, 'hq-cgrid-span3');
  td(ft, 'num', comps.length ? pct(locked) : '–');
  td(ft, 'act');
  if (off) gsec.createDiv({ cls: 'hq-form-hint hq-warn-text', text: `Weights add up to ${Math.round(wsum * 100000) / 1000}%, not 100%.` });
  if (!comps.length) gsec.createDiv({ cls: 'hq-form-hint', text: 'No grade components yet. Add them from the syllabus in the last row (for example Quizzes 20).' });

  // ---- assessments grouped by component, one header row for all ----
  const asec = ws.createDiv({ cls: 'hq-ws-sec' });
  const tasks = tasksOf(plugin, c.path);
  const waiting = tasks.filter(awaitingScore).length;
  head(asec, 'Assessments', { count: tasks.length || null, note: waiting ? `${waiting} awaiting a score` : null });
  const groups = comps.map((g) => ({ g, items: tasks.filter((t) => first(t.fm.component) === g.path) }));
  const loose = tasks.filter((t) => !first(t.fm.component) || !comps.some((g) => g.path === first(t.fm.component)));
  if (loose.length) groups.push({ g: null, items: loose });
  if (!groups.length) { asec.createDiv({ cls: 'hq-quiet', text: 'Add a grade component first, then add assessments under it.' }); return; }
  const cols = asec.createDiv({ cls: 'hq-arow hq-arow-head', attr: { 'aria-hidden': 'true' } });
  for (const [t, k] of [['', 'hq-check-sp'], ['Assessment', 'hq-arow-name'], ['Date', 'hq-arow-when'], ['Score', 'hq-arow-score'], ['%', 'hq-arow-pct'], ['Adds', 'hq-arow-contrib'], ['', 'hq-arow-acts']]) cols.createSpan({ cls: k, text: t });
  for (const { g, items } of groups) {
    const cf = g ? F.get(g.path) || {} : {};
    const box = asec.createDiv({ cls: 'hq-agroup' + (g ? '' : ' is-loose') });
    const gh = box.createDiv({ cls: 'hq-agroup-head' });
    gh.createSpan({ cls: 'hq-agroup-name', text: g ? compShort(g) : 'Not in a component' });
    gh.createSpan({ cls: 'hq-agroup-meta', text: g ? [blank(g.fm.weight) ? 'No weight' : `${pctText(g.fm.weight)}%`, cf.avg_score ? `average ${cf.avg_score}` : null, items.length ? `${items.length} item${items.length > 1 ? 's' : ''}` : 'no items yet'].filter(Boolean).join(' · ') : 'These do not count toward the grade. Edit one to put it in a component.' });
    if (g) { const ga = gh.createDiv({ cls: 'hq-agroup-acts' }); iconBtn(ga, 'clipboard-paste', `Paste rows into ${compShort(g)}`, () => new PasteModal(plugin, c, g).open()); }
    const list = box.createDiv({ cls: 'hq-alist' });
    const sorted = items.slice().sort((a, b) => String(a.fm.date || '9999').localeCompare(String(b.fm.date || '9999')) || String(a.fm.title).localeCompare(String(b.fm.title)));
    for (const t of sorted) asmtRow(plugin, list, t, F.get(t.path) || {}, today);
  }
  if (comps.length) quickAdd(plugin, asec.createDiv({ cls: 'hq-alist hq-qa-wrap' }), c, comps);
}
const pct = (x) => `${Math.round((Number(x) || 0) * 10000) / 100}%`;


// =====================================================================
// Inspector: an expanded row shows details in an inset panel, never a table.
// Open rows are remembered so a recalculation does not collapse them.
// =====================================================================
const openRows = new Set();
function buildInspector(after, o) {
  const p = createDiv({ cls: 'hq-inspector' });
  after.insertAdjacentElement('afterend', p);
  if (o.ident) p.style.setProperty('--hq-ident', o.ident);
  const g = p.createDiv({ cls: 'hq-insp-grid' });
  for (const [label, value, opt = {}] of o.items) {
    if (opt.skip) continue;
    const it = g.createDiv({ cls: 'hq-insp-item' });
    it.createDiv({ cls: 'hq-insp-label', text: label });
    const empty = blank(value);
    const v = it.createDiv({ cls: 'hq-insp-value' + (opt.num ? ' is-num' : '') + (empty ? ' is-empty' : '') + (opt.tone ? ' hq-' + opt.tone : '') });
    if (!empty && opt.href) { const a = v.createEl('a', { text: String(value), href: opt.href, attr: { target: '_blank', rel: 'noopener' } }); a.addEventListener('click', (e) => e.stopPropagation()); }
    else v.setText(empty ? '—' : String(value));
  }
  if (o.body) p.createDiv({ cls: 'hq-insp-body', text: o.body });
  const f = p.createDiv({ cls: 'hq-insp-foot' });
  for (const [label, icon, fn, primary] of o.actions || []) actionButton(f, label, icon, fn, primary);
  return p;
}
// Make `row` toggle an inspector built by `make(row)`; `trigger` is the element that toggles (defaults to the row)
function expandable(row, key, make, trigger) {
  const t = trigger || row;
  row.addClass('hq-xrow');
  let panel = null;
  const sync = () => { const on = openRows.has(key); row.toggleClass('is-open', on); t.setAttr('aria-expanded', String(on)); if (on && !panel) panel = make(row); if (!on && panel) { panel.remove(); panel = null; } };
  t.addEventListener('click', (e) => { if (e.target.closest('input, a, .hq-check, .hq-icon-btn')) return; if (openRows.has(key)) openRows.delete(key); else openRows.add(key); sync(); });
  sync();
}
function chevron(parent) { const c = parent.createSpan({ cls: 'hq-xchev', attr: { 'aria-hidden': 'true' } }); setIcon(c, 'chevron-right'); return c; }

function asmtRow(plugin, list, t, tf, today) {
  const graded = !blank(t.fm.raw_score) && Number(t.fm.total_score) > 0;
  const wait = awaitingScore(t);
  // A gradebook is not a to-do list: scored work stays at full contrast; the check carries "done"
  const row = list.createDiv({ cls: 'hq-arow' + (t.fm.done ? ' is-done' : '') + (wait ? ' is-waiting' : '') });
  const box = row.createEl('button', { cls: 'hq-check', attr: { role: 'checkbox', 'aria-checked': String(!!t.fm.done), 'aria-label': (t.fm.done ? 'Mark not done: ' : 'Mark done: ') + (t.fm.title || '') } });
  box.addEventListener('click', async () => { box.disabled = true; row.addClass('is-saving'); await toggleDone(plugin, t); });
  const name = row.createEl('button', { cls: 'hq-arow-name', attr: { title: 'Show details' } });
  chevron(name); name.createSpan({ cls: 'hq-title-text', text: t.fm.title || baseName(t.path) });
  const d = t.fm.date ? HQCore.parseDate(t.fm.date) : null;
  const late = !t.fm.done && !graded && d && d < today, soon = !t.fm.done && !graded && d && !late && d - today <= 2 * DAY_MS;
  const whenB = row.createEl('button', { cls: 'hq-arow-when' + (late ? ' is-late' : soon ? ' is-soon' : '') + (d ? '' : ' is-none'), text: !d ? 'No date' : late ? `${Math.round((today - d) / DAY_MS)}d late` : soon ? shortDate(d, today) : fmtDate(d, { month: 'short', day: 'numeric' }), attr: { title: d ? 'Change date' : 'Add a date', 'aria-label': `${d ? 'Change' : 'Add'} date for ${t.fm.title || ''}` } });
  whenB.addEventListener('click', (e) => { e.stopPropagation(); changeTaskDate(plugin, t); });
  if (isHigh(t)) row.addClass('is-high');
  const sc = row.createDiv({ cls: 'hq-arow-score' });
  cell(sc, { key: 'raw:' + t.path, value: t.fm.raw_score, type: 'number', label: `Score for ${t.fm.title}`, placeholder: wait ? 'score' : '–', col: 'raw', cls: 'num', commit: (s) => { const n = numOrNull(s); if (s.trim() !== '' && n === null) return rerender(plugin); return setFm(plugin, t.path, { raw_score: n }); } });
  sc.createSpan({ cls: 'hq-unit', text: '/' });
  cell(sc, { key: 'tot:' + t.path, value: t.fm.total_score, type: 'number', label: `Out of, for ${t.fm.title}`, placeholder: '–', col: 'tot', cls: 'num', commit: (s) => { const n = numOrNull(s); if (s.trim() !== '' && !(n > 0)) { new Notice('"Out of" must be greater than zero'); return rerender(plugin); } return setFm(plugin, t.path, { total_score: n }); } });
  // Score, or your estimate (marked ≈ and "est"), or a quiet way to add one; estimates never touch the note
  const est = graded ? null : estimateOf(t);
  if (est) row.addClass('has-est');
  const pc = row.createDiv({ cls: 'hq-arow-pct' + (graded ? '' : est ? ' is-est' : wait ? ' is-wait' : ' is-empty') });
  if (graded) pc.setText(tf.percentage); else estimateCell(plugin, row, pc, t, est, wait);
  const estAdds = est && tf.weighting ? Math.round(est.frac * (parseFloat(tf.weighting) || 0) * 100) / 100 : null;
  row.createSpan({ cls: 'hq-arow-contrib' + (graded ? '' : est ? ' is-est' : ' is-empty'), text: graded && tf.actual ? `+${tf.actual}` : estAdds !== null ? `≈+${estAdds.toFixed(2)}%` : tf.weighting ? `of ${tf.weighting}` : '', attr: { title: graded && tf.actual ? `Adds ${tf.actual} to the locked-in grade` : estAdds !== null ? `Would add about ${estAdds.toFixed(2)}% if your estimate holds; not counted in the calculated grade` : tf.weighting ? `Each item in this component is worth ${tf.weighting} of the grade` : null } });
  const rem = row.createDiv({ cls: 'hq-arow-acts' });
  if (t.fm.remarks) { const r = rem.createSpan({ cls: 'hq-arow-remark', attr: { title: t.fm.remarks, 'aria-label': 'Has remarks' } }); setIcon(r, 'message-square'); }
  moreButton(rem, `More for ${t.fm.title || 'assessment'}`, (m) => taskMenu(plugin, t, m, { inCourse: true }));
  rowMenu(row, (m) => taskMenu(plugin, t, m, { inCourse: true }));
  const isUrl = /^https?:\/\//i.test(String(t.fm.submission || ''));
  // The panel shows only what the row does not: full date, letter, item worth, submission, remarks
  expandable(row, 'a:' + t.path, (r) => buildInspector(r, {
    items: [
      ['Date', d ? fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : null],
      [`${GradeWord()} for this item`, graded ? tf.task_grade || null : null, { skip: isPctGrading() }],
      ['Each item worth', tf.weighting || null, { num: true }],
      ['Submission', t.fm.submission || null, { href: isUrl ? t.fm.submission : null }],
      ['Your estimate', est ? `${estText(est)} (${fracPct(est.frac)}), not recorded` : null, { skip: !est }],
    ],
    body: t.fm.remarks || '',
    actions: [['Edit', 'pencil', () => new AssessmentModal(plugin, { rec: t }).open()], ['Open note', 'file-text', () => plugin.open(t.path)]].concat(est ? [['Remove estimate', 'x', () => setEstimate(plugin, t, null)]] : []),
  }), name);
}

// One quick-add row per course: pick the component, type a name, Enter
function quickAdd(plugin, list, c, comps) {
  const row = list.createDiv({ cls: 'hq-arow hq-qa' });
  const k = c.path;
  const sel = row.createEl('select', { cls: 'dropdown hq-qa-comp', attr: { 'aria-label': 'Component for the new assessment', 'data-hq-key': 'qa-comp:' + k } });
  for (const g of comps) sel.createEl('option', { value: g.path, text: compShort(g) });
  const last = store.get('qa-comp:' + k); if (last && comps.some((g) => g.path === last)) sel.value = last;
  sel.addEventListener('change', () => store.set('qa-comp:' + k, sel.value));
  const n = cell(row, { key: 'qa-name:' + k, value: '', label: `New assessment in ${c.fm.course_code}`, placeholder: 'Add an assessment…', cls: 'hq-qa-name', commit: null });
  const d = cell(row, { key: 'qa-date:' + k, value: '', type: 'date', label: 'Date', cls: 'hq-qa-date', commit: null });
  const sc = row.createDiv({ cls: 'hq-arow-score' });
  const r = cell(sc, { key: 'qa-raw:' + k, value: '', type: 'number', label: 'Score', placeholder: 'score', cls: 'num', commit: null });
  sc.createSpan({ cls: 'hq-unit', text: '/' });
  const tot = cell(sc, { key: 'qa-tot:' + k, value: '', type: 'number', label: 'Out of', placeholder: 'of', cls: 'num', commit: null });
  const go = async () => {
    const g = comps.find((x) => x.path === sel.value) || comps[0];
    const title = n.value.trim(); if (!title) { n.focus(); return; }
    // "Out of" defaults to the last item's in this component
    const prev = plugin.records.tasks.filter((t) => first(t.fm.component) === g.path && Number(t.fm.total_score) > 0).sort((a, b) => String(b.fm.date || '').localeCompare(String(a.fm.date || '')))[0];
    const raw = numOrNull(r.value), total = numOrNull(tot.value) !== null ? numOrNull(tot.value) : raw !== null && prev ? Number(prev.fm.total_score) : null;
    if (raw !== null && !(total > 0)) { new Notice('Enter what the score is out of'); tot.focus(); return; }
    const date = d.value || null;
    for (const i of [n, d, r, tot]) { i.value = ''; i.dataset.hqOrig = ''; i.dataset.hqDirty = ''; }
    n.focus();
    await plugin.createRecord(DB.tasks, `${date ? date + ' ' : ''}${title}`, [['title', title], ['date', date], ['course', lk(c.path, c.fm.course_code)], ['component', lk(g.path, g.fm.component)], ['submission', null], ['done', raw !== null], ['raw_score', raw], ['total_score', total], ['allDay', true]]);
  };
  for (const i of [n, d, r, tot]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); go(); } }, { capture: true });
  const b = row.createDiv({ cls: 'hq-arow-acts' }); iconBtn(b, 'corner-down-left', 'Add assessment', go);
}

function deleteComponent(P, g) {
  const tasks = P.records.tasks.filter((t) => first(t.fm.component) === g.path);
  new ConfirmModal(P, {
    title: `Delete ${compShort(g)}?`, danger: true, confirm: 'Delete component',
    body: tasks.length ? [`Its ${tasks.length} assessments are kept, moved to "Not in a component", and stop counting toward the grade until you put them in another component.`] : ['The component note moves to the trash.'],
    note: 'Recoverable from the trash',
    run: async () => { for (const t of tasks) await setFm(P, t.path, { component: null }); await trash(P, [g.path]); new Notice(`Deleted ${compShort(g)}`); },
  }).open();
}

// =====================================================================
// Transactions: searchable banking-style history with edit and delete
// =====================================================================
class TxnEditModal extends TransactionModal {
  constructor(plugin, rec) {
    super(plugin); this.rec = rec; const f = rec.fm;
    this.v = { type: f.type || 'Expense', date: f.date || todayStr(), amount: blank(f.amount) ? '' : String(f.amount), description: f.description || '', account: first(f.account), to_account: first(f.to_account), category: first(f.category), savings_goal: first(f.savings_goal), notes: f.notes || '' };
  }
  onOpen() { super.onOpen(); this.titleEl.setText('Edit transaction'); }
  draw() {
    super.draw();
    const foot = this.contentEl.querySelector('.hq-form-foot'); if (!foot) return;
    foot.empty();
    const del = foot.createEl('button', { text: 'Delete', cls: 'hq-danger-link' });
    del.addEventListener('click', () => { this.close(); new ConfirmModal(this.plugin, { title: 'Delete this transaction?', danger: true, confirm: 'Delete', body: `${this.rec.fm.type} ${fmtMoney(Number(this.rec.fm.amount) || 0)} on ${this.rec.fm.date}: ${this.rec.fm.description || ''}. Balances recalculate without it.`, note: 'Recoverable from the trash', run: async () => { await trash(this.plugin, [this.rec.path]); new Notice('Transaction moved to the trash'); } }).open(); });
    foot.createSpan({ cls: 'hq-faint', text: '⌘↵ to save' });
    foot.createEl('button', { text: 'Open note' }).addEventListener('click', () => { this.close(); this.plugin.app.workspace.openLinkText(this.rec.path, '', false); });
    foot.createEl('button', { text: 'Save changes', cls: 'mod-cta' }).addEventListener('click', () => this.save(false));
  }
  async _save() {
    const v = this.v, R = this.plugin.collect();
    const fm = { date: v.date, type: v.type, amount: v.amount === '' ? null : Number(v.amount), account: v.account ? [v.account] : [], to_account: v.type === 'Transfer' && v.to_account ? [v.to_account] : [], category: v.category ? [v.category] : [], savings_goal: v.type.startsWith('Savings') && v.savings_goal ? [v.savings_goal] : [] };
    if (!(fm.amount > 0)) { this.msg.setText('Enter an amount greater than zero.'); return; }
    const chk = HQCore.txnDerived({ fm }).fix; if (chk !== 'OK') { this.msg.setText(chk); return; }
    const L = (list, p, key) => { const r = p && list.find((x) => x.path === p); return r ? lk(r.path, r.fm[key] || baseName(r.path)) : null; };
    await setFm(this.plugin, this.rec.path, {
      description: v.description.trim() || v.type, date: v.date, type: v.type, amount: fm.amount,
      category: L(R.categories, v.category, 'category'), account: L(R.accounts, v.account, 'account'),
      to_account: v.type === 'Transfer' ? L(R.accounts, v.to_account, 'account') : null, savings_goal: v.type.startsWith('Savings') ? L(R.goals, v.savings_goal, 'goal') : null, notes: v.notes.trim() || null,
    });
    new Notice('Transaction saved'); this.close();
  }
}

const TXN_FILTERS = [['All', null], ['Spending', ['Expense']], ['Income', ['Income', 'Refund']], ['Transfers', ['Transfer']], ['Savings', ['Savings Deposit', 'Savings Withdrawal']]];
RENDER['txn-history'] = function (el, plugin, res) {
  const R = plugin.records;
  const st = plugin.txnState || (plugin.txnState = { q: '', filter: 'All', account: '', month: '', limit: 60 });
  const all = R.transactions.slice().sort((a, b) => String(b.fm.date || '').localeCompare(String(a.fm.date || '')) || b.path.localeCompare(a.path));
  const bar = el.createDiv({ cls: 'hq-txn-bar' });
  const sw = bar.createDiv({ cls: 'hq-search' }); const si = sw.createSpan({ cls: 'hq-search-icon' }); setIcon(si, 'search');
  const q = sw.createEl('input', { type: 'search', attr: { placeholder: 'Search description, category, account, notes', 'aria-label': 'Search transactions', 'data-hq-key': 'txn-q' } }); q.value = st.q;
  const seg = bar.createDiv({ cls: 'hq-seg hq-seg-quiet', attr: { role: 'group', 'aria-label': 'Type' } });
  const acct = bar.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Account' } });
  acct.createEl('option', { value: '', text: 'All accounts' });
  for (const [r, l] of options(R.accounts, 'account')) acct.createEl('option', { value: r.path, text: l });
  acct.value = st.account;
  const mon = bar.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Month' } });
  mon.createEl('option', { value: '', text: 'All months' });
  for (const m of [...new Set(all.map((t) => String(t.fm.date || '').slice(0, 7)).filter((x) => /^\d{4}-\d{2}$/.test(x)))]) mon.createEl('option', { value: m, text: fmtDate(HQCore.parseDate(m + '-01'), { month: 'long', year: 'numeric' }) });
  mon.value = st.month;
  let shown = null;
  const filtered = () => !!(st.q.trim() || st.filter !== 'All' || st.account || st.month);
  const sum = el.createDiv({ cls: 'hq-txn-sum2' });
  const listEl = el.createDiv({ cls: 'hq-ledger2 hq-txn-list2' });

  const draw = () => {
    for (const b of seg.querySelectorAll('button')) b.toggleClass('is-active', b.dataset.f === st.filter);
    const types = (TXN_FILTERS.find((x) => x[0] === st.filter) || [])[1];
    const needle = st.q.trim().toLowerCase();
    const rows = all.filter((t) => {
      if (types && !types.includes(t.fm.type)) return false;
      if (st.account && first(t.fm.account) !== st.account && first(t.fm.to_account) !== st.account) return false;
      if (st.month && !String(t.fm.date || '').startsWith(st.month)) return false;
      if (needle) { const raw = (plugin.app.metadataCache.getFileCache(t.file) || {}).frontmatter || {}; const hay = [raw.description, raw.notes, raw.type, linkLabel(raw.category), linkLabel(raw.account), linkLabel(raw.to_account), linkLabel(raw.savings_goal), String(raw.amount)].join(' ').toLowerCase(); if (!hay.includes(needle)) return false; }
      return true;
    });
    shown = rows;
    let inn = 0, out = 0;
    for (const t of rows) { const a = Number(t.fm.amount) || 0; if (t.fm.type === 'Income' || t.fm.type === 'Refund') inn += a; else if (t.fm.type === 'Expense') out += a; }
    sum.empty();
    lede(sum, [`${rows.length} transaction${rows.length === 1 ? '' : 's'}`, [`in ${money(inn, { signed: inn > 0 })}`, inn > 0 ? 'hq-good' : ''], `out ${money(out)}`, 'transfers and savings moves excluded']);
    const exp = sum.createEl('button', { cls: 'hq-textbtn hq-export', text: filtered() ? `Export these ${rows.length} as CSV` : 'Export CSV' });
    exp.addEventListener('click', () => exportCSV(plugin, ['transactions'], filtered() && shown ? { only: new Set(shown.map((t) => t.path)), suffix: ' (filtered)' } : {}));
    listEl.empty();
    if (!all.length) { emptyState(listEl, R.accounts.length ? 'No transactions yet. Log the first one.' : 'No accounts yet. Add an account first, then log transactions from it.', R.accounts.length ? ['Add transaction', () => new TransactionModal(plugin).open()] : ['Add account', () => new AccountModal(plugin).open()]); return; }
    if (!rows.length) { listEl.createDiv({ cls: 'hq-quiet', text: 'No matches. Clear the search or filters to see everything.' }); return; }
    const today = HQCore.parseDate(todayStr());
    const F = res.fields;
    const broken = rows.filter((t) => (F.get(t.path) || {}).fix_needed && F.get(t.path).fix_needed !== 'OK');
    const ok = rows.filter((t) => !broken.includes(t));
    const row = (box, t) => ledgerRow(plugin, res, box, t, today, { chev: true, onOpen: (r, x) => {
      expandable(r, 't:' + t.path, (rr) => buildInspector(rr, {
        items: [
          ['Type', x.ty || null],
          ['Problem', x.fix && x.fix !== 'OK' ? txnProblem(t, x.fix) : null, { skip: !x.fix || x.fix === 'OK', tone: 'bad' }],
        ],
        body: x.raw.notes ? String(x.raw.notes) : '',
        actions: [['Edit', 'pencil', () => new TxnEditModal(plugin, t).open()], ['Log again', 'copy', () => new PrefilledTxnModal(plugin, { type: t.fm.type || 'Expense', amount: blank(t.fm.amount) ? '' : String(t.fm.amount), description: t.fm.description || '', account: first(t.fm.account), to_account: first(t.fm.to_account), category: first(t.fm.category), savings_goal: first(t.fm.savings_goal), notes: '' }, 'Log again').open()], ['Open note', 'file-text', () => plugin.open(t.path)]],
      }));
      r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.click(); } });
    } });
    if (broken.length) {
      const g = listEl.createDiv({ cls: 'hq-lday is-fix' }); const h = g.createDiv({ cls: 'hq-lday-head' }); h.createSpan({ text: 'Needs a fix' }); h.createSpan({ cls: 'hq-lday-net', text: `${broken.length}` });
      for (const t of broken) row(g, t);
    }
    let day = null, box = null, net = 0, netEl = null;
    const close = () => { if (netEl) netEl.setText(net ? money(net, { signed: true }) : ''); };
    for (const t of ok.slice(0, st.limit)) {
      const ds = t.fm.date || '';
      if (ds !== day) {
        close(); day = ds; net = 0;
        const dd = HQCore.parseDate(ds); const n = dd ? Math.round((today - dd) / DAY_MS) : null;
        box = listEl.createDiv({ cls: 'hq-lday' }); const h = box.createDiv({ cls: 'hq-lday-head' });
        h.createSpan({ text: !dd ? 'No date' : n === 0 ? 'Today' : n === 1 ? 'Yesterday' : fmtDate(dd, { weekday: 'short', month: 'short', day: 'numeric', year: dd.getFullYear() !== today.getFullYear() ? 'numeric' : undefined }) });
        netEl = h.createSpan({ cls: 'hq-lday-net hq-num', attr: { title: 'Net for the day: income and refunds minus expenses' } });
      }
      const a = Number(t.fm.amount) || 0; if (t.fm.type === 'Income' || t.fm.type === 'Refund') net += a; else if (t.fm.type === 'Expense') net -= a;
      row(box, t);
    }
    close();
    if (ok.length > st.limit) { const more = listEl.createEl('button', { cls: 'hq-textbtn hq-more', text: `Show ${Math.min(60, ok.length - st.limit)} more of ${ok.length - st.limit}` }); more.addEventListener('click', () => { st.limit += 60; draw(); }); }
  };
  for (const [l] of TXN_FILTERS) { const b = seg.createEl('button', { text: l, attr: { 'data-f': l } }); b.addEventListener('click', () => { st.filter = l; st.limit = 60; draw(); }); }
  q.addEventListener('input', () => { st.q = q.value; st.limit = 60; draw(); });
  acct.addEventListener('change', () => { st.account = acct.value; st.limit = 60; draw(); });
  mon.addEventListener('change', () => { st.month = mon.value; st.limit = 60; draw(); });
  draw();
};

// =====================================================================
// CSV export (portability): one file per database in System/Exports
// =====================================================================
const CSV_NAMES = { tasks: 'Academic tasks', courses: 'Courses', components: 'Grade components', terms: 'Terms', transactions: 'Transactions', accounts: 'Accounts', categories: 'Categories', goals: 'Savings goals', bills: 'Bills' };
async function exportCSV(plugin, keys, opt = {}) {
  const R = plugin.collect(), mc = plugin.app.metadataCache;
  const dir = 'System/Exports';
  if (!plugin.app.vault.getAbstractFileByPath(dir)) await plugin.app.vault.createFolder(dir);
  const esc = (v) => { if (v === null || v === undefined) return ''; if (Array.isArray(v)) v = v.map((x) => linkLabel(x) || x).join('; '); else if (typeof v === 'string' && /^\[\[/.test(v)) v = linkLabel(v); const s = String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const made = [];
  for (const k of keys) {
    const rows = R[k].filter((r) => !opt.only || opt.only.has(r.path)).map((r) => ({ path: r.path, fm: (mc.getFileCache(r.file) || {}).frontmatter || {} }));
    const cols = ['file']; for (const r of rows) for (const c of Object.keys(r.fm)) if (!cols.includes(c) && c !== 'position') cols.push(c);
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(c === 'file' ? baseName(r.path) : r.fm[c])).join(','))].join('\n') + '\n';
    const p = normalizePath(`${dir}/${CSV_NAMES[k]} ${todayStr()}${opt.suffix || ''}.csv`);
    const ex = plugin.app.vault.getAbstractFileByPath(p);
    if (ex instanceof TFile) await plugin.app.vault.modify(ex, csv); else await plugin.app.vault.create(p, csv);
    made.push(p);
  }
  new Notice(`Exported ${made.length === 1 ? made[0] : made.length + ' CSV files to ' + dir}`);
  return made;
}

// ---------- wiring: header actions and commands ----------
ACTIONS.course = ['Add course', 'plus', (p) => new CourseModal(p, { term: viewedTermPath(p) }).open()];
ACTIONS.semester = ['New term', 'calendar-plus', (p) => new TermModal(p).open()];
ACTIONS.assessment = ['Add assessment', 'plus', (p) => new AssessmentModal(p, { course: store.get('view-course') }).open()];
function registerManage(plugin) {
  plugin.addCommand({ id: 'add-course', name: 'Add course', callback: () => new CourseModal(plugin, { term: viewedTermPath(plugin) }).open() });
  plugin.addCommand({ id: 'new-term', name: 'New term', callback: () => new TermModal(plugin).open() });
  plugin.addCommand({ id: 'add-assessment', name: 'Add assessment', callback: () => new AssessmentModal(plugin, { course: store.get('view-course') }).open() });
  plugin.addCommand({ id: 'open-courses', name: 'Open Courses', callback: () => plugin.open('Academics/Courses.md') });
  plugin.addCommand({ id: 'export-csv', name: 'Export all data as CSV', callback: () => exportCSV(plugin, Object.keys(CSV_NAMES)) });
}
