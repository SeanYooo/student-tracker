// =====================================================================
// Settings: school, grading system, terms, money and dates; the settings
// screen, first-run setup, account and category forms, and sample data.
//
// Bundled right after plugin.js (see build.sh), so it shares its scope.
// Everything the rest of the plugin formats (money, dates, grades, term
// names) goes through the helpers here, so nothing is tied to one school,
// currency or language.
// =====================================================================
const { PluginSettingTab } = require('obsidian');
const deepCopy = (o) => JSON.parse(JSON.stringify(o));

const TERM_PRESETS = {
  semesters: { label: 'Two semesters and a summer term', periods: ['First Semester', 'Second Semester', 'Summer'] },
  trimesters: { label: 'Three terms', periods: ['First Term', 'Second Term', 'Third Term'] },
  quarters: { label: 'Four quarters', periods: ['First Quarter', 'Second Quarter', 'Third Quarter', 'Fourth Quarter'] },
  custom: { label: 'Custom', periods: null },
};
const GRADING_CHOICES = [['gpa4', 'GPA, 4.0 scale (A to F)'], ['gwa', 'GWA, 1.00 to 5.00 (1.00 is best)'], ['percentage', 'Percentage (0 to 100)'], ['qpi', 'QPI, 4.0 with half steps (A, B+, B...)'], ['custom', 'Custom scale']];

const DEFAULT_SETTINGS = {
  schoolName: '',
  gradingPreset: 'gpa4',
  grading: deepCopy(HQCore.GRADING_PRESETS.gpa4),
  termPreset: 'semesters',
  termPeriods: TERM_PRESETS.semesters.periods.slice(),
  termName: '{period} {year}',
  yearSpans: true, // a school year runs across two calendar years (2027–2028)
  currency: '', // ISO 4217 code such as USD, EUR, PHP; blank shows plain numbers
  locale: '', // BCP 47 tag such as en-US; blank follows the system
  weekStart: 0, // 0 Sunday, 1 Monday
  datePaste: 'MDY', // how pasted dates like 03/04/2030 are read: MDY or DMY
  submissionTypes: ['In person', 'Online'],
  retakes: 'all', // repeated courses in the overall average: all, latest or best
  degree: {}, // required, priorUnits, priorAvgUnits, priorAverage: all optional
  onboarded: false,
  setupLater: false, // this device only: setup was put off
  rescale: null, // this device only: the grading a person chose here, while stored grades are being moved to it
  noteSeen: false, // this device only: the shared settings note has been read or written here
  dismissed: {},
};
// The live settings object (the plugin's saved data). Replaced on load.
let CFG = deepCopy(DEFAULT_SETTINGS);

const validCurrency = (c) => !c || /^[A-Z]{3}$/.test(c);
const validRegion = (r) => { if (!r) return true; try { new Intl.NumberFormat(r); return true; } catch (e) { return false; } };
function normalizeSettings(raw) {
  const s = Object.assign(deepCopy(DEFAULT_SETTINGS), raw || {});
  const base = HQCore.GRADING_PRESETS[s.gradingPreset] || HQCore.GRADING_PRESETS.gpa4;
  s.grading = Object.assign(deepCopy(base), s.grading || {});
  if (!Array.isArray(s.grading.scale)) s.grading.scale = deepCopy(base.scale);
  if (!Array.isArray(s.grading.honors)) s.grading.honors = [];
  if (!Array.isArray(s.grading.dropped)) s.grading.dropped = ['W'];
  // Values an older version accepted but the settings note cannot hold. They already had no effect.
  if (!validCurrency(s.currency)) s.currency = '';
  if (!validRegion(s.locale)) s.locale = '';
  const seen = new Set(); s.grading.scale = s.grading.scale.filter((r) => { const k = String((r && r.label) || '').toUpperCase(); if (!k) return true; if (seen.has(k)) return false; seen.add(k); return true; });
  if (!Array.isArray(s.termPeriods) || !s.termPeriods.length) s.termPeriods = TERM_PRESETS.semesters.periods.slice();
  if (!Array.isArray(s.submissionTypes)) s.submissionTypes = [];
  if (!Array.isArray(s.grading.marks)) delete s.grading.marks;
  if (!HQCore.RETAKES.includes(s.retakes)) s.retakes = 'all';
  s.degree = HQCore.cleanDegree(s.degree);
  if (!s.dismissed || typeof s.dismissed !== 'object') s.dismissed = {};
  return s;
}

// ---------- formatting ----------
const loc = () => CFG.locale || undefined;
function fmtDate(d, o) { try { return d.toLocaleDateString(loc(), o); } catch (e) { return d.toLocaleDateString(undefined, o); } }
const monthName = (i, style) => fmtDate(new Date(2000, i, 1), { month: style || 'long' });
// Weekday names in display order, starting from the chosen first day (7 Jan 2024 was a Sunday)
const weekdayNames = (style) => Array.from({ length: 7 }, (_, i) => fmtDate(new Date(2024, 0, 7 + ((i + CFG.weekStart) % 7)), { weekday: style || 'long' }));
const FMT_CACHE = new Map();
function numberFormat(kind) {
  const key = [CFG.locale, CFG.currency, kind].join('|');
  if (!FMT_CACHE.has(key)) {
    let f = null;
    try {
      const o = kind === 'compact' ? { notation: 'compact', maximumFractionDigits: 1 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
      if (CFG.currency) Object.assign(o, { style: 'currency', currency: CFG.currency });
      if (kind === 'compact' && CFG.currency) delete o.minimumFractionDigits;
      f = new Intl.NumberFormat(loc(), o);
    } catch (e) { f = null; } // an unknown currency code or locale: plain numbers
    FMT_CACHE.set(key, f);
  }
  return FMT_CACHE.get(key);
}
function fmtMoney(v) {
  const n = Math.abs(Number(v) || 0) < 0.005 ? 0 : Number(v) || 0;
  const f = numberFormat('full');
  return f ? f.format(n) : HQCore.plainMoney(n);
}
function compactMoney(v) {
  const n = Number(v) || 0, f = numberFormat('compact');
  return (n < 0 ? '−' : '') + (f ? f.format(Math.abs(n)) : String(Math.round(Math.abs(n))));
}
function currencySymbol() {
  const f = CFG.currency && numberFormat('full'); if (!f) return '';
  const p = f.formatToParts(0).find((x) => x.type === 'currency'); return p ? p.value : CFG.currency;
}
const amountLabel = (name) => (currencySymbol() ? `${name} (${currencySymbol()})` : name);

// ---------- grading ----------
const grading = () => CFG.grading;
const avgName = () => CFG.grading.averageName || 'Average';
// Schools with a GWA or QPI say units; most others say credits. The notes call it units either way.
// An average from before tracking means nothing on another scale, so it goes; the units stay and Progress asks again
function dropOldAverage(was) { const d = CFG.degree || {}; if (d.priorAverage !== undefined && !HQCore.sameMeasure(was, CFG.grading)) { delete d.priorAverage; delete d.priorAvgUnits; new Notice('Your earlier average was on the old scale, so it was cleared. Add it again on Progress.', 8000); } }
const unitWord = () => (/^(gwa|qpi)$/i.test(avgName()) ? 'unit' : 'credit');
const units = (n) => plural(n, unitWord());
const isFail = (g) => HQCore.isFailing(g, CFG.grading);
const isPctGrading = () => CFG.grading.kind === 'percentage';
// "letter" only when the scale's grades are letters; numeric scales (1.00 to 5.00) and percentages say "grade"
const gradeWord = () => (isPctGrading() || CFG.grading.scale.every((r) => isFinite(Number(r.label))) ? 'grade' : 'letter');
const GradeWord = () => gradeWord().charAt(0).toUpperCase() + gradeWord().slice(1);
const fmtGrade = (g) => (g === '' || g === null || g === undefined ? '' : isPctGrading() && isFinite(Number(g)) ? `${g}%` : String(g));
const honorsOn = () => (CFG.grading.honors || []).some((h) => h && h.name);
// Sort key that puts the weakest course first, whichever way the scale runs
const weakFirst = (a, b) => { const no = (v) => v === null || v === undefined; return no(a) || no(b) ? no(a) - no(b) : CFG.grading.higherIsBetter ? a - b : b - a; };
const fmtAvg = (v) => (v === null || v === undefined ? '–' : Number(v).toFixed(Number.isInteger(CFG.grading.decimals) ? CFG.grading.decimals : 2));

// ---------- terms ----------
const schoolYearText = (y) => (CFG.yearSpans ? `${y}–${Number(y) + 1}` : String(y));
function termNameFor(year, idx, periods) {
  const y = Number(year), y2 = y + 1, p = (periods || CFG.termPeriods)[idx] || '';
  return String(CFG.termName || '{period} {year}')
    .replace(/\{period\}/g, p).replace(/\{n\}/g, String(idx + 1))
    .replace(/\{year\}/g, schoolYearText(y)).replace(/\{start\}/g, String(y)).replace(/\{end\}/g, String(y2))
    .replace(/\{yy2\}/g, String(y2).slice(-2)).replace(/\{yy\}/g, String(y).slice(-2))
    .replace(/\s+/g, ' ').trim() || `${p} ${y}`;
}

// ---------- pasted dates: ISO always; 3/4/2030 by the chosen order ----------
function parsePastedDate(s) {
  const v = String(s || '').trim(); if (!v) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v);
  if (m) return okDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(v);
  if (!m) return undefined;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return CFG.datePaste === 'DMY' ? okDate(y, +m[2], +m[1]) : okDate(y, +m[1], +m[2]);
}
function okDate(y, mo, d) {
  const t = new Date(y, mo - 1, d);
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d ? HQCore.ymd(t) : undefined;
}

// ---------- empty states: say what is missing and offer the next step ----------
function emptyState(parent, text, action) {
  const e = parent.createDiv({ cls: 'hq-empty-next' });
  e.createSpan({ text });
  if (action) { const b = e.createEl('button', { cls: 'mod-cta hq-empty-btn', text: action[0] }); b.addEventListener('click', action[1]); }
  return e;
}

// =====================================================================
// Settings screen
// =====================================================================
class TrackerSettingTab extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  // Typing saves once, shortly after the last key; buttons and menus save at once
  async save(redraw) {
    window.clearTimeout(this.saveT); this.saveT = 0;
    if (redraw) { await this.put(); this.display(); return; }
    this.saveT = window.setTimeout(() => { this.saveT = 0; this.put(); }, 600);
  }
  // If a value cannot be saved, say why and go back to what the note holds, so grades never use it
  async put() {
    try { await this.plugin.saveSettings(); } catch (e) {
      console.error(e); new Notice(e.problems ? `Not saved. ${e.message}` : 'Could not save the settings note', 8000);
      if (!e.problems) return;
      if (this.plugin.goodSettings) Object.assign(CFG, deepCopy(this.plugin.goodSettings));
      FMT_CACHE.clear(); await this.plugin.recompute(); if (this.containerEl.isConnected) this.display();
    }
  }
  hide() { if (this.unwatch) { this.unwatch(); this.unwatch = null; } if (this.saveT) { window.clearTimeout(this.saveT); this.saveT = 0; this.put(); } super.hide && super.hide(); }
  display() {
    const c = this.containerEl; c.empty();
    const P = this.plugin;
    // While the shared settings are in question, settle that first: a change here could overwrite the right ones
    if (shareHeld(P)) { shareBanner(c, P, () => this.display()); return; }
    c.createDiv({ cls: 'setting-item-description', text: `These settings are kept in the note "${SHARED_PATH}", so every device that syncs this vault uses the same ones.` });

    new Setting(c).setName('School').setDesc('Optional.').addText((t) => t.setPlaceholder('School name').setValue(CFG.schoolName).onChange(async (v) => { CFG.schoolName = v.trim(); await this.save(); }));

    new Setting(c).setName('School setup').setDesc('Your grading scale, honors lines and term names in one piece. Copy yours for a classmate, or use one someone shared. Courses, grades and money are never part of it.')
      .addButton((b) => b.setButtonText('Copy my school’s setup').onClick(() => copyProfile(P))).addButton((b) => b.setButtonText('Use a school setup…').onClick(() => new ProfileModal(P, () => this.display()).open()));

    // ---- grading ----
    new Setting(c).setName('Grading').setHeading();
    new Setting(c).setName('Grading system').setDesc('Changing it replaces the grade scale below. Minimums typed on a course stop matching if they use other grade names.')
      .addDropdown((d) => { for (const [k, l] of GRADING_CHOICES) d.addOption(k, l); d.setValue(CFG.gradingPreset).onChange(async (k) => {
        // A scale typed by hand cannot be picked from this list again
        const own = CFG.gradingPreset === 'custom' || (CFG.grading.scale || []).some((r) => !blank(r.min));
        if (k !== 'custom' && k !== CFG.gradingPreset && own && !(await askFirst(P, { title: 'Replace your grade scale?', body: 'The grades, points and minimums you typed below are replaced by the new system. To keep a copy, choose "Copy my school’s setup" first.', confirm: 'Replace it' }))) { this.display(); return; }
        // Honors bands carry over only when the new scale runs the same way (thresholds mean the same thing)
        if (k !== 'custom') { const old = CFG.grading; CFG.grading = deepCopy(HQCore.GRADING_PRESETS[k]); if ((old.honors || []).length && old.higherIsBetter === CFG.grading.higherIsBetter && old.kind === CFG.grading.kind) CFG.grading.honors = old.honors; dropOldAverage(old); }
        else CFG.grading.name = 'Custom';
        CFG.gradingPreset = k; await this.save(true);
      }); });
    const g = CFG.grading;
    new Setting(c).setName('Name of the average').setDesc('What your school calls it: GPA, GWA, QPI, Average...').addText((t) => t.setValue(g.averageName || '').onChange(async (v) => { g.averageName = v.trim() || 'Average'; await this.save(); }));
    if (g.kind !== 'percentage') {
      new Setting(c).setName('Higher is better').setDesc('Off for scales where 1.00 is the best grade.').addToggle((t) => t.setValue(g.higherIsBetter !== false).onChange(async (v) => { g.higherIsBetter = v; CFG.gradingPreset = 'custom'; await this.save(); }));
      const box = c.createDiv({ cls: 'hq-set-scale' });
      box.createDiv({ cls: 'setting-item-description', text: 'Grades from best to worst. Points are what each grade is worth in the average. Usual minimum is the lowest percentage for that grade when a course does not say otherwise; leave it blank if it differs by course. The last row is the failing grade.' });
      const wrong = box.createDiv({ cls: 'hq-warn-text', attr: { role: 'status' } }), check = () => wrong.setText(HQCore.scaleProblems(g).slice(0, 2).join(' ')); check();
      const tbl = box.createEl('table', { cls: 'hq-set-table' });
      const hr = tbl.createEl('thead').createEl('tr'); for (const h of ['Grade', 'Points', 'Usual minimum %', '']) hr.createEl('th', { text: h });
      const body = tbl.createEl('tbody');
      g.scale.forEach((row, i) => {
        const tr = body.createEl('tr');
        const inp = (val, type, on, ph, name) => { const x = tr.createEl('td').createEl('input', { type, attr: { placeholder: ph || '', 'aria-label': `${name}, row ${i + 1}` } }); x.value = val === undefined || val === null ? '' : String(val); x.addEventListener('change', async () => { on(x.value); check(); CFG.gradingPreset = 'custom'; await this.save(); }); return x; };
        inp(row.label, 'text', (v) => { row.label = v.trim(); }, '', 'Grade');
        inp(row.points, 'number', (v) => { row.points = Number(v) || 0; }, '', 'Points');
        if (i < g.scale.length - 1) inp(row.min, 'number', (v) => { row.min = v.trim() === '' ? undefined : Number(v); }, 'blank', 'Usual minimum percent');
        else tr.createEl('td', { cls: 'setting-item-description', text: 'below the rest' });
        const del = tr.createEl('td').createEl('button', { text: 'Remove', attr: { 'aria-label': `Remove ${row.label}` } });
        del.disabled = g.scale.length <= 2;
        del.addEventListener('click', async () => { g.scale.splice(i, 1); CFG.gradingPreset = 'custom'; await this.save(true); });
      });
      new Setting(box).addButton((b) => b.setButtonText('Add a grade').onClick(async () => { g.scale.splice(Math.max(0, g.scale.length - 1), 0, { label: '', points: 0 }); CFG.gradingPreset = 'custom'; await this.save(true); }));
    } else {
      new Setting(c).setName('Pass mark').setDesc('Lowest passing percentage, if your school has one. Used only to mark failing courses.').addText((t) => { t.inputEl.type = 'number'; t.setValue(g.passMark === null || g.passMark === undefined ? '' : String(g.passMark)).onChange(async (v) => { g.passMark = v.trim() === '' ? null : Number(v); await this.save(); }); });
    }
    new Setting(c).setName('Withdrawal grades').setDesc('Official grades that leave a course out of the average and the term\'s ' + unitWord() + 's, separated by commas.').addText((t) => t.setValue((g.dropped || []).join(', ')).onChange(async (v) => { g.dropped = v.split(',').map((x) => x.trim()).filter(Boolean); await this.save(); }));
    const mk = new Setting(c).setName('Other marks').addText((t) => t.setPlaceholder('INC pending, P credit').setValue((g.marks || []).map(HQCore.formatMark).join(', ')).onChange(async (v) => { const got = HQCore.parseMarks(v); if (got.problems.length) { mk.setDesc(`Not saved yet. ${got.problems[0]}`); return; } mk.setDesc(mkDesc); if (got.marks.length) g.marks = got.marks; else delete g.marks; await this.save(); }));
    const mkDesc = `Marks that are not on the scale, each with one word. Pending: not graded yet. Credit: finished, but not in the ${g.averageName || 'average'}. No credit: neither. Conditional: counts for now, but the course is not finished. INC, P, S, U and AUD already work.`; mk.setDesc(mkDesc);
    new Setting(c).setName('Decimal places').addDropdown((d) => { for (const n of [0, 1, 2, 3]) d.addOption(String(n), String(n)); d.setValue(String(Number.isInteger(g.decimals) ? g.decimals : 2)).onChange(async (v) => { g.decimals = Number(v); await this.save(); }); });

    // ---- honors (optional) ----
    new Setting(c).setName('Honors').setDesc(`Optional. Each one is reached when the ${g.averageName || 'average'} is ${g.higherIsBetter === false ? 'at or below' : 'at or above'} its number, for one term or for the whole degree. Copy the numbers from your student handbook.`).setHeading();
    (g.honors || []).forEach((h, i) => {
      new Setting(c).addText((t) => t.setPlaceholder('Name').setValue(h.name || '').onChange(async (v) => { h.name = v.trim(); await this.save(); }))
        .addText((t) => { t.inputEl.type = 'number'; t.inputEl.step = 'any'; t.setPlaceholder('Number').setValue(h.threshold === undefined || h.threshold === null ? '' : String(h.threshold)).onChange(async (v) => { h.threshold = v.trim() === '' ? null : Number(v); await this.save(); }); })
        .addDropdown((d) => { d.addOption('term', 'One term'); d.addOption('degree', 'Whole degree'); d.setValue(h.scope === 'degree' ? 'degree' : 'term').onChange(async (v) => { if (v === 'degree') h.scope = 'degree'; else delete h.scope; await this.save(); }); })
        .addExtraButton((b) => b.setIcon('x').setTooltip('Remove').onClick(async () => { g.honors.splice(i, 1); await this.save(true); }));
    });
    new Setting(c).addButton((b) => b.setButtonText('Add honors').onClick(async () => { g.honors = g.honors || []; g.honors.push({ name: '', threshold: null }); await this.save(true); }));

    // ---- degree ----
    new Setting(c).setName('Your degree').setDesc(`${unitWord() === 'unit' ? 'Units' : 'Credits'} to graduate, what you finished before, and how retakes count. Shown on Progress.`).addButton((b) => b.setButtonText('Edit').onClick(() => new DegreeModal(P, () => this.display()).open()));

    // ---- terms ----
    new Setting(c).setName('Terms').setHeading();
    new Setting(c).setName('Terms in a school year').addDropdown((d) => { for (const [k, v] of Object.entries(TERM_PRESETS)) d.addOption(k, v.label); d.setValue(CFG.termPreset).onChange(async (k) => { CFG.termPreset = k; if (TERM_PRESETS[k].periods) CFG.termPeriods = TERM_PRESETS[k].periods.slice(); await this.save(true); }); });
    new Setting(c).setName('Their names').setDesc('In order, separated by commas.').addText((t) => t.setValue(CFG.termPeriods.join(', ')).onChange(async (v) => { const l = v.split(',').map((x) => x.trim()).filter(Boolean); if (l.length) { CFG.termPeriods = l; CFG.termPreset = 'custom'; await this.save(); } }));
    new Setting(c).setName('School year spans two calendar years').setDesc('On: 2027–2028. Off: 2027.').addToggle((t) => t.setValue(CFG.yearSpans).onChange(async (v) => { CFG.yearSpans = v; await this.save(true); }));
    const nameSet = new Setting(c).setName('Term names').addText((t) => t.setValue(CFG.termName).onChange(async (v) => { CFG.termName = v || '{period} {year}'; nameSet.setDesc(nameDesc()); await this.save(); }));
    const nameDesc = () => `Use {period}, {n} (its number), {year}, {start}, {end}, {yy}, {yy2}. Example: ${termNameFor(new Date().getFullYear(), 0)}`;
    nameSet.setDesc(nameDesc());

    // ---- classes: kept on this device, unlike the rest ----
    new Setting(c).setName('Class schedule').setDesc('These are kept on this device, so your phone and computer can differ.').setHeading();
    if (this.unwatch) this.unwatch(); this.unwatch = P.records ? scheduleBox(P, c.createDiv()) : null;

    // ---- money and dates ----
    new Setting(c).setName('Money and dates').setHeading();
    const curSet = new Setting(c).setName('Currency').addText((t) => t.setPlaceholder('e.g. USD, EUR, PHP').setValue(CFG.currency).onChange(async (v) => { const code = v.trim().toUpperCase(); if (!validCurrency(code)) { curSet.setDesc('Not saved yet. Type a three-letter code such as PHP, or leave it blank.'); return; } CFG.currency = code; FMT_CACHE.clear(); curSet.setDesc(curDesc()); await this.save(); }));
    const curDesc = () => `Three-letter code. Blank shows plain numbers. Example: ${fmtMoney(1234.5)}`;
    curSet.setDesc(curDesc());
    const locSet = new Setting(c).setName('Language and region').addText((t) => t.setPlaceholder('system default').setValue(CFG.locale).onChange(async (v) => { if (!validRegion(v.trim())) { locSet.setDesc('Not saved yet. Type a code such as en-PH or en-US, or leave it blank.'); return; } CFG.locale = v.trim(); FMT_CACHE.clear(); locSet.setDesc(locDesc()); await this.save(); }));
    const locDesc = () => `For dates and numbers, such as en-US or en-GB. Example: ${fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`;
    locSet.setDesc(locDesc());
    new Setting(c).setName('Week starts on').addDropdown((d) => { d.addOption('0', 'Sunday'); d.addOption('1', 'Monday'); d.setValue(String(CFG.weekStart)).onChange(async (v) => { CFG.weekStart = Number(v); await this.save(); }); });
    new Setting(c).setName('Pasted dates').setDesc('How a date like 03/04/2030 is read when you paste rows from a spreadsheet. 2030-03-04 always works.').addDropdown((d) => { d.addOption('MDY', 'Month/day/year'); d.addOption('DMY', 'Day/month/year'); d.setValue(CFG.datePaste).onChange(async (v) => { CFG.datePaste = v; await this.save(); }); });
    new Setting(c).setName('Submission types').setDesc('Choices for how work is handed in, separated by commas.').addText((t) => t.setValue(CFG.submissionTypes.join(', ')).onChange(async (v) => { CFG.submissionTypes = v.split(',').map((x) => x.trim()).filter(Boolean); await this.save(); }));

    // ---- data ----
    new Setting(c).setName('Data').setHeading();
    const n = sampleFiles(P).length;
    new Setting(c).setName('Sample data').setDesc(n ? `${n} sample notes are in the vault. Removing them moves only notes marked as sample to the trash.` : 'Made-up courses, scores and transactions to try things out. Every sample note is marked, so it can be removed in one step.')
      .addButton((b) => b.setButtonText(n ? 'Remove sample data' : 'Load sample data').onClick(() => (n ? clearSample(P, () => this.display()) : loadSample(P).then(() => this.display()))));
    const miss = missingPages(P).length;
    new Setting(c).setName('Pages').setDesc(miss ? `${miss} tracker pages are not in this vault.` : 'Every tracker page is in this vault.').addButton((b) => b.setButtonText('Create missing pages').onClick(() => offerPages(P, true)));
    new Setting(c).setName('Setup').setDesc('Walk through the first-run steps again.').addButton((b) => b.setButtonText('Open setup').onClick(() => new SetupModal(P).open()));
  }
}

// =====================================================================
// First run, in two steps: how the school grades, then one course. The first
// score typed there already gives a grade. Money sets itself up on its own page.
// =====================================================================
const SYSTEMS = [['gpa4', 'GPA', 'A to F, where A is 4.0'], ['gwa', 'GWA', '1.00 to 5.00, where 1.00 is best'], ['qpi', 'QPI', 'A, B+, B, C+… where A is 4.0'], ['percentage', 'Percentage', '0 to 100']];
// A usual pattern for letter grades, offered and never assumed
const USUAL_MINIMUMS = { A: 93, 'A-': 90, 'B+': 87, B: 83, 'B-': 80, 'C+': 77, C: 73, 'C-': 70, 'D+': 67, D: 63, 'D-': 60 };
// The year this school year began: from January to June, that was last year
const schoolYearNow = (d = new Date()) => d.getFullYear() - (d.getMonth() < 6 ? 1 : 0);
class SetupModal extends Modal {
  constructor(plugin) {
    super(plugin.app); this.plugin = plugin; this.step = 0;
    const t = ((activeTermRec(plugin) || {}).rec || { fm: {} }).fm;
    this.v = {
      preset: CFG.onboarded || CFG.noteSeen ? CFG.gradingPreset : '', usual: false, profile: null, pasting: false,
      termPreset: CFG.termPreset, periods: CFG.termPeriods.join(', '), year: String(schoolYearNow()), period: '', start: String(t.start || ''), end: String(t.end || ''), termOpen: false,
      course: '', units: '', syllabus: '', part: '', raw: '', total: '',
    };
  }
  onOpen() { this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-setup'); this.draw(); }
  onClose() { this.contentEl.empty(); }
  // Setup run again, or on a second device: the courses are already there, so only the first step is needed
  short() { return this.plugin.records.courses.length > 0; }
  draw() {
    const c = this.contentEl, P = this.plugin; c.empty();
    this.titleEl.setText(this.step === 0 ? 'How does your school grade?' : 'Add one course');
    if (!this.short()) c.createDiv({ cls: 'hq-form-hint hq-setup-at', text: `Step ${this.step + 1} of 2` });
    if (this.step === 0) this.drawSystem(c); else this.drawCourse(c);
    const foot = c.createDiv({ cls: 'hq-form-foot' }); formMsg(this, foot);
    const button = (text, run, main) => { const b = foot.createEl('button', { text, cls: main ? 'mod-cta' : '' }); b.addEventListener('click', async () => { b.disabled = true; try { await run(); } catch (e) { console.error(e); this.msg.setText('Could not save: ' + e.message); } finally { b.disabled = false; } }); return b; };
    if (this.step === 0) {
      button('Later', async () => { CFG.setupLater = true; await P.saveData(P.hqData); this.close(); new Notice('You can run setup any time from Settings, Launo Grade Tracker.'); });
      button(this.short() ? 'Save' : 'Next', () => this.next(), true);
    } else {
      button('Back', () => { this.step = 0; this.draw(); });
      button('Skip for now', () => this.finish(true));
      button('See my course', () => this.next(), true);
    }
  }
  drawSystem(c) {
    const v = this.v, P = this.plugin;
    if (v.pasting) {
      profilePicker(c, (got) => { v.profile = got; });
      c.createEl('button', { cls: 'hq-link-btn', text: 'Back to the list' }).addEventListener('click', () => { v.pasting = false; v.profile = null; this.draw(); });
      return;
    }
    const list = c.createDiv({ cls: 'hq-choices', attr: { role: 'radiogroup', 'aria-label': 'Grading system' } }), all = SYSTEMS.concat(v.preset === 'custom' ? [['custom', 'Your own scale', 'As set in Settings']] : []);
    const btns = all.map(([k, name, what], i) => {
      const b = list.createEl('button', { cls: 'hq-choice', attr: { type: 'button', role: 'radio', 'aria-checked': String(v.preset === k), tabindex: v.preset === k || (!v.preset && i === 0) ? '0' : '-1' } });
      b.createEl('b', { text: name }); b.createSpan({ text: what });
      b.addEventListener('click', () => { v.preset = k; this.draw(); const on = this.contentEl.querySelector('.hq-choice[aria-checked=true]'); if (on) on.focus(); });
      return b;
    });
    list.addEventListener('keydown', (e) => { const n = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], at = btns.indexOf((list.ownerDocument || activeDocument).activeElement); if (!n || at < 0) return; e.preventDefault(); btns[(at + n + btns.length) % btns.length].click(); });
    if (v.preset === 'gpa4') new Setting(c).setName('Use common minimums for now').setDesc('A from 93, A- 90, B+ 87, B 83, and so on. Schools differ, so replace them with the ones in your syllabus. Off: you see percentages until you add minimums.').addToggle((t) => t.setValue(v.usual).onChange((b) => { v.usual = b; }));
    const alt = c.createDiv({ cls: 'hq-setup-alt' });
    alt.createEl('button', { cls: 'hq-link-btn', text: 'Find or paste a school setup' }).addEventListener('click', () => { v.pasting = true; this.draw(); });
    if (this.short()) return;
    alt.createEl('button', { cls: 'hq-link-btn', text: 'Look around with sample data' }).addEventListener('click', async () => { v.preset = v.preset || CFG.gradingPreset; if (!(await this.applyBasics())) return; CFG.onboarded = true; await P.saveSettings(); this.close(); await loadSample(P); offerPages(P, false, 'Home.md'); });
  }
  drawCourse(c) {
    const v = this.v, P = this.plugin, periods = this.periods(), field = (name, key, o = {}) => new Setting(c).setName(name).setDesc(o.desc || '').addText((x) => { if (o.type) x.inputEl.type = o.type; x.setPlaceholder(o.ph || '').setValue(v[key]).onChange((s) => { v[key] = s; live(); }); if (o.wide) { x.inputEl.addClass('hq-wide-in'); pasteLines(x.inputEl); } if (o.focus) window.setTimeout(() => x.inputEl.focus(), 30); });
    let live = () => {};
    field('Course', 'course', { ph: 'e.g. CS 101', focus: true });
    field(unitWord() === 'unit' ? 'Units' : 'Credits', 'units', { type: 'number', ph: 'e.g. 3', desc: `Needed for your ${avgName()}` });
    if (!P.records.terms.length) {
      const y = Number(v.year), years = [y - 1, y, y + 1];
      const row = new Setting(c).setName('Current term').addDropdown((d) => { d.addOption('', 'Choose'); for (const yy of years) periods.forEach((p, i) => d.addOption(`${yy}:${i}`, termNameFor(yy, i, periods))); d.setValue(v.period === '' ? '' : `${v.year}:${v.period}`).onChange((s) => { if (s) [v.year, v.period] = s.split(':'); else v.period = ''; }); });
      if (!v.termOpen) row.addExtraButton((b) => b.setIcon('settings-2').setTooltip('Different terms, or add dates').onClick(() => { v.termOpen = true; this.draw(); }));
      else {
        new Setting(c).setName('Terms in a school year').addDropdown((d) => { for (const [k, x] of Object.entries(TERM_PRESETS)) d.addOption(k, x.label); d.setValue(v.termPreset).onChange((s) => { v.termPreset = s; v.period = ''; if (TERM_PRESETS[s].periods) v.periods = TERM_PRESETS[s].periods.join(', '); this.draw(); }); });
        if (v.termPreset === 'custom') new Setting(c).setName('Their names').setDesc('In order, separated by commas').addText((x) => { x.setValue(v.periods).onChange((s) => { v.periods = s; v.period = ''; }); x.inputEl.addEventListener('change', () => this.draw()); });
        field('Classes start', 'start', { type: 'date', desc: 'Optional. With both dates, Home shows your whole term.' }); field('Classes end', 'end', { type: 'date' });
      }
    }
    field('What makes up the grade', 'syllabus', { ph: 'Quizzes 20, Midterm 30, Finals 50', desc: 'From your syllabus. Optional.', wide: true });
    const pv = c.createDiv({ cls: 'hq-form-hint', attr: { role: 'status' } }), sc = c.createDiv({ cls: 'hq-setup-score' });
    let drawn = null;
    live = () => {
      const w = HQCore.parseWeights(v.syllabus), names = w.parts.map((p) => p.name); pv.empty();
      if (v.syllabus.trim()) pv.createDiv({ cls: w.problems.length ? 'hq-warn-text' : '', text: w.problems[0] || `${w.parts.map((p) => `${p.name} ${p.weight}%`).join(', ')}. ${w.total === 100 ? 'Adds up to 100%.' : `Adds up to ${w.total}% so far. You can add the rest later.`}` });
      if (names.join('|') !== drawn) {
        drawn = names.join('|'); sc.empty(); if (!names.includes(v.part)) v.part = names[0] || '';
        if (names.length) {
          new Setting(sc).setName('Got a score back?').setDesc('Optional').addDropdown((d) => { for (const n of names) d.addOption(n, n); d.setValue(v.part).onChange((s) => { v.part = s; live(); }); })
            .addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.inputEl.setAttr('aria-label', 'Score'); x.setPlaceholder('18').setValue(v.raw).onChange((s) => { v.raw = s; live(); }); })
            .addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = 'any'; x.inputEl.setAttr('aria-label', 'Out of'); x.setPlaceholder('of 20').setValue(v.total).onChange((s) => { v.total = s; live(); }); });
          this.result = sc.createDiv({ cls: 'hq-setup-result', attr: { role: 'status' } });
        }
      }
      if (this.result && names.length) {
        const r = numOrNull(v.raw), t = numOrNull(v.total), p = w.parts.find((x) => x.name === v.part);
        if (r === null || !(t > 0) || !p) { this.result.setText(''); return; }
        const pc = r / t * 100, g = isPctGrading() ? '' : HQCore.gradeFor(pc, { cutoffs: null }, grading());
        this.result.setText(`${g ? `${g}, ` : ''}${Math.round(pc * 100) / 100}% so far, from ${p.weight}% of the grade.${/s$/i.test(p.name) ? ` This counts ${p.name} as finished; you can say how many there will be later.` : ''}`);
      }
    };
    live();
  }
  periods() { return this.v.periods.split(',').map((x) => x.trim()).filter(Boolean); }
  async applyBasics() {
    const v = this.v, P = this.plugin, own = v.profile && v.profile.settings;
    if (v.pasting && !own) { this.msg.setText('Pick a school or paste a setup first.'); return false; }
    // Never assumed: the wrong system would give wrong averages
    if (!v.preset && !own) { this.msg.setText('Choose the grading system your school uses.'); return false; }
    const same = !own && v.preset === CFG.gradingPreset, pick = own ? own.grading : same ? deepCopy(CFG.grading) : deepCopy(HQCore.GRADING_PRESETS[v.preset]);
    if (!own && v.preset === 'gpa4' && v.usual) for (const r of pick.scale) if (blank(r.min) && USUAL_MINIMUMS[r.label] !== undefined) r.min = USUAL_MINIMUMS[r.label];
    // Grades already stored here must match the chosen scale; the first press explains, a second press goes ahead
    const fit = HQCore.gradesFit(P.collect(), pick), key = own ? 'profile' : v.preset;
    if (fit.clash.length && this.sure !== key) {
      this.sure = key;
      this.msg.setText(`The grades stored in this vault do not match this system (${fit.clash.slice(0, 3).join(', ')}). Pick the one your other device uses, or press again to use this one and recalculate every grade.`);
      return false;
    }
    const was = CFG.grading;
    if (own) { Object.assign(CFG, deepCopy(own)); v.preset = 'custom'; v.termPreset = CFG.termPreset; v.periods = CFG.termPeriods.join(', '); }
    else { CFG.gradingPreset = v.preset; CFG.grading = pick; }
    dropOldAverage(was);
    await P.saveSettings(fit.clash.length > 0 || 'chosen'); // replacing grades only after the second press
    return true;
  }
  async next() {
    if (this.step > 0) return this.finish(false);
    if (!(await this.applyBasics())) return;
    this.v.pasting = false; this.v.profile = null;
    if (this.short()) { CFG.onboarded = true; await this.plugin.saveSettings(); this.close(); new Notice('Saved'); return; }
    this.step = 1; this.draw();
  }
  // Everything is checked before the first note is made
  async finish(skip) {
    const v = this.v, P = this.plugin, periods = this.periods(), y = Number(v.year), code = skip ? '' : v.course.trim().replace(/\s+/g, ' ');
    const no = (t) => { this.msg.setText(t); };
    if (!skip && !code) return no('Type the course code, or choose Skip for now.');
    if (!periods.length) return no('List at least one term.');
    // Never guessed: a wrong term would file the course under the wrong year
    const needTerm = !P.records.terms.length;
    if (!skip && needTerm && v.period === '') return no('Choose your current term.');
    if (v.start && v.end && v.end <= v.start) return no('Classes must end after they start.');
    const w = HQCore.parseWeights(v.syllabus), un = numOrNull(v.units), raw = numOrNull(v.raw), tot = numOrNull(v.total);
    if (!skip) {
      if (v.units.trim() !== '' && !(un >= 0)) return no(`${unitWord() === 'unit' ? 'Units' : 'Credits'} must be a number.`);
      if (w.problems.length) return no(w.problems[0]);
      if ((raw !== null || tot !== null) && !(raw >= 0 && tot > 0)) return no('A score needs both numbers, such as 18 out of 20.');
    }
    CFG.termPreset = v.termPreset; CFG.termPeriods = periods; CFG.onboarded = true; await P.saveSettings();
    const idx = Math.min(Number(v.period) || 0, periods.length - 1); let term = null;
    P.madeNow = [];
    try {
    if (needTerm && v.period !== '') term = (await createTerm(P, y, idx, true, { start: v.start || null, end: v.end || null })).path;
    if (code) {
      // A record can take a moment to be read in, so the term made here is linked by its own path
      const t = term ? { path: term, code: termNameFor(y, idx) } : activeTermRec(P);
      const f = await P.createRecord(DB.courses, code, [['course_code', code], ['course_title', null], ['term', lk(t.path, t.code)], ['units', un], ['status', 'In progress'], ['official_grade', null], ['cutoffs', null]]);
      await appendBody(P, f, COURSE_BODY);
      for (const p of w.parts) {
        const g = await createComponent(P, f.path, code, p.name, p.weight / 100);
        if (raw !== null && p.name === v.part) await P.createRecord(DB.tasks, `${code} ${p.name}`, [['title', p.name.replace(/(z)zes$|s$/i, '$1')], ['date', null], ['course', lk(f.path, code)], ['component', lk(g.path, `${code} · ${p.name}`)], ['submission', null], ['done', true], ['raw_score', raw], ['total_score', tot], ['allDay', true]]);
      }
      store.set('view-term', null); store.set('view-course', f.path);
    }
    } catch (e) {
      // Stopped halfway: take back what this press made, so the next one starts clean with whatever was changed
      for (const p of P.madeNow) await trash(P, [p]).catch(() => {}); throw e;
    } finally { P.madeNow = null; }
    this.close();
    offerPages(P, false, code ? 'Academics/Courses.md' : 'Home.md'); // opens the page at once when none are missing
  }
}
const COURSE_BODY = '\n## Grade components\n\n![[Grade Components.base#This course]]\n\n## Tasks\n\n![[Tasks.base#This course]]\n\n## Notes\n';

// ---------- shared creators (setup, forms and sample data use the same shapes) ----------
async function createTerm(P, year, idx, active, extra = {}) {
  const name = termNameFor(year, idx);
  if (active) await demoteActive(P, null);
  const f = await P.createRecord(DB.terms, name, [['term', name], ['year', Number(year)], ['school_year', schoolYearText(year)], ['period', CFG.termPeriods[idx] || ''], ['status', active ? 'Active' : 'Planned'], ['start', extra.start || null], ['end', extra.end || null], ['notes', null]].concat(extra.lines || []));
  await appendBody(P, f, '\n## Courses this term\n\n![[Courses.base#This term]]\n');
  return f;
}
async function createAccount(P, o) {
  return P.createRecord(DB.accounts, o.name, [['account', o.name], ['kind', o.kind || 'Liquid'], ['starting_balance', o.start || 0], ['actual_balance', o.actual === undefined ? null : o.actual]].concat(o.lines || []));
}
async function createCategory(P, o) {
  return P.createRecord(DB.categories, o.name, [['category', o.name], ['kind', o.kind || 'Expense'], ['monthly_limit', o.limit === undefined ? null : o.limit]].concat(o.lines || []));
}

class AccountModal extends Modal {
  constructor(plugin, rec) { super(plugin.app); this.plugin = plugin; this.rec = rec || null; const f = rec ? rec.fm : {}; this.v = { name: f.account || '', kind: f.kind || 'Liquid', start: blank(f.starting_balance) ? '' : String(f.starting_balance), currency: CFG.currency }; this.askCurrency = !rec && !CFG.currency && !plugin.records.accounts.length; }
  onOpen() { modalBase(this, this.rec ? 'Edit account' : 'Add account'); this.draw(); }
  draw() {
    const c = this.contentEl, v = this.v; c.empty(); if (this.hint) c.createDiv({ cls: 'hq-form-hint', text: this.hint });
    new Setting(c).setName('Name').addText((x) => { x.setPlaceholder('e.g. Wallet, Bank, Card').setValue(v.name).onChange((s) => (v.name = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Kind').setDesc('Money owed to you is kept apart from what you can spend.').addDropdown((d) => { d.addOption('Liquid', 'Money I have'); d.addOption('Receivable', 'Money owed to me'); d.setValue(v.kind).onChange((s) => (v.kind = s)); });
    new Setting(c).setName(amountLabel('Starting balance')).setDesc('The balance before the first transaction you record here.').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(v.start).onChange((s) => (v.start = s)); });
    // The first account is where money starts, so this is when the currency is worth asking for
    if (this.askCurrency) new Setting(c).setName('Currency').setDesc('Three letters, such as USD, EUR or PHP. Blank shows plain numbers.').addText((x) => x.setPlaceholder('Optional').setValue(v.currency).onChange((s) => (v.currency = s)));
    formFoot(this, c, this.rec ? 'Save' : 'Add account');
  }
  save(again) { return guardedSave(this, again); }
  async _save() {
    const P = this.plugin, v = this.v, name = v.name.trim();
    if (!name) { refuse(this, 'Name the account.', 'Name'); return; }
    const start = v.start.trim() === '' ? 0 : numOrNull(v.start); if (start === null) { this.msg.setText('The starting balance must be a number.'); return; }
    if (this.rec) { await saveForm(P, this.rec, { account: name, kind: v.kind, starting_balance: start }); toast(`Saved ${name}`); this.close(); return; }
    if (P.records.accounts.some((a) => String(a.fm.account || '').toLowerCase() === name.toLowerCase())) { this.msg.setText(`There is already an account called ${name}.`); return; }
    const cur = String(v.currency || '').trim().toUpperCase();
    if (this.askCurrency && !validCurrency(cur)) { this.msg.setText('Currency is a three-letter code such as PHP or USD. Leave it blank for plain numbers.'); return; }
    // Before setup, only this device keeps it: the shared settings are not written with a grading system nobody chose
    if (this.askCurrency && cur) { CFG.currency = cur; if (P.share.state === 'new' || setupSkipped(P)) { FMT_CACHE.clear(); await P.saveData(P.hqData); } else await P.saveSettings(); }
    await createAccount(P, { name, kind: v.kind, start }); toast(`Added ${name}`); this.close();
    if (this.then) await this.then();
  }
}
class CategoryModal extends Modal {
  constructor(plugin, rec) { super(plugin.app); this.plugin = plugin; this.rec = rec || null; const f = rec ? rec.fm : {}; this.v = { name: f.category || '', kind: f.kind || 'Expense', limit: blank(f.monthly_limit) ? '' : String(f.monthly_limit) }; }
  onOpen() { modalBase(this, this.rec ? 'Edit category' : 'Add category'); this.draw(); }
  draw() {
    const c = this.contentEl, v = this.v; c.empty();
    new Setting(c).setName('Name').addText((x) => { x.setPlaceholder('e.g. Food, Transport, Allowance').setValue(v.name).onChange((s) => (v.name = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Kind').setDesc('Balance adjustments correct an account to match its app; they are never income, spending or budget.').addDropdown((d) => { d.addOption('Expense', 'Spending'); d.addOption('Income', 'Income'); d.addOption('Adjustment', 'Balance adjustment'); d.setValue(v.kind).onChange((s) => { v.kind = s; this.draw(); }); });
    if (v.kind === 'Expense') new Setting(c).setName(amountLabel('Monthly limit')).setDesc('Optional.').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setPlaceholder('no limit').setValue(v.limit).onChange((s) => (v.limit = s)); });
    formFoot(this, c, this.rec ? 'Save' : 'Add category');
  }
  save(again) { return guardedSave(this, again); }
  async _save() {
    const P = this.plugin, v = this.v, name = v.name.trim();
    if (!name) { refuse(this, 'Name the category.', 'Name'); return; }
    const limit = v.kind === 'Expense' ? numOrNull(v.limit) : null;
    if (v.kind === 'Expense' && v.limit.trim() !== '' && !(limit >= 0)) { this.msg.setText('The limit must be an amount of zero or more.'); return; }
    if (this.rec) { await saveForm(P, this.rec, { category: name, kind: v.kind, monthly_limit: limit }); toast(`Saved ${name}`); this.close(); return; }
    if (P.records.categories.some((k) => String(k.fm.category || '').toLowerCase() === name.toLowerCase())) { this.msg.setText(`There is already a category called ${name}.`); return; }
    await createCategory(P, { name, kind: v.kind, limit }); toast(`Added ${name}`); this.close();
  }
}

// =====================================================================
// Sample data: made up, marked `sample: true`, removable in one step
// =====================================================================
const SAMPLE = [['sample', true]];
function sampleFiles(plugin) {
  const out = [];
  for (const f of plugin.app.vault.getMarkdownFiles()) {
    if (!Object.values(DB).some((d) => f.path.startsWith(d + '/'))) continue;
    const fm = (plugin.app.metadataCache.getFileCache(f) || {}).frontmatter;
    if (fm && fm.sample === true) out.push(f);
  }
  return out;
}
async function loadSample(P) { if (P.sampling) return; P.sampling = true; try { await makeSample(P); } finally { P.sampling = false; } }
async function makeSample(P) {
  if (sampleFiles(P).length) { new Notice('Sample data is already loaded.'); return; }
  if (P.share.state === 'new') await shareSave(P); // an empty vault: start from the settings shown in setup
  const today = HQCore.parseDate(todayStr()), day = (n) => HQCore.ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n));
  const y = today.getMonth() < 6 ? today.getFullYear() - 1 : today.getFullYear();
  const sampleTag = { lines: SAMPLE };
  // A term around today, so the dates on every page look alive
  const term = await createTerm(P, y, 0, !P.records.terms.some((t) => t.fm.status === 'Active'), { start: day(-60), end: day(45), lines: SAMPLE });
  const termLink = lk(term.path, termNameFor(y, 0));
  // A finished term before it, so overall progress has something to show
  const g = grading(), li = Math.min(1, CFG.termPeriods.length - 1), last = await createTerm(P, y - 1, li, false, { start: day(-250), end: day(-130), lines: SAMPLE });
  await setFm(P, last.path, { status: 'Completed' });
  const past = (i, pct) => (g.kind === 'percentage' ? String(pct) : g.scale[Math.min(i, g.scale.length - 2)].label);
  for (const [code, title, un, og] of [['SAMPLE 91', 'Discrete Mathematics', 3, past(2, 86)], ['SAMPLE 92', 'World History', 3, past(1, 91)], ['SAMPLE 93', 'Physics I', 4, past(3, 81)]])
    await P.createRecord(DB.courses, code, [['course_code', code], ['course_title', title], ['term', lk(last.path, termNameFor(y - 1, li))], ['units', un], ['status', 'Completed'], ['official_grade', og], ['cutoffs', null], ...SAMPLE]);
  // Sample minimums for letter scales: an even spread, written on each sample course only (never a default)
  const cut = g.kind === 'percentage' ? null : g.scale.slice(0, -1).map((r, i, a) => `${r.label} ${Math.round(95 - i * (40 / Math.max(1, a.length - 1)))}`).join(', ');
  const courses = [
    { code: 'SAMPLE 101', title: 'Introduction to Programming', units: 3, times: ['Tue 09:30-11:00, A102', 'Thu 09:30-11:00, A102'], limit: 6, absent: [-28, -7], comps: [['Exercises', 0.3, [[18, 20, -40], [17, 20, -26], [19, 20, -12], [null, 20, 3]]], ['Midterm exam', 0.3, [[71, 100, -20]]], ['Final project', 0.4, [[null, 100, 20]]]] },
    { code: 'SAMPLE 102', title: 'Calculus I', units: 4, times: ['Tue 13:00-14:30, B204', 'Thu 13:00-14:30, B204', 'Fri 10:00-11:00, B204'], comps: [['Problem sets', 0.25, [[9, 10, -35], [8, 10, -21], [null, 10, 1]]], ['Quizzes', 0.25, [[14, 20, -28], [16, 20, -7]]], ['Exams', 0.5, [[62, 100, -18], [null, 100, 30]]]] },
    { code: 'SAMPLE 103', title: 'Academic Writing', units: 3, times: ['Mon 10:00-11:30, C310', 'Wed 10:00-11:30, C310'], comps: [['Essays', 0.6, [[88, 100, -30], [null, 100, 6]]], ['Participation', 0.4, [[38, 40, -1]]]] },
  ];
  for (const c of courses) {
    const cf = await P.createRecord(DB.courses, c.code, [['course_code', c.code], ['course_title', c.title], ['term', termLink], ['units', c.units], ['status', 'In progress'], ['official_grade', null], ['cutoffs', cut], ['instructor', null], ['class_times', c.times], ['absences', (c.absent || []).map(day)], ['absence_limit', c.limit || null], ...SAMPLE]);
    await appendBody(P, cf, '\n## Grade components\n\n![[Grade Components.base#This course]]\n\n## Tasks\n\n![[Tasks.base#This course]]\n');
    for (const [name, w, items] of c.comps) {
      const label = `${c.code} · ${name}`;
      const gf = await P.createRecord(DB.components, label, [['component', label], ['course', lk(cf.path, c.code)], ['weight', w], ...SAMPLE]);
      let i = 0;
      for (const [raw, tot, off] of items) {
        i++; const title = items.length > 1 ? `${name.replace(/(z)zes$|s$/, '$1')} ${i}` : name;
        await P.createRecord(DB.tasks, `${day(off)} ${c.code} ${title}`, [['title', title], ['date', day(off)], ['course', lk(cf.path, c.code)], ['component', lk(gf.path, label)], ['submission', null], ['done', off < 0], ['raw_score', raw], ['total_score', tot], ['remarks', null], ['priority', null], ['allDay', true], ...SAMPLE]);
      }
    }
  }
  const acct = {};
  for (const [n, k, s] of [['Sample Wallet', 'Liquid', 120], ['Sample Bank', 'Liquid', 900], ['Sample Owed to me', 'Receivable', 0]]) acct[n] = await createAccount(P, { name: n, kind: k, start: s, ...sampleTag });
  const cat = {};
  for (const [n, k, l] of [['Sample Food', 'Expense', 300], ['Sample Transport', 'Expense', 80], ['Sample Books', 'Expense', 120], ['Sample Allowance', 'Income', null], ['Sample Balance adjustment', 'Adjustment', null]]) cat[n] = await createCategory(P, { name: n, kind: k, limit: l, ...sampleTag });
  const goal = await P.createRecord(DB.goals, 'Sample Laptop', [['goal', 'Sample Laptop'], ['target', 800], ['deadline', day(200)], ...SAMPLE]);
  const L = (f, label) => lk(f.path, label);
  const tx = [
    [-34, 'Allowance', 'Income', 400, 'Sample Allowance', 'Sample Bank'], [-30, 'Groceries', 'Expense', 42.5, 'Sample Food', 'Sample Wallet'], [-27, 'Bus pass', 'Expense', 30, 'Sample Transport', 'Sample Wallet'],
    [-25, 'Cash for the week', 'Transfer', 100, null, 'Sample Bank', 'Sample Wallet'], [-20, 'Lunch', 'Expense', 9.75, 'Sample Food', 'Sample Wallet'], [-18, 'Course reader', 'Expense', 35, 'Sample Books', 'Sample Bank'],
    [-15, 'Saving for a laptop', 'Savings Deposit', 150, null, 'Sample Bank', null, true], [-4, 'Allowance', 'Income', 400, 'Sample Allowance', 'Sample Bank'], [-3, 'Groceries', 'Expense', 51.2, 'Sample Food', 'Sample Wallet'],
    [-2, 'Paid for a friend\'s ticket', 'Transfer', 20, null, 'Sample Wallet', 'Sample Owed to me'], [-1, 'Coffee', 'Expense', 4.5, 'Sample Food', 'Sample Wallet'], [0, 'Train', 'Expense', 6, 'Sample Transport', 'Sample Wallet'],
  ];
  for (const [off, desc, type, amt, c, from, to, toGoal] of tx) {
    await P.createRecord(DB.transactions, `${day(off)} ${desc}`, [['description', desc], ['date', day(off)], ['type', type], ['amount', amt], ['category', c ? L(cat[c], c) : null], ['account', L(acct[from], from)], ['to_account', to ? L(acct[to], to) : null], ['savings_goal', toGoal ? L(goal, 'Sample Laptop') : null], ['notes', null], ...SAMPLE]);
  }
  for (const [n, a, fr, off, c] of [['Sample Phone plan', 15, 'Monthly', 5, 'Sample Transport'], ['Sample Music', 6, 'Monthly', 12, 'Sample Books']]) {
    await P.createRecord(DB.bills, n, [['title', n], ['bill', n], ['amount', a], ['frequency', fr], ['first_due', day(off)], ['active', true], ['pay_from', L(acct['Sample Bank'], 'Sample Bank')], ['budget_category', L(cat[c], c)], ['notes', null], ['allDay', true], ...SAMPLE]);
  }
  new Notice('Sample data loaded. Remove it any time in Settings, or with the "Remove sample data" command.');
  P.open('Home.md');
}
function clearSample(P, after) {
  const files = sampleFiles(P);
  if (!files.length) { new Notice('There is no sample data in this vault.'); return; }
  new ConfirmModal(P, {
    title: `Remove ${files.length} sample notes?`, danger: true, confirm: 'Remove sample data',
    body: ['Only notes marked "sample: true" move to the trash. Anything you added yourself stays, even if it links to a sample note.'],
    list: files.map((f) => f.path), note: 'Recoverable from the trash',
    run: async () => { const n = await trash(P, files.map((f) => f.path)); store.set('view-term', null); store.set('view-course', null); new Notice(`Removed ${n} sample notes`); if (after) after(); },
  }).open();
}

function registerSettings(plugin) {
  plugin.addSettingTab(new TrackerSettingTab(plugin.app, plugin));
  plugin.addCommand({ id: 'setup', name: 'Open setup', callback: () => new SetupModal(plugin).open() });
  plugin.addCommand({ id: 'load-sample-data', name: 'Load sample data', callback: () => loadSample(plugin) });
  plugin.addCommand({ id: 'remove-sample-data', name: 'Remove sample data', callback: () => clearSample(plugin) });
  plugin.addCommand({ id: 'add-account', name: 'Add account', callback: () => new AccountModal(plugin).open() });
  plugin.addCommand({ id: 'add-category', name: 'Add category', callback: () => new CategoryModal(plugin).open() });
}
