/*
 * Launo: Obsidian adapter, page sections and quick-add forms.
 * The calculations live in core.js (HQCore), bundled above this file by build.sh;
 * settings, formatting and first-run setup live in settings.js.
 */
'use strict';
const { Plugin, Modal, FuzzySuggestModal, Menu, Notice, Setting, MarkdownRenderChild, MarkdownView, TFile, normalizePath, debounce, setIcon, addIcon, parseYaml, requestUrl, Platform } = require('obsidian');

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
const NAME_KEYS = ['title', 'course_code', 'course_title', 'component', 'term', 'description', 'account', 'category', 'goal', 'bill'];
const TXN_TYPES = HQCore.TXN_TYPES;

function linkTarget(v) {
  if (typeof v !== 'string') return null;
  const m = /^\[\[([^\]|#]+)/.exec(v.trim());
  return m ? m[1] : v.trim() || null;
}
const todayStr = () => HQCore.ymd(new Date());
// File names stop at 255 bytes, so a very long title is cut in the name only; the note keeps all of it.
// Obsidian never shows a file whose name starts with a dot, so ".NET basics" loses it, also in the name only.
function fileSafe(s) {
  let out = '', n = 0;
  for (const ch of s.replace(/[\\/]/g, '-').replace(/[:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').replace(/^[.\s]+/, '').trim()) { const c = ch.codePointAt(0); n += c < 128 ? 1 : c < 2048 ? 2 : c < 65536 ? 3 : 4; if (n > 180) break; out += ch; }
  return out.trim() || 'Untitled';
}

module.exports = class StudentTrackerPlugin extends Plugin {
  async onload() {
    store.vault = this.app.appId || this.app.vault.getName();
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
    whatIfInit(this);

    this.registerMarkdownCodeBlockProcessor('tracker', (src, el, ctx) => {
      const [kind, ...rest] = src.trim().split('\n');
      const opts = {};
      for (const line of rest) { const m = /^\s*([\w-]+)\s*:\s*(.*)$/.exec(line); if (m) opts[m[1]] = m[2].trim(); }
      const child = new HQBlock(el, this, kind.trim(), ctx, opts);
      ctx.addChild(child);
    });

    this.addCommand({ id: 'add-transaction', name: 'Add transaction', callback: () => new TransactionModal(this).open() });
    this.addCommand({ id: 'add-task', name: 'Add task', callback: () => new TaskModal(this).open() });
    this.addCommand({ id: 'recompute', name: 'Recalculate all formulas now', callback: async () => { await this.recompute(); new Notice('Recalculated'); } });
    this.addCommand({ id: 'open-home', name: 'Open Home', callback: () => this.open('Home.md') });
    this.addCommand({ id: 'create-pages', name: 'Create missing tracker pages', callback: () => offerPages(this, true) });
    this.addCommand({ id: 'open-calendar', name: 'Open Calendar', callback: () => this.open('Academics/Calendar.md') });
    this.addCommand({ id: 'open-finance', name: 'Open Money', callback: () => this.open('Finance/Finance Overview.md') });
    addIcon('launo', LAUNO_ICON);
    this.addRibbonIcon('graduation-cap', 'Open Launo', () => this.open('Home.md'));
    this.addRibbonIcon('wallet', 'Add transaction', () => new TransactionModal(this).open());
    registerManage(this);
    registerSettings(this);
    registerSchedule(this);

    // Hub pages (cssclasses: hq-page) open in Reading view so they behave like app screens.
    const toReading = (file, tries = 0) => {
      if (!file || file.extension !== 'md') return;
      const known = this.app.metadataCache.getFileCache(file);
      // A page made a moment ago is not read in yet: look again shortly
      if (!known && tries < 20) { window.setTimeout(() => { if (this.app.workspace.getActiveFile() === file) toReading(file, tries + 1); }, 150); return; }
      const fm = (known || {}).frontmatter || {};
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
      watchTables(this);
      const fab = () => syncAddButton(this);
      this.registerEvent(this.app.workspace.on('layout-change', fab));
      this.registerEvent(this.app.workspace.on('file-open', () => window.setTimeout(fab, 0)));
      this.register(() => { for (const b of activeDocument.querySelectorAll('.hq-fab')) b.remove(); });
      fab();
      toReading(this.app.workspace.getActiveFile());
      calendarMenus(this);
      await whatIfLoad(this);
      this.records = this.collect();
      const relevant = (f) => f && f.path && (Object.values(DB).some((d) => f.path.startsWith(d + '/')) || f.path === DASHBOARD || f.path === pagePath(this, 'Inbox.md'));
      const shared = (f) => { if (f && f.path === SHARED_PATH) shareChanged(this); };
      for (const ev of ['create', 'modify', 'delete']) this.registerEvent(this.app.vault.on(ev, shared));
      this.registerEvent(this.app.vault.on('rename', (f, old) => { if (old === SHARED_PATH || (f && f.path === SHARED_PATH)) shareChanged(this); }));
      this.registerEvent(this.app.metadataCache.on('changed', (f) => { if (!relevant(f)) return; if (this.writing) this.missed = true; else this.queue(); }));
      // Your own notes change nothing in the figures; only the list on Courses is drawn again
      const redrawNotes = debounce(() => { for (const v of this.views) if (v.kind === 'acad-manager') v.render(); }, 500, true);
      this.registerEvent(this.app.metadataCache.on('resolve', (f) => { if (f && f.path && isOwnNote(f.path)) redrawNotes(); }));
      this.registerEvent(this.app.vault.on('delete', (f) => { if (relevant(f)) this.queue(); }));
      this.registerEvent(this.app.vault.on('rename', (f, old) => { if (relevant(f) || Object.values(DB).some((d) => old.startsWith(d + '/'))) this.queue(); }));
      // Date-dependent values (Days Left, Next Due, This Month...) roll over at midnight.
      this.registerInterval(window.setInterval(() => { if (todayStr() !== this.lastDay) { this.lastDay = todayStr(); this.recompute(); } else if (this.onMinute) this.onMinute(); }, 60 * 1000));
      // Listen first, then read: a note that syncs in while this starts is not missed
      this.shareQ = shareStart(this);
      await this.shareQ;
      await this.recompute();
      // First run with no records: offer setup once. "Later" is remembered; Home still offers it.
      if (this.share.state === 'new' && !CFG.setupLater) new SetupModal(this).open();
    });
  }

  // Personal to-dos (Tasks-plugin lines in Inbox.md), read only, for the calendar and agenda
  async readInbox() {
    try {
      const f = this.app.vault.getAbstractFileByPath(pagePath(this, 'Inbox.md')); if (!(f instanceof TFile)) return [];
      const out = [];
      for (const line of (await this.app.vault.cachedRead(f)).split(/\r?\n/)) {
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
    if (path in PAGES) return openPath(this, path);
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof TFile) this.app.workspace.getLeaf(false).openFile(f);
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
      const raw = Object.assign({}, (mc.getFileCache(f) || {}).frontmatter), fm = Object.assign({}, raw);
      // A note of the user's own that happens to sit in this folder is left alone
      if (key !== 'dashboard' && !RECORD_KEYS[key].some((k) => k in fm)) continue;
      for (const rel of RELATIONS[key] || []) {
        const vals = Array.isArray(fm[rel]) ? fm[rel] : fm[rel] ? [fm[rel]] : [];
        fm[rel] = vals.map((v) => { const t = linkTarget(v); const dest = t && mc.getFirstLinkpathDest(t, f.path); return dest ? dest.path : null; }).filter(Boolean);
      }
      // A name typed as a bare number, such as "bill: 365", is still a name
      for (const k of NAME_KEYS) if (typeof fm[k] === 'number') fm[k] = String(fm[k]);
      R[key].push({ path: f.path, fm, raw, file: f });
    }
    return R;
  }

  async recompute() {
    if (this.running) { this.again = true; return; }
    this.running = true;
    try {
      await whenIndexed(this);
      const R = this.collect();
      this.records = R;
      // Records arrived (typed or synced) before any settings did: work out where this device stands first
      if (this.share.state === 'new' && hasRecords(R)) await shareStart(this);
      this.personal = await this.readInbox();
      // Settle a clash first, so the figures below are worked out with the settings that won
      if (this.share.state === 'clash') await shareRecheck(this);
      const scale = CFG.grading, res = HQCore.computeAll(R, new Date(), { grading: scale, fmtMoney });
      this.result = res;
      if (shareReady(this)) shareGuard(this);
      // Until the shared settings are certain, figures are only shown: nothing is written into notes
      if (!shareReady(this)) return;
      const files = new Map(Object.entries(R).flatMap(([db, list]) => list.map((r) => [r.path, { rec: r, db }])));
      this.writing = true; let wrote = 0;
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
        // Another device's settings can arrive while this is still saving: stop, and work it out again
        if (!shareReady(this) || CFG.grading !== scale) { this.again = true; break; }
        wrote++;
        await this.app.fileManager.processFrontMatter(rec.file, (fm) => { for (const [k, v] of changed) fm[k] = v; for (const k of stale) delete fm[k]; });
      }
      // Every grade is on the chosen scale now, so the guard is back on
      if (CFG.rescale && !wrote && !this.again && !HQCore.gradesFit(R, CFG.grading).clash.length) { CFG.rescale = null; await this.saveData(this.hqData); }
    } catch (e) {
      console.error('Launo: calculation error', e);
      new Notice('Launo: calculation error, see the developer console');
    } finally {
      window.setTimeout(() => { this.writing = false; if (this.missed) { this.missed = false; this.queue(); } }, 400);
      this.running = false;
      for (const v of this.views) v.render();
      if (this.google) { this.google.queue(); this.google.tell(); }
      if (this.tickDecor) this.tickDecor();
      if (this.again) { this.again = false; this.queue(); }
    }
  }

  // ---------- record creation ----------
  // Saves on this device and in the shared settings note, then recalculates
  async saveSettings(approved) { FMT_CACHE.clear(); await shareSave(this, approved); await this.recompute(); }
  async createRecord(dir, base, lines) {
    // The folder may not exist yet in a new vault
    let folder = '';
    for (const part of dir.split('/')) { folder = folder ? `${folder}/${part}` : part; if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder); }
    let p = normalizePath(`${dir}/${fileSafe(base)}.md`), i = 2;
    // Mac and Windows see "Coffee" and "coffee" as one file
    const near = new Set(this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${dir}/`)).map((f) => f.path.toLowerCase()));
    while (this.app.vault.getAbstractFileByPath(p) || near.has(p.toLowerCase())) p = normalizePath(`${dir}/${fileSafe(base)} (${i++}).md`);
    const yaml = ['---', ...lines.map(([k, v]) => (v === null || v === undefined || v === '' ? `${k}:` : `${k}: ${yamlValue(v)}`)), '---', ''].join('\n');
    const f = await this.app.vault.create(p, yaml);
    if (this.madeNow) this.madeNow.push(p); // setup takes these back if it stops halfway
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
// Dashboard blocks:  ```tracker\n<kind>\n```
// =====================================================================
const MONEY_KINDS = new Set(['wallet', 'finance-checks', 'finance-home', 'accounts', 'budget', 'report-summary', 'category-trend', 'cashflow', 'cashflow-chart', 'txn-history', 'bills', 'goals']);
class HQBlock extends MarkdownRenderChild {
  constructor(el, plugin, kind, ctx, opts) { super(el); this.plugin = plugin; this.kind = kind; this.ctx = ctx; this.opts = opts || {}; }
  onload() {
    this.plugin.views.add(this);
    const el = this.containerEl, note = (e) => { if (e.target.dataset && e.target.dataset.hqKey) { this.typedIn = e.target; this.typedAt = e.key === 'Enter' || e.key === 'Escape' ? 0 : Date.now(); } };
    for (const ev of ['keydown', 'input']) el.addEventListener(ev, note, { capture: true });
    this.render();
  }
  onunload() { this.plugin.views.delete(this); window.clearTimeout(this.later); }
  // Someone is typing in a field here. A half-typed date cannot be put back after a redraw, so it is left alone until they move on.
  typing() {
    const x = this.typedIn; if (!x || !this.typedAt || (x.ownerDocument || activeDocument).activeElement !== x) return false;
    return x.type === 'date' || Date.now() - this.typedAt < 1000;
  }
  render() {
    const el = this.containerEl;
    if (this.typing()) { window.clearTimeout(this.later); this.later = window.setTimeout(() => this.render(), 250); return; }
    const focus = keepFocus(el), folds = keepFolds(el), place = keepPlace(el);
    this.draw(el);
    try { dimZeros(el); } catch (e) { /* display only */ }
    folds(); focus(); place();
  }
  draw(el) {
    el.empty(); el.addClass('hq-block');
    const res = this.plugin.result;
    if (!res) { el.createDiv({ cls: 'hq-muted', text: 'Working out the figures…' }); return; }
    refreshTones(this.plugin);
    // No known grading scale: the header shows the banner, and the other sections show nothing rather than a guess
    // Money needs no grading scale, so it still shows when setup was put off
    if (this.kind !== 'header' && shareBlind(this.plugin) && !(setupSkipped(this.plugin) && MONEY_KINDS.has(this.kind))) return;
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


// Redrawing a section replaces its contents. These two put the reader back where they were:
// keyboard focus on the same control (with any unsaved text), and folds as they had them.
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]';
const controlName = (x) => [x.tagName, x.getAttribute('aria-label') || x.textContent || ''].join('|').replace(/Mark (not )?done/, 'Done');
function keepFocus(el) {
  const doc = el.ownerDocument || activeDocument, ae = doc.activeElement;
  // Text typed in other fields of an unfinished row, such as a name while the date is being picked
  const drafts = Array.from(el.querySelectorAll('input[data-hq-key]')).filter((x) => x !== ae && x.dataset.hqDirty === '1' && x.value !== x.dataset.hqOrig).map((x) => [x.dataset.hqKey, x.value]);
  const keep = () => { if (!drafts.length) return; const m = new Map(drafts); for (const x of el.querySelectorAll('input[data-hq-key]')) if (m.has(x.dataset.hqKey)) { x.value = m.get(x.dataset.hqKey); x.dataset.hqDirty = '1'; } };
  if (!ae || !el.contains(ae)) return keep;
  const all = Array.from(el.querySelectorAll(FOCUSABLE)), at = all.indexOf(ae), name = controlName(ae), key = ae.dataset.hqKey, cls = ae.classList[0];
  const nth = all.filter((x) => controlName(x) === name).indexOf(ae), nthCls = all.filter((x) => x.classList[0] === cls).indexOf(ae);
  const typed = 'value' in ae && ae.tagName !== 'BUTTON' ? { value: ae.value, dirty: ae.dataset.hqDirty === '1' || (ae.dataset.hqOrig !== undefined && ae.value !== ae.dataset.hqOrig) } : null;
  if (typed) try { typed.s = ae.selectionStart; typed.e = ae.selectionEnd; } catch (e) { /* number inputs */ }
  return () => {
    keep();
    if (at < 0 || el.contains(doc.activeElement)) return;
    const now = Array.from(el.querySelectorAll(FOCUSABLE)), peers = now.filter((x) => x.classList[0] === cls);
    const n = (key ? now.find((x) => x.dataset.hqKey === key) : now.filter((x) => controlName(x) === name)[nth]) || peers[Math.min(nthCls, peers.length - 1)];
    if (!n) return;
    // Only into the very same field: a neighbour may hold a real score, and the next click would save this over it
    const same = !!key && n.dataset.hqKey === key && n.tagName === ae.tagName;
    if (typed && same && typed.dirty) { n.value = typed.value; n.dataset.hqDirty = '1'; }
    n.focus({ preventScroll: true });
    if (typed && same) try {
      if (typed.s !== null && typed.s !== undefined) n.setSelectionRange(typed.s, typed.e);
      // A number field cannot say what was selected. Untouched, it is selected again, or the next digits would be added to the old number.
      else if (!typed.dirty && n.type === 'number') n.select();
    } catch (e) { /* no selection to put back */ }
  };
}
// The field being used stays at the same height on screen when rows are added above it
function keepPlace(el) {
  const doc = el.ownerDocument || activeDocument, ae = doc.activeElement;
  if (!ae || !ae.dataset || !ae.dataset.hqKey || !el.contains(ae)) return () => {};
  const was = ae.getBoundingClientRect().top, sc = el.closest('.markdown-preview-view, .markdown-source-view .cm-scroller');
  return () => { const x = doc.activeElement; if (sc && x && x.dataset && x.dataset.hqKey === ae.dataset.hqKey && el.contains(x)) sc.scrollTop += x.getBoundingClientRect().top - was; };
}
function keepFolds(el) {
  const name = (d) => ((d.querySelector('summary') || {}).textContent || '').replace(/[\d.,]+/g, '#');
  const open = new Set(Array.from(el.querySelectorAll('details[open]')).map(name));
  return () => { if (open.size) for (const d of el.querySelectorAll('details')) if (open.has(name(d))) d.open = true; };
}

// Watch for Obsidian tables and Full Calendar, in every window. Anything else that changes is ignored,
// so typing in a note costs one cheap check.
const TABLES = '.bases-view, .fc';
function watchTables(plugin) {
  const docs = new Map(); let timer = 0;
  const tick = () => { timer = 0; for (const d of docs.keys()) if (d.querySelector(TABLES)) try { polishBases(d.body); markCalendarDone(plugin, d.body); } catch (e) { console.warn('Launo: display polish', e); } };
  plugin.tickDecor = () => { if (!timer) timer = window.setTimeout(tick, 120); };
  const touches = (n) => n.nodeType === 1 && (n.closest(TABLES) || n.querySelector(TABLES));
  const add = (d) => {
    if (docs.has(d)) return;
    const obs = new MutationObserver((list) => { if (list.some((m) => touches(m.target) && (m.target.closest(TABLES) || Array.from(m.addedNodes).some(touches)))) plugin.tickDecor(); });
    obs.observe(d.body, { childList: true, subtree: true }); docs.set(d, obs);
    const inside = (e) => { if (e.target.closest && e.target.closest(TABLES)) plugin.tickDecor(); };
    plugin.registerDomEvent(d, 'scroll', inside, { capture: true, passive: true });
    if (plugin.app.isMobile) plugin.registerDomEvent(d, 'scroll', tuckAdd, { capture: true, passive: true });
    plugin.registerDomEvent(d, 'change', inside, { capture: true });
  };
  add(plugin.app.workspace.containerEl.ownerDocument); // the main window, even if a pop-out has the focus
  plugin.registerEvent(plugin.app.workspace.on('window-open', (w) => add(w.doc)));
  plugin.registerEvent(plugin.app.workspace.on('window-close', (w) => { const o = docs.get(w.doc); if (o) o.disconnect(); docs.delete(w.doc); }));
  plugin.register(() => { for (const o of docs.values()) o.disconnect(); if (timer) window.clearTimeout(timer); });
  plugin.tickDecor();
}

// ---------- application shell ----------
const NAV = [
  ['Home', 'Home.md'], ['Courses', 'Academics/Courses.md'], ['Calendar', 'Academics/Calendar.md'],
  ['Tasks', 'Academics/Tasks.md'], ['Money', 'Finance/Finance Overview.md'],
];
// The sections of Money. The other tabs have one page each.
const MONEY_TABS = [
  ['Overview', 'Finance/Finance Overview.md'], ['Transactions', 'Finance/Transactions.md'], ['Budget', 'Finance/Budget.md'], ['Bills', 'Finance/Bills & Recurring.md'],
  ['Goals', 'Finance/Savings Goals.md'], ['Accounts', 'Finance/Accounts.md'], ['Reports', 'Finance/Reports.md'],
];
function sectionOf(path) {
  if (path === 'Home.md' || path === 'Review.md') return 'Home';
  if (path === 'Academics/Calendar.md') return 'Calendar';
  if (path === 'Academics/Tasks.md' || path === 'Inbox.md') return 'Tasks';
  if (path.startsWith('Academics/')) return 'Courses';
  if (path.startsWith('Finance/')) return 'Money';
  return null;
}
// Older page notes carry subtitles that only say the title again. They are not drawn.
const OLD_SUBTITLES = new Set(['Things that need a decision', 'Class work, exams, bills and to-dos', 'Terms, courses, grading and assessments', 'Graded work and personal to-dos',
  'Balances worked out from your transactions', 'Recurring bills and subscriptions', 'Monthly limits per category', 'What you can spend, and where it went', 'Month by month: what came in, what went out, and where it went',
  'Money set aside stays in its account but is not free to spend', 'Search, filter, or click one to edit']);
// The logo from docs/brand/launo-icon.svg, on the 100 by 100 grid Obsidian draws icons on
const LAUNO_ICON = '<g transform="scale(1.0417)" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect width="96" height="96" rx="22" fill="#FF5B35" stroke="none"/><path d="M33 21V66" stroke="#FFF6EC" stroke-width="13"/><path d="M33 68C41 57 47 60 53 65S66 71 73 60" stroke="#FF5B35" stroke-width="22"/><path d="M33 69C41 58 47 61 53 66S66 72 73 61" stroke="#2A1140" stroke-width="13"/></g>';
const NAV_ICONS = { Home: 'home', Courses: 'graduation-cap', Calendar: 'calendar', Tasks: 'list-checks', Money: 'wallet', Guide: 'book-open' };
function navItem(plugin, parent, label, path, active, cls) {
  const a = parent.createEl('a', { cls: 'hq-nav-item' + (active ? ' is-active' : '') + (cls ? ' ' + cls : ''), href: '#', attr: { 'aria-current': active ? 'page' : null } });
  setIcon(a.createSpan({ attr: { 'aria-hidden': 'true' } }), NAV_ICONS[label]); a.createSpan({ text: label });
  openLink(plugin, a, path);
  return a;
}
// What the Add button offers, most likely first
function addChoices(section) {
  const more = { Courses: ['assessment', 'course'], Money: ['income', 'transfer', 'bill', 'goal', 'account', 'category'] }[section] || [];
  return section === 'Money' ? ['expense', ...more, 'task'] : section === 'Courses' ? [...more, 'task', 'expense'] : section === 'Home' ? ['task', 'expense', 'income'] : ['task', 'expense', ...more];
}
// Phone: one Add button above Obsidian's toolbar. It belongs to the pane, not to a section,
// because Obsidian takes sections off the page while they are scrolled out of view.
function syncAddButton(plugin) {
  const ws = plugin.app.workspace; if (!ws.getLeavesOfType) return;
  for (const leaf of ws.getLeavesOfType('markdown')) {
    const v = leaf.view, host = v && v.containerEl; if (!host) continue;
    const path = v.file ? pageOf(v.file.path) : '', want = !!plugin.app.isMobile && path in PAGES && path !== 'Guide.md' && !!sectionOf(path);
    const old = host.querySelector(':scope > .hq-fab');
    if (old && (!want || old.dataset.hqPage !== path)) old.remove();
    if (old && old.hasClass('is-away')) { // switching to a short view sends no scroll event
      const s = Array.from(host.querySelectorAll('.markdown-preview-view, .cm-scroller')).find((x) => x.offsetHeight);
      if (!s || s.scrollTop < 24 || s.scrollHeight - s.clientHeight - s.scrollTop < 24) old.removeClass('is-away');
    }
    if (!want || (old && old.isConnected)) continue;
    const f = host.createDiv({ cls: 'hq-fab', attr: { 'data-hq-page': path } });
    const b = f.createEl('button', { attr: { 'aria-haspopup': 'menu' } });
    setIcon(b.createSpan({ cls: 'hq-btn-icon', attr: { 'aria-hidden': 'true' } }), 'plus'); b.createSpan({ text: 'Add' });
    b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const m = new Menu();
      for (const A of addChoices(sectionOf(path)).map((k) => ACTIONS[k]).filter(Boolean)) menuItem(m, A[0], A[1], () => A[2](plugin));
      const r = b.getBoundingClientRect(); m.showAtPosition({ x: r.left, y: r.top });
    });
  }
}
// Scrolling down tucks the Add button away so it covers nothing. Scrolling up, or reaching either end, brings it back.
function tuckAdd(e) {
  const s = e.target; if (!s || !s.closest || !s.matches('.markdown-preview-view, .cm-scroller')) return;
  const host = s.closest('.workspace-leaf-content'), f = host && host.querySelector('.hq-fab'); if (!f) return;
  const y = s.scrollTop, was = Number(f.dataset.hqY) || 0, end = s.scrollHeight - s.clientHeight - y < 24;
  if (y < 24 || end) f.removeClass('is-away'); else if (Math.abs(y - was) < 6) return; else f.toggleClass('is-away', y > was);
  f.dataset.hqY = String(y);
}
function openCalendar(plugin) { plugin.open('Academics/Calendar.md'); }
const ACTIONS = {
  task: ['Add task', 'plus', (p) => new TaskModal(p).open()],
  transaction: ['Add transaction', 'plus', (p) => new TransactionModal(p).open()],
  bill: ['Add bill', 'plus', (p) => new BillModal(p).open()],
  goal: ['Add goal', 'plus', (p) => new GoalModal(p).open()],
  calendar: ['Reschedule', 'calendar-days', (p) => openCalendar(p)],
  expense: ['Add expense', 'plus', (p) => new PrefilledTxnModal(p, { type: 'Expense', date: todayStr() }, 'Add expense').open()],
  income: ['Add income', 'plus', (p) => new PrefilledTxnModal(p, { type: 'Income', date: todayStr() }, 'Add income').open()],
  transfer: ['Move between accounts', 'arrow-right-left', (p) => new PrefilledTxnModal(p, { type: 'Transfer', date: todayStr() }, 'Transfer').open()],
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
    const nav = el.createEl('nav', { cls: 'hq-nav', attr: { 'aria-label': 'Launo' } });
    for (const [label, p] of NAV) navItem(plugin, nav, label, p, section === label);
    navItem(plugin, nav, 'Guide', 'Guide.md', path === 'Guide.md', 'hq-nav-end');
    try { shareBanner(el, plugin); } catch (e) { console.error(e); }
    if (section === 'Money') {
      const t = el.createEl('nav', { cls: 'hq-tabs', attr: { 'aria-label': 'Money' } });
      for (const [label, p] of MONEY_TABS) openLink(plugin, t.createEl('a', { cls: 'hq-tab' + (p === path ? ' is-active' : ''), text: label, href: '#', attr: { 'aria-current': p === path ? 'page' : null } }), p);
      // On a phone the row scrolls sideways; the page you are on is always in view
      const on = t.querySelector && t.querySelector('.is-active'); const show = () => { if (t.scrollWidth > t.clientWidth) t.scrollLeft += on.getBoundingClientRect().left - t.getBoundingClientRect().left - (t.clientWidth - on.offsetWidth) / 2; };
      if (on) { window.requestAnimationFrame(show); window.setTimeout(show, 150); }
    }

    const bar = el.createDiv({ cls: 'hq-head' });
    const txt = bar.createDiv({ cls: 'hq-head-text' });
    const blind = shareBlind(plugin);
    const fill = (s) => (s || '').replace('{school}', CFG.schoolName || '')
      .replace('{term}', ((activeTerm(plugin, res) || {}).term) || 'This term')
      .replace('{status}', () => (blind ? 'Home' : homeHeadline(plugin, res).title))
      .replace('{date}', fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
      .replace(/^\s*·\s*|\s*·\s*$/g, '');
    let title = fill(opts.title) || (path.split('/').pop() || '').replace(/\.md$/, '');
    let subtitle = opts.subtitle && !OLD_SUBTITLES.has(opts.subtitle.trim()) ? fill(opts.subtitle) : '';
    if (/\{status\}/.test(opts.title || '') && !subtitle && !blind) subtitle = homeHeadline(plugin, res).sub;
    if (path === 'Finance/Finance Overview.md' && title === 'Finance') title = 'Money';
    if (path === 'Academics/Academics.md' && title === 'Academics') { title = 'Progress'; subtitle = ''; }
    if (path === 'Review.md' && title === 'Review') title = 'Needs a look';
    if (path === 'Academics/Courses.md' && title === 'Courses' && !blind) { const h = coursesHeadline(plugin, res); title = h.title; subtitle = subtitle || h.sub; }
    txt.createEl('h1', { cls: 'hq-title', text: title });
    if (subtitle && subtitle !== title) txt.createDiv({ cls: 'hq-subtitle', text: subtitle });
    // At most two buttons, the last one the usual next step
    let acts = (opts.actions || '').split(',').map((x) => x.trim()).filter((a) => ACTIONS[a]);
    const R = plugin.records;
    if (path === 'Home.md' && !R.terms.length && !R.courses.length && !R.accounts.length) acts = []; // setup is the one next step
    // Before the first course or account, the page itself offers the one next step
    if (['Academics/Courses.md', 'Academics/Academics.md', 'Academics/Tasks.md'].includes(path) && !R.courses.length) acts = [];
    if (section === 'Money' && !R.accounts.length) acts = [];
    if (path === 'Home.md') acts = acts.slice().reverse().sort((a, b) => (a === 'task') - (b === 'task'));
    if (path === 'Academics/Courses.md' && R.courses.length && !acts.includes('assessment')) acts.push('assessment');
    // On every Money page the usual next step is the same one, in the same place
    else if (acts.includes('transaction')) acts = acts.filter((a) => a !== 'transaction').concat('transaction');
    else if (acts.length === 2 && path !== 'Home.md') acts.reverse();
    if (acts.length) { const box = bar.createDiv({ cls: 'hq-actions' }); acts.slice(-2).forEach((a, i, l) => actionButton(box, ACTIONS[a][0], i === l.length - 1 ? 'plus' : null, () => ACTIONS[a][2](plugin), i === l.length - 1)); }
    syncAddButton(plugin);
  },
};


// =====================================================================
// Quick-add forms
// =====================================================================
function options(records, key) { return records.map((r) => [r, r.fm[key] || r.path.split('/').pop().replace(/\.md$/, '')]).sort((a, b) => String(a[1]).localeCompare(String(b[1]))); }
