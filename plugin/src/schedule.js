// =====================================================================
// Class schedule: the weekly classes behind the Calendar, the reminders
// and the copy kept in another calendar. Everything is worked out from a
// course's class_times and its term's dates, so there is nothing else to
// enter and nothing that can fall out of step.
//   no_class: [dates]        days this class does not meet
//   class_reminders: false   no reminders for this course
// =====================================================================
const REMIND = [[0, 'Off'], [5, '5 minutes before'], [10, '10 minutes before'], [15, '15 minutes before'], [30, '30 minutes before']];
const CLASS_FILE = 'System/Exports/Launo classes.ics', GOOGLE_CAL = 'Launo classes';
// Minutes, kept on this device: a phone and a laptop can differ. 10 until something else is chosen.
const remindLead = () => { const v = store.get('remind'), n = Number(v); return v === null || v === '' || !REMIND.some(([m]) => m === n) ? 10 : n; };
const remindsFor = (c) => c.fm.class_reminders !== false;
// A course whose term has no dates only counts while its term is the active one
function runningCourses(plugin) {
  const terms = new Map(plugin.records.terms.map((t) => [t.path, t.fm]));
  return plugin.records.courses.filter((c) => { const t = terms.get(courseTerm(c)); return !blank(c.fm.class_times) && (inActiveTerm(plugin, c) || !!(t && t.start && t.end)); });
}

// ---------- the weekly classes as repeating events ----------
// Classes at the same time and place are one event that repeats on several days. A repeating event has to end,
// so a term without both dates is returned in `undated` instead of being guessed.
function classSeries(plugin, now = new Date()) {
  const today = HQCore.parseDate(HQCore.ymd(now)), terms = new Map(plugin.records.terms.map((t) => [t.path, t.fm])), list = [], undated = [];
  for (const c of plugin.records.courses) {
    if (['Withdrawn', 'Completed'].includes(c.fm.status)) continue;
    const { meetings } = HQCore.parseMeetings(c.fm.class_times); if (!meetings.length) continue;
    const t = terms.get(courseTerm(c)) || {}, from = HQCore.parseDate(t.start), to = HQCore.parseDate(t.end);
    if (!from || !to) { if (inActiveTerm(plugin, c)) undated.push(c); continue; }
    if (to < today) continue;
    const by = new Map();
    for (const m of meetings) { const k = [m.start, m.end, m.room].join('|'); if (!by.has(k)) by.set(k, { start: m.start, end: m.end, room: m.room, days: [] }); if (!by.get(k).days.includes(m.day)) by.get(k).days.push(m.day); }
    for (const g of by.values()) {
      const days = g.days.sort((a, b) => a - b), at = (n) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + n);
      let n = 0; while (n < 7 && !days.includes(at(n).getDay())) n++;
      if (at(n) > to) continue;
      // Cancelled days and the term's breaks, as the dates this class would have met
      const gone = new Set(HQCore.dateList(c.fm.no_class)), off = []; let met = 0;
      for (let i = n; at(i) <= to && i < 800; i++) { const d = at(i), k = HQCore.ymd(d); if (!days.includes(d.getDay())) continue; if (gone.has(k) || HQCore.breakOn(t, k)) off.push(k); else met++; }
      if (!met) continue;
      list.push({ path: c.path, code: String(c.fm.course_code || baseName(c.path)), title: String(c.fm.course_title || ''), room: g.room || String(c.fm.room || ''), days, start: g.start, end: g.end, first: HQCore.ymd(at(n)), last: HQCore.ymd(to), off, remind: remindsFor(c) });
    }
  }
  return { list, undated };
}
// A short fingerprint: the same class always gets the same one, on every device
function shortHash(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}
const seriesKey = (s, lead) => shortHash(JSON.stringify([s.path, s.code, s.title, s.room, s.days, s.start, s.end, s.first, s.last, s.off, s.remind ? lead : 0]));
const scheduleKey = (list, lead) => (list.length ? shortHash(list.map((s) => seriesKey(s, lead)).sort().join()) : 'none');
// "2026-08-10" and 570 minutes to 20260810T093000. A class that ends at midnight ends on the next day.
function stampAt(day, mins) { const d = HQCore.parseDate(day), two = (n) => String(n).padStart(2, '0'), x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + Math.floor(mins / 1440)), m = mins % 1440; return `${HQCore.ymd(x).replace(/-/g, '')}T${two(Math.floor(m / 60))}${two(m % 60)}00`; }
const DAY2 = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const seriesName = (s) => (s.title ? `${s.code} ${s.title}` : s.code);

// ---------- calendar file (iCalendar, RFC 5545) ----------
// Times carry no time zone: 9:30 stays 9:30 through a clock change, the way a class does.
function classFile(list, lead, now = new Date()) {
  const esc = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Launo//Classes//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${GOOGLE_CAL}`];
  const made = now.toISOString().replace(/[-:]|\.\d+/g, '');
  for (const s of list) {
    out.push('BEGIN:VEVENT', `UID:${seriesKey(s, lead)}@launo`, `DTSTAMP:${made}`, `DTSTART:${stampAt(s.first, s.start)}`, `DTEND:${stampAt(s.first, s.end)}`, `RRULE:FREQ=WEEKLY;UNTIL=${stampAt(s.last, 1439)};BYDAY=${s.days.map((d) => DAY2[d]).join(',')}`);
    if (s.off.length) out.push(`EXDATE:${s.off.map((d) => stampAt(d, s.start)).join(',')}`);
    out.push(`SUMMARY:${esc(seriesName(s))}`); if (s.room) out.push(`LOCATION:${esc(s.room)}`);
    if (lead && s.remind) out.push('BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:-PT${lead}M`, `DESCRIPTION:${esc(`${s.code} in ${lead} minutes`)}`, 'END:VALARM');
    out.push('END:VEVENT');
  }
  out.push('END:VCALENDAR');
  // Lines longer than 75 bytes continue on the next one, never in the middle of a character
  const fold = (l) => { let row = '', n = 0; const rows = []; for (const ch of l) { const c = ch.codePointAt(0), w = c < 128 ? 1 : c < 2048 ? 2 : c < 65536 ? 3 : 4; if (n + w > 74) { rows.push(row); row = ' '; n = 1; } row += ch; n += w; } rows.push(row); return rows.join('\r\n'); };
  return out.map(fold).join('\r\n') + '\r\n';
}
async function saveClassFile(plugin, list) {
  const lead = remindLead(), text = classFile(list, lead), v = plugin.app.vault; let folder = '';
  for (const part of CLASS_FILE.split('/').slice(0, -1)) { folder = folder ? `${folder}/${part}` : part; if (!v.getAbstractFileByPath(folder)) await v.createFolder(folder); }
  const old = v.getAbstractFileByPath(CLASS_FILE);
  if (old instanceof TFile) await v.process(old, () => text); else await v.create(CLASS_FILE, text);
  store.set('class-file', JSON.stringify(list.map((s) => [seriesKey(s, lead), s.last]))); return text;
}
// Hands the file to the device: Calendar opens it on a Mac or PC, the share sheet on a phone
async function openClassFile(plugin, list) {
  const text = await saveClassFile(plugin, list), nav = window.navigator;
  if (plugin.app.isMobile && nav && nav.canShare && typeof File !== 'undefined') {
    const f = new File([text], 'Launo classes.ics', { type: 'text/calendar' });
    if (nav.canShare({ files: [f] })) { try { await nav.share({ files: [f] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  }
  if (plugin.app.openWithDefaultApp) await plugin.app.openWithDefaultApp(CLASS_FILE);
  else new Notice(`Saved as ${CLASS_FILE}. Open it with your calendar app.`, 8000);
}
// The file was handed over before, and the classes are different now. A class that simply ended is not a change.
function fileIsOld(list, now = new Date()) {
  let was = null; try { was = JSON.parse(store.get('class-file') || 'null'); } catch (e) { /* made by an older version */ }
  if (!Array.isArray(was) || !list.length) return false;
  const today = HQCore.ymd(now), a = was.filter(([, last]) => last >= today).map(([k]) => k).sort().join(), b = list.map((s) => seriesKey(s, remindLead())).sort().join();
  return a !== b;
}

// ---------- reminders ----------
// Checked a few times a minute while Obsidian is open. After the computer wakes, a class still to come is announced
// with the minutes that are really left; one that has started is not.
function dueReminders(plugin, now = new Date()) {
  const lead = remindLead(); if (!lead || !plugin.records) return [];
  const minute = Math.floor(now / 60000) * 60000, mins = now.getHours() * 60 + now.getMinutes(), out = [], seen = new Set(), list = runningCourses(plugin).filter(remindsFor);
  for (const i of [0, 1]) {
    if (i && mins + lead + 60 < 1440) break; // tomorrow only matters just before midnight
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    for (const c of HQCore.classesOn(list, d, plugin.records.terms)) {
      // Real minutes, so the nights the clocks change are right too
      const wait = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, c.start) - minute) / 60000), key = `${HQCore.ymd(d)}|${c.path}|${c.start}`;
      if (wait >= 0 && wait <= lead && !seen.has(key)) { seen.add(key); out.push(Object.assign({ wait, key }, c)); }
    }
  }
  return out;
}
function checkReminders(plugin, now = new Date()) {
  // The ones on screen keep counting down
  plugin.reminding = (plugin.reminding || []).filter((x) => x.el.isConnected !== false && now < x.at); for (const x of plugin.reminding) x.el.setText(remindTitle(x.code, Math.ceil((x.at - now) / 60000)));
  let told = []; try { told = JSON.parse(store.get('reminded') || '[]'); } catch (e) { /* start again */ }
  const fresh = dueReminders(plugin, now).filter((c) => !told.includes(c.key)); if (!fresh.length) return 0;
  store.set('reminded', JSON.stringify(told.concat(fresh.map((c) => c.key)).slice(-200)));
  for (const c of fresh) remind(plugin, c, now);
  return fresh.length;
}
const remindTitle = (code, wait) => (wait > 0 ? `${code} in ${plural(wait, 'minute')}` : `${code} is starting`);
function remind(plugin, c, now) {
  const at = new Date((Math.floor(now / 60000) + c.wait) * 60000), where = [roomText(c.room), `${clockShort(c.start)} to ${clockShort(c.end)}`].filter(Boolean).join(', ');
  const n = new Notice(createFragment((f) => {
    const el = f.createEl('b', { text: remindTitle(c.code, c.wait) }); plugin.reminding.push({ el, at, code: c.code }); f.createDiv({ text: where });
    const row = f.createDiv({ cls: 'hq-remind-acts' }), act = (text, run) => row.createEl('button', { cls: 'hq-toast-undo', text }).addEventListener('click', (e) => { e.stopPropagation(); n.hide(); run(); });
    act('Open course', () => openCourse(plugin, c.path)); act('Reminder settings', () => new ScheduleModal(plugin).open());
  }), 0);
  // Obsidian 1.16 shows one notice at a time on phones, and one with a time limit holds back all after it, such as an Undo.
  // One without a limit lets them pass, so this one is taken away here instead.
  window.setTimeout(() => n.hide(), Math.max(1, c.wait) * 60000);
  if (n.noticeEl) { n.noticeEl.setAttr('role', 'alert'); n.noticeEl.addClass('hq-toast'); n.noticeEl.addClass('hq-remind'); }
  // Behind other windows, the computer's own notification is the one that gets seen
  try {
    if (!plugin.app.isMobile && window.Notification && !activeDocument.hasFocus()) { const s = new window.Notification(`${c.code} at ${clockShort(c.start)}`, { body: where }); s.onclick = () => { window.focus(); openCourse(plugin, c.path); }; }
  } catch (e) { console.warn('Launo: no system notification', e); }
}
// A day this class does not meet: off the Calendar, no reminder, and left out of the synced copy
async function setNoClass(plugin, path, day, off) {
  const c = plugin.records.courses.find((x) => x.path === path); if (!c) return;
  const when = fmtDate(HQCore.parseDate(day), { month: 'long', day: 'numeric' });
  // Read from the note itself and only this day changed, so two quick ones never undo each other
  const put = async (gone) => {
    const f = fileOf(plugin, path); if (!f) throw new Error('that note is no longer there');
    await plugin.app.fileManager.processFrontMatter(f, (fm) => {
      const was = HQCore.dateList(fm.no_class).filter((x) => x !== day), odd = oddDates(fm.no_class), now = [...(gone ? [...was, day].sort() : was), ...odd]; // anything unreadable is kept as typed
      fm.no_class = now.length ? now : null; });
  };
  try { await put(off); } catch (e) { new Notice('Could not save: ' + e.message); return; }
  toast(off ? `No ${c.fm.course_code} class on ${when}` : `${c.fm.course_code} meets on ${when}`, () => put(!off));
}

// What a note says that is not a date is left as typed
const oddDates = (v) => [].concat(v || []).filter((x) => !HQCore.dateList(x).length), breakLine = (b) => (b.from === b.to ? b.from : `${b.from} to ${b.to}`);
// A holiday or a suspension: every class of that day at once. It is kept on the term, so a course added later has it too.
// "2026-03-10, midterm week" is two parts. A change takes out only the parts it is about, once each; the rest stays as typed.
const offParts = (x) => (typeof x === 'string' ? x.split(/[,;]/).map((p) => p.trim()).filter(Boolean) : [x]);
function dropParts(list, drops) {
  const out = [...list];
  for (const d of drops) { const i = out.findIndex((x) => offParts(x).includes(d)); if (i < 0) continue; const rest = offParts(out[i]); rest.splice(rest.indexOf(d), 1); out.splice(i, 1, ...rest); }
  return out;
}
async function setDayOff(plugin, day, off, classes) {
  const terms = new Set(), loose = new Set(), when = fmtDate(HQCore.parseDate(day), { month: 'long', day: 'numeric' });
  for (const x of classes) { const c = plugin.records.courses.find((r) => r.path === x.path), t = c && courseTerm(c); if (t && fileOf(plugin, t)) terms.add(t); else if (c) loose.add(c.path); }
  // Other entries stay exactly as they were typed, and Undo puts back what this one said
  const taken = new Map(), only = (x) => { const b = HQCore.breaksOf(x); return b.length === 1 && b[0].from === day && b[0].to === day; };
  const write = (path, key, gone) => {
    const f = fileOf(plugin, path); if (!f) throw new Error('that note is no longer there');
    return plugin.app.fileManager.processFrontMatter(f, (fm) => {
      let list = [].concat(fm[key] || []); const same = list.flatMap(offParts).filter(only);
      if (!gone) { taken.set(path, same); list = dropParts(list, same); } else if (!same.length) list = [...list, ...(taken.get(path) || [day])].sort();
      fm[key] = list.length ? list : null;
    });
  };
  const put = async (gone) => { for (const p of terms) await write(p, 'breaks', gone); for (const p of loose) await write(p, 'no_class', gone); };
  try { await put(off); } catch (e) { new Notice('Could not save: ' + e.message); return; }
  toast(off ? `No classes on ${when}` : `Classes are on again on ${when}`, () => put(!off));
}

// ---------- one place for reminders and other calendars ----------
class ScheduleModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; }
  onOpen() { this.titleEl.setText('Class reminders and sync'); this.modalEl.addClass('hq-modal'); this.modalEl.addClass('hq-sched'); this.unwatch = scheduleBox(this.plugin, this.contentEl); }
  onClose() { if (this.unwatch) this.unwatch(); if (this.plugin.google) this.plugin.google.cancel(); this.contentEl.empty(); }
}
// Draws the settings into `el` and again whenever what they say changes. Gives the function that stops it.
function scheduleBox(plugin, el) {
  let last = '';
  const draw = (force) => {
    const G = plugin.google, { list, undated } = classSeries(plugin), lead = remindLead();
    const now = JSON.stringify([scheduleKey(list, lead), undated.map((c) => c.path), lead, fileIsOld(list), G && [G.busy, G.adding, G.on(), G.problem, G.status()]]);
    if (!force && now === last) return; last = now;
    const had = el.contains && el.contains(activeDocument.activeElement); el.empty(); scheduleSettings(plugin, el, () => draw(true));
    const s = had && el.querySelector('select'); if (s) s.focus();
  };
  draw(true); return googleWatch(plugin, () => draw());
}
function scheduleSettings(plugin, c, redraw) {
  const { list, undated } = classSeries(plugin), G = plugin.google, lead = remindLead(), n = list.length;
  new Setting(c).setName('Class reminders').setDesc(plugin.app.isMobile ? 'Shown while Obsidian is open. To be reminded when it is closed, add your classes to your calendar below.' : 'Shown on this device while Obsidian is running. Your calendar can remind you on your phone too.')
    .addDropdown((d) => { for (const [m, l] of REMIND) d.addOption(String(m), l); d.setValue(String(lead)).onChange((v) => { store.set('remind', v); if (G) G.queue(); redraw(); }); if (d.selectEl) d.selectEl.setAttr('aria-label', 'Class reminders'); });
  const quiet = plugin.records.courses.filter((x) => !blank(x.fm.class_times) && inActiveTerm(plugin, x) && !remindsFor(x));
  if (lead && quiet.length) c.createDiv({ cls: 'hq-form-hint', text: `Off for ${joinAnd(quiet.map((x) => x.fm.course_code))}. Change it in Edit course.` });

  if (undated.length) {
    const t = plugin.records.terms.find((x) => x.path === courseTerm(undated[0]));
    const s = new Setting(c).setName('When does the term end?').setDesc(`${joinAnd(undated.map((x) => x.fm.course_code || baseName(x.path)))} can be added to another calendar once the term has dates.`);
    if (t) s.addButton((b) => b.setButtonText('Add term dates').onClick(() => new TermModal(plugin, t).open()));
  }
  if (!n) { if (!undated.length) c.createDiv({ cls: 'hq-form-hint', text: plugin.records.courses.some((x) => inActiveTerm(plugin, x) && !/^(withdrawn|completed)$/i.test(String(x.fm.status || '')) && HQCore.parseMeetings(x.fm.class_times).meetings.length) ? 'There are no classes left to send: the term is over, or every class falls on a break.' : 'Add class times to a course and they can be sent to Google or Apple Calendar from here.' }); if (!(G && G.on())) return; }

  // Google: kept in step by itself where this build can connect, otherwise the file
  if (G && G.can()) {
    const s = new Setting(c).setName('Google Calendar'), on = G.on();
    s.setDesc(G.adding ? 'Adding your classes…' : G.busy ? 'Waiting for you to allow it in your browser…' : on ? G.status() : `Adds a calendar named “${GOOGLE_CAL}” and keeps it up to date. Launo can only see the calendar it makes, not your others. Connect one computer only: your phone and other devices get it from Google.${G.problem ? ` ${G.problem}` : ''}`);
    if (G.adding) { /* a few seconds, nothing to press */ } else if (G.busy) s.addButton((b) => b.setButtonText('Cancel').onClick(() => { G.cancel(); redraw(); }));
    else if (!on) s.addButton((b) => { b.setButtonText('Connect').onClick(() => G.connect()); if (b.setCta) b.setCta(); });
    else s.addButton((b) => b.setButtonText('Sync now').onClick(() => G.sync(true))).addButton((b) => b.setButtonText('Disconnect').onClick(() => G.askDisconnect()));
  } else if (n) {
    new Setting(c).setName('Google Calendar').setDesc(fileIsOld(list) ? 'Your classes have changed since you last made the file. In Google, delete the calendar you imported them into, then import the new file into a new one, so nothing shows twice.' : 'On a computer: make a new calendar in Google, so your classes are easy to replace later. Then save the file and import it into that calendar. Google uses its own reminders, not the ones in the file.')
      .addButton((b) => b.setButtonText('Save file').onClick(() => tryFile(plugin, async () => { await saveClassFile(plugin, list); new Notice(`Saved as ${CLASS_FILE}`, 6000); redraw(); })))
      .addButton((b) => b.setButtonText('Open Google import').onClick(() => window.open('https://calendar.google.com/calendar/u/0/r/settings/export')));
  }
  if (!n) return;
  const old = fileIsOld(list);
  new Setting(c).setName('Apple Calendar').setDesc(old ? 'Your classes have changed since you last made the file. Delete the old calendar in Apple Calendar first, then add the new one, so nothing shows twice.' : `Adds ${plural(n, 'repeating class', 'repeating classes')}${lead ? ` with ${lead}-minute reminders` : ''}. When Calendar asks, choose New Calendar, so it is easy to replace or remove later.`)
    .addButton((b) => b.setButtonText(old ? 'Add the new version' : 'Add to Apple Calendar').onClick(() => tryFile(plugin, async () => { await openClassFile(plugin, list); redraw(); })));
  c.createDiv({ cls: 'hq-form-hint', text: 'The same file works in Outlook and most other calendars.' });
}
async function tryFile(plugin, run) { try { await run(); } catch (e) { console.error(e); new Notice('Could not make the calendar file: ' + e.message, 8000); } }
// Said after a course with class times is saved: where they went, and the one optional step left
function sayScheduled(plugin, msg, remind) {
  const lead = remind ? remindLead() : 0, linked = (plugin.google && plugin.google.on()) || store.get('class-file');
  const n = new Notice(createFragment((f) => {
    f.createSpan({ text: `${msg}. Its classes are on your Calendar${lead ? `, with a reminder ${lead} minutes before each one` : ''}.` });
    if (!linked) f.createEl('button', { cls: 'hq-toast-undo', text: 'Sync with Google or Apple' }).addEventListener('click', (e) => { e.stopPropagation(); n.hide(); new ScheduleModal(plugin).open(); });
  }), linked ? 4000 : 9000);
  if (n.noticeEl) n.noticeEl.addClass('hq-toast');
}
function registerSchedule(plugin) {
  plugin.google = new GoogleSync(plugin);
  plugin.addCommand({ id: 'class-reminders', name: 'Class reminders and sync', callback: () => new ScheduleModal(plugin).open() });
  plugin.registerInterval(window.setInterval(() => checkReminders(plugin), 20 * 1000));
  plugin.register(() => plugin.google.dispose());
}
