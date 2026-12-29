// Ranger un mouvement de la banque — port fidèle d'app.js (BUILTIN_RULES, extractTiers, categorize,
// classifyImported). Le pont écrit les mouvements directement dans les comptes : il doit donc les
// ranger lui-même, sans attendre qu'on ouvre l'app. tests/classify.test.mjs passe les mêmes lignes
// dans les deux codes et refuse qu'ils divergent.
import { norm, detectOwner } from './alerts.js';

const BUILTIN_RULES = [
  ['vivaqua', 'Énergie', 'Eau'],
  ['engie', 'Énergie', 'Électricité'],
  ['electrabel', 'Énergie', 'Électricité'],
  ['account subscription', 'Frais ACP', 'Banque'],
  ['abonnement', 'Frais ACP', 'Banque'],
];

/** « Transfer to engie » → « engie ». */
export function extractTiers(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^(transfer|virement|paiement|payment|sepa)\s+(to|from|vers|de|du|à|a)\s+/i, '');
  s = s.replace(/^(incoming|outgoing|entrant|sortant)\s+/i, '');
  return s.trim() || raw;
}

function categorize(tiers, note, { rules, aliases }) {
  const hay = norm(`${tiers} ${note || ''}`);
  const alias = aliases.find((a) => a.label && hay.includes(norm(a.label)));
  const shown = alias ? alias.entity : tiers;
  const text = norm(`${shown} ${tiers} ${note || ''}`);
  const rule = rules.find((r) => r.label && text.includes(norm(r.label)));
  if (rule) return { tiers: shown, high: rule.high, sub: rule.sub || '' };
  const builtin = BUILTIN_RULES.find(([label]) => text.includes(label));
  if (builtin) return { tiers: shown, high: builtin[1], sub: builtin[2] };
  return { tiers: shown, high: '?', sub: '' };
}

/**
 * Tiers, catégorie, sous-catégorie et copropriétaire d'un mouvement. `high = '?'` = à catégoriser.
 * @param {{tiers:string, note?:string, amount:number, account:string}} t
 * @param {{rules?:any[], aliases?:any[], owners?:any[], ownerRules?:Record<string,string>}} ctx
 */
export function classify(t, { rules = [], aliases = [], owners = [], ownerRules = {} } = {}) {
  const cat = categorize(extractTiers(t.tiers), t.note, { rules, aliases });
  const out = { tiers: cat.tiers || t.tiers || '—', high: cat.high, sub: cat.sub, owner: '' };
  if (out.high === 'Fonds de réserve') { out.high = 'Charges'; out.sub = 'Fonds de réserve'; }
  if (Number(t.amount) > 0) {
    out.owner = detectOwner({ tiers: out.tiers, note: t.note }, owners, ownerRules);
    if (out.high === '?' && out.owner) { out.high = 'Charges'; out.sub = ''; }
  }
  if (out.high === 'Charges' && !out.sub) out.sub = t.account === 'res' ? 'Fonds de réserve' : 'Compte de paiement';
  return out;
}
