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

// Page sections (```hq <kind>```). Only the shell lives here;
// every other section is defined in home.js, courses.js, calendar.js, tasks.js, money.js or review.js.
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


};


// =====================================================================
// Quick-add forms
// =====================================================================
function options(records, key) { return records.map((r) => [r, r.fm[key] || r.path.split('/').pop().replace(/\.md$/, '')]).sort((a, b) => String(a[1]).localeCompare(String(b[1]))); }
