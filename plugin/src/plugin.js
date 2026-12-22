/*
 * Student Tracker: Obsidian adapter, page sections and quick-add forms.
 * The calculations live in core.js (HQCore), bundled above this file by build.sh;
 * settings, formatting and first-run setup live in settings.js.
 */
'use strict';
const { Plugin, Modal, Menu, Notice, Setting, MarkdownRenderChild, MarkdownView, TFile, normalizePath, debounce, setIcon, parseYaml } = require('obsidian');

const DB = {
  tasks: 'Academics/Data/Tasks', courses: 'Academics/Data/Courses', components: 'Academics/Data/Grade Components',
  terms: 'Academics/Data/Terms', transactions: 'Finance/Data/Transactions', accounts: 'Finance/Data/Accounts',
  categories: 'Finance/Data/Categories', goals: 'Finance/Data/Savings Goals', bills: 'Finance/Data/Bills',
};
const DASHBOARD = 'Finance/Data/Dashboard.md';
// A note counts as a record only if it has at least one of these properties
const RECORD_KEYS = {
  tasks: ['title', 'course', 'component', 'raw_score', 'total_score', 'done'], courses: ['course_code', 'course_title', 'units', 'term'],
  components: ['component', 'weight', 'course'], terms: ['term', 'period', 'start', 'end', 'status'], transactions: ['type', 'amount', 'category', 'account'],
  accounts: ['account', 'kind', 'starting_balance'], categories: ['category', 'kind', 'monthly_limit'], goals: ['goal', 'target', 'deadline'],
  bills: ['bill', 'amount', 'frequency', 'first_due'],
};
const RELATIONS = {
  tasks: ['course', 'component'], courses: ['term'], components: ['course'],
  transactions: ['category', 'account', 'to_account', 'savings_goal'], bills: ['pay_from', 'budget_category'],
};
const TXN_TYPES = ['Expense', 'Income', 'Transfer', 'Refund', 'Savings Deposit', 'Savings Withdrawal'];

function linkTarget(v) {
  if (typeof v !== 'string') return null;
  const m = /^\[\[([^\]|#]+)/.exec(v.trim());
  return m ? m[1] : v.trim() || null;
}
const todayStr = () => HQCore.ymd(new Date());
const fileSafe = (s) => s.replace(/[\\/]/g, '-').replace(/[:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim() || 'Untitled';

module.exports = class StudentTrackerPlugin extends Plugin {
  async onload() {
    this.result = null;
    this.views = new Set();
    this.writing = false;
    this.lastDay = todayStr();
    this.queue = debounce(() => this.recompute(), 600, true);
    this.savedRaw = await this.loadData();
    this.hqData = normalizeSettings(this.savedRaw);
    CFG = this.hqData;
    this.share = { state: 'starting', problems: [], pending: null, text: null };
    this.conflicts = [];
    this.MenuClass = Menu; // for the test scripts, which check menu contents without showing them
    await whatIfInit(this);

    this.registerMarkdownCodeBlockProcessor('tracker', (src, el, ctx) => {
      const [kind, ...rest] = src.trim().split('\n');
      const opts = {};
      for (const line of rest) { const m = /^\s*([\w-]+)\s*:\s*(.*)$/.exec(line); if (m) opts[m[1]] = m[2].trim(); }
      const child = new HQBlock(el, this, kind.trim(), ctx, opts);
      ctx.addChild(child);
    });

    this.addCommand({ id: 'add-transaction', name: 'Add transaction', callback: () => new TransactionModal(this).open() });
    this.addCommand({ id: 'add-task', name: 'Add academic task', callback: () => new TaskModal(this).open() });
    this.addCommand({ id: 'recompute', name: 'Recalculate all formulas now', callback: async () => { await this.recompute(); new Notice('Recalculated'); } });
    this.addCommand({ id: 'open-home', name: 'Open Home', callback: () => this.open('Home.md') });
    this.addCommand({ id: 'create-pages', name: 'Create missing tracker pages', callback: () => offerPages(this, true) });
    this.addCommand({ id: 'open-academics', name: 'Open Academics', callback: () => this.open('Academics/Academics.md') });
    this.addCommand({ id: 'open-finance', name: 'Open Finance Overview', callback: () => this.open('Finance/Finance Overview.md') });
    this.addRibbonIcon('wallet', 'Add transaction', () => new TransactionModal(this).open());
    this.addRibbonIcon('graduation-cap', 'Add academic task', () => new TaskModal(this).open());
    registerManage(this);
    registerSettings(this);

    // Hub pages (cssclasses: hq-page) open in Reading view so they behave like app screens.
    const toReading = (file) => {
      if (!file || file.extension !== 'md') return;
      const fm = (this.app.metadataCache.getFileCache(file) || {}).frontmatter || {};
      const cls = [].concat(fm.cssclasses || fm.cssclass || []);
      if (!cls.includes('hq-page') || cls.includes('hq-editable')) return;
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (!view || view.file !== file || view.getMode() === 'preview') return;
      const st = view.leaf.getViewState();
      view.leaf.setViewState(Object.assign({}, st, { state: Object.assign({}, st.state, { mode: 'preview' }) }));
    };
    this.registerEvent(this.app.workspace.on('file-open', (f) => window.setTimeout(() => toReading(f), 0)));

    this.app.workspace.onLayoutReady(async () => {
      // Display-only polish for Bases tables and Full Calendar events (reads the DOM and records, never writes)
      let timer = 0;
      const tick = () => { timer = 0; try { polishBases(document.body); markCalendarDone(this, document.body);  } catch (e) { console.warn('Student Tracker: display polish', e); } };
      this.tickDecor = () => { if (!timer) timer = window.setTimeout(tick, 120); };
      const obs = new MutationObserver(() => this.tickDecor());
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
      this.registerDomEvent(document, 'scroll', () => this.tickDecor(), { capture: true, passive: true });
      this.registerDomEvent(document, 'change', () => this.tickDecor(), { capture: true });
      this.register(() => { obs.disconnect(); if (timer) window.clearTimeout(timer); });
      this.addCommand({ id: 'calendar-done-check', name: 'Check calendar completion marks', callback: () => { const r = markCalendarDone(this, document.body); new Notice(`Calendar: ${r.events} events on screen, ${r.mapped} linked to notes`); } });
      toReading(this.app.workspace.getActiveFile());
      calendarMenus(this);
      this.records = this.collect();
      await shareStart(this);
      await this.recompute();
      // First run with no records: offer setup once. "Later" is remembered; Home still offers it.
      if (this.share.state === 'new' && !CFG.setupLater) new SetupModal(this).open();
      const relevant = (f) => f && f.path && (Object.values(DB).some((d) => f.path.startsWith(d + '/')) || f.path === DASHBOARD || f.path === pagePath(this, 'Inbox.md'));
      const shared = (f) => { if (f && f.path === SHARED_PATH) shareChanged(this); };
      for (const ev of ['create', 'modify', 'delete']) this.registerEvent(this.app.vault.on(ev, shared));
      this.registerEvent(this.app.vault.on('rename', (f, old) => { if (old === SHARED_PATH || (f && f.path === SHARED_PATH)) shareChanged(this); }));
      this.registerEvent(this.app.metadataCache.on('changed', (f) => { if (!relevant(f)) return; if (this.writing) this.missed = true; else this.queue(); }));
      this.registerEvent(this.app.vault.on('delete', (f) => { if (relevant(f)) this.queue(); }));
      this.registerEvent(this.app.vault.on('rename', (f, old) => { if (relevant(f) || Object.values(DB).some((d) => old.startsWith(d + '/'))) this.queue(); }));
      // Date-dependent values (Days Left, Next Due, This Month...) roll over at midnight.
      this.registerInterval(window.setInterval(() => { if (todayStr() !== this.lastDay) { this.lastDay = todayStr(); this.recompute(); } }, 60 * 1000));
    });
  }

  // Personal to-dos (Tasks-plugin lines in Inbox.md), read only, for the calendar and agenda
  async readInbox() {
    try {
      const f = this.app.vault.getAbstractFileByPath(pagePath(this, 'Inbox.md')); if (!(f instanceof TFile)) return [];
      const out = [];
      for (const line of (await this.app.vault.cachedRead(f)).split('\n')) {
        const m = /^\s*[-*] \[(.)\] (.*)$/.exec(line); if (!m) continue;
        // A due date as "due 2030-03-10", or the Tasks plugin's calendar-emoji format
        const d = /(?:📅\uFE0F?|\bdue:?)\s*(\d{4}-\d{2}-\d{2})/iu.exec(m[2]);
        const text = m[2].replace(/\bdue:?\s*\d{4}-\d{2}-\d{2}/gi, '').replace(/[📅⏳🛫✅➕❌]\uFE0F?\s*\d{4}-\d{2}-\d{2}/gu, '').replace(/🔁\uFE0F?[^📅⏳🛫✅➕❌⏫🔼🔽🔺⏬]*/gu, '').replace(/[⏫🔼🔽🔺⏬]\uFE0F?/gu, '').trim();
        out.push({ done: m[1] !== ' ', date: d ? d[1] : null, text });
      }
      return out;
    } catch (e) { return []; }
  }

  open(path) {
    const f = this.app.vault.getAbstractFileByPath(pagePath(this, path));
    if (f instanceof TFile) this.app.workspace.getLeaf(false).openFile(f); else if (path in PAGES) offerPages(this, true, path);
  }

  // ---------- read the vault into the core's input format ----------
  collect() {
    const R = { tasks: [], courses: [], components: [], terms: [], transactions: [], accounts: [], categories: [], goals: [], bills: [], dashboard: [] };
    const mc = this.app.metadataCache;
    this.conflicts = [];
    for (const f of this.app.vault.getMarkdownFiles()) {
      let key = null;
      for (const [k, dir] of Object.entries(DB)) if (f.path.startsWith(dir + '/')) key = k;
      if (f.path === DASHBOARD) key = 'dashboard';
      if (!key) continue;
      if (HQCore.isConflictCopy(f.path)) { this.conflicts.push(f.path); continue; }
      const fm = Object.assign({}, (mc.getFileCache(f) || {}).frontmatter || {});
      // A note of the user's own that happens to sit in this folder is left alone
      if (key !== 'dashboard' && !RECORD_KEYS[key].some((k) => k in fm)) continue;
      for (const rel of RELATIONS[key] || []) {
        const vals = Array.isArray(fm[rel]) ? fm[rel] : fm[rel] ? [fm[rel]] : [];
        fm[rel] = vals.map((v) => { const t = linkTarget(v); const dest = t && mc.getFirstLinkpathDest(t, f.path); return dest ? dest.path : null; }).filter(Boolean);
      }
      R[key].push({ path: f.path, fm, file: f });
    }
    return R;
  }

  async recompute() {
    if (this.running) { this.again = true; return; }
    this.running = true;
    try {
      const R = this.collect();
      this.records = R;
      // Records arrived (typed or synced) before any settings did: work out where this device stands first
      if (this.share.state === 'new' && hasRecords(R)) await shareStart(this);
      this.personal = await this.readInbox();
      const res = HQCore.computeAll(R, new Date(), { grading: CFG.grading, fmtMoney });
      this.result = res;
      if (this.share.state === 'clash') await shareRecheck(this);
      // Until the shared settings are certain, figures are only shown: nothing is written into notes
      if (!shareReady(this)) return;
      const files = new Map(Object.entries(R).flatMap(([db, list]) => list.map((r) => [r.path, { rec: r, db }])));
      this.writing = true;
      let n = 0;
      for (const [p, vals] of res.fields) {
        const hit = files.get(p); if (!hit) continue;
        const { rec } = hit;
        // Date-relative fields (Days Left, bill due status) are worked out when a page or table is
        // shown, never stored, so notes only change when their own inputs do.
        const volatile = HQCore.VOLATILE[hit.db] || [];
        const cur = (this.app.metadataCache.getFileCache(rec.file) || {}).frontmatter || {};
        const changed = Object.entries(vals).filter(([k, v]) => !volatile.includes(k) && JSON.stringify(normal(cur[k])) !== JSON.stringify(normal(v)));
        const stale = volatile.filter((k) => k in cur); // left over from older versions: removed once
        if (!changed.length && !stale.length) continue;
        n++;
        await this.app.fileManager.processFrontMatter(rec.file, (fm) => { for (const [k, v] of changed) fm[k] = v; for (const k of stale) delete fm[k]; });
      }
    } catch (e) {
      console.error('Student Tracker: calculation error', e);
      new Notice('Student Tracker: calculation error, see the developer console');
    } finally {
      window.setTimeout(() => { this.writing = false; if (this.missed) { this.missed = false; this.queue(); } }, 400);
      this.running = false;
      for (const v of this.views) v.render();
      if (this.tickDecor) this.tickDecor();
      if (this.again) { this.again = false; this.queue(); }
    }
  }

  // ---------- record creation ----------
  // Saves on this device and in the shared settings note, then recalculates
  async saveSettings() { FMT_CACHE.clear(); await shareSave(this); await this.recompute(); }
  async createRecord(dir, base, lines) {
    // The folder may not exist yet in a new vault
    let folder = '';
    for (const part of dir.split('/')) { folder = folder ? `${folder}/${part}` : part; if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder); }
    let p = normalizePath(`${dir}/${fileSafe(base)}.md`), i = 2;
    while (this.app.vault.getAbstractFileByPath(p)) p = normalizePath(`${dir}/${fileSafe(base)} (${i++}).md`);
    const yaml = ['---', ...lines.map(([k, v]) => (v === null || v === undefined || v === '' ? `${k}:` : `${k}: ${yamlValue(v)}`)), '---', ''].join('\n');
    const f = await this.app.vault.create(p, yaml);
    return f;
  }
  linkTo(rec, label) { return `[[${rec.path.replace(/\.md$/, '')}|${label}]]`; }
};

function normal(v) { if (v === undefined || v === '') return null; return v; }
function yamlValue(v) {
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return JSON.stringify(v);
}

// =====================================================================
// Dashboard blocks:  ```hq\n<kind>\n```
// =====================================================================
class HQBlock extends MarkdownRenderChild {
  constructor(el, plugin, kind, ctx, opts) { super(el); this.plugin = plugin; this.kind = kind; this.ctx = ctx; this.opts = opts || {}; }
  onload() { this.plugin.views.add(this); this.render(); }
  onunload() { this.plugin.views.delete(this); }
  render() {
    const el = this.containerEl;
    // Keep keyboard focus (and any unsaved text) on inline editors across recalculations
    const ae = document.activeElement; let keep = null;
    if (ae && el.contains(ae) && ae.dataset && ae.dataset.hqKey) { keep = { key: ae.dataset.hqKey, value: ae.value, dirty: ae.dataset.hqDirty === '1' || (ae.dataset.hqOrig !== undefined && ae.value !== ae.dataset.hqOrig) }; try { keep.s = ae.selectionStart; keep.e = ae.selectionEnd; } catch (e) { /* number inputs */ } }
    this.draw(el);
    try { dimZeros(el); } catch (e) { /* display only */ }
    if (keep) {
      const n = Array.from(el.querySelectorAll('[data-hq-key]')).find((x) => x.dataset.hqKey === keep.key);
      if (n) { if (keep.dirty) { n.value = keep.value; n.dataset.hqDirty = '1'; } n.focus(); try { if (keep.s !== null && keep.s !== undefined) n.setSelectionRange(keep.s, keep.e); } catch (e) { /* number inputs */ } }
    }
  }
  draw(el) {
    el.empty(); el.addClass('hq-block');
    const res = this.plugin.result;
    if (!res) { el.createDiv({ cls: 'hq-muted', text: 'Working out the figures…' }); return; }
    if (this.kind === 'header') { try { shareBanner(el, this.plugin); } catch (e) { console.error(e); } }
    else if (shareBlind(this.plugin)) return; // no known grading scale: show the banner, not a guess
    const fn = RENDER[this.kind];
    if (!fn) { el.createDiv({ cls: 'hq-failed', text: `There is no "${this.kind}" section. Check the name after tracker in this code block.` }); return; }
    try { fn(el, this.plugin, res, this.opts, this.ctx); } catch (e) {
      // A plain sentence and a way out; the technical message stays in the tooltip and the console
      console.error(e); el.empty();
      const box = el.createDiv({ cls: 'hq-failed', attr: { title: String(e && e.message || e) } });
      box.createSpan({ text: 'This section could not be drawn. Your notes are unchanged. ' });
      const b = box.createEl('button', { cls: 'hq-textbtn', text: 'Recalculate' });
      b.addEventListener('click', async () => { b.disabled = true; await this.plugin.recompute(); });
    }
  }
}


// ---------- application shell ----------
const NAV = [
  ['Home', 'home', 'Home.md'],
  ['Academics', 'graduation-cap', 'Academics/Academics.md'],
  ['Finance', 'wallet', 'Finance/Finance Overview.md'],
  ['Calendar', 'calendar-days', 'Academics/Calendar.md'],
  ['Tasks', 'list-checks', 'Academics/Tasks.md'],
  ['Reports', 'bar-chart-3', 'Finance/Reports.md'],
];
const NAV_AUX = [['Review', 'clipboard-list', 'Review.md'], ['Inbox', 'inbox', 'Inbox.md'], ['Guide', 'book-open', 'Guide.md']];
const SUBNAV = {
  Academics: [['Overview', 'Academics/Academics.md'], ['Courses', 'Academics/Courses.md']],
  Finance: [['Overview', 'Finance/Finance Overview.md'], ['Transactions', 'Finance/Transactions.md'], ['Accounts', 'Finance/Accounts.md'], ['Budget', 'Finance/Budget.md'], ['Goals', 'Finance/Savings Goals.md'], ['Bills', 'Finance/Bills & Recurring.md']],
};
function sectionOf(path) {
  if (path === 'Home.md') return 'Home';
  if (path === 'Academics/Calendar.md') return 'Calendar';
  if (path === 'Academics/Tasks.md') return 'Tasks';
  if (path === 'Finance/Reports.md') return 'Reports';
  if (path.startsWith('Academics/')) return 'Academics';
  if (path.startsWith('Finance/')) return 'Finance';
  return null;
}
function navItem(plugin, parent, label, icon, path, active) {
  const a = parent.createEl('a', { cls: 'hq-nav-item' + (active ? ' is-active' : ''), href: '#', attr: { 'aria-current': active ? 'page' : null, title: label, 'aria-label': label, 'data-nav': label.toLowerCase() } });
  const i = a.createSpan({ cls: 'hq-nav-icon' }); setIcon(i, icon);
  a.createSpan({ cls: 'hq-nav-label', text: label });
  openLink(plugin, a, path);
  return a;
}
function openCalendar(plugin) {
  const cmds = Object.values(plugin.app.commands.commands || {});
  const c = cmds.find((x) => /full-calendar/i.test(x.id) && /open.*(calendar)?$/i.test(x.name) && !/sidebar/i.test(x.name)) || cmds.find((x) => /full-calendar/i.test(x.id) && /open/i.test(x.name));
  if (c) plugin.app.commands.executeCommandById(c.id); else plugin.open('Academics/Calendar.md');
}
const ACTIONS = {
  task: ['Add task', 'plus', (p) => new TaskModal(p).open()],
  transaction: ['Add transaction', 'plus', (p) => new TransactionModal(p).open()],
  bill: ['Add bill', 'plus', (p) => new BillModal(p).open()],
  goal: ['Add goal', 'plus', (p) => new GoalModal(p).open()],
  calendar: ['Reschedule', 'calendar-days', (p) => openCalendar(p)], // opens Full Calendar, where tasks can be dragged to new dates
  expense: ['Add expense', 'plus', (p) => new PrefilledTxnModal(p, { type: 'Expense', date: todayStr() }, 'Add expense').open()],
  account: ['Add account', 'plus', (p) => new AccountModal(p).open()],
  category: ['Add category', 'plus', (p) => new CategoryModal(p).open()],
};
function panel(parent, title, opt = {}) {
  const p = parent.createEl('section', { cls: 'hq-panel' + (opt.cls ? ' ' + opt.cls : '') });
  const h = p.createDiv({ cls: 'hq-panel-head' });
  if (opt.icon) { const i = h.createSpan({ cls: 'hq-panel-icon' }); setIcon(i, opt.icon); }
  h.createEl('h3', { cls: 'hq-panel-title', text: title });
  if (opt.count !== undefined) h.createSpan({ cls: 'hq-count', text: String(opt.count) });
  if (opt.link) { const a = h.createEl('a', { cls: 'hq-panel-link', text: opt.link[0], href: '#' }); openLink(opt.plugin, a, opt.link[1]); }
  return p.createDiv({ cls: 'hq-panel-body' });
}
function linkLabel(v) {
  const x = Array.isArray(v) ? v[0] : v; if (typeof x !== 'string') return '';
  const m = /\|([^\]]+)\]\]/.exec(x); if (m) return m[1];
  const t = linkTarget(x); return t ? t.split('/').pop().replace(/\.md$/, '') : '';
}

// ---------- small DOM helpers ----------
function figures(parent) { return parent.createDiv({ cls: 'hq-figures' }); }
function fig(grid, label, value, sub, opt = {}) {
  const t = grid.createDiv({ cls: 'hq-fig' + (opt.domain ? ' ' + opt.domain : '') });
  t.createDiv({ cls: 'hq-fig-label', text: label });
  t.createDiv({ cls: 'hq-fig-value' + (opt.tone ? ' hq-' + opt.tone : ''), text: value });
  if (sub) t.createDiv({ cls: 'hq-fig-sub', text: sub });
  if (opt.path) openLink(opt.plugin, t, opt.path);
  return t;
}
function openLink(plugin, el, path) {
  el.addClass('hq-clickable');
  // Rows and spans that open a note are reachable by Tab and open with Enter, like a link
  if (!/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
    if (!el.hasAttribute('tabindex')) el.setAttr('tabindex', '0');
    if (!el.hasAttribute('role')) el.setAttr('role', 'link');
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === el) { e.preventDefault(); openPath(plugin, path, !!(e.metaKey || e.ctrlKey)); } });
  }
  // Cmd/Ctrl-click or middle-click opens a new tab, as everywhere else in Obsidian
  el.addEventListener('click', (e) => { e.preventDefault(); openPath(plugin, path, !!(e.metaKey || e.ctrlKey)); });
  el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); openPath(plugin, path, true); } });
}
function noteLink(plugin, parent, text, path) {
  const a = parent.createEl('a', { text, href: '#', cls: 'hq-item-text' });
  openLink(plugin, a, path);
  return a;
}
function actionButton(parent, label, icon, cb, primary) {
  const b = parent.createEl('button', { cls: 'hq-action' + (primary ? ' is-primary' : '') });
  b.createSpan({ text: label });
  b.addEventListener('click', cb);
  return b;
}
function taskKind(plugin, t) {
  const comp = (t.fm.component || [])[0];
  const c = comp && plugin.records.components.find((r) => r.path === comp);
  const name = (c && c.fm.component) || '';
  const title = t.fm.title || '';
  // The title decides first; the component only when the title says nothing.
  if (/quiz/i.test(title)) return 'quiz';
  if (/\b(exams?|finals|midterms?|prelims?|long test|LT ?\d+)\b/i.test(title)) return 'exam';
  if (/\b(exams?|finals|midterms?|long exams?|long tests?)\b/i.test(name) && !/quiz/i.test(name)) return 'exam';
  if (/quiz/i.test(name)) return 'quiz';
  return 'task';
}
// "CS 101 CS 101 FINALS" -> "CS 101 FINALS"
function taskLabel(t) {
  const c = courseCode(t), ti = String(t.fm.title || '').trim();
  return c && !ti.toUpperCase().startsWith(c.toUpperCase()) ? `${c} ${ti}` : ti || c;
}
function courseCode(t) { return t.fm.category || ''; }
const DAY_MS = 86400000;
// External calendar events from Full Calendar Remastered's in-memory cache (read-only).
// Local calendars (tasks, bills) are skipped because the HQ already shows them.
function externalEvents(plugin, from, to) {
  try {
    const fc = plugin.app.plugins.plugins['full-calendar-remastered'];
    const cache = fc && (fc.cache || (fc.getCache && fc.getCache()));
    if (!cache || !cache.getAllEvents) return [];
    const sources = (fc.settings && fc.settings.calendarSources) || [];
    const out = [];
    for (const group of cache.getAllEvents()) {
      const src = sources.find((s) => s.id === group.id);
      if (!src || src.type === 'local') continue;
      for (const e of group.events || []) {
        const ev = e.event || e;
        if (ev.type && ev.type !== 'single') continue; // recurring series are shown in the calendar view itself
        const d = ev.date && HQCore.parseDate(ev.date);
        if (!d || d < from || d > to) continue;
        out.push({ date: d, title: ev.title || '(untitled)', time: ev.allDay ? '' : (ev.startTime || ''), cal: src.name || src.type });
      }
    }
    return out;
  } catch (e) { console.warn('Student Tracker: could not read calendar cache', e); return []; }
}

// ---------- shared page primitives (same language as Home) ----------
async function setTaskDone(plugin, path, done) {
  const f = plugin.app.vault.getAbstractFileByPath(path);
  if (!(f instanceof TFile)) return;
  await plugin.app.fileManager.processFrontMatter(f, (fm) => { fm.done = done; });
}
function componentName(plugin, t) {
  const comp = (t.fm.component || [])[0];
  const c = comp && plugin.records.components.find((r) => r.path === comp);
  return c ? String(c.fm.component || '').replace(/^.*·\s*/, '') : '';
}
// A fixed identifier hue per course code, from Obsidian's own palette (status colours are never used)
const COURSE_TONES = ['var(--color-blue)', 'var(--color-cyan)', 'var(--color-purple)', 'var(--color-green)', 'var(--color-pink)', 'var(--color-orange)', 'var(--color-yellow)'];
function courseTone(code) {
  const c = String(code || '').trim().toUpperCase(); if (!c) return null;
  let h = 0; for (const ch of c) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COURSE_TONES[h % COURSE_TONES.length];
}
function taskCourseCode(plugin, path) {
  const t = plugin.records && plugin.records.tasks.find((x) => x.path === path); if (!t) return null;
  const c = t.fm.course && t.fm.course[0]; return c ? c.split('/').pop().replace(/\.md$/, '') : null;
}
// Zero values (0.00 in any currency, 0%, 0) step back to a dimmer text colour
const ZERO_RE = /^[+\u2212-]?[^\d]{0,4}?\s*0+(?:[.,]0+)?\s*[^\d]{0,4}$/;
function dimZeros(root) {
  for (const n of root.querySelectorAll('.hq-stat-value, .hq-fig-value, .hq-acct-bal, .hq-split-val, .hq-io-val, .hq-act-amt, .hq-row-trail, .hq-meter-val, .hq-bud-left, .hq-ws-fig-v, .hq-ledger-v, .hq-lrow-val, .hq-txn-sum span, .hq-cgrid-cell.num, .hq-arow-pct, .hq-count, .hq-wallet-total, .hq-insp-value.is-num, table.hq-table td.num, table.hq-table td, table.hq-t td.num, .hq-kv-v, .hq-m-val, .hq-lr-amt')) {
    if (n.children.length) continue;
    const z = ZERO_RE.test((n.textContent || '').trim());
    if (n.classList.contains('hq-zero') !== z) n.classList.toggle('hq-zero', z);
    const words = !/\d/.test(n.textContent || '');   // "Official", "Paused": words, not figures
    if (n.classList.contains('is-text') !== words) n.classList.toggle('is-text', words);
  }
}

function personalItems(plugin) { return (plugin.personal || []).filter((p) => !p.done && p.date); }

function openTxn(plugin, preset) {
  const m = new TransactionModal(plugin);
  Object.assign(m.v, preset || {});
  m.open();
}
// ---------- Bases tables: column roles and value tones (display only, never writes) ----------
const TONE_COLS = /^(type|status|due status|days left|fix needed|goal status|honors|frequency|kind|active)$/i;
function toneOf(col, v) {
  const s = String(v).trim(); if (!s) return null;
  if (/^type$/i.test(col)) return /^(income|refund)$/i.test(s) ? 'good' : /^expense$/i.test(s) ? 'out' : /savings/i.test(s) ? 'info' : /^transfer$/i.test(s) ? 'move' : 'muted';
  if (/^fix needed$/i.test(col)) return /^ok$/i.test(s) ? 'muted' : 'bad';
  if (/over budget|overdue|missing|negative/i.test(s)) return 'bad';
  if (/near limit|due today|due tomorrow|^[01] day|within|soon/i.test(s)) return 'warn';
  if (/^honors$/i.test(col)) return 'good';
  if (/on track|goal reached|^done$|^paid$|^yes$/i.test(s)) return 'good';
  if (/in progress/i.test(s)) return 'info';
  return 'muted';
}
const MONEY_COL = /amount|balance|spent|left|limit|free|target|saved|gap|start|actual|in goals|to save|this month|monthly/i;
function polishBases(root) {
  for (const view of root.querySelectorAll('.bases-view')) {
    const head = view.querySelector('.bases-thead');
    if (!head) continue;
    const names = [...head.querySelectorAll('.bases-td')].map((td) => ((td.querySelector('.bases-table-header-name') || td).textContent || '').trim());
    let primary = -1; const moneyCols = new Set();
    for (const tr of view.querySelectorAll('.bases-tbody .bases-tr')) {
      const tds = [...tr.children].filter((c) => c.classList && c.classList.contains('bases-td'));
      if (primary < 0) primary = tds.findIndex((td) => { const t = (td.querySelector('.bases-table-cell') || {}).getAttribute && td.querySelector('.bases-table-cell').getAttribute('data-property-type'); return t && t !== 'checkbox' && t !== 'date' && t !== 'datetime'; });
      let flow = null, done = null;
      tds.forEach((td, i) => {
        const name = names[i] || '';
        if (td.dataset.hqCol !== name) td.dataset.hqCol = name;
        if (i === primary) { if (!td.dataset.hqPrimary) td.dataset.hqPrimary = '1'; } else if (td.dataset.hqPrimary) delete td.dataset.hqPrimary;
        const cell = td.querySelector('.bases-table-cell'); if (!cell) return;
        const cb = cell.querySelector('input[type=checkbox]');
        if (cb && /^done$/i.test(name)) done = cb.checked;
        const inp = cell.querySelector('input:not([type=checkbox])');
        const val = ((inp && inp.value) || cell.textContent || '').trim();
        if (/^type$/i.test(name)) flow = /^(income|refund)$/i.test(val) ? 'in' : /^expense$/i.test(val) ? 'out' : val ? 'move' : null;
        const tone = TONE_COLS.test(name) && val && !cb ? toneOf(name, val) : null;
        if ((td.dataset.hqTone || null) !== tone) { if (tone) td.dataset.hqTone = tone; else delete td.dataset.hqTone; }
        const money = MONEY_COL.test(name) && /\d/.test(val) && !/%/.test(val) && !/[a-z]{4,}/i.test(val);
        if (money !== !!td.dataset.hqMoney) { if (money) td.dataset.hqMoney = '1'; else delete td.dataset.hqMoney; }
        if (money || cell.getAttribute('data-property-type') === 'number') moneyCols.add(i);
        const zero = (money || cell.getAttribute('data-property-type') === 'number') && ZERO_RE.test(val);
        if (zero !== !!td.dataset.hqZero) { if (zero) td.dataset.hqZero = '1'; else delete td.dataset.hqZero; }
      });
      if (tr.classList.contains('hq-row-done') !== (done === true)) { tr.classList.toggle('hq-row-done', done === true); tr.classList.toggle('is-completed', done === true); }
      if ((tr.dataset.hqFlow || null) !== flow) { if (flow) tr.dataset.hqFlow = flow; else delete tr.dataset.hqFlow; }
    }
    [...head.querySelectorAll('.bases-td')].forEach((td, i) => { const m = moneyCols.has(i); if (m !== !!td.dataset.hqMoney) { if (m) td.dataset.hqMoney = '1'; else delete td.dataset.hqMoney; } });
  }
}
// ---------- Full Calendar: show a task's own `done` on its event (display only) ----------
function markCalendarDone(plugin, root) {
  const els = root.querySelectorAll('.fc-event[data-event-id]'); if (!els.length || !plugin.records) return { events: 0, mapped: 0 };
  // Read-only: each Full Calendar view keeps a FullCalendar instance whose events carry the note path as extendedProps.uid.
  const calendars = [];
  plugin.app.workspace.iterateAllLeaves((leaf) => { const c = leaf.view && leaf.view.fullCalendarView; if (c && typeof c.getEventById === 'function') calendars.push(c); });
  if (!calendars.length) return { events: els.length, mapped: 0 };
  const pathOf = (id) => { for (const c of calendars) { try { const ev = c.getEventById(id); const uid = ev && ev.extendedProps && ev.extendedProps.uid; if (uid) return String(uid); } catch (e) { /* ignore */ } } return null; };
  const done = new Set(plugin.records.tasks.filter((t) => t.fm.done === true).map((t) => t.path));
  let mapped = 0;
  for (const el of els) {
    const p = pathOf(el.getAttribute('data-event-id'));
    if (p) mapped++;
    const isDone = !!p && done.has(p);
    if (el.classList.contains('hq-event-done') !== isDone) { el.classList.toggle('hq-event-done', isDone); el.classList.toggle('is-completed', isDone); }
    const tone = p ? courseTone(taskCourseCode(plugin, p)) : null;
    if ((el.style.getPropertyValue('--hq-ev') || null) !== tone) { if (tone) el.style.setProperty('--hq-ev', tone); else el.style.removeProperty('--hq-ev'); }
    const harness = el.closest('.fc-daygrid-event-harness, .fc-timegrid-event-harness, .fc-list-event');
    if (harness && harness.classList.contains('hq-event-done') !== isDone) { harness.classList.toggle('hq-event-done', isDone); harness.classList.toggle('is-completed', isDone); }
  }
  return { events: els.length, mapped };
}

// Page sections (```hq <kind>```). Only the shell, the calendar and the academic trend live here;
// every other section is defined in manage.js, refine.js, whatif.js, review.js or actions.js.
const RENDER = {
  // =================================================================
  // Application shell: top navigation + page header (+ section tabs)
  // =================================================================
  header(el, plugin, res, opts, ctx) {
    const path = pageOf((ctx && ctx.sourcePath) || '');
    const section = sectionOf(path);
    el.addClass('hq-shell');
    const nav = el.createEl('nav', { cls: 'hq-nav', attr: { 'aria-label': 'Student Tracker' } });
    const main = nav.createDiv({ cls: 'hq-nav-main' });
    for (const [label, icon, p] of NAV) navItem(plugin, main, label, icon, p, section === label);
    const aux = nav.createDiv({ cls: 'hq-nav-aux' });
    for (const [label, icon, p] of NAV_AUX) {
      const a = navItem(plugin, aux, label, icon, p, path === p);
      if (label === 'Review') { const n = reviewCount(plugin, res); if (n) { a.addClass('has-count'); a.createSpan({ cls: 'hq-nav-count', text: String(n) }); a.setAttr('title', `Review: ${n} ${n === 1 ? 'item needs' : 'items need'} a decision`); a.setAttr('aria-label', `Review, ${n} ${n === 1 ? 'item' : 'items'}`); } }
    }
    // On a narrow pane the nav scrolls sideways: keep the current page in view and show a fade where more items wait
    const fit = () => {
      const on = nav.querySelector('.is-active');
      if (on && nav.scrollWidth > nav.clientWidth + 1) { const l = on.offsetLeft - nav.offsetLeft; if (l + on.offsetWidth > nav.scrollLeft + nav.clientWidth || l < nav.scrollLeft) nav.scrollLeft = Math.max(0, l - 24); }
      nav.toggleClass('is-scroll-l', nav.scrollLeft > 2); nav.toggleClass('is-scroll-r', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
    };
    window.requestAnimationFrame(fit); nav.addEventListener('scroll', () => { nav.toggleClass('is-scroll-l', nav.scrollLeft > 2); nav.toggleClass('is-scroll-r', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2); }, { passive: true });

    const head = el.createDiv({ cls: 'hq-head' });
    const txt = head.createDiv({ cls: 'hq-head-text' });
    const now = new Date();
    const fill = (s) => (s || '').replace('{school}', CFG.schoolName || '')
      .replace('{term}', ((activeTerm(plugin, res) || {}).term) || 'This term')
      .replace('{status}', () => homeStatus(plugin, res))
      .replace('{date}', fmtDate(now, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
      .replace(/^\s*·\s*|\s*·\s*$/g, '');
    txt.createEl('h1', { cls: 'hq-title', text: fill(opts.title) || (path.split('/').pop() || '').replace(/\.md$/, '') });
    if (opts.subtitle) txt.createDiv({ cls: 'hq-subtitle', text: fill(opts.subtitle) });
    const acts = (opts.actions || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (acts.length) {
      const bar = head.createDiv({ cls: 'hq-actions' });
      const known = acts.map((a) => ACTIONS[a]).filter(Boolean);
      if (opts.buttons === 'split' && known.length > 1) known.forEach((A, i) => { const b = actionButton(bar, A[0], i ? null : A[1], () => A[2](plugin), i === 0); if (i) b.addClass('is-quiet'); });
      else if (known.length === 1) actionButton(bar, known[0][0], known[0][1], () => known[0][2](plugin), true);
      else if (known.length > 1) {
        // One Add button; the type is chosen from a menu (keyboard: Enter opens it, arrows pick)
        const b = actionButton(bar, 'Add', 'plus', null, true);
        b.setAttr('aria-haspopup', 'menu');
        b.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          const m = new Menu();
          for (const A of known) m.addItem((it) => it.setTitle(A[0].replace(/^Add /, '').replace(/^./, (c) => c.toUpperCase())).setIcon(A[1]).onClick(() => A[2](plugin)));
          const r = b.getBoundingClientRect(); m.showAtPosition({ x: r.left, y: r.bottom + 4 });
        });
      }
    }
    const tabs = SUBNAV[section];
    if (tabs) {
      const t = el.createDiv({ cls: 'hq-tabs', attr: { role: 'tablist' } });
      for (const [label, p] of tabs) {
        const a = t.createEl('a', { cls: 'hq-tab' + (p === path ? ' is-active' : ''), text: label, href: '#', attr: { role: 'tab', 'aria-selected': String(p === path) } });
        openLink(plugin, a, p);
      }
    }
  },


  // =================================================================
  // Calendar: month grid (academic, exams, bills, personal, connected calendars)
  // =================================================================
  month(el, plugin, res) {
    const R = plugin.records, F = res.fields;
    const today = HQCore.parseDate(todayStr());
    const off = plugin.calOffset || 0;
    const first = new Date(today.getFullYear(), today.getMonth() + off, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const ws = CFG.weekStart || 0, lead = (first.getDay() - ws + 7) % 7, tail = (ws + 6 - last.getDay() + 7) % 7;
    const start = new Date(first); start.setDate(1 - lead);
    const end = new Date(last); end.setDate(last.getDate() + tail);
    const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const map = new Map(); const add = (d, it) => { if (!d || d < start || d > end) return; const k = key(d); if (!map.has(k)) map.set(k, []); map.get(k).push(it); };
    for (const t of R.tasks) { if (!t.fm.date) continue; const k = taskKind(plugin, t); add(HQCore.parseDate(t.fm.date), { kind: k === 'exam' ? 'exam' : 'acad', text: taskLabel(t), code: courseCode(t), title: titleOf(t), path: t.path, done: !!t.fm.done }); }
    for (const b of R.bills) { const nd = F.get(b.path).next_due; if (!nd || b.fm.active === false) continue; add(HQCore.parseDate(nd), { kind: 'fin', text: `${b.fm.bill} ${fmtMoney(b.fm.amount)}`, path: b.path }); }
    for (const p of (plugin.personal || []).filter((x) => x.date)) add(HQCore.parseDate(p.date), { kind: 'personal', text: p.text, path: 'Inbox.md', done: p.done });
    for (const e of externalEvents(plugin, start, end)) add(e.date, { kind: 'event', text: (e.time ? e.time + ' ' : '') + e.title });

    const head = el.createDiv({ cls: 'hq-cal-head' });
    head.createEl('h2', { cls: 'hq-cal-title', text: fmtDate(first, { month: 'long', year: 'numeric' }) });
    const navb = head.createDiv({ cls: 'hq-cal-nav' });
    const go = (d) => { plugin.calOffset = d; el.empty(); RENDER.month(el, plugin, res); };
    const b1 = navb.createEl('button', { cls: 'hq-icon-btn', attr: { 'aria-label': 'Previous month' } }); setIcon(b1, 'chevron-left'); b1.addEventListener('click', () => go(off - 1));
    const bt = navb.createEl('button', { cls: 'hq-textbtn', text: 'Today' }); bt.disabled = off === 0; bt.addEventListener('click', () => go(0));
    const b2 = navb.createEl('button', { cls: 'hq-icon-btn', attr: { 'aria-label': 'Next month' } }); setIcon(b2, 'chevron-right'); b2.addEventListener('click', () => go(off + 1));
    // The legend names only the kinds this month actually has
    const present = new Set([...map.values()].flat().map((i) => i.kind));
    const legend = head.createDiv({ cls: 'hq-legend' });
    for (const [k, l] of [['acad', 'Academic'], ['exam', 'Exam'], ['fin', 'Bill'], ['personal', 'To-do'], ['event', 'Calendar event']]) { if (!present.has(k)) continue; const s = legend.createSpan({ cls: 'hq-legend-item' }); s.createSpan({ cls: 'hq-dot k-' + k }); s.appendText(l); }

    // A plain grid of days: each item is a link, so Tab reaches it and Enter opens it
    const grid = el.createDiv({ cls: 'hq-cal' });
    weekdayNames('short').forEach((n, i) => { const h = grid.createDiv({ cls: 'hq-cal-dow', attr: { 'aria-hidden': 'true' } }); h.createSpan({ cls: 'hq-dow-long', text: n }); h.createSpan({ cls: 'hq-dow-short', text: weekdayNames('narrow')[i] }); });
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const items = map.get(key(d)) || [];
      const out = d.getMonth() !== first.getMonth(), isToday = d.getTime() === today.getTime(), past = d < today;
      const dayName = fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' });
      const cell = grid.createDiv({ cls: 'hq-cal-cell' + (out ? ' is-out' : '') + (isToday ? ' is-today' : '') + (past ? ' is-past' : '') + (items.length ? ' has-items' : '') });
      // The day number picks the day; its full list shows under the grid (on a phone the cells only fit dots)
      const sel = (plugin.calDay || key(today)) === key(d);
      if (sel) cell.addClass('is-selected');
      const nb = cell.createEl('button', { cls: 'hq-cal-num', text: String(d.getDate()), attr: { 'aria-label': `${dayName}${isToday ? ', today' : ''}, ${items.length ? items.length + (items.length === 1 ? ' item' : ' items') : 'nothing'}`, 'aria-pressed': sel ? 'true' : 'false' } });
      const dk = key(d); nb.addEventListener('click', () => { plugin.calDay = dk; el.empty(); RENDER.month(el, plugin, res); el.querySelector('.hq-cal-day')?.scrollIntoView({ block: 'nearest' }); });
      items.sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0));
      const show = items.slice(0, 3);
      for (const it of show) {
        const e = it.path ? cell.createEl('a', { href: '#', cls: 'hq-cal-ev k-' + it.kind + (it.done ? ' is-done' : ''), attr: { title: it.text, 'aria-label': `${it.text}, ${dayName}${it.done ? ', done' : ''}` } })
          : cell.createDiv({ cls: 'hq-cal-ev k-' + it.kind, attr: { title: it.text } });
        // no per-course tint here: the kind dot carries the meaning; course codes name the course
        e.createSpan({ cls: 'hq-dot k-' + it.kind, attr: { 'aria-hidden': 'true' } });
        // A finished task strikes its title, never its course code
        const tx = e.createSpan({ cls: 'hq-cal-ev-text' });
        if (it.code && it.title) { tx.createSpan({ cls: 'hq-cal-ev-code', text: it.code + ' ' }); tx.createSpan({ cls: 'hq-cal-ev-title', text: it.title }); } else tx.createSpan({ cls: 'hq-cal-ev-title', text: it.text });
        if (it.path) openLink(plugin, e, it.path);
      }
      if (items.length > 3) {
        const rest = items.slice(3);
        const mb = cell.createEl('button', { cls: 'hq-cal-more', attr: { 'aria-label': `${rest.length} more on ${dayName}`, 'aria-haspopup': 'menu' } });
        mb.dataset.d = String(+d); mb.createSpan({ text: `+${rest.length}` }); mb.createSpan({ cls: 'hq-cal-more-word', text: ' more' });
        mb.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); if (ev.detail === 0 || el.offsetWidth < 600) { plugin.calDay = key(new Date(+mb.dataset.d)); el.empty(); RENDER.month(el, plugin, res); return; } const m = new Menu(); for (const it of rest) m.addItem((mi) => { mi.setTitle(it.text + (it.done ? ' (done)' : '')); if (it.path) mi.onClick(() => plugin.open(it.path)); else mi.setDisabled(true); }); const r = mb.getBoundingClientRect(); m.showAtPosition({ x: r.left, y: r.bottom + 4 }); });
      }
    }
    // The selected day (today by default), with anything overdue when it is today
    const dkSel = plugin.calDay || key(today);
    let selDate = null; for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) if (key(d) === dkSel) selDate = new Date(d);
    if (!selDate) { plugin.calDay = null; selDate = today; }
    const box = el.createEl('section', { cls: 'hq-cal-day', attr: { 'aria-live': 'polite' } });
    const isT = selDate.getTime() === today.getTime();
    box.createEl('h3', { cls: 'hq-cal-day-h', text: (isT ? 'Today · ' : '') + fmtDate(selDate, { weekday: 'long', month: 'long', day: 'numeric' }) });
    const listOf = (items) => { const ul = box.createDiv({ cls: 'hq-cal-daylist' }); for (const it of items) {
      const r = it.path ? ul.createEl('a', { href: '#', cls: 'hq-cal-dayrow k-' + it.kind + (it.done ? ' is-done' : '') }) : ul.createDiv({ cls: 'hq-cal-dayrow k-' + it.kind });
      r.createSpan({ cls: 'hq-dot k-' + it.kind, attr: { 'aria-hidden': 'true' } });
      const tx = r.createSpan({ cls: 'hq-cal-ev-text' });
      if (it.code && it.title) { tx.createSpan({ cls: 'hq-cal-ev-code', text: it.code + ' ' }); tx.createSpan({ cls: 'hq-cal-ev-title', text: it.title }); } else tx.createSpan({ cls: 'hq-cal-ev-title', text: it.text });
      r.createSpan({ cls: 'hq-cal-dayrow-kind', text: { acad: 'Class work', exam: 'Exam', fin: 'Bill', personal: 'To-do', event: 'Event' }[it.kind] + (it.done ? ' · done' : '') });
      if (it.path) openLink(plugin, r, it.path); } };
    if (isT) {
      const late = R.tasks.filter((t) => !t.fm.done && t.fm.date && taskInActiveTerm(plugin, t) && HQCore.parseDate(t.fm.date) < today).map((t) => ({ kind: taskKind(plugin, t) === 'exam' ? 'exam' : 'acad', text: taskLabel(t), code: courseCode(t), title: titleOf(t), path: t.path }));
      if (late.length) { box.createDiv({ cls: 'hq-cal-day-sub hq-bad', text: `Overdue (${late.length})` }); listOf(late); }
    }
    const its = (map.get(key(selDate)) || []);
    if (its.length) listOf(its); else box.createDiv({ cls: 'hq-quiet', text: 'Nothing on this day.' });
  },

  // Reports: academic work by month (count, completion, average raw score)
  'acad-trend'(el, plugin, res) {
    const R = plugin.records;
    const by = new Map();
    for (const t of R.tasks) {
      if (!t.fm.date) continue; const m = String(t.fm.date).slice(0, 7);
      if (!by.has(m)) by.set(m, { m, total: 0, done: 0, scored: 0, pct: 0 });
      const o = by.get(m); o.total++; if (t.fm.done) o.done++;
      const raw = Number(t.fm.raw_score), tot = Number(t.fm.total_score);
      if (t.fm.raw_score !== null && t.fm.raw_score !== undefined && t.fm.raw_score !== '' && tot > 0) { o.scored++; o.pct += raw / tot; }
    }
    const rows = [...by.values()].sort((a, b) => a.m.localeCompare(b.m));
    if (!rows.length) { el.createDiv({ cls: 'hq-empty', text: 'No dated academic work yet.' }); return; }
    const max = Math.max(...rows.map((r) => r.total));
    const table = el.createDiv({ cls: 'hq-scroll' }).createEl('table', { cls: 'hq-table hq-table-compact' });
    const h = table.createEl('thead').createEl('tr'); for (const c of ['Month', 'Work due', 'Completed', 'Scored items', 'Average score']) h.createEl('th', { text: c });
    const body = table.createEl('tbody');
    for (const r of rows) {
      const [yy, mm] = r.m.split('-'); const tr = body.createEl('tr');
      tr.createEl('td', { text: `${monthName(+mm - 1)} ${yy}` });
      const c = tr.createEl('td'); const bw = c.createSpan({ cls: 'hq-inbar' }); bw.createSpan({ cls: 'hq-inbar-fill', attr: { style: `width:${(r.total / max) * 100}%` } }); c.appendText(String(r.total));
      tr.createEl('td', { text: `${r.done} of ${r.total}` });
      tr.createEl('td', { text: String(r.scored) });
      tr.createEl('td', { text: r.scored ? `${Math.round((r.pct / r.scored) * 1000) / 10}%` : '–', cls: r.scored ? '' : 'hq-faint' });
    }
  },
};

async function setReportMonth(plugin, ym) {
  const f = plugin.app.vault.getAbstractFileByPath(DASHBOARD);
  if (!f) { offerPages(plugin, true); return; }
  if (!(f instanceof TFile)) return;
  await plugin.app.fileManager.processFrontMatter(f, (fm) => { fm.report_month = ym ? ym + '-01' : null; });
  plugin.queue();
}

// =====================================================================
// Quick-add forms
// =====================================================================
function options(records, key) { return records.map((r) => [r, r.fm[key] || r.path.split('/').pop().replace(/\.md$/, '')]).sort((a, b) => String(a[1]).localeCompare(String(b[1]))); }

class TransactionModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.v = { type: 'Expense', date: todayStr(), amount: '', description: '', account: window.localStorage.getItem('hq-last-account') || null, to_account: null, category: null, savings_goal: null, notes: '' }; }
  onOpen() { this.titleEl.setText('Add transaction'); this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-modal-txn'); this.scope.register(['Mod'], 'Enter', (e) => { e.preventDefault(); if (!this.saving) this.save(false); return false; }); this.draw(); }
  draw() {
    const { contentEl: c } = this; c.empty();
    const R = this.plugin.collect(); const v = this.v;
    const seg = c.createDiv({ cls: 'hq-seg' });
    const SHORT = { 'Savings Deposit': 'To savings', 'Savings Withdrawal': 'From savings' };
    for (const t of TXN_TYPES) { const b = seg.createEl('button', { text: SHORT[t] || t, cls: v.type === t ? 'is-active' : '', attr: { title: t } }); b.addEventListener('click', () => { v.type = t; this.draw(); }); }
    new Setting(c).setName(amountLabel('Amount')).addText((x) => { x.inputEl.type = 'number'; x.inputEl.step = '0.01'; x.setValue(String(v.amount)).onChange((s) => (v.amount = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Description').addText((x) => x.setValue(v.description).onChange((s) => (v.description = s)));
    new Setting(c).setName('Date').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    const pick = (name, key, list, label) => new Setting(c).setName(name).addDropdown((dd) => { dd.addOption('', '—'); for (const [r, l] of list) dd.addOption(r.path, l); dd.setValue(v[key] || '').onChange((s) => (v[key] = s || null)); });
    const accts = options(R.accounts, 'account');
    pick(v.type === 'Transfer' ? 'From account' : 'Account', 'account', accts);
    if (v.type === 'Transfer') pick('To account', 'to_account', accts);
    if (v.type === 'Savings Deposit' || v.type === 'Savings Withdrawal') pick('Savings goal', 'savings_goal', options(R.goals.filter((g) => g.fm.goal), 'goal'));
    const kind = v.type === 'Income' ? 'Income' : v.type === 'Expense' || v.type === 'Refund' ? 'Expense' : null;
    pick('Category' + (kind ? '' : ' (optional)'), 'category', options(kind ? R.categories.filter((k) => k.fm.kind === kind || k.fm.kind === 'Adjustment') : R.categories, 'category'));
    new Setting(c).setName('Notes').addText((x) => x.setValue(v.notes).onChange((s) => (v.notes = s)));
    this.msg = c.createDiv({ cls: 'hq-form-msg' });
    const foot = c.createDiv({ cls: 'hq-form-foot' });
    foot.createSpan({ cls: 'hq-faint', text: '⌘↵ to save' });
    const save = foot.createEl('button', { text: 'Save transaction', cls: 'mod-cta' }); save.addEventListener('click', () => this.save(false));
    const again = foot.createEl('button', { text: 'Save and add another' }); again.addEventListener('click', () => this.save(true));
  }
  async save(again) {
    if (this.saving) return; this.saving = true;
    try { await this._save(again); } finally { this.saving = false; }
  }
  async _save(again) {
    const v = this.v, R = this.plugin.collect();
    const fm = { date: v.date, type: v.type, amount: v.amount === '' ? null : Number(v.amount), account: v.account ? [v.account] : [], to_account: v.to_account ? [v.to_account] : [], category: v.category ? [v.category] : [], savings_goal: v.savings_goal ? [v.savings_goal] : [] };
    const chk = HQCore.txnDerived({ fm }).fix;
    if (!(fm.amount > 0)) { this.msg.setText('Enter an amount greater than zero.'); return; }
    if (chk !== 'OK') { this.msg.setText(chk); return; }
    const find = (list, p) => list.find((r) => r.path === p);
    const L = (list, p, key) => { const r = p && find(list, p); return r ? this.plugin.linkTo(r, r.fm[key] || r.path.split('/').pop().replace(/\.md$/, '')) : null; };
    const desc = v.description.trim() || v.type;
    await this.plugin.createRecord(DB.transactions, `${v.date} ${desc}`, [
      ['description', desc], ['date', v.date], ['type', v.type], ['amount', fm.amount],
      ['category', L(R.categories, v.category, 'category')], ['account', L(R.accounts, v.account, 'account')],
      ['to_account', L(R.accounts, v.to_account, 'account')], ['savings_goal', L(R.goals, v.savings_goal, 'goal')], ['notes', v.notes.trim() || null],
    ]);
    if (v.account) window.localStorage.setItem('hq-last-account', v.account);
    new Notice(`Saved: ${v.type} ${fmtMoney(fm.amount)}`);
    if (again) { this.v = Object.assign({}, v, { amount: '', description: '', notes: '' }); this.draw(); } else this.close();
  }
}

class TaskModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.v = { title: '', course: null, component: null, date: '', submission: '', raw: '', total: '', done: false }; }
  onOpen() { this.titleEl.setText('Add academic task'); this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-modal-task'); this.scope.register(['Mod'], 'Enter', (e) => { e.preventDefault(); if (!this.saving) this.save(false); return false; }); this.draw(); }
  draw() {
    const { contentEl: c } = this; c.empty();
    const R = this.plugin.collect(); const v = this.v;
    new Setting(c).setName('Task').addText((x) => { x.setValue(v.title).onChange((s) => (v.title = s)); window.setTimeout(() => x.inputEl.focus(), 30); });
    new Setting(c).setName('Course').addDropdown((dd) => { dd.addOption('', '—'); for (const [r, l] of options(R.courses.filter((x) => inActiveTerm(this.plugin, x)), 'course_code')) dd.addOption(r.path, l); dd.setValue(v.course || '').onChange((s) => { v.course = s || null; v.component = null; this.draw(); }); });
    const comps = R.components.filter((g) => v.course && (g.fm.course || []).includes(v.course));
    new Setting(c).setName('Grade component').setDesc(v.course ? '' : 'Pick a course first').addDropdown((dd) => { dd.addOption('', '—'); for (const [r, l] of options(comps, 'component')) dd.addOption(r.path, `${l}${r.fm.weight ? ' (' + Math.round(r.fm.weight * 1000) / 10 + '%)' : ''}`); dd.setValue(v.component || '').onChange((s) => (v.component = s || null)); });
    new Setting(c).setName('Due date').addText((x) => { x.inputEl.type = 'date'; x.setValue(v.date).onChange((s) => (v.date = s)); });
    if (CFG.submissionTypes.length) new Setting(c).setName('Submission').addDropdown((dd) => { dd.addOption('', '—'); for (const s of CFG.submissionTypes) dd.addOption(s, s); dd.setValue(v.submission).onChange((s) => (v.submission = s)); });
    new Setting(c).setName('Score').setDesc('Optional: raw / total').addText((x) => { x.inputEl.type = 'number'; x.setPlaceholder('raw').setValue(v.raw).onChange((s) => (v.raw = s)); }).addText((x) => { x.inputEl.type = 'number'; x.setPlaceholder('total').setValue(v.total).onChange((s) => (v.total = s)); });
    new Setting(c).setName('Done').addToggle((t) => t.setValue(v.done).onChange((b) => (v.done = b)));
    this.msg = c.createDiv({ cls: 'hq-form-msg' });
    const foot = c.createDiv({ cls: 'hq-form-foot' });
    foot.createSpan({ cls: 'hq-faint', text: '⌘↵ to save' });
    const save = foot.createEl('button', { text: 'Save task', cls: 'mod-cta' }); save.addEventListener('click', () => this.save(false));
    const again = foot.createEl('button', { text: 'Save and add another' }); again.addEventListener('click', () => this.save(true));
  }
  async save(again) {
    if (this.saving) return; this.saving = true;
    try { await this._save(again); } finally { this.saving = false; }
  }
  async _save(again) {
    const v = this.v, R = this.plugin.collect();
    if (!v.title.trim()) { this.msg.setText('Give the task a name.'); return; }
    if (!v.course) { this.msg.setText('Pick a course so the task counts toward its grade.'); return; }
    const course = R.courses.find((r) => r.path === v.course), comp = R.components.find((r) => r.path === v.component);
    await this.plugin.createRecord(DB.tasks, `${v.date ? v.date + ' ' : ''}${v.title.trim()}`, [
      ['title', v.title.trim()], ['date', v.date || null],
      ['course', this.plugin.linkTo(course, course.fm.course_code)], ['component', comp ? this.plugin.linkTo(comp, comp.fm.component) : null],
      ['submission', v.submission || null], ['done', v.done], ['raw_score', v.raw === '' ? null : Number(v.raw)], ['total_score', v.total === '' ? null : Number(v.total)], ['allDay', true],
    ]);
    new Notice('Task added');
    if (again) { this.v = Object.assign({}, v, { title: '', date: '', raw: '', total: '', done: false }); this.draw(); } else this.close();
  }
}
