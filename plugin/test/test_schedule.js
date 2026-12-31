// Run: node plugin/test/test_schedule.js   (after sh plugin/build.sh)
// Classes as repeating events: the calendar file, the reminders, and the copy in Google Calendar, which is tried
// against a small stand-in for Google's server. No real account and no network.
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module'), stub = require('./obsidian-stub');
const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'obsidian' ? path.join(__dirname, 'obsidian-stub.js') : orig.call(this, req, ...rest); };
global.window = { localStorage: stub.storage, setTimeout: (f) => { f(); return 0; }, clearTimeout() {}, setInterval() { return 0; }, requestAnimationFrame() {} };
global.document = { activeElement: null, body: new stub.El('body'), querySelectorAll: () => [] };
global.createDiv = (o) => new stub.El('div', o); global.createFragment = (fn) => { const f = new stub.El('fragment'); fn(f); return f; };
const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { HQCore, TermModal, setDayOff, dayOrDate, RENDER, GOOGLE_APP, CourseModal, store, classSeries, classFile, saveClassFile, fileIsOld, dueReminders, checkReminders, remindLead, setNoClass, googleEvent, untilUtc, scheduleKey, scheduleSettings, normalizeSettings, setCFG: (c) => { CFG = c; }, getCFG: () => CFG };';
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const Plugin = m.exports, T = m.exports.__t, C = T.HQCore;
let pass = 0, fail = 0;
const ok = (name, cond, got) => { if (cond) pass++; else { fail++; console.log('FAIL', name, got === undefined ? '' : JSON.stringify(got)); } };
const D = 'Academics/Data', L = (p, l) => `[[${p}|${l}]]`;

async function setup(preset, build) {
  const v = new stub.Vault(), P = new Plugin(); stub.attach(P, v); await P.onload();
  P.hqData = T.normalizeSettings({ gradingPreset: preset, grading: JSON.parse(JSON.stringify(C.GRADING_PRESETS[preset])), locale: 'en-US', onboarded: true }); T.setCFG(P.hqData); P.share.state = 'ok';
  v.add(`${D}/Terms/T1.md`, { term: 'T1', year: 2025, period: 'First Semester', status: 'Completed' }); v.add(`${D}/Terms/T2.md`, { term: 'T2', year: 2025, period: 'Second Semester', status: 'Active', start: '2026-01-10', end: '2026-05-20' });
  if (build) build(v); await P.recompute(); return { v, P };
}
const course = (v, code, term, fm) => v.add(`${D}/Courses/${code}.md`, Object.assign({ course_code: code, term: L(`${D}/Terms/${term}`, term), units: 3, status: 'In progress' }, fm));
const part = (v, code, name, weight, fm) => v.add(`${D}/Grade Components/${code} ${name}.md`, Object.assign({ component: `${code} · ${name}`, course: L(`${D}/Courses/${code}`, code), weight }, fm));
const task = (v, code, name, title, raw, total, fm) => v.add(`${D}/Tasks/${code} ${title}.md`, Object.assign({ title, course: L(`${D}/Courses/${code}`, code), component: L(`${D}/Grade Components/${code} ${name}`, name), raw_score: raw, total_score: total, done: raw !== null }, fm));
const form = (x) => { x.msg = new stub.El('div'); return x; };

(async () => {
  const T1 = `${D}/Terms/T2.md`, term = (v, start, end) => Object.assign(v.map.get(T1).fm, { start, end }), at = (y, m, d, h, mi) => new Date(y, m - 1, d, h, mi);
  const one = (o, start = '2026-01-10', end = '2026-05-20') => setup('gpa4', (v) => { term(v, start, end); course(v, 'CS 1', 'T2', Object.assign({ course_title: 'Programming', class_times: ['Tue 09:30-11:00, A102', 'Thu 09:30-11:00, A102'] }, o)); });
  const now = at(2026, 1, 12, 8, 0), unfold = (t) => t.replace(/\r\n /g, '');

  // ---- one repeating event for days that share a time ----
  { const { P } = await one(), s = T.classSeries(P, now).list;
    ok('Tue and Thu at one time are one event', s.length === 1 && s[0].days.join() === '2,4', s); ok('it starts on the first class day of the term, not on day one', s[0].first === '2026-01-13' && s[0].last === '2026-05-20', s[0]);
    const f = T.classFile(s, 10, now), u = unfold(f);
    ok('file: the repeat, the times and no time zone', /DTSTART:20260113T093000\r\n/.test(u) && /DTEND:20260113T110000\r\n/.test(u) && /RRULE:FREQ=WEEKLY;UNTIL=20260520T235900;BYDAY=TU,TH\r\n/.test(u), u);
    ok('file: a reminder 10 minutes before', /BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT10M/.test(u)); ok('file: none when reminders are off', !/VALARM/.test(T.classFile(s, 0, now)));
    ok('file: every line ends in CRLF and fits 75 bytes', !/[^\r]\n/.test(f) && f.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)); }
  { const { P } = await one({ course_title: 'Kasaysayan; ñandú, at \\ iba 😀'.repeat(4) }), f = T.classFile(T.classSeries(P, now).list, 10, now);
    ok('file: long titles fold without breaking a letter', f.split('\r\n').every((l) => Buffer.byteLength(l) <= 75) && !f.includes('\ufffd')); ok('file: commas, semicolons and backslashes are escaped', /Kasaysayan\\; ñandú\\, at \\\\ iba 😀/.test(unfold(f)), unfold(f)); }
  { const { P } = await one({ class_times: ['Mon 09:00-10:00', 'Wed 13:00-14:30, Lab', 'Fri 22:00-24:00'] }), s = T.classSeries(P, now).list, u = unfold(T.classFile(s, 10, now)); ok('different times are different events', s.length === 3); ok('a class until midnight ends the next day', /DTSTART:20260116T220000\r\nDTEND:20260117T000000/.test(u), u); }
  { const { P } = await one({ no_class: ['2026-02-03', '2026-02-04', '2025-01-01'] }), s = T.classSeries(P, now).list; ok('a day without class is skipped; other dates are not', s[0].off.join() === '2026-02-03' && /EXDATE:20260203T093000/.test(T.classFile(s, 10, now)), s[0].off); ok('and it is off the Calendar', C.classesOn(P.records.courses, at(2026, 2, 3, 0, 0), P.records.terms).length === 0 && C.classesOn(P.records.courses, at(2026, 2, 3, 0, 0), P.records.terms, true)[0].off === true); }
  { const { P } = await one({}, null, null), s = T.classSeries(P, now); ok('without term dates nothing is guessed', s.list.length === 0 && s.undated.length === 1); }
  for (const [n, o, a, b] of [['withdrawn', { status: 'Withdrawn' }], ['completed', { status: 'Completed' }], ['a finished term', {}, '2025-08-01', '2025-12-01'], ['unreadable times', { class_times: ['whenever'] }]]) { const { P } = await one(o, a, b); ok(`${n}: nothing is sent`, T.classSeries(P, now).list.length === 0); }
  { const { P } = await one(), k = () => T.scheduleKey(T.classSeries(P, now).list, 10), a = k(); ok('the fingerprint is steady', a === k()); P.records.courses[0].fm.class_times = ['Tue 10:00-11:00']; ok('and changes with the times', a !== k()); }

  // ---- reminders ----
  { const { P } = await one(), due = (h, m, d = 13) => T.dueReminders(P, at(2026, 1, d, h, m)).map((x) => x.wait).join();
    T.store.set('remind', null); ok('10 minutes unless changed', T.remindLead() === 10); ok('due from 10 minutes before until it starts', [due(9, 19), due(9, 20), due(9, 27), due(9, 30), due(9, 31)].join('|') === '|10|3|0|', [due(9, 19), due(9, 20), due(9, 27), due(9, 30), due(9, 31)]);
    ok('not on a day without class', due(9, 25, 14) === ''); ok('said once, not every check', T.checkReminders(P, at(2026, 1, 13, 9, 20)) === 1 && T.checkReminders(P, at(2026, 1, 13, 9, 21)) === 0 && T.checkReminders(P, at(2026, 1, 15, 9, 20)) === 1);
    T.store.set('remind', '30'); ok('another lead time', due(9, 0) === '30'); T.store.set('remind', '0'); ok('off means off', due(9, 25) === '' && T.remindLead() === 0); T.store.set('remind', 'x'); ok('a broken value falls back to 10', T.remindLead() === 10); T.store.set('remind', null); }
  { const { P } = await one({ class_reminders: false }); ok('one course can be muted', T.dueReminders(P, at(2026, 1, 13, 9, 25)).length === 0 && !/VALARM/.test(T.classFile(T.classSeries(P, now).list, 10, now))); }
  { const { P } = await one({ class_times: ['Wed 00:05-01:00'] }); ok('just after midnight is announced the night before', T.dueReminders(P, at(2026, 1, 13, 23, 55)).map((x) => x.wait).join() === '10'); }
  { const { P } = await one({}, '2026-01-14', '2026-01-20'); ok('no reminder before the term starts', T.dueReminders(P, at(2026, 1, 13, 9, 25)).length === 0); }

  // ---- the course form ----
  { const { v, P } = await setup('gpa4', (v) => term(v, null, null)), x = form(new T.CourseModal(P, { term: T1 })); Object.assign(x.v, { course_code: 'CS 2', times: [{ days: [1, 3], start: '09:00', end: '10:00', room: 'B1' }], term_start: '2026-05-20', term_end: '2026-01-10', remind: true });
    await x._save(); ok('form: dates the wrong way round are refused', /end after/.test(x.msg.text()) && !v.map.has(`${D}/Courses/CS 2.md`)); x.v.term_start = '2026-01-10'; x.v.term_end = '2026-05-20'; await x._save(); await P.recompute();
    ok('form: one save gives the course, the term dates and the schedule', v.map.get(T1).fm.start === '2026-01-10' && T.classSeries(P, now).list.length === 1, x.msg.text()); ok('form: nothing extra is written when reminders stay on', !('class_reminders' in v.map.get(`${D}/Courses/CS 2.md`).fm));
    const y = form(new T.CourseModal(P, { rec: P.records.courses[0] })); y.v.remind = false; await y._save(); ok('form: muting one course', v.map.get(`${D}/Courses/CS 2.md`).fm.class_reminders === false); await P.recompute(); const z = form(new T.CourseModal(P, { rec: P.records.courses[0] })); ok('form: opens as muted', z.v.remind === false); z.v.remind = true; await z._save(); ok('form: and back on', v.map.get(`${D}/Courses/CS 2.md`).fm.class_reminders == null, v.map.get(`${D}/Courses/CS 2.md`).fm); }
  { const { v, P } = await one(), s = () => T.classSeries(P, now).list; T.store.set('class-file', null); ok('no file yet, nothing is out of date', !T.fileIsOld(s())); await T.saveClassFile(P, s()); ok('the file is saved in Exports', v.map.has('System/Exports/Launo classes.ics') && !T.fileIsOld(s(), now)); await T.setNoClass(P, P.records.courses[0].path, '2026-02-03', true); await P.recompute(); ok('a change makes the file old', T.fileIsOld(s(), now)); await T.saveClassFile(P, s()); ok('saving again replaces it', !T.fileIsOld(s(), now) && [...v.map.keys()].filter((k) => /\.ics$/.test(k)).length === 1); }
  { const { P } = await one(), el = new stub.El('div'); P.calDay = '2026-02-03'; T.RENDER.month(el, P, P.result); const t = el.text(); ok('Calendar: classes repeat through the month', (t.match(/9:30 +CS 1/g) || []).length >= 8, t.slice(0, 300)); ok('Calendar: the day lists them', /Classes .*CS 1/.test(t) && /until 11:00/.test(t)); T.store.set('cal-hide-classes', 'yes'); const e2 = new stub.El('div'); T.RENDER.month(e2, P, P.result); ok('Calendar: they can be hidden', !/9:30 +CS 1 .*9:30 +CS 1/.test(e2.text()) && /Show classes/.test(e2.text())); T.store.set('cal-hide-classes', null); }

  // ---- found by review ----
  { const { v, P } = await one(), path = P.records.courses[0].path; await T.setNoClass(P, path, '2026-02-03', true); await T.setNoClass(P, path, '2026-02-10', true); ok('two days called off quickly are both kept', v.map.get(path).fm.no_class.join() === '2026-02-03,2026-02-10', v.map.get(path).fm.no_class); await T.setNoClass(P, path, '2026-02-03', false); ok('putting one back leaves the other', v.map.get(path).fm.no_class.join() === '2026-02-10'); }
  { const { P } = await one(), l = T.classSeries(P, now).list; await T.saveClassFile(P, l); ok('a finished term does not ask for a new file', !T.fileIsOld([], at(2026, 6, 1, 8, 0)) && !T.fileIsOld(l, now)); T.store.set('class-file', null); }
  { const { P } = await one({ class_times: ['Sun 02:05-04:00', 'Sun 03:05-04:00'] }, '2026-01-10', '2026-12-20'); for (const d of [at(2026, 3, 8, 0, 0), at(2026, 11, 1, 0, 0)]) { let bad = []; const got = new Map(); for (let t = +d; t < +d + 5 * 3600000; t += 60000) for (const c of T.dueReminders(P, new Date(t))) if (!got.has(c.key)) { got.set(c.key, 1); const m = (new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, c.start) - t) / 60000; if (m !== 10) bad.push(m); } ok('reminders are on time the night the clocks change', bad.length === 0 && got.size === 2, [bad, got.size]); } }
  ok('several days off in one line of text are all read', C.dateList('2026-03-03, 2026-03-10').join() === '2026-03-03,2026-03-10'); { const { v, P } = await one({ no_class: ['2026-03-10', 'March 17'] }), path = P.records.courses[0].path; await T.setNoClass(P, path, '2026-02-03', true); ok('a day off typed another way is kept', v.map.get(path).fm.no_class.join() === '2026-02-03,2026-03-10,March 17', v.map.get(path).fm.no_class); }
  { const { v, P } = await setup('gpa4', (v) => { term(v, '2026-01-10', null); }), x = form(new T.CourseModal(P, { term: T1 })); Object.assign(x.v, { course_code: 'CS 9', times: [{ days: [1], start: '09:00', end: '10:00', room: '' }] }); term(v, '2026-02-01', '2026-06-01'); await x._save(); ok('form: dates nobody typed never replace newer ones', v.map.get(T1).fm.start === '2026-02-01' && v.map.get(T1).fm.end === '2026-06-01', v.map.get(T1).fm); }
  { const { P } = await one(), x = form(new T.CourseModal(P, { rec: P.records.courses[0] })); await P.recompute(); x.v.instructor = 'Cruz'; await x._save(); ok('form: still saves after a recalculation behind it', !/already in/.test(x.msg.text()), x.msg.text()); }

  // ---- breaks and holidays, kept on the term ----
  ok('breaks: ranges, single days, either order, one line of text', JSON.stringify(C.breaksOf(['2026-03-10', '2026-04-05 to 2026-03-30', 'soon'])) === '[{"from":"2026-03-10","to":"2026-03-10"},{"from":"2026-03-30","to":"2026-04-05"}]' && C.breaksOf('2026-03-10, 2026-03-12 to 2026-03-14').length === 2 && C.breaksOf(null).length === 0);
  { const { v, P } = await one(), on = (m, d) => C.classesOn(P.records.courses, at(2026, m, d, 0, 0), P.records.terms).length, x = form(new T.TermModal(P, P.records.terms.find((t) => t.path === T1)));
    x.v.breaks = [{ from: '2026-04-05', to: '2026-03-30' }]; await x._save(); ok('term form: a break the wrong way round is refused', /end after/.test(x.msg.text()) && !v.map.get(T1).fm.breaks);
    x.v.breaks = [{ from: '2027-04-05', to: '' }]; await x._save(); ok('term form: a break outside the term is questioned', /outside/.test(x.msg.text())); x.v.breaks = [{ from: '', to: '2026-04-05' }]; await x._save(); ok('term form: a break needs its first day', /first day/.test(x.msg.text()));
    x.v.breaks = [{ from: '2026-03-30', to: '2026-04-05' }, { from: '2026-02-10', to: '' }, { from: '', to: '' }]; await x._save(); await P.recompute(); ok('term form: breaks are saved', v.map.get(T1).fm.breaks.join() === '2026-02-10,2026-03-30 to 2026-04-05', v.map.get(T1).fm.breaks);
    ok('no classes on the first, middle and last day of a break, or a holiday', [[3, 31], [4, 2], [2, 10]].every(([m, d]) => on(m, d) === 0) && on(3, 26) === 1 && on(4, 7) === 1 && on(2, 12) === 1);
    const s = T.classSeries(P, now).list; ok('a break is left out of the calendar file', s[0].off.join() === '2026-02-10,2026-03-31,2026-04-02', s[0].off); ok('and gets no reminder', T.dueReminders(P, at(2026, 3, 31, 9, 25)).length === 0);
    const n = C.nextClass(P.records.courses, at(2026, 3, 27, 12, 0), P.records.terms); ok('the next class is found past the break', C.ymd(n.date) === '2026-04-07', n);
    P.calDay = '2026-03-31'; const el = new stub.El('div'); T.RENDER.month(el, P, P.result); ok('Calendar: the day says until when', /Break until .*5/.test(el.text()), el.text().slice(-400)); }
  { const { v, P } = await setup('gpa4', (v) => { term(v, '2026-01-10', '2026-05-20'); course(v, 'A1', 'T2', { class_times: ['Tue 09:00-10:00'] }); course(v, 'A2', 'T2', { class_times: ['Tue 13:00-14:00'] }); v.map.get(T1).fm.breaks = ['2026-03-30 to 2026-04-05', 'All Saints']; }), day = (all) => C.classesOn(P.records.courses, at(2026, 2, 3, 0, 0), P.records.terms, all);
    await T.setDayOff(P, '2026-02-03', true, day()); await P.recompute(); ok('a holiday takes every class off at once, and nothing else is lost', day().length === 0 && day(true).length === 2 && v.map.get(T1).fm.breaks.join() === '2026-02-03,2026-03-30 to 2026-04-05,All Saints', v.map.get(T1).fm.breaks);
    await T.setDayOff(P, '2026-02-03', false, day(true)); await P.recompute(); ok('and puts them back', day().length === 2 && v.map.get(T1).fm.breaks.join() === '2026-03-30 to 2026-04-05,All Saints');
    const x = form(new T.TermModal(P, P.records.terms.find((t) => t.path === T1))); x.v.breaks = []; await x._save(); ok('term form: a note typed by hand is kept', v.map.get(T1).fm.breaks.join() === 'All Saints', v.map.get(T1).fm.breaks); }
  { const typed = ['2026-03-30 to 2026-04-05 Holy Week', '2026-04-20 to 2026-4-25', '2026-03-10, midterm week TBA', 'All Saints'], { v, P } = await one(), edit = async () => { await P.recompute(); return form(new T.TermModal(P, P.records.terms.find((t) => t.path === T1))); }, now2 = () => (v.map.get(T1).fm.breaks || []).join('|');
    v.map.get(T1).fm.breaks = typed.slice(); let x = await edit(); ok('a break with a date that does not exist is not half read', x.v.breaks.length === 2 && C.breaksOf(typed[1]).length === 0, x.v.breaks); await x._save(); ok('saving the term untouched leaves breaks exactly as typed', now2() === typed.join('|'), now2());
    x = await edit(); v.map.get(T1).fm.breaks.push('2026-02-17'); await x._save(); ok('a holiday that arrived while the form was open stays', /2026-02-17/.test(now2()), now2());
    x = await edit(); x.v.breaks.splice(0, 1); x.v.breaks.push({ from: '2026-05-01', to: '' }); await x._save(); ok('removing one and adding one touches only those', !/Holy Week/.test(now2()) && /2026-05-01/.test(now2()) && /midterm week TBA/.test(now2()) && /2026-4-25/.test(now2()) && /2026-02-17/.test(now2()), now2());
    x = await edit(); x.v.breaks.find((b) => b.from === '2026-03-10').to = '2026-03-12'; await x._save(); ok('changing one keeps the text beside it', /2026-03-10 to 2026-03-12/.test(now2()) && /midterm week TBA/.test(now2()), now2());
    v.map.get(T1).fm.breaks = ['2026-02-03 Suspension', '2026-03-30 to 2026-04-05 Holy Week']; await P.recompute(); await T.setDayOff(P, '2026-02-10', true, P.records.courses.map((c) => ({ path: c.path }))); ok('calling off a day keeps what others say', /Suspension/.test(now2()) && /Holy Week/.test(now2()) && /2026-02-10/.test(now2()), now2()); await T.setDayOff(P, '2026-02-03', false, P.records.courses.map((c) => ({ path: c.path }))); ok('and a named day can be put back on', !/Suspension/.test(now2()), now2()); }
  { const { v, P } = await one(), cs = () => P.records.courses.map((c) => ({ path: c.path })), run = async (list, f) => { v.map.get(T1).fm.breaks = list; await P.recompute(); const x = form(new T.TermModal(P, P.records.terms.find((t) => t.path === T1))); f(x.v.breaks); await x._save(); return JSON.stringify(v.map.get(T1).fm.breaks); }; let r;
    r = await run(['2026-02-03', '2026-02-03'], (b) => b.splice(0, 1)); ok('removing one of two equal breaks keeps the other', r === '["2026-02-03"]', r);
    r = await run(['2026-03-30 to 2026-04-05', '2026-03-30 to 2026-04-05'], (b) => { b[0].from = '2026-05-01'; b[0].to = ''; }); ok('changing one of two equal breaks keeps the other', r === '["2026-03-30 to 2026-04-05","2026-05-01"]', r);
    r = await run(['2026-03-10 Foundation Day, 2026-03-30 to 2026-04-05 Holy Week'], (b) => b.splice(0, 1)); ok('removing part of an entry keeps the rest as typed', r === '["2026-03-30 to 2026-04-05 Holy Week"]', r);
    r = await run(['2026-03-10, 2026-03-20 to 2026-3-25'], (b) => { b[0].from = '2026-03-11'; }); ok('a part that could not be read stays', /2026-03-20 to 2026-3-25/.test(r) && /2026-03-11/.test(r) && !/2026-03-10/.test(r), r);
    v.map.get(T1).fm.breaks = ['2026-02-03, All Saints']; await P.recompute(); await T.setDayOff(P, '2026-02-03', false, cs()); r = JSON.stringify(v.map.get(T1).fm.breaks); ok('classes back on leaves the text beside the day', r === '["All Saints"]', r);
    v.map.get(T1).fm.breaks = ['2026-02-03 Suspension']; await T.setDayOff(P, '2026-02-03', true, cs()); r = JSON.stringify(v.map.get(T1).fm.breaks); ok('a day already off keeps its label', r === '["2026-02-03 Suspension"]', r); }
  ok('a break that starts on a single day off wins', C.breakOn({ breaks: ['2026-03-31', '2026-03-31 to 2026-04-05'] }, '2026-03-31').to === '2026-04-05');
  { const { P } = await one({ class_times: ['Tue 09:30-11:00'] }, '2026-01-10', '2026-01-20'); P.records.courses[0].fm.no_class = ['2026-01-13', '2026-01-20']; ok('a class that never meets is not sent', T.classSeries(P, now).list.length === 0); }
  { const { v, P } = await one(); const x = form(new T.TermModal(P, P.records.terms.find((t) => t.path === T1))); await x._save(); ok('term form: nothing extra is written without breaks', !('breaks' in v.map.get(T1).fm)); }
  { const d = new Date(), add = (n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); ok('a weekday within the week, a date after it', !/\d/.test(T.dayOrDate(add(6))) && /\d/.test(T.dayOrDate(add(7)))); }

  // ---- Google: repeats end on the right day in any zone ----
  ok('the end of a repeat in UTC', T.untilUtc('2026-05-20', 'Asia/Manila') === '20260520T155959Z' && T.untilUtc('2026-05-20', 'America/New_York') === '20260521T035959Z' && T.untilUtc('2026-12-20', 'America/New_York') === '20261221T045959Z', [T.untilUtc('2026-05-20', 'Asia/Manila'), T.untilUtc('2026-05-20', 'America/New_York'), T.untilUtc('2026-12-20', 'America/New_York')]);

  // ---- Google: a stand-in server ----
  const g = { cals: new Map(), n: 0, log: [], live: 'r1', fail: 0, deny: false, tokens: new Set() };
  stub.net = async (o) => {
    const u = new URL(o.url), J = (status, j) => ({ status, text: j ? JSON.stringify(j) : '' }); g.log.push(`${o.method} ${u.pathname}`);
    if (g.fail > 0) { g.fail--; throw new Error('net::ERR_INTERNET_DISCONNECTED'); }
    if (u.pathname === '/token') { const f = new URLSearchParams(o.body); g.form = f; if (f.get('grant_type') === 'authorization_code') { const c = require('crypto').createHash('sha256').update(f.get('code_verifier')).digest('base64url'); if (f.get('code') !== 'good' || c !== g.challenge) return J(400, { error: 'invalid_grant' }); return J(200, { access_token: grant(), refresh_token: (g.live = 'r' + ++g.n), expires_in: 3600, scope: g.scope || 'https://www.googleapis.com/auth/calendar.app.created' }); } return f.get('refresh_token') === g.live ? J(200, { access_token: grant(), expires_in: 3600 }) : J(400, { error: 'invalid_grant' }); }
    if (u.pathname === '/revoke') { g.live = null; return J(200, {}); }
    if (!g.tokens.has(String(o.headers.Authorization).slice(7))) return J(401, {});
    const m = /^\/calendar\/v3\/calendars(?:\/([^/]+)(?:\/events(?:\/(.+))?)?)?$/.exec(u.pathname), cal = m[1] && g.cals.get(decodeURIComponent(m[1])), b = o.body && JSON.parse(o.body), ev = /\/events/.test(u.pathname);
    if (!m[1]) { const id = `cal${++g.n}@g`; g.cals.set(id, Object.assign({ id, events: new Map() }, b)); return J(200, { id }); }
    if (g.busy && !ev && o.method === 'GET') return J(503, {});
    if (!cal) return J(404, {}); if (!ev) { if (o.method === 'DELETE') { g.cals.delete(cal.id); return J(204); } return J(200, { id: cal.id }); }
    if (o.method === 'GET') { const all = [...cal.events.values()].filter((e) => e.status !== 'cancelled'), i = Number(u.searchParams.get('pageToken') || 0); return J(200, { items: all.slice(i, i + 2), nextPageToken: all.length > i + 2 ? String(i + 2) : undefined }); }
    if (o.method === 'POST') { if (!/^[a-v0-9]{5,1024}$/.test(b.id)) return J(400, {}); if (cal.events.has(b.id)) return J(409, {}); cal.events.set(b.id, b); return J(200, b); }
    if (o.method === 'PUT') { cal.events.set(m[2], b); return J(200, b); }
    const e = cal.events.get(m[2]); if (!e || e.status === 'cancelled') return J(410); cal.events.set(m[2], { id: m[2], status: 'cancelled' }); return J(204);
  };
  const grant = () => { const t = 'a' + ++g.n; g.tokens = new Set([t]); return t; }, live = () => [...g.cals.values()].flatMap((c) => [...c.events.values()].filter((e) => e.status !== 'cancelled'));
  // The browser: reads the address it was sent to and comes back the way Google does
  let answerWith = 'good'; const browser = async (href) => { const u = new URL(href), q = u.searchParams; g.auth = q; g.challenge = q.get('code_challenge'); const back = q.get('redirect_uri'); g.bad = (await fetch(`${back}/?code=evil&state=wrong`)).status; const r = await fetch(`${back}/?${answerWith === 'no' ? 'error=access_denied' : `code=${answerWith}`}&state=${q.get('state')}`); g.page = await r.text(); };
  global.window.require = require; global.window.open = (u) => { browser(u).catch((e) => console.log('browser', e)); }; const soon = global.window.setTimeout; global.window.setTimeout = (f, ms) => { if (ms < 60000) return soon(f, ms > 1000 ? 0 : ms); timers.push({ f, ms }); return 0; };
  const timers = [];
  const warn = console.warn, err = console.error; console.warn = console.error = () => {};
  const today = new Date(), Y = today.getFullYear(), cur = () => one({}, `${Y - 1}-08-01`, `${Y + 1}-06-01`);
  { const { P } = await cur(); ok('Google: not offered until the app ID is filled in, and nothing is sent', !P.google.can() && g.log.length === 0); await P.google.sync(true); ok('Google: no request without a connection', g.log.length === 0);
    T.GOOGLE_APP.id = 'app'; T.GOOGLE_APP.secret = 's'; ok('Google: offered on a computer', P.google.can()); P.app.isMobile = true; ok('Google: not on a phone', !P.google.can()); P.app.isMobile = false;
    answerWith = 'no'; await P.google.connect(); ok('Google: saying no changes nothing', !P.google.on() && /did not allow/.test(P.google.problem) && g.cals.size === 0, P.google.problem);
    g.scope = 'openid'; answerWith = 'good'; await P.google.connect(); ok('Google: an unticked permission is explained', !P.google.on() && /unticked/.test(P.google.problem)); g.scope = null;
    await P.google.connect(); ok('Google: connected, with one calendar and one repeating event', P.google.on() && !P.google.problem && g.cals.size === 1 && live().length === 1, [P.google.problem, live().length]);
    ok('Google: asks only for calendars it makes, with PKCE', g.auth.get('scope') === 'https://www.googleapis.com/auth/calendar.app.created' && g.auth.get('code_challenge_method') === 'S256' && /^http:\/\/127\.0\.0\.1:\d+$/.test(g.auth.get('redirect_uri'))); ok('Google: an answer with the wrong state is ignored', g.bad === 404);
    const e = live()[0]; ok('Google: a 10-minute reminder and the right repeat', e.reminders.overrides[0].minutes === 10 && e.reminders.useDefault === false && /BYDAY=TU,TH$/.test(e.recurrence[0]) && e.start.timeZone === Intl.DateTimeFormat().resolvedOptions().timeZone, e);
    const n = g.log.length; await P.google.sync(); ok('Google: nothing changed, nothing sent', g.log.length === n); await P.google.sync(true); ok('Google: syncing again makes no copies', live().length === 1);
    const c = P.records.courses[0]; c.fm.class_times = ['Tue 10:00-11:30', 'Thu 13:00-14:00', 'Fri 08:00-09:00']; await P.google.sync(); ok('Google: a new time replaces the old event, over several pages', live().length === 3 && !live().some((x) => /T09:30/.test(x.start.dateTime)), live().map((x) => x.start.dateTime));
    c.fm.class_times = ['Tue 09:30-11:00, A102', 'Thu 09:30-11:00, A102']; await P.google.sync(); ok('Google: changing back revives the old event', live().length === 1 && /T09:30/.test(live()[0].start.dateTime));
    T.store.set('remind', '0'); await P.google.sync(); ok('Google: reminders off there too', live().length === 1 && live()[0].reminders.overrides.length === 0); T.store.set('remind', null);
    g.tokens.clear(); await P.google.sync(true); ok('Google: an expired key is renewed quietly', !P.google.problem && live()[0].reminders.overrides.length === 1, P.google.problem);
    c.fm.no_class = [`${Y + 1}-01-0${1 + (9 - new Date(Y + 1, 0, 1).getDay()) % 7}`]; g.fail = 1; await P.google.sync(); ok('Google: offline says so and keeps the connection', P.google.on() && /Not synced yet.*connection/.test(P.google.problem), P.google.problem); const k = g.log.length; await P.google.sync(); ok('Google: and waits before trying again', g.log.length === k); P.google.failed = 0; await P.google.sync(); ok('Google: then catches up', !P.google.problem);
    { const m = [...g.cals.values()][0], b = live()[0].id; m.events.set(`${b}_20260203T013000Z`, { id: `${b}_20260203T013000Z`, recurringEventId: b, status: 'confirmed' }); m.events.set('launo0old', { id: 'launo0old', status: 'confirmed', recurrence: ['RRULE:FREQ=WEEKLY;UNTIL=20200101T000000Z;BYDAY=TU'] }); c.fm.room = 'Z9'; c.fm.class_times = ['Tue 09:30-11:00', 'Thu 09:30-11:00']; await P.google.sync(true); ok('Google: a day moved there and a finished term are left alone', m.events.get(`${b}_20260203T013000Z`).status === 'confirmed' && m.events.get('launo0old').status === 'confirmed', live().map((e) => e.id)); m.events.delete(`${b}_20260203T013000Z`); m.events.delete('launo0old'); }
    { const n = timers.length; g.fail = 1; await P.google.sync(true); ok('Google: a failed sync is tried again by itself', timers.slice(n).some((x) => x.ms > 600000)); await timers.slice(n).find((x) => x.ms > 600000).f(); P.google.failed = 0; await P.google.sync(true); ok('Google: and then succeeds', !P.google.problem, P.google.problem); }
    c.fm.status = 'Withdrawn'; await P.google.sync(); ok('Google: a withdrawn course is taken out', live().length === 0); c.fm.status = 'In progress'; await P.google.sync(); ok('Google: and put back', live().length === 1);
    { const c0 = T.store.get('google-cal'), n = g.cals.size; P.google.forget(); g.busy = 1; await P.google.connect(); ok('Google: a busy server never leads to a second calendar', !P.google.on() && g.cals.size === n && T.store.get('google-cal') === c0, P.google.problem); g.busy = 0; }
    const cal = T.store.get('google-cal'); P.google.forget(); await P.google.connect(); ok('Google: connecting again uses the same calendar', T.store.get('google-cal') === cal && g.cals.size === 1 && live().length === 1);
    g.live = 'other'; g.tokens.clear(); await P.google.sync(true); ok('Google: access taken back in Google asks to connect again', !P.google.on() && /connect again/.test(P.google.problem), P.google.problem);
    await P.google.connect(); g.cals.clear(); await P.google.sync(true); ok('Google: a deleted calendar is not made again unasked', !P.google.on() && g.cals.size === 0 && /deleted in Google/.test(P.google.problem), P.google.problem);
    ok('Google: the key is not in the vault or the synced settings', ![...P.app.vault.map.values()].some((x) => JSON.stringify([x.fm, x.body, x.raw]).includes('launo-google')) && !/refresh|r\d+"/.test(JSON.stringify(P.saved || {})));
    global.window.open = (u) => { browser(u).catch(() => {}); }; await P.google.connect(); { const n = g.log.length; P.records.courses[0].fm.class_times = ['Mon 07:00-08:00']; P.google.queue(); P.google.dispose(); await P.google.sync(true); await new Promise((d) => soon(d, 30)); ok('Google: nothing is sent once the plugin is off', g.log.length === n, g.log.slice(n)); P.google.dead = false; P.google.forget(); }
    global.window.open = () => { P.google.cancel(); }; await P.google.connect(); ok('Google: cancelling lets go', !P.google.busy && !P.google.on() && !P.google.problem, P.google.problem); }
  console.warn = warn; console.error = err;
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
