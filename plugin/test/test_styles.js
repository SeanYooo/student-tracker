// The design scales in plugin/src/styles/1-base.css, held to: a new size, weight, space or corner has to be a decision, not a slip.
'use strict';
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'src');
const files = fs.readdirSync(path.join(dir, 'styles')).sort(), js = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const SPACE = new Set([0, 1, 2, 4, 8, 12, 16, 24, 32, 40, 48, 56, 64]), WEIGHT = new Set(['400', '550', '650', '700']);
let checks = 0; const bad = [];
const ok = (good, what) => { checks++; if (!good) bad.push(what); };
for (const f of files) {
  const css = fs.readFileSync(path.join(dir, 'styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, prop, value] of css.matchAll(/(?<![\w-])([a-z-]+): ([^;{}]+)/g)) {
    const at = `${f}: ${prop}: ${value.trim()}`;
    if (prop === 'font-weight') ok(WEIGHT.has(value.trim()), at);
    if (prop === 'font-size') ok(/^(var\(--hq-fs-[a-z0-9]+\)|inherit)$/.test(value.trim()), at);
    if (prop === 'border-radius') ok(value.trim().split(/\s+/).every((v) => /^(var\(--hq-r-(s|m|l|full)\)|0|50%|1px|2px|inherit)$/.test(v)), at);
    // Obsidian's own offsets are left as they are
    if (/^(margin|padding|gap|row-gap|column-gap)(-|$)/.test(prop) && !value.includes('--view-')) for (const m of value.matchAll(/(?<![\w.-])(\d+)px/g)) ok(SPACE.has(Number(m[1])), at);
  }
  for (const [, cls] of css.matchAll(/\.(hq-[a-z0-9-]+)/g)) ok(js.includes(cls), `${f}: .${cls} is styled but never used`);
}
for (const b of [...new Set(bad)]) console.log('FAIL ' + b);
console.log(`${checks - bad.length}/${checks} style checks passed`);
process.exit(bad.length ? 1 : 0);
