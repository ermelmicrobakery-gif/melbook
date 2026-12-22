import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
globalThis.document = { documentElement: {} };
const { t, setLang } = await import('../js/i18n.js');
test('every text on screen exists in Norwegian', () => {
  const src = fs.readFileSync(new URL('../js/i18n.js', import.meta.url), 'utf8'), app = fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const keys = new Set([...app.matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g), ...app.matchAll(/\bt\("([^"]*)"\)/g)].map(m => m[1])); [...app.matchAll(/\['\w+', (?:'\w+', )?'([A-Z][^']*)'\]/g)].forEach(m => keys.add(m[1]));[...app.matchAll(/(?:const LOGS = |const ST = )\{([^}]*)\}/g)].forEach(m => [...m[1].matchAll(/: '([^']*)'/g)].forEach(q => keys.add(q[1])));
  ['Vipps', 'Kontrollert', 'Utført', 'Tema'].forEach(k => keys.delete(k)); // same in both languages, or part of the Norwegian printout
  const miss = [...keys].map(k => k.replace(/\\'/g, "'")).filter(k => !src.includes(`'${k.replace(/'/g, "\\'")}':`)); assert.deepEqual(miss, []);
  setLang('en'); assert.equal(t('fees'), 'Fees and card charges');
});

test('Italian has every text that Norwegian has', async () => {
  const { LANGS } = await import('../js/i18n.js'), [nb, it] = [LANGS.nb[1], LANGS.it[1]];
  assert.deepEqual(Object.keys(nb).filter(k => !it[k]), []); assert.deepEqual(Object.keys(it).filter(k => !nb[k]), []);
});
