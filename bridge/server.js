// LazySyndic → Jarvis bridge server.
// Exposes GET /api/jarvis/alerts (bearer-auth) reading Supabase server-side, and
// optionally pushes new alerts to Jarvis's webhook. Zero dependencies (Node 22).
//
//   node bridge/server.js
//
// Env (see .env.example): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BRIDGE_TOKEN,
// PORT, DOCUMENT_WINDOW_DAYS, and (push) JARVIS_WEBHOOK_URL, JARVIS_WEBHOOK_SECRET, POLL_MS.

import http from 'node:http';
import crypto from 'node:crypto';
import { createRest } from './supabase.js';
import { buildAlerts, bankAlerts, coproStatus } from './alerts.js';
import { buildDashboard } from './dashboard.js';
import { loadDotEnv, enableBankingConfig } from './env.js';
import { createEnableBanking } from './enablebanking.js';
import { createBankSync } from './banksync.js';

// --- minimal .env loader (KEY=VALUE lines); systemd EnvironmentFile also works ---
loadDotEnv();

const {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  BRIDGE_TOKEN,
  PORT = '3011',
  HOST = '127.0.0.1',
  DOCUMENT_WINDOW_DAYS = '60',
  JARVIS_WEBHOOK_URL,
  JARVIS_WEBHOOK_SECRET,
  POLL_MS = '0',
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('FATAL: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  process.exit(1);
}
if (!BRIDGE_TOKEN || BRIDGE_TOKEN.length < 16) {
  console.error('FATAL: BRIDGE_TOKEN (≥ 16 chars) is required — it is the bearer Jarvis must present.');
  process.exit(1);
}

const rest = createRest(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
const docWindow = Number(DOCUMENT_WINDOW_DAYS) || 60;

/** Constant-time bearer check against BRIDGE_TOKEN. */
function authorized(req) {
  const h = req.headers['authorization'] || '';
  const m = h.match(/^Bearer\s+(.+)$/);
  if (!m) return false;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(BRIDGE_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function currentAlerts() {
  const data = await rest.loadForAlerts();
  return buildAlerts(data, { documentWindowDays: docWindow });
}

function sendJson(res, status, body) {
  const s = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(s) });
  res.end(s);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { status: 'ok', service: 'lazysyndic-jarvis-bridge' });
    }
    if (req.method === 'GET' && url.pathname === '/api/jarvis/alerts') {
      if (!authorized(req)) return sendJson(res, 401, { error: 'unauthorized' });
      const alerts = await currentAlerts();
      return sendJson(res, 200, { alerts });
    }
    // Mapping backlog, read by Jarvis's monthly routine to know whether the copro statement
    // has been categorised — LazySyndic owns that work, so it is the only place that knows.
    if (req.method === 'GET' && url.pathname === '/api/jarvis/copro') {
      if (!authorized(req)) return sendJson(res, 401, { error: 'unauthorized' });
      return sendJson(res, 200, coproStatus(await rest.loadCoproRows()));
    }
    // La page de garde, telle que LazySyndic la calcule : Jarvis l'affiche au lieu de bricoler
    // sa propre vue de l'immeuble à partir des seules alertes.
    if (req.method === 'GET' && url.pathname === '/api/jarvis/dashboard') {
      if (!authorized(req)) return sendJson(res, 401, { error: 'unauthorized' });
      return sendJson(res, 200, buildDashboard(await rest.loadForDashboard()));
    }
    return sendJson(res, 404, { error: 'not_found' });
  } catch (err) {
    console.error('request_error', err?.message || err);
    return sendJson(res, 500, { error: 'internal_error' });
  }
});

server.listen(Number(PORT), HOST, () => {
  console.log(`lazysyndic-jarvis-bridge listening on ${HOST}:${PORT} (documents window ${docWindow}d)`);
});

// --- Optional bank sync (Enable Banking) ---------------------------------------
// Off unless EB_APP_ID + EB_KEY_PATH are set. Supabase is the mailbox between the app and
// this loop (ls_bank_links) — no new public endpoint, the private key never leaves the VPS.
let ebCfg = null;
try { ebCfg = enableBankingConfig(); }
catch (err) { console.error('bank sync disabled — private key unreadable:', err?.message || err); }
if (ebCfg) {
  const eb = createEnableBanking(ebCfg);
  const bank = createBankSync({ rest, eb, syncHours: ebCfg.syncHours, redirectAllow: ebCfg.redirectAllow });
  setInterval(() => { bank.tick().catch((e) => console.error('bank_tick_error', e?.message || e)); }, ebCfg.pollMs).unref();
  bank.tick().catch((e) => console.error('bank_tick_error', e?.message || e));
  console.log(`bank sync enabled (Enable Banking app ${ebCfg.appId.slice(0, 8)}…, every ${ebCfg.syncHours} h, mailbox polled every ${ebCfg.pollMs} ms)`);
}

async function pushToJarvis(alert) {
  const r = await fetch(JARVIS_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-lazysyndic-secret': JARVIS_WEBHOOK_SECRET },
    body: JSON.stringify(alert),
  });
  if (!r.ok) console.error('webhook_failed', alert.id, r.status);
  return r.ok;
}

// --- A dead bank link always rings in Jarvis ----------------------------------
// Independent of POLL_MS, and without its silent first pass: a bridge restarted during an outage
// must still say so. Jarvis keeps one alert per id, so a resend after a restart rings only once.
if (ebCfg && JARVIS_WEBHOOK_URL && JARVIS_WEBHOOK_SECRET) {
  const sent = new Set();
  const watch = async () => {
    try {
      const links = await rest.select('ls_bank_links', 'select=id,status,aspsp_name,valid_until,error,last_sync_at,last_ok_at,last_sync,created_at&order=created_at.desc&limit=10');
      for (const a of bankAlerts(links)) if (!sent.has(a.id) && await pushToJarvis(a)) sent.add(a.id);
    } catch (err) {
      console.error('bank_watch_error', err?.message || err);
    }
  };
  setInterval(watch, 5 * 60 * 1000).unref();
  watch();
} else if (ebCfg) {
  console.warn('bank alerts are NOT pushed to Jarvis: set JARVIS_WEBHOOK_URL and JARVIS_WEBHOOK_SECRET');
}

// --- Optional push: poll and webhook new alerts to Jarvis ---------------------
const pollMs = Number(POLL_MS) || 0;
if (pollMs > 0 && JARVIS_WEBHOOK_URL && JARVIS_WEBHOOK_SECRET) {
  const seen = new Set();
  let priming = true; // first pass only records ids (no webhook storm for the backlog)
  const tick = async () => {
    try {
      const alerts = await currentAlerts();
      for (const a of alerts) {
        if (seen.has(a.id)) continue;
        seen.add(a.id);
        if (priming) continue;
        await pushToJarvis(a);
      }
      priming = false;
    } catch (err) {
      console.error('poll_error', err?.message || err);
    }
  };
  setInterval(tick, pollMs).unref();
  tick();
  console.log(`push enabled → ${JARVIS_WEBHOOK_URL} every ${pollMs}ms`);
}
