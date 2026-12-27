// Run: npm test   (or node plugin/test/run.js) after a build. Runs every test file, one process each, side by side.
'use strict';
const { execFile } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const files = ['smoke.js', ...fs.readdirSync(__dirname).filter((f) => /^test_.*\.js$/.test(f)).sort()];
// A second time zone catches dates that shift by a day; one with summer time catches 23-hour days
const jobs = ['Asia/Manila', 'America/New_York'].flatMap((TZ) => files.map((f) => ({ TZ, f })));
const one = (j) => new Promise((done) => execFile(process.execPath, [path.join(__dirname, j.f)], { timeout: 180000, maxBuffer: 1 << 26, env: Object.assign({}, process.env, { TZ: j.TZ }) }, (err, out, errOut) => {
  const lines = String(out).trim().split('\n'); console.log(`${j.TZ.padEnd(17)} ${j.f.padEnd(17)} ${lines[lines.length - 1]}`);
  if (err) { j.bad = true; console.log(lines.filter((l) => /^FAIL/.test(l)).join('\n')); if (errOut) console.log(String(errOut).trim()); }
  done();
}));
(async () => {
  const queue = jobs.slice(), n = Math.max(1, Math.min(6, (os.availableParallelism ? os.availableParallelism() : os.cpus().length) - 1));
  await Promise.all(Array.from({ length: n }, async () => { while (queue.length) await one(queue.shift()); }));
  const bad = jobs.filter((j) => j.bad).length; if (bad) { console.log(`\n${bad} test runs failed`); process.exit(1); }
})();
