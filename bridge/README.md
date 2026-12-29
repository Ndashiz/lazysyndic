# LazySyndic → Jarvis bridge

A tiny **server-side** service that exposes LazySyndic's data to Jarvis as alerts,
implementing the pull contract in Jarvis's `docs/08-lazysyndic-bridge.md`.

- **Why it exists**: LazySyndic is a static front + Supabase (no server). The bridge
  is the missing server piece that reads Supabase with the `service_role` key
  (server-side only, never in the browser) and serves `GET /api/jarvis/alerts`.
- **Zero dependencies**: plain Node 22 (`http`, `fetch`, `crypto`). Nothing to `npm install`.
- **Optional bank sync**: with an Enable Banking key, it also brings the bank's movements into
  LazySyndic, straight into the accounts — see [Bank sync](#bank-sync-enable-banking).
- **Runs on the same VPS as Jarvis**, listening on **localhost** — Jarvis calls it
  in-VPS, so the endpoint is never publicly exposed.

## What it computes

| Jarvis alert `kind` | Source | Logic |
|---|---|---|
| `overdue_payment` | `ls_owners` + `ls_transactions` + `ls_settings.dues_by_year` + `ls_periods` | Ported from `app.js` `ownerLedger()`, for the current calendar year. The **due is the one of that exercise** (`duesOf`): frozen in `dues_by_year` once the exercise is closed, `due_pay + due_res` when the provisions in force are for that year, else `dues_by_year`, else the applied budget's `byOwner`. `verse = Σ` validated positive tx of the year on `pay`/`res` attributed to the owner (explicit `owner` col, else `detectOwner`). `report` = what earlier exercises left, as long as their due is known. `expected` = instalments whose month has **ended** (`calls.js` `expectedToDate`, per owner `periodicity`). **Late when `retard = expected − verse − report > 0.99 €`** — never on the balance: mid-year `solde = report + verse − due` is negative for everyone, it is what remains to be paid. `amountCents` = the overdue amount. |
| `notice` | `ls_reminders` | Open reminders (`done = false`). |
| `document` | `ls_timeline` | Manual entries newer than `DOCUMENT_WINDOW_DAYS` (heuristic — tune or disable). |

> The impayés logic mirrors the dashboard exactly today. If LazySyndic's attribution
> heuristic (`detectOwner`), its ledger (`ownerLedger`, `duesOf`) or its schedule
> (`calls.js` `expectedToDate`) change, mirror them in `alerts.js` (kept 1:1; a test compares
> the schedule with `calls.js` to the cent).
>
> **Alert id** — `pay-<owner id>-<year>-<number of overdue instalments>`. Jarvis keeps one alert
> per id and never updates it, so the id changes each time one more instalment falls overdue
> (a new alert with the new amount) and stays the same in between (no duplicate). Alerts already
> stored in Jarvis under the old per-owner id (`pay-<owner id>`) stay there until marked read.
>
> **Day** — "today" is the civil day in Europe/Brussels (`todayIso`), not the server's UTC day,
> so an instalment falls overdue at the same moment as in the app.

## Endpoints

All `/api/jarvis/*` routes require `Authorization: Bearer $BRIDGE_TOKEN`.

- `GET /health` → `{ "status": "ok" }`
- `GET /api/jarvis/alerts` → `{ "alerts": [...] }`
- `GET /api/jarvis/copro` → the mapping backlog (`total`, `unmapped`, `paidCategories`…).
- `GET /api/jarvis/dashboard` → **the front page, as the app computes it**: reserve gauge,
  balances, who-pays-what ledger, reminders, expense breakdown. Amounts are integer **cents**
  (Jarvis's `…Cents` convention). Jarvis renders this verbatim — it recomputes nothing — so
  « LazySyndic » in Jarvis and LazySyndic itself show the same building.

  The derivations live in `dashboard.js`, ported from `app.js` (`balance` / `receivables` /
  `ownerLedger` / `donutData` + the reserve banner) and unit-tested in `dashboard.test.js`.
  In the who-pays-what rows, `balanceCents` is what remains to be paid for the exercise,
  `expectedCents` / `overdueCents` the instalments already due and their unpaid part, and
  `late` is true only when something is overdue (same rule as the alerts). `receivableCents`
  is the sum of the negative balances, i.e. what is still to come in before year end.
  Drafts and soft-deleted rows move no balance, exactly as in the app: a statement that has
  been uploaded but not yet validated is not money in the accounts.

## Local run / test

```bash
cd bridge
cp .env.example .env      # fill SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BRIDGE_TOKEN
node --test               # unit tests (no deps)
node server.js            # starts on 127.0.0.1:3011
curl -H "Authorization: Bearer $BRIDGE_TOKEN" http://127.0.0.1:3011/api/jarvis/alerts
curl -H "Authorization: Bearer $BRIDGE_TOKEN" http://127.0.0.1:3011/api/jarvis/dashboard
```

## Deploy on the VPS (alongside Jarvis)

```bash
# 1. Code (private repo → same PAT trick as Jarvis, or add a deploy key)
sudo git clone https://github.com/Ndashiz/lazysyndic.git /opt/lazysyndic
sudo chown -R jarvis:jarvis /opt/lazysyndic

# 2. Secrets
sudo -u jarvis cp /opt/lazysyndic/bridge/.env.example /opt/lazysyndic/bridge/.env
sudo -u jarvis nano /opt/lazysyndic/bridge/.env    # SUPABASE_*, BRIDGE_TOKEN (openssl rand -base64 24)
sudo chmod 600 /opt/lazysyndic/bridge/.env

# 3. Service
sudo cp /opt/lazysyndic/bridge/lazysyndic-bridge.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lazysyndic-bridge
systemctl status lazysyndic-bridge --no-pager
curl -s -H "Authorization: Bearer <BRIDGE_TOKEN>" http://127.0.0.1:3011/api/jarvis/alerts
```

### Point Jarvis at the bridge

In `/opt/jarvis/backend/.env.production`, set:

```
LAZYSYNDIC_URL=http://127.0.0.1:3011
LAZYSYNDIC_API_TOKEN=<same value as the bridge's BRIDGE_TOKEN>
LAZYSYNDIC_WEBHOOK_SECRET=<any long secret, only needed if push is enabled>
```

then `sudo systemctl restart jarvis-backend`. In Jarvis, the LazySyndic module's
**Rafraîchir** (`POST /api/lazysyndic/refresh`) now pulls real alerts and leaves demo mode.

### Optional push (real-time bell)

To have the bridge notify Jarvis when a new alert appears (instead of only on pull),
set in the bridge `.env`:

```
JARVIS_WEBHOOK_URL=http://127.0.0.1:3007/api/lazysyndic/webhook
JARVIS_WEBHOOK_SECRET=<same as Jarvis LAZYSYNDIC_WEBHOOK_SECRET>
POLL_MS=300000     # check every 5 min; first pass primes (no backlog storm)
```

### Update

```bash
ssh ubuntu@<vps> 'sudo -u jarvis git -C /opt/lazysyndic pull --ff-only && sudo systemctl restart lazysyndic-bridge'
```

## Bank sync (Enable Banking)

Optional. With `EB_APP_ID` + `EB_KEY_PATH` set, the bridge pulls the bank's movements through
[Enable Banking](https://enablebanking.com/docs/api/reference/) and writes them **straight into the
accounts**: nobody validates, the syndic reviews them while preparing the general assembly. Off by default; nothing else in the bridge changes.

**No new public endpoint.** The browser holds no secret and cannot reach the bridge (localhost
only). Supabase is the mailbox between them — table `ls_bank_links` (baseline §12, syndic-only RLS):

| Step | Who | `status` after |
|---|---|---|
| « Connecter la banque » (Import screen) | app inserts bank name, country, `state`, return URL | `requested` |
| `POST /auth` | bridge writes the bank's authorization link | `auth_ready` |
| bank login, back on `banque.html?code=…&state=…` | app writes the code | `code_received` |
| `POST /sessions` + first sync | bridge writes accounts, consent end, clears the code | `active` |
| every `EB_SYNC_HOURS`, or « Synchroniser maintenant » | bridge syncs | `active` |
| « Déconnecter » → `DELETE /sessions` | app, then bridge | `revoked` |

The private key never leaves the VPS. Without it, a `code` or a `session_id` read from Supabase
opens nothing: every Enable Banking call is signed with an RS256 JWT (`kid` = application id).

**What a sync writes** (`banksync.js`, pure rules in `bank.js`):

- `ls_transactions` rows with `draft = false`, already sorted by `classify.js` (port of the app's
  `classifyImported`; `tests/classify.test.mjs` runs both on the same lines), and `bank_ref` = the
  bank's `entry_reference` / `transaction_id` (fallback: a content hash, `#2` for identical twins the
  same day). A unique index on `(account, bank_ref)` stops a double insert. Unreadable rules make the
  sync fail and retry rather than write unsorted lines.
- one `ls_imports` row per account and per sync that brought something (`stmt.source = 'bank'`);
  `stmt.closing` is the bank's balance, copied to `ls_settings.recon` so the app reconciles against it.
- drafts left by an earlier version (or by an app page still open on it) enter the accounts at start-up
  and at each sync (`settleDrafts`), except those dated in a closed exercise, which the base refuses.
- a timeline entry when something arrived.
- one `ls_bank_syncs` row per sync, success or failure, even when nothing arrived: cause
  (`auto` / `manual` / `connect` / `cli`), added per account, already known, bank balances,
  warnings, error. The app lists them under the card; `eb.js status` prints the last ten. Written
  only by the bridge (the table has a read policy for the syndic, no write policy); a missing table
  never blocks a sync.

**Duplicates.** Window = last sync (else last ledger line, else 89 days) minus 5 days. Skipped: a
known `bank_ref` (deleted rows included), a ref already seen by an earlier sync (a line purged from
the trash does not come back), and an existing line without `bank_ref` (PDF/CSV/paste) with the same
amount within 3 days — label words decide between twins, so Sam's and Lou's equal payments stay
apart. The app applies the same rule the other way when a file is dropped after a sync.

**Limits to know.** PSD2 lets a bank cap unattended reads at 4 a day per account (`EB_SYNC_HOURS=8`
leaves room for the button). Consent lasts at most 180 days (the bank's
`maximum_consent_validity`).

**When it breaks.** Every 15 minutes the bridge calls `GET /application`, which never touches the bank
and so costs none of its 4 reads. Two failures in a row are recorded in `ls_bank_links.last_sync.api`;
when the service is back, a failed sync is retried at once. `bankAlerts` then speaks: Enable Banking
silent, no successful sync for 20 h, consent expired or cut by the bank, consent ending within 14 days.
The app shows a banner on every screen (`bankProblem`, which also catches a stopped bridge). With
`JARVIS_WEBHOOK_URL` and `JARVIS_WEBHOOK_SECRET` set, these alerts ring in Jarvis within 5 minutes,
even with `POLL_MS=0`.

### Coverage: ask the API, not the website

Enable Banking's public coverage page does not list Swan, yet the API does: on 2026-10-26
`eb.js banks BE swan` and `eb.js banks FR swan` both returned « Swan », business accounts only,
180-day consent, flagged beta. Only an **active** application may list institutions (an inactive
one gets `403 Application is not active`), so before activation the Control Panel's « Activate by
linking accounts » picker is the only check. The copro's two accounts were linked through
« Swan (Belgium) » — use Swan · BE · business in the app.

```bash
sudo -u jarvis node /opt/lazysyndic/bridge/eb.js banks BE swan     # exit 2 = not there
```

### Setup

1. **Enable Banking** — <https://enablebanking.com> → Get started → Control Panel → API
   applications → new application, environment **Production**, redirect URL
   `https://ndashiz.be/lazysyndic/banque.html`, key generated in the browser → it downloads
   `<application-id>.pem`. Then « Activate by linking accounts » with the copro's accounts:
   restricted mode (own accounts, non-commercial use, free).
2. **Supabase** — rerun `supabase/migrations/000_baseline.sql`, then `supabase/check.sql`.
3. **VPS** — the key and two lines of `.env`:

   ```bash
   sudo -u jarvis git -C /opt/lazysyndic pull --ff-only
   sudo -u jarvis nano /opt/lazysyndic/bridge/enablebanking.pem   # paste the .pem content
   sudo chmod 600 /opt/lazysyndic/bridge/enablebanking.pem
   sudo -u jarvis nano /opt/lazysyndic/bridge/.env                # EB_APP_ID=<application id>, EB_KEY_PATH=enablebanking.pem
   sudo systemctl restart lazysyndic-bridge
   sudo -u jarvis node /opt/lazysyndic/bridge/eb.js app            # ACTIVE, redirect URL listed
   journalctl -u lazysyndic-bridge -n 20 --no-pager                # "bank sync enabled …"
   ```

4. **App** — LazySyndic › Import › Synchronisation bancaire: bank name exactly as `eb.js banks`
   prints it, country, account type → « Connecter la banque » → authorize at the bank → back in
   the app. Accounts are matched by IBAN (`iban_map`, else the IBAN of each account card); an
   unknown one waits for a choice in the card.

CLI (`eb.js`, reads `.env`, never prints the key, a JWT, a code or a session id):

```bash
node eb.js app              # the application as Enable Banking sees it
node eb.js banks FR [swan]  # institutions of a country, consent length, account types
node eb.js status           # connections stored in Supabase, accounts, last sync
node eb.js sync             # one sync now (prefer the app's button while the service runs)
```

Tests: `node --test` covers the JWT (signature checked with the public key), the mapping, the
dedup rules and the whole connection lifecycle against an in-memory PostgREST
(`enablebanking.test.js`, `bank.test.js`, `banksync.test.js`).
