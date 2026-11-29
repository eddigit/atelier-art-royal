/**
 * Support & alerting for Atelier Art Royal.
 *
 * - support_tickets table (created on first use): bug reports from the admin
 *   (kind = 'bug') and automatic alerts from server/browser errors (kind = 'alert').
 * - Every new ticket sends an e-mail to ALERT_EMAILS (comma-separated, Vercel env var).
 * - Alerts are de-duplicated by fingerprint: the same error within ALERT_DEDUP_MINUTES
 *   only increments a counter (no new e-mail), and at most ALERT_MAX_EMAILS_PER_HOUR
 *   alert e-mails are sent per hour.
 *
 * Nothing in this module ever throws: alerting must not break the shop.
 */
import crypto from 'crypto';
import { query } from './db.js';
import { sendEmail, setEmailFailureHook } from './ses.js';

const ALERT_EMAILS = (process.env.ALERT_EMAILS || process.env.SES_FROM_EMAIL || 'contact@artroyal.fr')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ALERT_DEDUP_MINUTES = 60;
const ALERT_MAX_EMAILS_PER_HOUR = 10;
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://artroyal.fr';

let tableReady = false;

export async function ensureSupportTable() {
  if (tableReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS support_tickets (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      kind          TEXT NOT NULL DEFAULT 'bug',
      title         TEXT NOT NULL,
      description   TEXT,
      priority      TEXT NOT NULL DEFAULT 'normal',
      status        TEXT NOT NULL DEFAULT 'open',
      source        TEXT,
      page_url      TEXT,
      user_agent    TEXT,
      reporter_email TEXT,
      fingerprint   TEXT,
      occurrences   INTEGER NOT NULL DEFAULT 1,
      last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  await query(
    `CREATE INDEX IF NOT EXISTS idx_support_tickets_fp ON support_tickets(fingerprint) WHERE status = 'open'`
  );
  tableReady = true;
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function notify(subject, lines) {
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">
    ${lines.map(([k, v]) => `<p style="margin:4px 0"><strong>${esc(k)} :</strong> ${esc(v).replace(/\n/g, '<br>')}</p>`).join('')}
    <p style="margin-top:16px"><a href="${SITE_URL}/AdminPanel?tab=support">Ouvrir le support dans l'admin</a></p>
  </div>`;
  const text = lines.map(([k, v]) => `${k} : ${v}`).join('\n') + `\n\n${SITE_URL}/AdminPanel?tab=support`;
  for (const to of ALERT_EMAILS) {
    // sendEmail never throws; a failure is only logged (no alert loop)
    const r = await sendEmail({ to, subject, bodyHtml: html, bodyText: text, noAlert: true });
    if (!r.success) console.error(`[support] alert e-mail to ${to} failed: ${r.error}`);
  }
}

/** Bug report filed from the admin. Returns the ticket row. */
export async function createBugTicket({ title, description, priority, page_url, user_agent, reporter_email }) {
  await ensureSupportTable();
  const prio = ['low', 'normal', 'high', 'urgent'].includes(priority) ? priority : 'normal';
  const r = await query(
    `INSERT INTO support_tickets (kind, title, description, priority, source, page_url, user_agent, reporter_email)
     VALUES ('bug', $1, $2, $3, 'admin', $4, $5, $6) RETURNING *`,
    [String(title).slice(0, 200), String(description || '').slice(0, 5000), prio, page_url || null, (user_agent || '').slice(0, 300) || null, reporter_email || null]
  );
  const t = r.rows[0];
  await notify(`[Art Royal] Bug signalé (${prio}) : ${t.title}`, [
    ['Signalé par', reporter_email || 'inconnu'],
    ['Priorité', prio],
    ['Page', page_url || '-'],
    ['Description', t.description || '-'],
  ]);
  return t;
}

/**
 * Automatic alert. source: 'api', 'auth', 'functions', 'email', 'browser'...
 * Callers await it (Vercel freezes the function after the response); bounded to ~4 s.
 */
export async function reportAlert({ source, title, detail, page_url, user_agent }) {
  const work = (async () => {
    try {
      const fingerprint = crypto
        .createHash('sha1')
        .update(`${source}|${String(title).split('\n')[0].slice(0, 300)}`)
        .digest('hex');
      let shouldEmail = true;
      let ticket;
      try {
        await ensureSupportTable();
        const existing = await query(
          `UPDATE support_tickets SET occurrences = occurrences + 1, last_seen_at = NOW(), updated_at = NOW()
           WHERE fingerprint = $1 AND status = 'open' AND kind = 'alert'
             AND last_seen_at > NOW() - ($2 || ' minutes')::interval
           RETURNING id`,
          [fingerprint, String(ALERT_DEDUP_MINUTES)]
        );
        if (existing.rows.length > 0) return; // already alerted recently
        const recent = await query(
          `SELECT COUNT(*)::int AS n FROM support_tickets WHERE kind = 'alert' AND created_at > NOW() - interval '1 hour'`
        );
        shouldEmail = recent.rows[0].n < ALERT_MAX_EMAILS_PER_HOUR;
        const ins = await query(
          `INSERT INTO support_tickets (kind, title, description, priority, source, page_url, user_agent, fingerprint)
           VALUES ('alert', $1, $2, 'high', $3, $4, $5, $6) RETURNING *`,
          [String(title).slice(0, 200), String(detail || '').slice(0, 5000), source, page_url || null, (user_agent || '').slice(0, 300) || null, fingerprint]
        );
        ticket = ins.rows[0];
      } catch (dbErr) {
        // DB down is itself the incident: still e-mail
        console.error('[support] cannot store alert:', dbErr.message);
      }
      if (shouldEmail) {
        await notify(`[Art Royal] ALERTE ${source} : ${String(title).slice(0, 120)}`, [
          ['Source', source],
          ['Erreur', title],
          ['Page / route', page_url || '-'],
          ['Détail', String(detail || '-').slice(0, 1500)],
          ['Ticket', ticket ? ticket.id : 'non enregistré (base indisponible)'],
        ]);
      }
    } catch (e) {
      console.error('[support] reportAlert failed:', e.message);
    }
  })();
  await Promise.race([work, new Promise((r) => setTimeout(r, 4000))]);
}

/** Helper for API catch blocks. */
export function alertFromError(source, req, error) {
  return reportAlert({
    source,
    title: error?.message || String(error),
    detail: `${req?.method || ''} ${req?.url || ''}\ncode: ${error?.code || '-'}\n${(error?.stack || '').split('\n').slice(0, 6).join('\n')}`,
    page_url: req?.url,
  });
}

// Any failed customer/owner e-mail becomes an alert (recipient is masked in the title)
setEmailFailureHook(({ to, subject, error }) =>
  reportAlert({
    source: 'email',
    title: `Envoi e-mail échoué : ${String(error).replace(/[\w.+-]+@[\w.-]+/g, '<adresse>')}`,
    detail: `Destinataire : ${to}\nSujet : ${subject}\nErreur : ${error}`,
  })
);
