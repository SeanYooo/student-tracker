// =====================================================================
// Google Calendar: a one-way copy of the class schedule, kept in step.
// Off until someone presses Connect; nothing here runs before that.
//  - Permission: only the calendar this makes (calendar.app.created).
//  - Sign-in: in the browser, with PKCE and a local address, as Google
//    asks of desktop apps. Launo never sees the password.
//  - Each event's ID comes from what it says, so sending it twice changes
//    nothing, and a class that changed replaces its old event.
// To turn this on for everyone, put the ID and secret of a "Desktop app"
// OAuth client below. Google does not treat a desktop client's secret as
// confidential. While they are empty, Google Calendar is offered as a file
// and the plugin never uses the network. Filling them in changes that, so
// update Privacy in README.md in the same commit.
// =====================================================================
const GOOGLE_APP = { id: '', secret: '' };
const GOOGLE_URL = { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', revoke: 'https://oauth2.googleapis.com/revoke', api: 'https://www.googleapis.com/calendar/v3', scope: 'https://www.googleapis.com/auth/calendar.app.created' };
const googleWatchers = new Set();
function googleWatch(plugin, fn) { googleWatchers.add(fn); return () => googleWatchers.delete(fn); }
class GoogleSync {
  constructor(plugin) { this.plugin = plugin; this.busy = false; this.problem = ''; this.access = null; this.failed = 0; }
  // Signing in needs a local address to come back to, which phones do not have; the phone shows what the computer sends
  can() { return !!(GOOGLE_APP.id && !this.plugin.app.isMobile && nodeModule('http')); }
  on() { return !!(store.get('google-cal') && store.get('google-on') === 'yes'); }
  tell() { for (const f of googleWatchers) f(); }
  // The lasting key goes in the system's secret storage where Obsidian has it, never in a note or the synced settings
  key(v) {
    const s = this.plugin.app.secretStorage, id = 'launo-google';
    if (s && s.getSecret && s.setSecret) { if (v !== undefined) s.setSecret(id, v || ''); return s.getSecret(id) || null; }
    if (v !== undefined) store.set(id, v || null); return store.get(id);
  }
  status() {
    if (this.syncing) return 'Syncing…';
    if (this.problem) return this.problem;
    const at = store.get('google-at'), d = at && new Date(Number(at));
    return `Connected.${d ? ` Last synced ${fmtDate(d, { month: 'short', day: 'numeric' })} at ${clockShort(d.getHours() * 60 + d.getMinutes())}.` : ''} Changes in Launo are sent by themselves.`;
  }
  // Gives up a sign-in that is waiting. Once Google has said yes, `adding` finishes by itself.
  cancel() { if (this.adding) return; this.turn = (this.turn || 0) + 1; if (this.stop) this.stop(); }
  // The plugin is being turned off: nothing may be sent after this
  dispose() { this.dead = true; this.rest(); if (this.stop) this.stop(); }
  rest() { window.clearTimeout(this.later); window.clearTimeout(this.retry); }

  // ---------- sign in ----------
  async connect() {
    if (this.busy) return; this.busy = true; this.problem = ''; this.turn = (this.turn || 0) + 1; const turn = this.turn; this.tell();
    try {
      const crypto = nodeModule('crypto'), b64 = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const verifier = b64(crypto.randomBytes(48)), state = b64(crypto.randomBytes(24)), back = await this.listen(state, (redirect) => {
        const q = new URLSearchParams({ client_id: GOOGLE_APP.id, redirect_uri: redirect, response_type: 'code', scope: GOOGLE_URL.scope, code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent' });
        window.open(`${GOOGLE_URL.auth}?${q}`);
      });
      if (!back) return;
      const t = await this.post(GOOGLE_URL.token, { client_id: GOOGLE_APP.id, client_secret: GOOGLE_APP.secret, code: back.code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: back.redirect });
      if (turn !== this.turn) { if (t.json.refresh_token) this.post(GOOGLE_URL.revoke, { token: t.json.refresh_token }).catch(() => {}); return; }
      if (t.status !== 200 || !t.json.refresh_token) throw new Error('Google did not finish the sign-in. Try again.');
      if (t.json.scope && !t.json.scope.split(' ').includes(GOOGLE_URL.scope)) throw new Error('The calendar permission was left unticked, so nothing was connected. Try again and tick it.');
      this.adding = true; this.tell(); this.key(t.json.refresh_token); this.hold(t.json);
      // The calendar made last time is used again if it is still there, so connecting twice never makes two
      let cal = store.get('google-cal');
      if (cal) { const r = await this.call('GET', `/calendars/${encodeURIComponent(cal)}`, null, true); if ([404, 410].includes(r.status)) cal = null; else if (r.status !== 200) throw new Error(`Google answered with an error (${r.status}). Try again in a few minutes.`); }
      if (!cal) { store.set('google-tz', Intl.DateTimeFormat().resolvedOptions().timeZone); cal = (await this.call('POST', '/calendars', { summary: GOOGLE_CAL, description: 'Your classes from Launo. Change them there, not here.', timeZone: store.get('google-tz') })).json.id; store.set('google-cal', cal); }
      store.set('google-on', 'yes'); store.set('google-sent', null);
      await this.sync(true);
      if (!this.problem) new Notice(`Your classes are in Google Calendar, under “${GOOGLE_CAL}”.`, 6000);
    } catch (e) { console.error('Launo: Google Calendar', e); this.problem = e.message; } finally { this.busy = this.adding = false; this.tell(); }
  }
  // Waits on 127.0.0.1 for the browser to come back with a one-time code. Gives null when cancelled or after 5 minutes.
  listen(state, open) {
    return new Promise((done, fail) => {
      const srv = nodeModule('http').createServer((req, res) => {
        let u; try { u = new URL(req.url, 'http://127.0.0.1'); } catch (e) { res.writeHead(400); res.end(); return; }
        const code = u.searchParams.get('code'), no = u.searchParams.get('error');
        if (u.pathname !== '/' || (!code && !no) || u.searchParams.get('state') !== state) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
        res.end(`<!doctype html><meta charset="utf-8"><title>Launo</title><body style="font:18px system-ui;margin:15vh auto;max-width:28em;padding:0 1em"><h1>${code ? 'You can go back to Obsidian' : 'Not connected'}</h1><p>${code ? 'Launo is adding your classes now. You can close this page.' : 'Nothing was changed. You can close this page.'}`);
        end(); if (code) done({ code, redirect }); else fail(new Error('You did not allow access, so nothing was connected.'));
      });
      let redirect = ''; const end = () => { window.clearTimeout(timer); this.stop = null; srv.close(); }, timer = window.setTimeout(() => { end(); done(null); }, 5 * 60000);
      this.stop = () => { end(); done(null); };
      srv.on('error', (e) => { end(); fail(e); });
      srv.listen(0, '127.0.0.1', () => { redirect = `http://127.0.0.1:${srv.address().port}`; open(redirect); });
    });
  }
  hold(j) { this.access = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 - 60000 }; }
  async post(url, form) { if (this.dead) throw new Error('Launo was turned off.'); return answer(await requestUrl({ url, method: 'POST', contentType: 'application/x-www-form-urlencoded', body: new URLSearchParams(form).toString(), throw: false })); }
  async token(again) {
    if (!again && this.access && this.access.until > Date.now()) return this.access.token;
    const r = await this.post(GOOGLE_URL.token, { client_id: GOOGLE_APP.id, client_secret: GOOGLE_APP.secret, refresh_token: this.key() || '', grant_type: 'refresh_token' });
    if (r.status === 400 || r.status === 401) { this.forget(); throw new Error('Google Calendar needs you to connect again.'); }
    if (r.status !== 200) throw new Error('Google could not be reached.');
    this.hold(r.json); return this.access.token;
  }
  async call(method, path, body, soft) {
    for (let again = false; ; again = true) {
      const token = await this.token(again); if (this.dead) throw new Error('Launo was turned off.');
      const r = answer(await requestUrl({ url: GOOGLE_URL.api + path, method, headers: { Authorization: `Bearer ${token}` }, contentType: body ? 'application/json' : undefined, body: body ? JSON.stringify(body) : undefined, throw: false }));
      if (r.status === 401 && !again) continue;
      if (soft || (r.status >= 200 && r.status < 300)) return r;
      throw Object.assign(new Error(r.status === 403 || r.status === 429 ? 'Google is busy or refused the change.' : `Google answered with an error (${r.status}).`), { status: r.status });
    }
  }

  // ---------- keep in step ----------
  // After anything changes: wait until it settles, then send only if the classes are different
  queue() { if (this.dead || !this.on() || !this.can()) return; window.clearTimeout(this.later); this.later = window.setTimeout(() => this.sync(), 4000); }
  sync(force) {
    if (this.dead || this.leaving || !this.on() || !this.plugin.records) return Promise.resolve();
    if (this.syncing) { this.again = true; return Promise.resolve(); }
    return (this.running = this.send(force));
  }
  async send(force) {
    const lead = remindLead(), { list } = classSeries(this.plugin), key = scheduleKey(list, lead);
    if (!force && (key === store.get('google-sent') || Date.now() - this.failed < 10 * 60000)) return;
    window.clearTimeout(this.retry); this.syncing = true; this.tell();
    try {
      const at = `/calendars/${encodeURIComponent(store.get('google-cal'))}/events`, tz = store.get('google-tz') || Intl.DateTimeFormat().resolvedOptions().timeZone;
      const want = new Map(list.map((s) => { const e = googleEvent(s, lead, tz); return [e.id, e]; })), have = new Set(); let page = '';
      do {
        const r = await this.call('GET', `${at}?maxResults=250&privateExtendedProperty=launo%3D1${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`, null, true);
        if (r.status === 404 || r.status === 410) { this.forget(); store.set('google-cal', null); throw new Error(`The “${GOOGLE_CAL}” calendar was deleted in Google. Connect again to make a new one.`); }
        if (r.status !== 200) throw new Error(`Google answered with an error (${r.status}).`);
        for (const e of r.json.items || []) {
          // One day moved in Google is that person's own change, and a class that has ended is history: both stay
          if (e.status !== 'cancelled' && !e.recurringEventId && !(ended(e) && !want.has(e.id))) have.add(e.id);
        }
        page = r.json.nextPageToken || '';
      } while (page);
      // New ones first: if this stops halfway, a class shows twice for a while instead of not at all
      for (const [id, e] of want) if (!have.has(id)) { const r = await this.call('POST', at, e, true); if (r.status === 409) await this.call('PUT', `${at}/${id}`, e); else if (r.status >= 300) throw new Error(`Google answered with an error (${r.status}).`); }
      for (const id of have) if (!want.has(id)) { const r = await this.call('DELETE', `${at}/${encodeURIComponent(id)}`, null, true); if (r.status >= 300 && ![404, 410].includes(r.status)) throw new Error(`Google answered with an error (${r.status}).`); }
      store.set('google-sent', key); store.set('google-at', String(Date.now())); this.problem = ''; this.failed = 0;
    } catch (e) {
      if (this.dead) return;
      this.retry = window.setTimeout(() => this.sync(), 10 * 60000 + 5000);
      console.warn('Launo: Google Calendar', e); this.failed = Date.now();
      this.problem = this.on() ? `Not synced yet. ${/^Google|^The/.test(e.message) ? e.message : 'Check your connection.'} Launo tries again by itself.` : e.message;
      if (!this.on()) new Notice(this.problem, 10000);
    } finally { this.syncing = false; this.tell(); if (this.again) { this.again = false; this.queue(); } }
  }
  forget() { this.rest(); this.key(null); this.access = null; store.set('google-on', null); store.set('google-sent', null); }
  askDisconnect() {
    const gone = async (remove) => {
      // Let a sync that is on its way finish first, and start no other
      this.leaving = true; try { await this.running; await leave(remove); } finally { this.leaving = false; }
    };
    const leave = async (remove) => {
      const cal = store.get('google-cal'), key = this.key(); let left = false;
      if (remove) { const r = await this.call('DELETE', `/calendars/${encodeURIComponent(cal)}`, null, true); if (r.status >= 300 && ![404, 410].includes(r.status)) throw new Error('Google could not remove the calendar. Try again later.'); store.set('google-cal', null); }
      try { await this.post(GOOGLE_URL.revoke, { token: key || '' }); } catch (e) { left = true; }
      this.forget(); this.problem = ''; this.tell();
      new Notice(left ? 'Disconnected on this device. You can also remove Launo in your Google Account settings.' : 'Google Calendar disconnected', 5000);
    };
    const m = new ConfirmModal(this.plugin, { title: 'Disconnect Google Calendar?', body: `Launo stops sending changes. The “${GOOGLE_CAL}” calendar stays in Google unless you remove it too.`, confirm: 'Disconnect', run: () => gone(false) });
    m.open();
    const foot = m.contentEl.querySelector('.hq-form-foot'); if (!foot) return;
    const b = foot.createEl('button', { cls: 'hq-danger-link', text: 'Disconnect and remove the calendar' }); foot.prepend(b);
    b.addEventListener('click', async () => { b.disabled = true; try { await gone(true); m.close(); } catch (e) { b.disabled = false; new Notice(e.message, 8000); } });
  }
}
// Node's own modules exist only in the desktop app
function nodeModule(name) { try { return typeof window !== 'undefined' && window.require ? window.require(name) : null; } catch (e) { return null; } }
function answer(r) { let json = {}; try { json = r.text ? JSON.parse(r.text) : r.json || {}; } catch (e) { /* no body */ } return { status: r.status, json }; }
const ended = (e) => { const m = /UNTIL=(\d{8})/.exec((e.recurrence || []).join(' ')); return !!m && m[1] < HQCore.ymd(new Date()).replace(/-/g, ''); };
function googleEvent(s, lead, tz) {
  const at = (day, m) => { const x = stampAt(day, m); return `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6, 11)}:${x.slice(11, 13)}:00`; }, last = HQCore.parseDate(s.last);
  // Google wants the end of a repeat in UTC. A day and a half after the last day covers every time zone and never reaches the next class of a weekly pattern on its own day.
  const until = new Date(Date.UTC(last.getFullYear(), last.getMonth(), last.getDate(), 23, 59, 59)), rule = [`RRULE:FREQ=WEEKLY;UNTIL=${untilUtc(s.last, tz) || until.toISOString().replace(/[-:]|\.\d+/g, '')};BYDAY=${s.days.map((d) => DAY2[d]).join(',')}`];
  if (s.off.length) rule.push(`EXDATE;TZID=${tz}:${s.off.map((d) => stampAt(d, s.start)).join(',')}`);
  return { id: `launo${seriesKey(s, lead)}`, status: 'confirmed', summary: seriesName(s), location: s.room || undefined, description: 'From Launo. Change it there, not here.', start: { dateTime: at(s.first, s.start), timeZone: tz }, end: { dateTime: at(s.first, s.end), timeZone: tz }, recurrence: rule,
    reminders: { useDefault: false, overrides: lead && s.remind ? [{ method: 'popup', minutes: lead }] : [] }, extendedProperties: { private: { launo: '1' } } };
}
// 23:59:59 on that day in that time zone, written in UTC
function untilUtc(day, tz) {
  try {
    const d = HQCore.parseDate(day), guess = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
    return new Date(guess - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - guess)).toISOString().replace(/[-:]|\.\d+/g, '');
  } catch (e) { return null; }
}
