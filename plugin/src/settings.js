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
const isFail = (g) => HQCore.isFailing(g, CFG.grading);
const isPctGrading = () => CFG.grading.kind === 'percentage';
// "letter" only when the scale's grades are letters; numeric scales (1.00 to 5.00) and percentages say "grade"
const gradeWord = () => (isPctGrading() || CFG.grading.scale.every((r) => isFinite(Number(r.label))) ? 'grade' : 'letter');
const GradeWord = () => gradeWord().charAt(0).toUpperCase() + gradeWord().slice(1);
const fmtGrade = (g) => (g === '' || g === null || g === undefined ? '' : isPctGrading() && isFinite(Number(g)) ? `${g}%` : String(g));
const honorsOn = () => (CFG.grading.honors || []).some((h) => h && h.name);
// Sort key that puts the weakest course first, whichever way the scale runs
const weakFirst = (a, b) => { const x = a === null || a === undefined ? Infinity : a, y = b === null || b === undefined ? Infinity : b; return CFG.grading.higherIsBetter ? x - y : y - x; };
const fmtAvg = (v) => (v === null || v === undefined ? '–' : Number(v).toFixed(Number.isInteger(CFG.grading.decimals) ? CFG.grading.decimals : 2));

// ---------- terms ----------
const schoolYearText = (y) => (CFG.yearSpans ? `${y}–${Number(y) + 1}` : String(y));
function termNameFor(year, idx) {
  const y = Number(year), y2 = y + 1, p = CFG.termPeriods[idx] || '';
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
  hide() { if (this.saveT) { window.clearTimeout(this.saveT); this.saveT = 0; this.put(); } super.hide && super.hide(); }
  display() {
    const c = this.containerEl; c.empty();
    const P = this.plugin;
    // While the shared settings are in question, settle that first: a change here could overwrite the right ones
    if (shareHeld(P)) { shareBanner(c, P, () => this.display()); return; }
    c.createDiv({ cls: 'setting-item-description', text: `These settings are kept in the note "${SHARED_PATH}", so every device that syncs this vault uses the same ones.` });

    new Setting(c).setName('School').setDesc('Shown on Home. Optional.').addText((t) => t.setPlaceholder('School name').setValue(CFG.schoolName).onChange(async (v) => { CFG.schoolName = v.trim(); await this.save(); }));

    // ---- grading ----
    new Setting(c).setName('Grading').setHeading();
    new Setting(c).setName('Grading system').setDesc('Changing it replaces the grade scale below. Course cutoffs that use other grade names stop matching.')
      .addDropdown((d) => { for (const [k, l] of GRADING_CHOICES) d.addOption(k, l); d.setValue(CFG.gradingPreset).onChange(async (k) => {
        // Honors bands carry over only when the new scale runs the same way (thresholds mean the same thing)
        if (k !== 'custom') { const old = CFG.grading; CFG.grading = deepCopy(HQCore.GRADING_PRESETS[k]); if ((old.honors || []).length && old.higherIsBetter === CFG.grading.higherIsBetter && old.kind === CFG.grading.kind) CFG.grading.honors = old.honors; }
        else CFG.grading.name = 'Custom';
        CFG.gradingPreset = k; await this.save(true);
      }); });
    const g = CFG.grading;
    new Setting(c).setName('Name of the average').setDesc('What your school calls it: GPA, GWA, QPI, Average...').addText((t) => t.setValue(g.averageName || '').onChange(async (v) => { g.averageName = v.trim() || 'Average'; await this.save(); }));
    if (g.kind !== 'percentage') {
      new Setting(c).setName('Higher is better').setDesc('Off for scales where 1.00 is the best grade.').addToggle((t) => t.setValue(g.higherIsBetter !== false).onChange(async (v) => { g.higherIsBetter = v; CFG.gradingPreset = 'custom'; await this.save(); }));
      const box = c.createDiv({ cls: 'hq-set-scale' });
      box.createDiv({ cls: 'setting-item-description', text: 'Grades from best to worst. Points are what each grade is worth in the average. Default minimum is the lowest percentage for that grade when a course has no cutoffs of its own; leave it blank if it differs by course. The last row is the failing grade.' });
      const tbl = box.createEl('table', { cls: 'hq-set-table' });
      const hr = tbl.createEl('thead').createEl('tr'); for (const h of ['Grade', 'Points', 'Default minimum %', '']) hr.createEl('th', { text: h });
      const body = tbl.createEl('tbody');
      g.scale.forEach((row, i) => {
        const tr = body.createEl('tr');
        const inp = (val, type, on, ph) => { const x = tr.createEl('td').createEl('input', { type, attr: { placeholder: ph || '' } }); x.value = val === undefined || val === null ? '' : String(val); x.addEventListener('change', async () => { on(x.value); CFG.gradingPreset = 'custom'; await this.save(); }); return x; };
        inp(row.label, 'text', (v) => { row.label = v.trim(); });
        inp(row.points, 'number', (v) => { row.points = Number(v) || 0; });
        if (i < g.scale.length - 1) inp(row.min, 'number', (v) => { row.min = v.trim() === '' ? undefined : Number(v); }, 'blank');
        else tr.createEl('td', { cls: 'setting-item-description', text: 'below the rest' });
        const del = tr.createEl('td').createEl('button', { text: 'Remove', attr: { 'aria-label': `Remove ${row.label}` } });
        del.disabled = g.scale.length <= 2;
        del.addEventListener('click', async () => { g.scale.splice(i, 1); CFG.gradingPreset = 'custom'; await this.save(true); });
      });
      new Setting(box).addButton((b) => b.setButtonText('Add a grade').onClick(async () => { g.scale.splice(Math.max(0, g.scale.length - 1), 0, { label: '', points: 0 }); CFG.gradingPreset = 'custom'; await this.save(true); }));
    } else {
      new Setting(c).setName('Pass mark').setDesc('Lowest passing percentage, if your school has one. Used only to mark failing courses.').addText((t) => { t.inputEl.type = 'number'; t.setValue(g.passMark === null || g.passMark === undefined ? '' : String(g.passMark)).onChange(async (v) => { g.passMark = v.trim() === '' ? null : Number(v); await this.save(); }); });
    }
    new Setting(c).setName('Withdrawal grades').setDesc('Official grades that leave a course out of the average and the term\'s units, separated by commas.').addText((t) => t.setValue((g.dropped || []).join(', ')).onChange(async (v) => { g.dropped = v.split(',').map((x) => x.trim()).filter(Boolean); await this.save(); }));
    new Setting(c).setName('Decimal places').addDropdown((d) => { for (const n of [0, 1, 2, 3]) d.addOption(String(n), String(n)); d.setValue(String(Number.isInteger(g.decimals) ? g.decimals : 2)).onChange(async (v) => { g.decimals = Number(v); await this.save(); }); });

    // ---- honors (optional) ----
    new Setting(c).setName('Honors').setDesc(`Optional. Each band is reached when the term ${g.averageName || 'average'} is ${g.higherIsBetter === false ? 'at or below' : 'at or above'} its threshold.`).setHeading();
    (g.honors || []).forEach((h, i) => {
      new Setting(c).addText((t) => t.setPlaceholder('Name').setValue(h.name || '').onChange(async (v) => { h.name = v.trim(); await this.save(); }))
        .addText((t) => { t.inputEl.type = 'number'; t.inputEl.step = 'any'; t.setPlaceholder('Threshold').setValue(h.threshold === undefined || h.threshold === null ? '' : String(h.threshold)).onChange(async (v) => { h.threshold = v.trim() === '' ? null : Number(v); await this.save(); }); })
        .addExtraButton((b) => b.setIcon('x').setTooltip('Remove').onClick(async () => { g.honors.splice(i, 1); await this.save(true); }));
    });
    new Setting(c).addButton((b) => b.setButtonText('Add an honors band').onClick(async () => { g.honors = g.honors || []; g.honors.push({ name: '', threshold: null }); await this.save(true); }));

    // ---- terms ----
    new Setting(c).setName('Terms').setHeading();
    new Setting(c).setName('Term structure').addDropdown((d) => { for (const [k, v] of Object.entries(TERM_PRESETS)) d.addOption(k, v.label); d.setValue(CFG.termPreset).onChange(async (k) => { CFG.termPreset = k; if (TERM_PRESETS[k].periods) CFG.termPeriods = TERM_PRESETS[k].periods.slice(); await this.save(true); }); });
    new Setting(c).setName('Periods in a school year').setDesc('In order, separated by commas.').addText((t) => t.setValue(CFG.termPeriods.join(', ')).onChange(async (v) => { const l = v.split(',').map((x) => x.trim()).filter(Boolean); if (l.length) { CFG.termPeriods = l; CFG.termPreset = 'custom'; await this.save(); } }));
    new Setting(c).setName('School year spans two calendar years').setDesc('On: 2027–2028. Off: 2027.').addToggle((t) => t.setValue(CFG.yearSpans).onChange(async (v) => { CFG.yearSpans = v; await this.save(true); }));
    const nameSet = new Setting(c).setName('Term names').addText((t) => t.setValue(CFG.termName).onChange(async (v) => { CFG.termName = v || '{period} {year}'; nameSet.setDesc(nameDesc()); await this.save(); }));
    const nameDesc = () => `Use {period}, {n} (its number), {year}, {start}, {end}, {yy}, {yy2}. Example: ${termNameFor(new Date().getFullYear(), 0)}`;
    nameSet.setDesc(nameDesc());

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
// First run: grading, terms, money, then the first records
// =====================================================================
class SetupModal extends Modal {
  constructor(plugin) {
    super(plugin.app); this.plugin = plugin; this.step = 0;
    const y = new Date().getFullYear(), m = new Date().getMonth();
    const t = ((activeTermRec(plugin) || {}).rec || { fm: {} }).fm;
    this.v = { start: String(t.start || ''), end: String(t.end || ''), school: CFG.schoolName, preset: CFG.onboarded || CFG.noteSeen ? CFG.gradingPreset : '', termPreset: CFG.termPreset, periods: CFG.termPeriods.join(', '), year: String(m < 6 ? y - 1 : y), period: '0', currency: CFG.currency, account: '', balance: '', category: '', limit: '', course: '', title: '', units: '' };
  }
  onOpen() { this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-setup'); this.draw(); }
  onClose() { this.contentEl.empty(); }
  draw() {
    const c = this.contentEl, v = this.v, P = this.plugin; c.empty();
    const steps = ['Grading', 'Terms', 'Money', 'First course'];
    this.titleEl.setText(`Set up (${this.step + 1} of ${steps.length}): ${steps[this.step]}`);
    const text = (name, key, o = {}) => new Setting(c).setName(name).setDesc(o.desc || '').addText((x) => { if (o.type) x.inputEl.type = o.type; x.setPlaceholder(o.ph || '').setValue(v[key]).onChange((s) => (v[key] = s)); });
    if (this.step === 0) {
      text('School', 'school', { ph: 'Optional' });
      new Setting(c).setName('Grading system').setDesc('You can adjust the scale, add cutoffs and honors later in Settings.').addDropdown((d) => { if (!v.preset) d.addOption('', 'Choose one'); for (const [k, l] of GRADING_CHOICES.filter(([k]) => k !== 'custom' || v.preset === 'custom')) d.addOption(k, l); d.setValue(v.preset).onChange((s) => (v.preset = s)); });
      c.createDiv({ cls: 'hq-form-hint', text: 'Grade cutoffs are not filled in for you, because they differ by school and course. Add them per course from its syllabus, or as defaults in Settings.' });
      const s = c.createDiv({ cls: 'hq-setup-alt' });
      s.appendText('Just looking around? ');
      const b = s.createEl('button', { cls: 'hq-link-btn', text: 'Load sample data instead' });
      b.addEventListener('click', async () => { v.preset = v.preset || CFG.gradingPreset; if (!(await this.applyBasics())) return; CFG.onboarded = true; await P.saveSettings(); this.close(); await loadSample(P); offerPages(P, false, 'Home.md'); });
    } else if (this.step === 1) {
      new Setting(c).setName('Term structure').addDropdown((d) => { for (const [k, x] of Object.entries(TERM_PRESETS)) d.addOption(k, x.label); d.setValue(v.termPreset).onChange((s) => { v.termPreset = s; if (TERM_PRESETS[s].periods) v.periods = TERM_PRESETS[s].periods.join(', '); this.draw(); }); });
      if (v.termPreset === 'custom') text('Periods', 'periods', { desc: 'In order, separated by commas' });
      const periods = v.periods.split(',').map((x) => x.trim()).filter(Boolean);
      c.createDiv({ cls: 'hq-form-hint', text: 'Your current term:' });
      text('School year starts in', 'year', { type: 'number', desc: 'The calendar year the school year begins' });
      new Setting(c).setName('Period').addDropdown((d) => { periods.forEach((p, i) => d.addOption(String(i), p)); d.setValue(v.period).onChange((s) => (v.period = s)); });
      text('Classes start', 'start', { type: 'date', desc: 'Optional. With both dates, Home shows your whole term.' });
      text('Classes end', 'end', { type: 'date' });
    } else if (this.step === 2) {
      text('Currency', 'currency', { ph: 'e.g. USD, EUR, PHP', desc: 'Three-letter code. Leave blank for plain numbers.' });
      text('First account', 'account', { ph: 'e.g. Wallet or Bank', desc: 'Optional. More accounts can be added on the Accounts page.' });
      text('Its balance today', 'balance', { type: 'number', ph: '0' });
      text('First spending category', 'category', { ph: 'e.g. Food', desc: 'Optional.' });
      text('Monthly limit for it', 'limit', { type: 'number', ph: 'no limit' });
    } else {
      text('Course code', 'course', { ph: 'e.g. CS 101', desc: 'Optional. Add the rest on the Courses page, with grade components from each syllabus.' });
      text('Course title', 'title', { ph: 'e.g. Introduction to Programming' });
      text('Units or credits', 'units', { type: 'number', ph: 'e.g. 3' });
    }
    const foot = c.createDiv({ cls: 'hq-form-foot' }); formMsg(this, foot);
    if (this.step > 0) foot.createEl('button', { text: 'Back' }).addEventListener('click', () => { this.step--; this.draw(); });
    else foot.createEl('button', { text: 'Later' }).addEventListener('click', async () => { CFG.setupLater = true; await P.saveData(P.hqData); this.close(); new Notice('You can run setup any time from Settings, Student Tracker.'); });
    const next = foot.createEl('button', { cls: 'mod-cta', text: this.step === steps.length - 1 ? 'Finish' : 'Next' });
    next.addEventListener('click', async () => { next.disabled = true; try { await this.next(); } catch (e) { console.error(e); this.msg.setText('Could not save: ' + e.message); } finally { next.disabled = false; } });
  }
  async applyBasics() {
    const v = this.v;
    // Never assumed: the wrong system would give wrong averages
    if (!v.preset) { this.msg.setText('Choose the grading system your school uses.'); return false; }
    // Grades already stored here must match the chosen scale; the first press explains, a second press goes ahead
    const pick = v.preset === CFG.gradingPreset ? CFG.grading : HQCore.GRADING_PRESETS[v.preset];
    const fit = pick ? HQCore.gradesFit(this.plugin.collect(), pick) : { clash: [] };
    if (fit.clash.length && this.sure !== v.preset) {
      this.sure = v.preset;
      this.msg.setText(`The grades stored in this vault do not match this system (${fit.clash.slice(0, 3).join(', ')}). Pick the one your other device uses, or press again to use this one and recalculate every grade.`);
      return false;
    }
    CFG.schoolName = v.school.trim();
    if (HQCore.GRADING_PRESETS[v.preset] && v.preset !== CFG.gradingPreset) { CFG.gradingPreset = v.preset; CFG.grading = deepCopy(HQCore.GRADING_PRESETS[v.preset]); }
    await this.plugin.saveSettings(fit.clash.length > 0 || 'chosen'); // replacing grades only after the second press
    return true;
  }
  // Create a first record, or correct the one this setup made when someone comes back a step
  async put(key, dir, list, name, patch, create) {
    if (!name) return;
    const P = this.plugin, made = (this.made = this.made || {}), f = made[key] && fileOf(P, made[key]);
    if (!f) { if (!list.some((r) => String(r.fm[key] || '').toLowerCase() === name.toLowerCase())) made[key] = (await create()).path; return; }
    await setFm(P, f.path, Object.assign({ [key]: name }, patch));
    const want = normalizePath(`${dir}/${fileSafe(name)}.md`);
    if (want !== f.path && !P.app.vault.getAbstractFileByPath(want)) { await P.app.fileManager.renameFile(f, want); made[key] = want; }
  }
  async next() {
    const v = this.v, P = this.plugin;
    if (this.step === 0) { if (!(await this.applyBasics())) return; this.step++; this.draw(); return; }
    if (this.step === 1) {
      const periods = v.periods.split(',').map((x) => x.trim()).filter(Boolean);
      const y = Number(v.year);
      if (!periods.length) { this.msg.setText('List at least one period.'); return; }
      if (!(y > 1900 && y < 2200)) { this.msg.setText('Enter the year as four digits.'); return; }
      if (v.start && v.end && v.end <= v.start) { this.msg.setText('Classes must end after they start.'); return; }
      CFG.termPreset = v.termPreset; CFG.termPeriods = periods; await P.saveSettings();
      const idx = Math.min(Number(v.period) || 0, periods.length - 1), dates = { start: v.start || null, end: v.end || null };
      const made = this.madeTerm && fileOf(P, this.madeTerm);
      if (made) { // came back a step: correct the term this setup made
        const name = termNameFor(y, idx), want = normalizePath(`${DB.terms}/${fileSafe(name)}.md`);
        await setFm(P, made.path, Object.assign({ term: name, year: y, school_year: schoolYearText(y), period: periods[idx] || '' }, dates));
        if (want !== made.path && !P.app.vault.getAbstractFileByPath(want)) { await P.app.fileManager.renameFile(made, want); this.madeTerm = want; }
      } else if (!P.records.terms.length) this.madeTerm = (await createTerm(P, y, idx, true, dates)).path;
      else if (activeTermRec(P) && (v.start || v.end)) await setFm(P, activeTermRec(P).path, Object.assign({}, v.start ? { start: v.start } : {}, v.end ? { end: v.end } : {}));
      this.step++; this.draw(); return;
    }
    if (this.step === 2) {
      if (!validCurrency(v.currency.trim().toUpperCase())) { this.msg.setText('Currency is a three-letter code such as PHP or USD. Leave it blank for plain numbers.'); return; }
      CFG.currency = v.currency.trim().toUpperCase(); FMT_CACHE.clear(); await P.saveSettings();
      await this.put('account', DB.accounts, P.records.accounts, v.account.trim(), { starting_balance: numOrNull(v.balance) || 0 }, () => createAccount(P, { name: v.account.trim(), kind: 'Liquid', start: numOrNull(v.balance) || 0 }));
      await this.put('category', DB.categories, P.records.categories, v.category.trim(), { monthly_limit: numOrNull(v.limit) }, () => createCategory(P, { name: v.category.trim(), kind: 'Expense', limit: numOrNull(v.limit) }));
      this.step++; this.draw(); return;
    }
    if (v.course.trim()) {
      await P.recompute();
      const term = activeTermRec(P);
      if (!term) { this.msg.setText('Create a term first (Back).'); return; }
      const f = await P.createRecord(DB.courses, v.course.trim(), [['course_code', v.course.trim()], ['course_title', v.title.trim() || null], ['term', lk(term.path, term.code)], ['units', numOrNull(v.units)], ['status', 'In progress'], ['official_grade', null], ['cutoffs', null]]);
      await appendBody(P, f, '\n## Grade components\n\n![[Grade Components.base#This course]]\n\n## Tasks\n\n![[Tasks.base#This course]]\n\n## Notes\n');
      store.set('view-course', f.path);
    }
    CFG.onboarded = true; await P.saveSettings();
    this.close();
    new Notice('All set. Add grade components on the Courses page.');
    const go = v.course.trim() ? 'Academics/Courses.md' : 'Home.md';
    offerPages(P, false, go); // opens the page at once when none are missing
  }
}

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
  constructor(plugin, rec) { super(plugin.app); this.plugin = plugin; this.rec = rec || null; const f = rec ? rec.fm : {}; this.v = { name: f.account || '', kind: f.kind || 'Liquid', start: blank(f.starting_balance) ? '' : String(f.starting_balance) }; }
  onOpen() { modalBase(this, this.rec ? 'Edit account' : 'Add account'); this.draw(); }
  draw() {
    const c = this.contentEl, v = this.v; c.empty();
    new Setting(c).setName('Name').addText((x) => { x.setPlaceholder('e.g. Wallet, Bank, Card').setValue(v.name).onChange((s) => (v.name = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Kind').setDesc('Money owed to you is kept apart from what you can spend.').addDropdown((d) => { d.addOption('Liquid', 'Money I have'); d.addOption('Receivable', 'Money owed to me'); d.setValue(v.kind).onChange((s) => (v.kind = s)); });
    new Setting(c).setName(amountLabel('Starting balance')).setDesc('The balance before the first transaction you record here.').addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(v.start).onChange((s) => (v.start = s)); });
    formFoot(this, c, this.rec ? 'Save' : 'Add account');
  }
  save(again) { return guardedSave(this, again); }
  async _save() {
    const P = this.plugin, v = this.v, name = v.name.trim();
    if (!name) { this.msg.setText('Name the account.'); return; }
    const start = v.start.trim() === '' ? 0 : numOrNull(v.start); if (start === null) { this.msg.setText('The starting balance must be a number.'); return; }
    if (this.rec) { await setFm(P, this.rec.path, { account: name, kind: v.kind, starting_balance: start }); toast(`Saved ${name}`); this.close(); return; }
    if (P.records.accounts.some((a) => String(a.fm.account || '').toLowerCase() === name.toLowerCase())) { this.msg.setText(`There is already an account called ${name}.`); return; }
    await createAccount(P, { name, kind: v.kind, start }); toast(`Added ${name}`); this.close();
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
    if (!name) { this.msg.setText('Name the category.'); return; }
    const limit = v.kind === 'Expense' ? numOrNull(v.limit) : null;
    if (v.kind === 'Expense' && v.limit.trim() !== '' && !(limit >= 0)) { this.msg.setText('The limit must be an amount of zero or more.'); return; }
    if (this.rec) { await setFm(P, this.rec.path, { category: name, kind: v.kind, monthly_limit: limit }); toast(`Saved ${name}`); this.close(); return; }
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
async function loadSample(P) {
  if (sampleFiles(P).length) { new Notice('Sample data is already loaded.'); return; }
  if (P.share.state === 'new') await shareSave(P); // an empty vault: start from the settings shown in setup
  const today = HQCore.parseDate(todayStr()), day = (n) => HQCore.ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n));
  const y = today.getMonth() < 6 ? today.getFullYear() - 1 : today.getFullYear();
  const sampleTag = { lines: SAMPLE };
  // A term around today, so the dates on every page look alive
  const term = await createTerm(P, y, 0, !P.records.terms.some((t) => t.fm.status === 'Active'), { start: day(-60), end: day(45), lines: SAMPLE });
  const termLink = lk(term.path, termNameFor(y, 0));
  // Sample cutoffs for letter scales: an even spread, written on each sample course only (never a default)
  const g = grading();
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
