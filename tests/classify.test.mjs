// Le même mouvement doit être rangé pareil par l'app (classifyImported, un relevé déposé) et par le
// pont (bridge/classify.js, la synchro bancaire). Lancer : node --test tests/classify.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { classify } from '../bridge/classify.js';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, `introuvable dans app.js : ${from}`); return src.slice(a, b); };
const code = [
  /^const norm = .*$/m.exec(src)[0],
  cut('const BUILTIN_RULES', '// OWNER-DETECT-BEGIN'),
  cut('// OWNER-DETECT-BEGIN', '// OWNER-DETECT-END'),
  cut('function extractTiers', '// Signature de doublon'),
].join('\n');

const OWNERS = [{ short: 'Alex', name: 'Alex Martin', ogm: '123456789002' }, { short: 'Sam', name: 'Sam Bernard' }, { short: 'Lou', name: 'Lou Petit' }];
const RULES = [{ label: 'Minimax', high: 'Entretien', sub: 'Nettoyage' }, { label: 'engie', high: 'Énergie', sub: 'Gaz' }, { label: 'reserve speciale', high: 'Fonds de réserve', sub: null }];
const ALIASES = [{ label: 'mnx sprl', entity: 'Minimax' }];
const OWNER_RULES = { 'charge rdc': 'Alex' };

const app = new Function('state', 'ownersOf', `${code}\nreturn classifyImported;`)(
  { rules: RULES.map((r) => [r.label, r.high, r.sub || '']), aliases: ALIASES.map((a) => [a.label, a.entity]), ownerRules: OWNER_RULES },
  () => OWNERS.map((o) => ({ ...o, n: o.name })));

const LINES = [
  ['Transfer to ENGIE', 'Facture 10', -84.12, 'pay'], ['MNX SPRL', '', -60, 'pay'], ['Vivaqua', '', -40, 'pay'],
  ['Account subscription', '', -6, 'pay'], ['Alex Martin', 'Provision', 150, 'pay'], ['Lou Petit', 'Réserve', 50, 'res'],
  ['Virement', '+++123/4567/89002+++', 150, 'pay'], ['Charge RDC', '', 150, 'pay'], ['Assureur inconnu', 'Remboursement', 320, 'pay'],
  ['Sam Bernard', 'remboursement', -20, 'pay'], ['Reserve speciale', '', 90, 'res'], ['', '', -5, 'pay'],
];
test('app et pont rangent chaque ligne de la même façon', () => {
  for (const [tiers, note, amount, account] of LINES) {
    const a = app({ date: '01/10/26', rawTiers: tiers, note, type: '', amount, account });
    const b = classify({ tiers, note, amount, account }, { rules: RULES, aliases: ALIASES, owners: OWNERS, ownerRules: OWNER_RULES });
    assert.deepEqual(b, { tiers: a.tiers, high: a.high, sub: a.sub || '', owner: a.owner || '' }, `${tiers} / ${note}`);
  }
});
