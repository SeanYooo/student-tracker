// A minimal in-memory stand-in for the parts of the Obsidian API the plugin uses.
// Only for test/smoke.js: enough to draw every section and create, edit and trash notes.
'use strict';

class El {
  constructor(tag, o) {
    this.tagName = String(tag || 'div').toUpperCase(); this.children = []; this.attrs = {}; this.classes = new Set(); this._text = '';
    this.dataset = {}; this.style = { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' }; this.value = ''; this.parent = null;
    const self = this;
    this.classList = { contains: (c) => self.classes.has(c), toggle: (c, on) => self.toggleClass(c, on === undefined ? !self.classes.has(c) : on), add: (c) => self.addClass(c), remove: (c) => self.removeClass(c) };
    if (o) this._apply(o);
  }
  _apply(o) {
    if (typeof o === 'string') { this.addClass(o); return; }
    if (o.cls) String(o.cls).split(/\s+/).filter(Boolean).forEach((c) => this.classes.add(c));
    if (o.text !== undefined && o.text !== null) this._text = String(o.text);
    if (o.attr) for (const [k, v] of Object.entries(o.attr)) if (v !== null && v !== undefined) this.attrs[k] = String(v);
    if (o.type) this.type = o.type;
    if (o.value !== undefined) this.value = o.value;
    if (o.href) this.attrs.href = o.href;
  }
  createEl(tag, o) { const e = new El(tag, o); e.parent = this; this.children.push(e); return e; }
  createDiv(o) { return this.createEl('div', o); }
  createSpan(o) { return this.createEl('span', o); }
  appendText(t) { this.children.push({ text: () => String(t) }); }
  setText(t) { this._text = String(t); this.children = []; }
  empty() { this.children = []; this._text = ''; }
  text() { return this._text + this.children.map((c) => c.text()).join(' '); }
  get textContent() { return this.text(); }
  addClass(...c) { c.forEach((x) => this.classes.add(x)); }
  removeClass(...c) { c.forEach((x) => this.classes.delete(x)); }
  toggleClass(c, on) { if (on) this.classes.add(c); else this.classes.delete(c); }
  hasClass(c) { return this.classes.has(c); }
  setAttr(k, v) { if (v === null || v === undefined) delete this.attrs[k]; else this.attrs[k] = String(v); }
  setAttribute(k, v) { this.setAttr(k, v); }
  getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(ev, f) { ((this.listeners = this.listeners || {})[ev] = this.listeners[ev] || []).push(f); }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  closest() { return null; }
  contains() { return false; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  insertAdjacentElement(_, e) { if (this.parent) this.parent.children.push(e); }
  getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; }
  focus() {} select() {} blur() {} scrollIntoView() {} setSelectionRange() {}
  get offsetWidth() { return 800; }
}

const store = {};
const storage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };

class TFile { constructor(path) { this.path = path; this.name = path.split('/').pop(); this.basename = this.name.replace(/\.md$/, ''); this.extension = (this.name.split('.').pop() || ''); } }
class TFolder { constructor(path) { this.path = path; } }

function parseYaml(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  const fm = {};
  if (!m) return { fm, body: text };
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':'); if (i < 0) continue;
    const k = line.slice(0, i).trim(), raw = line.slice(i + 1).trim();
    let v;
    if (raw === '') v = null; else if (raw === 'true' || raw === 'false') v = raw === 'true';
    else if (/^-?\d+(\.\d+)?$/.test(raw)) v = Number(raw); else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) v = raw;
    else { try { v = JSON.parse(raw); } catch (e) { v = raw; } }
    fm[k] = v;
  }
  return { fm, body: m[2] };
}

// Text of a note, built from its properties the way Obsidian would save them
const toText = (x) => x.raw !== undefined ? x.raw : (Object.keys(x.fm).length ? `---\n${Object.entries(x.fm).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n')}\n---\n` : '') + x.body;
// Enough YAML for the settings note: key: value, and lists of "- value"
function parseYamlBlock(t) {
  const out = {}; let key = null;
  const val = (raw) => { if (raw === '') return null; if (raw === '[]') return []; if (raw === 'true' || raw === 'false') return raw === 'true'; if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw); if (/^["[{]/.test(raw)) return JSON.parse(raw); return raw; };
  for (const line of t.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const li = /^\s*- ?(.*)$/.exec(line); if (li && key) { if (!Array.isArray(out[key])) out[key] = []; out[key].push(val(li[1].trim())); continue; }
    const m = /^([\w-]+):(.*)$/.exec(line); if (!m) throw new Error('bad yaml: ' + line);
    key = m[1]; out[key] = val(m[2].trim());
  }
  return out;
}

class Vault {
  getName() { return "Test"; }
  constructor() { this.map = new Map(); this.folders = new Set(); this.data = new Map(); this.writes = []; }
  files() { return [...this.map.values()].map((x) => x.file); }
  add(p, fm, body) { const f = new TFile(p); this.map.set(p, { file: f, fm: fm || {}, body: body || '' }); return f; }
  getAbstractFileByPath(p) { if (this.map.has(p)) return this.map.get(p).file; if (this.folders.has(p)) return new TFolder(p); return null; }
  getMarkdownFiles() { return this.files().filter((f) => f.extension === 'md'); }
  async createFolder(p) { this.folders.add(p); }
  async create(p, text) { if (this.map.has(p)) throw new Error('exists: ' + p); const { fm, body } = parseYaml(text); const f = this.add(p, fm, body); this.map.get(p).raw = text; this.writes.push(p); return f; }
  async read(f) { return toText(this.map.get(f.path)); }
  async process(f, fn) { const x = this.map.get(f.path); x.raw = fn(toText(x)); this.writes.push(f.path); return x.raw; }
  async append(f, t) { this.map.get(f.path).body += t; }
  async cachedRead(f) { return this.map.get(f.path).body; }
  async modify(f, t) { this.map.get(f.path).body = t; }
  on() { return {}; }
  get adapter() { const d = this.data; return { exists: async (p) => d.has(p), read: async (p) => d.get(p), write: async (p, t) => { d.set(p, t); } }; }
}

let lastConfirm = null;
function attach(plugin, vault) {
  const mc = {
    getFileCache: (f) => { const x = vault.map.get(f.path); return x ? { frontmatter: x.fm } : null; },
    getFirstLinkpathDest: (t) => { const p = t.endsWith('.md') ? t : t + '.md'; if (vault.map.has(p)) return vault.map.get(p).file; return vault.files().find((f) => f.basename === t) || null; },
    on() { return {}; },
  };
  plugin.app = {
    vault, metadataCache: mc,
    fileManager: {
      processFrontMatter: async (f, fn) => { const x = vault.map.get(f.path); fn(x.fm); delete x.raw; vault.writes.push(f.path); },
      trashFile: async (f) => { vault.map.delete(f.path); },
      renameFile: async (f, np) => { const x = vault.map.get(f.path); vault.map.delete(f.path); const nf = new TFile(np); vault.map.set(np, { file: nf, fm: x.fm, body: x.body }); },
    },
    workspace: { containerEl: { get ownerDocument() { return global.document; } }, on() { return {}; }, onLayoutReady() {}, getActiveViewOfType: () => null, getLeaf: () => ({ openFile() {} }), openLinkText() {}, iterateAllLeaves() {}, getActiveFile: () => null },
    plugins: { plugins: {} }, commands: { commands: {}, executeCommandById() {} },
  };
  plugin.saved = null;
  plugin.loadData = async () => plugin.disk || null;
  plugin.saveData = async (d) => { plugin.saved = JSON.parse(JSON.stringify(d)); plugin.disk = plugin.saved; };
}

class Plugin {
  addCommand() {} addRibbonIcon() {} addSettingTab() {} registerMarkdownCodeBlockProcessor() {} registerEvent() {} register() {} registerInterval() {} registerDomEvent() {}
}
class Modal { constructor(app) { this.app = app; this.contentEl = new El('div'); this.titleEl = new El('div'); this.modalEl = new El('div'); this.scope = { register() {} }; } open() { if (this.o && this.o.run) lastConfirm = this.o; } close() {} }
class FuzzySuggestModal extends Modal { setPlaceholder() {} }
class Component { constructor() { this.inputEl = new El('input'); } setValue() { return this; } getValue() { return ''; } onChange() { return this; } setPlaceholder() { return this; } addOption() { return this; } setButtonText() { return this; } onClick() { return this; } setCta() { return this; } setIcon() { return this; } setTooltip() { return this; } setDisabled() { return this; } }
class Setting {
  constructor() {}
  setName() { return this; } setDesc() { return this; } setHeading() { return this; }
  addText(cb) { cb(new Component()); return this; } addTextArea(cb) { cb(new Component()); return this; } addDropdown(cb) { cb(new Component()); return this; }
  addToggle(cb) { cb(new Component()); return this; } addButton(cb) { cb(new Component()); return this; } addExtraButton(cb) { cb(new Component()); return this; }
}
class Notice { constructor(m, ms) { if (Notice.onMake) Notice.onMake(this, ms); this.message = m; this.noticeEl = new El('div'); } hide() {} }
class Menu { addItem(cb) { const it = { setTitle: () => it, setIcon: () => it, onClick: () => it, setChecked: () => it, setWarning: () => it, setDisabled: () => it }; cb(it); return this; } addSeparator() {} showAtPosition() {} showAtMouseEvent() {} }
class MarkdownRenderChild { constructor(el) { this.containerEl = el; } }
class PluginSettingTab { constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = new El('div'); } }

module.exports = {
  Platform: { isMacOS: true },
  El, Vault, TFile, attach, storage, get lastConfirm() { return lastConfirm; },
  Plugin, Modal, FuzzySuggestModal, Menu, Notice, Setting, MarkdownRenderChild, MarkdownView: class {}, PluginSettingTab,
  normalizePath: (p) => p.replace(/\/+/g, '/'), debounce: (f) => f, setIcon() {}, addIcon() {}, parseYaml: parseYamlBlock, requestUrl: (o) => module.exports.net(o), net: async () => { throw new Error('no network'); },
};
